"""Security checks for the IP used by POST /api/plants rate limiting.

These tests construct Starlette requests in memory. They do not call Vercel, a
database, the plant model, or any network endpoint.

Run from the repository root:
    python -m pytest test/test_plant_client_ip_security.py -v
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from starlette.requests import Request


BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

from plants.router import client_ip  # noqa: E402


def make_request(*, peer: str, headers: dict[str, str] | None = None) -> Request:
    """Provide only the ASGI fields read by Request.headers and Request.client."""
    encoded_headers = [
        (name.lower().encode("ascii"), value.encode("ascii"))
        for name, value in (headers or {}).items()
    ]
    return Request({"type": "http", "headers": encoded_headers, "client": (peer, 443)})


def test_vercel_header_takes_priority_over_client_supplied_forwarded_for():
    request = make_request(
        peer="192.0.2.10",
        headers={
            "X-Vercel-Forwarded-For": "198.51.100.20",
            "X-Forwarded-For": "203.0.113.66",
        },
    )

    assert client_ip(request) == "198.51.100.20"


def test_first_address_is_used_when_vercel_header_contains_a_chain():
    request = make_request(
        peer="192.0.2.10",
        headers={"X-Vercel-Forwarded-For": "198.51.100.20, 192.0.2.10"},
    )

    assert client_ip(request) == "198.51.100.20"


def test_socket_peer_is_used_without_forwarding_headers():
    assert client_ip(make_request(peer="192.0.2.10")) == "192.0.2.10"


@pytest.mark.xfail(
    reason="Current client_ip() trusts X-Forwarded-For when Vercel's trusted header is absent",
    strict=True,
)
def test_untrusted_forwarded_for_cannot_override_socket_peer():
    """Known gap: a caller-controlled fallback can change the rate-limit identity.

    Keep this as an expected failure until the fallback is hardened. Once fixed,
    pytest reports XPASS (a failure with strict=True); remove the marker then.
    """
    request = make_request(
        peer="192.0.2.10",
        headers={"X-Forwarded-For": "203.0.113.66"},
    )

    assert client_ip(request) == "192.0.2.10"
