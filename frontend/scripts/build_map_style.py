"""Builds the two map styles in public/map from OpenFreeMap's:

- grow-melbourne.json: liberty recoloured to the site's palette, pushed vivid (deep greens
  for parks and woodland, saturated water, golden main roads on warm paper), with the 3D
  buildings, light and sky baked in.
- grow-melbourne-grey.json: positron as is, for the Grey-to-Green heat map.

Tiles, sprites and fonts still come from OpenFreeMap. Re-run when OpenFreeMap updates a
style or the palette changes.

Buildings come from Overture Maps instead of OpenStreetMap: Overture merges OSM with the
Microsoft and Google footprints, so every suburb is covered, and keeps OSM heights where
they exist. Overture hosts each release as one PMTiles file that the browser reads by
range requests through the pmtiles protocol (registered in src/library/map.ts). The URL
carries a release date; if it ever stops resolving, point OVERTURE at a newer release from
https://docs.overturemaps.org/examples/overture-tiles/ and re-run.

Run from the frontend folder:
  python scripts/build_map_style.py
"""
import json
import urllib.request
from pathlib import Path

LIBERTY = "https://tiles.openfreemap.org/styles/liberty"
POSITRON = "https://tiles.openfreemap.org/styles/positron"
OVERTURE = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-08-19.0/buildings.pmtiles"
OUT_DIR = Path(__file__).resolve().parents[1] / "public" / "map"

PAPER = "#f8f6f0"
HALO = "#fbf9f4"
INK = "#1f2a22"
INK_SOFT = "#5d6b5e"
WATER = "#6aaee8"
WATER_INK = "#28598f"

FILLS = {
    "background": PAPER,
    "park": "#8fd479",
    "landcover_wood": "rgba(36, 150, 74, 0.85)",
    "landcover_grass": "#8ccf75",
    "landcover_ice": "#e0ecea",
    "landcover_sand": "#f1e6c2",
    "landuse_residential": "rgba(236, 233, 226, 0.55)",
    "landuse_pitch": "#a2db8c",
    "landuse_track": "#a2db8c",
    "landuse_cemetery": "#abd696",
    "landuse_hospital": "#f3e0da",
    "landuse_school": "#ede7cc",
    "water": WATER,
    "aeroway_fill": "#e8e4da",
    "building": "#e4ddd1",
}

LINES = {
    "park_outline": "#6fbf58",
    "aeroway_runway": "#eeeae0",
    "aeroway_taxiway": "#eeeae0",
    "boundary_3": "#c3bcac",
    "boundary_2": "#8d8677",
    "boundary_disputed": "#8d8677",
}

# Road fills and casings by class, applied to the road_, bridge_ and tunnel_ layers alike.
ROAD_FILL = {
    "motorway": "#fbd98c",
    "motorway_link": "#fbd98c",
    "trunk_primary": "#fdebb8",
    "link": "#fdebb8",
    "secondary_tertiary": "#fff8e4",
    "minor": "#ffffff",
    "street": "#ffffff",
    "service_track": "#fdfcf8",
    "path_pedestrian": "#f6f3ea",
}
ROAD_CASING = {
    "motorway": "#e0a640",
    "motorway_link": "#e0a640",
    "trunk_primary": "#e3bf6a",
    "link": "#e3bf6a",
    "secondary_tertiary": "#e0d4ad",
    "minor": "#d9d3c6",
    "street": "#d9d3c6",
    "service_track": "#e4dfd4",
    "path_pedestrian": "#e4dfd4",
}
RAIL = "#bdb6a8"

TEXT = {
    "label_": (INK, HALO),
    "highway-name": (INK_SOFT, HALO),
    "poi_": (INK_SOFT, HALO),
    "airport": (INK_SOFT, HALO),
    "water_name": (WATER_INK, "rgba(247, 244, 237, 0.8)"),
    "waterway_line_label": (WATER_INK, "rgba(247, 244, 237, 0.8)"),
}

# Overture height when known, else floors times a storey, else a single-storey default.
HEIGHT = [
    "case",
    ["has", "height"], ["get", "height"],
    ["has", "num_floors"], ["*", ["get", "num_floors"], 3.5],
    4,
]
MIN_HEIGHT = ["case", ["has", "min_height"], ["get", "min_height"], 0]

BUILDING_3D = {
    "fill-extrusion-color": [
        "interpolate", ["linear"], HEIGHT,
        0, "#eadfc8",
        15, "#d9c9a8",
        50, "#bba787",
        150, "#8f7c60",
    ],
    "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, HEIGHT],
    "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, MIN_HEIGHT],
    "fill-extrusion-opacity": 0.9,
}

LIGHT = {"anchor": "viewport", "color": "#fff0d0", "intensity": 0.55, "position": [1.15, 210, 30]}
SKY = {
    "sky-color": "#8fbdea",
    "horizon-color": "#f2e7d4",
    "fog-color": PAPER,
    "fog-ground-blend": 0.7,
    "horizon-fog-blend": 0.55,
    "sky-horizon-blend": 0.65,
}


def road_class(layer_id: str) -> tuple[str, bool] | None:
    """('motorway', True) for road_motorway_casing; None for layers that are not roads."""
    for prefix in ("road_", "bridge_", "tunnel_"):
        if layer_id.startswith(prefix):
            rest = layer_id[len(prefix):]
            casing = rest.endswith("_casing")
            return rest.removesuffix("_casing"), casing
    return None


# Both styles draw their buildings from Overture.
def use_overture(style: dict) -> None:
    style["sources"]["overture"] = {"type": "vector", "url": f"pmtiles://{OVERTURE}"}
    for layer in style["layers"]:
        if layer["id"] in ("building", "building-3d"):
            layer["source"] = "overture"
            layer["source-layer"] = "building"
            layer["filter"] = ["!=", ["get", "is_underground"], True]


def recolour(layer: dict) -> None:
    layer_id = layer["id"]
    paint = layer.setdefault("paint", {})

    if layer_id in FILLS:
        paint["background-color" if layer["type"] == "background" else "fill-color"] = FILLS[layer_id]
    if layer_id in LINES:
        paint["line-color"] = LINES[layer_id]
    if layer_id == "water":
        paint.pop("fill-outline-color", None)
    if layer_id.startswith("waterway_") and layer["type"] == "line":
        paint["line-color"] = WATER
    if layer_id == "building-3d":
        paint.update(BUILDING_3D)

    road = road_class(layer_id)
    if road and layer["type"] == "line":
        name, casing = road
        if "rail" in name:
            paint["line-color"] = RAIL
        elif name in ROAD_FILL:
            paint["line-color"] = (ROAD_CASING if casing else ROAD_FILL)[name]

    if layer["type"] == "symbol":
        for prefix, (colour, halo) in TEXT.items():
            if layer_id.startswith(prefix):
                paint["text-color"] = colour
                if "text-halo-color" in paint:
                    paint["text-halo-color"] = halo


def fetch(url: str) -> dict:
    with urllib.request.urlopen(url, timeout=20) as response:
        return json.load(response)


def write(name: str, style: dict) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUT_DIR / name
    path.write_text(json.dumps(style, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {path} ({len(style['layers'])} layers)")


def main() -> None:
    colour = fetch(LIBERTY)
    use_overture(colour)
    for layer in colour["layers"]:
        recolour(layer)
    colour["light"] = LIGHT
    colour["sky"] = SKY
    write("grow-melbourne.json", colour)

    grey = fetch(POSITRON)
    use_overture(grey)
    write("grow-melbourne-grey.json", grey)


if __name__ == "__main__":
    main()
