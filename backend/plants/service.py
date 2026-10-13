"""POST /api/plants request flow:

 1 validate -> 2 limits -> 3 hard filter -> 4 model -> 5 validate output -> 6 assemble.

Only the "reason" on each card comes from the model; every other field is copied from plants.json.
"""

from __future__ import annotations

import hashlib
import logging
import sys
import time

from fastapi import HTTPException

from .catalog import Catalog
from .config import Settings
from .deadline import Deadline, DeadlineExceeded
from .llm import ModelClient, ModelUnavailable
from .prompt import SYSTEM_PROMPT, build_user_message
from .schemas import PlantRequest
from .shortlist import shortlist
from .store import PlantStore
from .validate import validate_picks

log = logging.getLogger("plants")

MIN_TIME_FOR_RETRY_S = 2.0   # don't start a retry that cannot finish inside the request budget
MIN_TIME_FOR_CALL_S = 1.0    # with less than this left (slow database, say) the model cannot answer in time either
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
        deadline = Deadline.after(self.s.request_budget_s)
        client = client_hash(ip, self.s.hash_salt)
        request_id = None
        outcome, ms, tin, tout, n_candidates = "error", None, None, None, 0
        try:
            # The same absolute deadline applies before and after the model stage.
            request_id = self.store.admit(client, self.s.rate_per_minute, self.s.rate_per_day, deadline=deadline)
            deadline.check()
            if request_id is None:
                log.info("plants client=%s outcome=rate_limited", client[:12])
                raise HTTPException(429, "Too many requests. Please try again later.", headers={"Retry-After": "60"})

            # 3. hard filter (the safety step; the model never sees what this removes)
            candidates = self.catalog.filter(req.space, req.nearServiceLines, req.underPowerLines)
            n_candidates = len(candidates)
            ids = {p.id for p in candidates}
            if not candidates:
                outcome = "empty"
                return []

            # cache: the same inputs get the same answer for 24 h and cost nothing
            key = cache_key(req, self.catalog.version)
            if self.s.cache_enabled:
                hit = self.store.cache_get(key, self.s.cache_ttl_hours, deadline=deadline)
                deadline.check()
                cached_picks = validate_picks({"picks": hit}, ids)
                if cached_picks:
                    outcome = "ok"
                    # Old cache entries must satisfy today's filter and validation. Table
                    # fields also come from today's catalog, never from a cached payload.
                    return self._cards(cached_picks)

            if deadline.remaining() < MIN_TIME_FOR_CALL_S + SAFETY_MARGIN_S:
                raise DeadlineExceeded("no time left for the model")
            if not self.store.claim_model_call(request_id, self.s.daily_cap, deadline=deadline):
                outcome = "rate_limited"  # the store already marked the row
                raise HTTPException(503, "Plant suggestions are at capacity for today. Please try again tomorrow.")

            # 4 + 5. one model call; if nothing usable comes back, one more
            # Send only the best matches for the description, so a large candidate list cannot exceed the
            # provider's request size limit. Picks must come from what was sent, not from the whole filtered list.
            offered = shortlist(candidates, req.description, self.s.max_candidates)
            offered_ids = {p.id for p in offered}
            user_message = build_user_message(req, offered, self.s.compact_candidates)
            picks: list[tuple[str, str]] = []
            for attempt in (1, 2):
                remaining = deadline.remaining() - SAFETY_MARGIN_S
                if attempt == 2 and remaining < MIN_TIME_FOR_RETRY_S:
                    break
                if remaining < MIN_TIME_FOR_CALL_S:
                    outcome = "model_error"
                    log.warning("plants client=%s no time left for the model: %.1fs", client[:12], remaining)
                    raise HTTPException(503, "The plant suggestion service is unavailable right now.")
                try:
                    result = self.llm.pick(SYSTEM_PROMPT, user_message, timeout_s=min(self.s.model_timeout_s, remaining))
                except ModelUnavailable as exc:
                    outcome = "model_error"
                    log.warning("plants client=%s model unavailable: %s", client[:12], exc)
                    raise HTTPException(503, "The plant suggestion service is unavailable right now.") from exc
                deadline.check()
                ms = (ms or 0) + result.ms
                if result.tokens_in is not None:
                    tin = (tin or 0) + result.tokens_in
                if result.tokens_out is not None:
                    tout = (tout or 0) + result.tokens_out
                picks = validate_picks(result.payload, offered_ids)
                if picks:
                    break
            if not picks:
                outcome = "invalid_output"
                raise HTTPException(502, "The plant suggestion service returned an unusable answer.")

            # 6. assemble: table fields from plants.json, reason from the model
            cards = self._cards(picks)
            if self.s.cache_enabled:
                try:
                    self.store.cache_set(key, cards, deadline=deadline)
                except DeadlineExceeded as exc:
                    # A completed answer need not wait beyond its deadline for the
                    # optional cache write. Other database failures retain the 500 path.
                    log.warning("plants cache_write_failed=%s", type(exc).__name__)
            outcome = "ok"
            return cards
        except DeadlineExceeded as exc:
            outcome = "model_error"
            raise HTTPException(503, "The plant suggestion service is unavailable right now.") from exc
        finally:
            # The description is never logged: only hash prefix, length, candidate count, timing, tokens, result.
            propagating_error = sys.exc_info()[0] is not None
            if request_id is not None and deadline.remaining() > 0:
                try:
                    self.store.finish(request_id, outcome, ms, tin, tout, deadline=deadline)
                except DeadlineExceeded:
                    log.warning("plants finish_failed=DeadlineExceeded")
                except Exception as exc:
                    if not propagating_error:
                        raise
                    # Keep the original failure instead of hiding it with a cleanup error.
                    log.warning("plants finish_failed=%s", type(exc).__name__)
            log.info(
                "plants client=%s desc_len=%d candidates=%d outcome=%s model_ms=%s tokens_in=%s tokens_out=%s total_ms=%d",
                client[:12], len(req.description), n_candidates, outcome, ms, tin, tout,
                int((time.monotonic() - t_start) * 1000),
            )

    def _cards(self, picks: list[tuple[str, str]]) -> list[dict]:
        cards = []
        for pid, reason in picks:
            p = self.catalog.by_id[pid]
            cards.append({
                "id": p.id, "commonName": p.commonName, "scientificName": p.scientificName,
                "matureSize": p.matureSize, "lightAndSoil": p.lightAndSoil, "wildlife": p.wildlife,
                "reason": reason, "plantingWindow": p.plantingWindow,
                "source": p.source, "sourceUrl": p.sourceUrl,
            })
        return cards
