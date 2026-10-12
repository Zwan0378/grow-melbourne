"""Local API checks for pseudonymous support and withdrawal isolation.

The real FastAPI routes run through an in-process TestClient. Only storage and
spot lookup are replaced with memory doubles; no database or network is used.

Run from the repository root:
    python -m pytest test/test_support_identity_security.py -v
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("DATABASE_URL", "postgresql://unused/for-local-security-tests")

from server import main  # noqa: E402


class MemorySupportStore:
    """Store only (spot ID, hashed client ID), like the production support key."""

    def __init__(self) -> None:
        self.supports: set[tuple[str, str]] = set()

    def add_support(self, spot_id: str, client_hash: str) -> tuple[bool, int]:
        key = (spot_id, client_hash)
        added = key not in self.supports
        self.supports.add(key)
        return added, self._count(spot_id)

    def remove_support(self, spot_id: str, client_hash: str) -> tuple[bool, int]:
        key = (spot_id, client_hash)
        removed = key in self.supports
        self.supports.discard(key)
        return removed, self._count(spot_id)

    def _count(self, spot_id: str) -> int:
        return sum(stored_spot == spot_id for stored_spot, _ in self.supports)


@pytest.fixture
def support_api(monkeypatch):
    store = MemorySupportStore()
    monkeypatch.setattr(main, "STORE", store)
    monkeypatch.setattr(main, "seed_supports", lambda spot_id: 0)
    with TestClient(main.app) as client:
        yield client, store


def test_support_and_withdrawal_are_isolated_by_client_and_spot(support_api):
    client, store = support_api
    first_spot = "/api/spots/cell_1_1/support"
    second_spot = "/api/spots/cell_2_2/support"
    alice = {"X-Client-Id": "local-test-alice"}
    bob = {"X-Client-Id": "local-test-bob"}
    outsider = {"X-Client-Id": "local-test-outsider"}

    assert client.post(first_spot, headers=alice).json() == {"supports": 1, "alreadyCounted": False}
    assert client.post(first_spot, headers=bob).json() == {"supports": 2, "alreadyCounted": False}
    assert client.post(first_spot, headers=alice).json() == {"supports": 2, "alreadyCounted": True}
    assert client.delete(first_spot, headers=outsider).json() == {"supports": 2}
    assert client.post(second_spot, headers=alice).json() == {"supports": 1, "alreadyCounted": False}
    assert client.delete(first_spot, headers=alice).json() == {"supports": 1}

    assert store.supports == {
        ("cell_1_1", main.client_hash("local-test-bob")),
        ("cell_2_2", main.client_hash("local-test-alice")),
    }
    assert all("local-test-" not in stored_hash for _, stored_hash in store.supports)


@pytest.mark.parametrize("headers", [{}, {"X-Client-Id": ""}, {"X-Client-Id": "A" * 65}])
def test_missing_or_out_of_range_client_id_is_rejected_before_storage(support_api, headers):
    client, store = support_api

    response = client.post("/api/spots/cell_1_1/support", headers=headers)

    assert response.status_code == 422
    assert store.supports == set()
