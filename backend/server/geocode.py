"""Shared by both engines: talks to OpenStreetMap Nominatim.

Epic 2, engine1: street_name() turns a reported point into a street name.
Epic 4, engine2: forward_geocode() turns an address into coordinates.

Both must respect Nominatim's usage policy: max 1 request/second, results cached
(https://operations.osmfoundation.org/policies/nominatim/). Neither function is
safe to call in a loop over many addresses; that needs a paid provider or a
self-hosted Nominatim instead.
"""
import json
import threading
import time
import urllib.parse
import urllib.request
from functools import lru_cache

NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search"
# Nominatim refuses requests without an identifying user agent.
USER_AGENT = "GrowMelbourne/1.0 (grow-melbourne.com)"
TIMEOUT_SECONDS = 4

# Same service area ReportDraft validates against in server/main.py (Epic 4 search only)
# (lat -38.6..-37.45, lng 144.15..145.65). Used to bias/restrict search
# results to Melbourne so "Clayton" doesn't resolve to one in another state.
VIEWBOX = "144.15,-37.45,145.65,-38.6"  # left,top,right,bottom

_geocode_lock = threading.Lock()
_last_geocode_at = 0.0
MIN_INTERVAL_SECONDS = 1.1  # a little over Nominatim's 1 req/s ceiling


# ---- Epic 2, engine1: point -> street name ----


def street_name(lat: float, lng: float) -> str | None:
    """Nearest road name from OpenStreetMap, or None when nothing usable comes back."""
    query = urllib.parse.urlencode({"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 17})
    request = urllib.request.Request(f"{NOMINATIM}?{query}", headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            address = json.load(response).get("address", {})
    except (OSError, ValueError):
        return None
    return address.get("road") or address.get("pedestrian") or None


# ---- Epic 4, engine2: address -> point ----


class GeocodeServiceError(Exception):
    """Nominatim itself was unreachable or errored -- distinct from "no address matched"."""


def _throttle():
    global _last_geocode_at
    with _geocode_lock:
        wait = MIN_INTERVAL_SECONDS - (time.monotonic() - _last_geocode_at)
        if wait > 0:
            time.sleep(wait)
        _last_geocode_at = time.monotonic()


@lru_cache(maxsize=512)
def forward_geocode(address: str) -> tuple[float, float, str] | None:
    """Address -> (lat, lng, displayName), or None if nothing matched.

    Raises GeocodeServiceError when Nominatim couldn't be reached at all, so
    the caller can tell "the service is down" apart from "no such address"
    instead of showing the same silent failure for both.

    Successful lookups are cached in memory for the life of the process
    (Nominatim's policy requires caching) and calls are throttled to
    <=1/second process-wide. A raised error is not cached, so a transient
    failure doesn't get stuck.
    """
    params = urllib.parse.urlencode({
        "format": "jsonv2",
        "q": address,
        "limit": 1,
        "countrycodes": "au",
        "viewbox": VIEWBOX,
        "bounded": 1,
    })
    request = urllib.request.Request(
        f"{NOMINATIM_SEARCH}?{params}", headers={"User-Agent": USER_AGENT}
    )
    _throttle()
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            results = json.load(response)
    except (OSError, ValueError) as e:
        raise GeocodeServiceError(str(e)) from e

    if not results:
        return None
    top = results[0]
    return float(top["lat"]), float(top["lon"]), top.get("display_name", address)
