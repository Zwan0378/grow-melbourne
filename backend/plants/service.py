"""POST /api/plants flow (see Describe-your-spot-AI.md section 2):

 1 validate -> 2 limits -> 3 hard filter -> 4 model -> 5 validate output -> 6 assemble.

Only the "reason" on each card comes from the model; every other field is copied from plants.json.
"""
from __future__ import annotations

import hashlib
import logging
import time

from fastapi import HTTPException

from .catalog import Catalog
from .config import Settings
from .llm import ModelClient, ModelUnavailable
from .prompt import SYSTEM_PROMPT, build_user_message
from .schemas import PlantRequest
from .store import PlantStore
from .validate import validate_picks

log = logging.getLogger("plants")

MIN_TIME_FOR_RETRY_S = 2.0   # don't start a retry that cannot finish inside the request budget
SAFETY_MARGIN_S = 0.5


def client_hash(ip: str, salt: str) -> str:
    """sha256(ip + fixed salt) as 64 hex chars. The raw IP is never stored."""
    return hashlib.sha256(f"{ip}{salt}".encode()).hexdigest()


def cache_key(req: PlantRequest, catalog_version: str) -> str:
    desc = " ".join(req.description.lower().split())
    raw = "|".join([catalog_version, req.space, str(req.nearServiceLines), str(req.underPowerLines), desc])
    return hashlib.sha256(raw.encode()).hexdigest()


class PlantService:
    def __init__(self, catalog: Catalog, store: PlantStore, llm: ModelClient, settings: Settings):
        self.catalog = catalog
        self.store = store
        self.llm = llm
        self.s = settings

    def recommend(self, req: PlantRequest, ip: str) -> list[dict]:
        t_start = time.monotonic()
        client = client_hash(ip, self.s.hash_salt)

        # 2. limits
        request_id = self.store.admit(client, self.s.rate_per_minute, self.s.rate_per_day)
        if request_id is None:
            log.info("plants client=%s outcome=rate_limited", client[:12])
            raise HTTPException(429, "Too many requests. Please try again later.", headers={"Retry-After": "60"})

        outcome, ms, tin, tout, n_candidates = "error", None, None, None, 0
        try:
            # 3. hard filter (the safety step; the model never sees what this removes)
            candidates = self.catalog.filter(req.space, req.nearServiceLines, req.underPowerLines)
            n_candidates = len(candidates)
            if not candidates:
                outcome = "empty"
                return []

            # cache: the same inputs get the same answer for 24 h and cost nothing
            key = cache_key(req, self.catalog.version)
            if self.s.cache_enabled:
                hit = self.store.cache_get(key, self.s.cache_ttl_hours)
                if hit:
                    outcome = "ok"
                    return hit

            if not self.store.claim_model_call(request_id, self.s.daily_cap):
                outcome = "rate_limited"  # the store already marked the row
                raise HTTPException(503, "Plant suggestions are at capacity for today. Please try again tomorrow.")

            # 4 + 5. one model call; if nothing usable comes back, one more
            user_message = build_user_message(req, candidates, self.s.compact_candidates)
            ids = {p.id for p in candidates}
            picks: list[tuple[str, str]] = []
            for attempt in (1, 2):
                remaining = self.s.request_budget_s - (time.monotonic() - t_start) - SAFETY_MARGIN_S
                if attempt == 2 and remaining < MIN_TIME_FOR_RETRY_S:
                    break
                try:
                    result = self.llm.pick(SYSTEM_PROMPT, user_message, timeout_s=min(self.s.model_timeout_s, max(remaining, 0.5)))
                except ModelUnavailable as exc:
                    outcome = "model_error"
                    log.warning("plants client=%s model unavailable: %s", client[:12], exc)
                    raise HTTPException(503, "The plant suggestion service is unavailable right now.") from exc
                ms = (ms or 0) + result.ms
                if result.tokens_in is not None:
                    tin = (tin or 0) + result.tokens_in
                if result.tokens_out is not None:
                    tout = (tout or 0) + result.tokens_out
                picks = validate_picks(result.payload, ids)
                if picks:
                    break
            if not picks:
                outcome = "invalid_output"
                raise HTTPException(502, "The plant suggestion service returned an unusable answer.")

            # 6. assemble: table fields from plants.json, reason from the model
            cards = []
            for pid, reason in picks:
                p = self.catalog.by_id[pid]
                cards.append({
                    "id": p.id, "commonName": p.commonName, "scientificName": p.scientificName,
                    "matureSize": p.matureSize, "lightAndSoil": p.lightAndSoil, "wildlife": p.wildlife,
                    "reason": reason, "plantingWindow": p.plantingWindow,
                    "source": p.source, "sourceUrl": p.sourceUrl,
                })
            if self.s.cache_enabled:
                self.store.cache_set(key, cards)
            outcome = "ok"
            return cards
        finally:
            # The description is never logged: only hash prefix, length, candidate count, timing, tokens, result.
            self.store.finish(request_id, outcome, ms, tin, tout)
            log.info(
                "plants client=%s desc_len=%d candidates=%d outcome=%s model_ms=%s tokens_in=%s tokens_out=%s total_ms=%d",
                client[:12], len(req.description), n_candidates, outcome, ms, tin, tout,
                int((time.monotonic() - t_start) * 1000),
            )
