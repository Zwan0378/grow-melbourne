"""One call to a small hosted model that returns {"picks": [{"id", "reason"}]}.

The key lives only in the backend environment. Providers (PLANTS_LLM_PROVIDER): anthropic, openai, groq and
deepseek (the last three are OpenAI-compatible; PLANTS_LLM_BASE_URL points the openai client at any compatible host). Anything that stops a call from completing (no key, network, timeout, HTTP
error, quota) raises ModelUnavailable, which the API turns into 503. A reply that arrives but is
not usable JSON comes back with payload=None and is handled as invalid output (502 after one retry).
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from .config import Settings
from .deadline import Deadline, DeadlineExceeded
from .schemas import OUTPUT_SCHEMA, strict_subset

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
OPENAI_URL = "https://api.openai.com/v1/chat/completions"


class ModelUnavailable(Exception):
    """The model could not be reached or refused the call."""


@dataclass
class ModelResult:
    payload: Any            # parsed JSON object, or None if the reply was not parseable
    ms: int
    tokens_in: int | None = None
    tokens_out: int | None = None


class ModelClient(Protocol):
    def pick(self, system: str, user: str, *, timeout_s: float) -> ModelResult: ...


def _timeout(timeout_s: float) -> httpx.Timeout:
    return httpx.Timeout(timeout_s, connect=min(3.0, timeout_s))


def _provider_reason(resp: httpx.Response) -> str:
    """The provider's own short error text (e.g. 'Rate limit reached ... tokens per minute'). It describes
    the failure, not our request, and is only logged; the client always gets the generic 503."""
    try:
        err = resp.json().get("error")
        msg = err.get("message") if isinstance(err, dict) else err
        return f": {' '.join(str(msg).split())[:200]}" if msg else ""
    except (ValueError, AttributeError):
        return ""


class _Base:
    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s = settings
        self.transport = transport  # tests inject httpx.MockTransport here

    def _post(self, url: str, headers: dict, body: dict, timeout_s: float) -> dict:
        async def send():
            async with httpx.AsyncClient(transport=self.transport, timeout=_timeout(timeout_s)) as client:
                return await client.post(url, headers=headers, json=body)

        try:
            # httpx's phase timeouts reset between operations. This absolute deadline
            # also bounds the complete response, including a slowly arriving body.
            resp = Deadline.after(timeout_s).run(send)
        except (httpx.HTTPError, DeadlineExceeded) as exc:
            raise ModelUnavailable(f"model request failed: {type(exc).__name__}") from exc
        if resp.status_code >= 400:
            # Wrong key (401/403), quota (429), provider outage (5xx): all "model unavailable".
            raise ModelUnavailable(f"model returned HTTP {resp.status_code}{_provider_reason(resp)}")
        try:
            return resp.json()
        except ValueError as exc:
            raise ModelUnavailable("model returned a non-JSON body") from exc


class AnthropicClient(_Base):
    """Forced tool use gives schema-shaped JSON."""

    def pick(self, system: str, user: str, *, timeout_s: float) -> ModelResult:
        body = {
            "model": self.s.model,
            "max_tokens": self.s.max_tokens,
            "system": system,
            "messages": [{"role": "user", "content": user}],
            "tools": [{
                "name": "submit_picks",
                "description": "Submit the chosen plants and a reason for each.",
                "input_schema": OUTPUT_SCHEMA,
            }],
            "tool_choice": {"type": "tool", "name": "submit_picks"},
        }
        if self.s.temperature is not None:
            body["temperature"] = self.s.temperature
        headers = {"x-api-key": self.s.api_key or "", "anthropic-version": "2023-06-01", "content-type": "application/json"}
        t0 = time.monotonic()
        data = self._post(ANTHROPIC_URL, headers, body, timeout_s)
        ms = int((time.monotonic() - t0) * 1000)
        usage = data.get("usage") or {}
        payload = None
        for block in data.get("content") or []:
            if isinstance(block, dict) and block.get("type") == "tool_use" and isinstance(block.get("input"), dict):
                payload = block["input"]
                break
        return ModelResult(payload, ms, usage.get("input_tokens"), usage.get("output_tokens"))


JSON_OBJECT_HINT = (
    '\n\nReturn a single JSON object of exactly this shape and nothing else: '
    '{"picks": [{"id": "<candidate id>", "reason": "<copy exactly one of this candidate\'s reasonChoices>"}]}'
)


class OpenAIClient(_Base):
    """OpenAI-style chat completions: OpenAI itself, Groq, DeepSeek, or another compatible host (settings.base_url)."""

    def pick(self, system: str, user: str, *, timeout_s: float) -> ModelResult:
        if self.s.json_mode == "json_object":
            # No schema enforcement in this mode, so describe the shape in the prompt. The code-side
            # validation (validate.py) is unchanged and still decides what gets through.
            system = system + JSON_OBJECT_HINT
            response_format = {"type": "json_object"}
        else:
            response_format = {
                "type": "json_schema",
                "json_schema": {"name": "plant_picks", "strict": True, "schema": strict_subset(OUTPUT_SCHEMA)},
            }
        body = {
            "model": self.s.model,
            "max_completion_tokens": self.s.max_tokens,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "response_format": response_format,
        }
        if self.s.temperature is not None:
            body["temperature"] = self.s.temperature
        if self.s.reasoning_effort:
            body["reasoning_effort"] = self.s.reasoning_effort
        if self.s.provider == "deepseek":
            # DeepSeek names the cap max_tokens, and thinks by default: that is slow and ignores temperature
            body["max_tokens"] = body.pop("max_completion_tokens")
            body["thinking"] = {"type": "disabled"}
        headers = {"authorization": f"Bearer {self.s.api_key or ''}", "content-type": "application/json"}
        t0 = time.monotonic()
        data = self._post(self.s.base_url or OPENAI_URL, headers, body, timeout_s)
        ms = int((time.monotonic() - t0) * 1000)
        usage = data.get("usage") or {}
        payload = None
        try:
            content = data["choices"][0]["message"].get("content")
            payload = json.loads(content) if content else None  # a refusal or a cut-off reply has no usable content
        except (KeyError, IndexError, TypeError, ValueError):
            payload = None
        return ModelResult(payload, ms, usage.get("prompt_tokens"), usage.get("completion_tokens"))


class UnconfiguredClient:
    """Used when no key/model is set: every call is a 503, the rest of the API still starts."""

    def __init__(self, why: str):
        self.why = why

    def pick(self, system: str, user: str, *, timeout_s: float) -> ModelResult:
        raise ModelUnavailable(self.why)


def build_client(settings: Settings) -> ModelClient:
    if not settings.api_key:
        return UnconfiguredClient("no model API key configured")
    if not settings.model:
        return UnconfiguredClient("PLANTS_LLM_MODEL is not set")
    if settings.provider == "anthropic":
        return AnthropicClient(settings)
    if settings.provider in {"openai", "groq", "deepseek"}:
        return OpenAIClient(settings)
    return UnconfiguredClient(f"unknown PLANTS_LLM_PROVIDER {settings.provider!r}")
