"""Turns a reported point into a street name, so the list reads as a place, not a coordinate."""
import json
import urllib.parse
import urllib.request

NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
# Nominatim refuses requests without an identifying user agent.
USER_AGENT = "GrowMelbourne/1.0 (grow-melbourne.com)"
TIMEOUT_SECONDS = 4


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
