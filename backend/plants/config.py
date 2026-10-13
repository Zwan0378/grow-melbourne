"""Settings for POST /api/plants, all from environment variables so they can be tuned before a demo."""

from __future__ import annotations

import os
from dataclasses import dataclass


def _int(env, name: str, default: int) -> int:
    return int(env.get(name, default))


def _float(env, name: str, default: float) -> float:
    return float(env.get(name, default))


def _bool(env, name: str, default: bool) -> bool:
    raw = env.get(name)
    return default if raw is None else raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    # model
    provider: str = "anthropic"          # anthropic | openai | groq | deepseek
    model: str = "claude-haiku-4-5"      # smallest/cheapest tier of the chosen provider
    api_key: str | None = None
    temperature: float | None = 0.25     # spec: 0.2-0.3; None omits it (some models reject it)
    max_tokens: int = 400
    base_url: str | None = None          # OpenAI-compatible chat-completions URL (groq and other compatible hosts)
    reasoning_effort: str | None = None  # only for reasoning models such as gpt-oss ("low" keeps answers short)
    json_mode: str = "json_schema"       # json_schema (strict) | json_object (shape is only described in the prompt)
    model_timeout_s: float = 8.0         # one model call; over this -> 503
    request_budget_s: float = 9.0        # whole request; keep under the Vercel function limit (10 s default)
    # limits
    rate_per_minute: int = 10            # per client, over -> 429
    rate_per_day: int = 60               # per client (rolling 24 h), over -> 429
    daily_cap: int = 1000                # whole site, Melbourne calendar day, only counts real model calls -> 503
    # cache
    cache_enabled: bool = True
    cache_ttl_hours: int = 24
    hash_salt: str = "grow-melbourne-plants"
    # candidates as one array per plant under a header line (no scientificName) instead of one object per plant;
    # roughly 30% fewer tokens, for providers with a small tokens-per-minute limit (e.g. Groq's free tier)
    compact_candidates: bool = False     # load_settings() turns it on by default for Groq


GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
# Groq models that accept response_format json_schema with strict=true (Groq structured-outputs docs).
GROQ_STRICT_MODELS = {"openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"}
GROQ_DEFAULT_MODEL = "openai/gpt-oss-20b"
# DeepSeek is OpenAI-compatible; it offers json_object but not json_schema, and thinks by default (see llm.py).
DEEPSEEK_URL = "https://api.deepseek.com/chat/completions"
DEEPSEEK_DEFAULT_MODEL = "deepseek-flash"


def load_settings(env=os.environ) -> Settings:
    provider = env.get("PLANTS_LLM_PROVIDER", "anthropic").strip().lower()
    default_model = {"anthropic": "claude-haiku-4-5", "groq": GROQ_DEFAULT_MODEL, "deepseek": DEEPSEEK_DEFAULT_MODEL}.get(provider, "")
    key = env.get("PLANTS_LLM_API_KEY") or env.get(
        {"anthropic": "ANTHROPIC_API_KEY", "groq": "GROQ_API_KEY", "deepseek": "DEEPSEEK_API_KEY"}.get(provider, "OPENAI_API_KEY")
    )
    model = env.get("PLANTS_LLM_MODEL", default_model)
    temp_raw = env.get("PLANTS_LLM_TEMPERATURE", "0.25").strip().lower()

    # Reasoning models (gpt-oss) spend part of max tokens on hidden reasoning, so give them room
    # and ask for low effort; otherwise a 400-token cap can be eaten before the JSON is written.
    reasoning_model = provider == "groq" and model.startswith("openai/gpt-oss")
    effort_raw = env.get("PLANTS_LLM_REASONING_EFFORT", "low" if reasoning_model else "").strip().lower()
    json_default = "json_object" if provider == "deepseek" or (provider == "groq" and model not in GROQ_STRICT_MODELS) else "json_schema"
    return Settings(
        provider=provider,
        model=model,
        api_key=key or None,
        temperature=None if temp_raw in {"", "none"} else float(temp_raw),
        max_tokens=_int(env, "PLANTS_LLM_MAX_TOKENS", 800 if reasoning_model else 400),
        base_url=env.get("PLANTS_LLM_BASE_URL") or {"groq": GROQ_URL, "deepseek": DEEPSEEK_URL}.get(provider),
        reasoning_effort=None if effort_raw in {"", "none"} else effort_raw,
        json_mode=env.get("PLANTS_LLM_JSON_MODE", json_default).strip().lower(),
        model_timeout_s=_float(env, "PLANTS_MODEL_TIMEOUT_S", 8.0),
        request_budget_s=_float(env, "PLANTS_REQUEST_BUDGET_S", 9.0),
        rate_per_minute=_int(env, "PLANTS_RATE_PER_MINUTE", 10),
        rate_per_day=_int(env, "PLANTS_RATE_PER_DAY", 60),
        daily_cap=_int(env, "PLANTS_DAILY_CAP", 1000),
        cache_enabled=_bool(env, "PLANTS_CACHE_ENABLED", True),
        cache_ttl_hours=_int(env, "PLANTS_CACHE_TTL_HOURS", 24),
        hash_salt=env.get("PLANTS_HASH_SALT", "grow-melbourne-plants"),
        compact_candidates=_bool(env, "PLANTS_COMPACT_CANDIDATES", provider == "groq"),  # Groq: small per-minute token limits
    )
