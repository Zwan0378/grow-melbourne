"""Builds frontend/public/canopy/canopyHeat.png: the mesh block canopy layer
rendered as one smooth heat map image, for Epic 4's Grey-to-Green mode.

MapLibre's heatmap layer colours by point density, not by a value, and a fill
layer shows every mesh block as a hard-edged patch. So the smooth surface is
made here instead: each block is painted with its canopy percentage into a
Web Mercator grid, the grid is blurred, and the values are coloured on the same
red-yellow-green ramp the page uses for grades. The frontend places the image
by its four corners (MELBOURNE_BOUNDS), so the grid must be Web Mercator or the
image drifts by ~200 m in the middle. Cells with no mesh block stay transparent.

Reads canopyBlocks.geojson (built by buildCanopyBlocks.py) from the same
folder it writes to. Re-run after that file changes.

Run:
  pip install numpy pillow scipy
  python buildCanopyHeat.py --out-dir /path/to/Grow-Melbourne/frontend/public/canopy
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

WEST, SOUTH, EAST, NORTH = 144.15, -38.6, 145.65, -37.45
CELL_M = 40
BLUR_CELLS = 2.0
ALPHA = 150

STOPS = [(0, (200, 24, 12)), (15, (230, 180, 0)), (35, (23, 143, 63))]

def mercator_y(lat: float) -> float:
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

def grid_size() -> tuple[int, int]:
    width_m = (EAST - WEST) * 111320 * math.cos(math.radians((NORTH + SOUTH) / 2))
    height_m = (NORTH - SOUTH) * 111320
    return round(width_m / CELL_M), round(height_m / CELL_M)

def paint_blocks(features: list[dict], width: int, height: int) -> np.ndarray:
    """Canopy percent per cell, NaN where no block covers the cell."""
    y_north, y_south = mercator_y(NORTH), mercator_y(SOUTH)
    sx = width / (EAST - WEST)
    sy = height / (y_north - y_south)

    canvas = Image.new("I", (width, height), 0)
    draw = ImageDraw.Draw(canvas)
    for feature in features:
        value = int(round(feature["properties"]["canopy"] * 10)) + 1
        outer, *holes = [
            [((lng - WEST) * sx, (y_north - mercator_y(lat)) * sy) for lng, lat in ring]
            for ring in feature["geometry"]["coordinates"]
        ]
        if not holes:
            draw.polygon(outer, fill=value)
            continue
        # a block with holes is painted through a mask, so the blocks inside the holes keep their own value
        mask = Image.new("1", (width, height), 0)
        mask_draw = ImageDraw.Draw(mask)
        mask_draw.polygon(outer, fill=1)
        for hole in holes:
            mask_draw.polygon(hole, fill=0)
        canvas.paste(value, mask=mask)

    raw = np.asarray(canvas, dtype=np.float32)
    values = (raw - 1) / 10
    values[raw == 0] = np.nan
    return values

def smooth(values: np.ndarray) -> np.ndarray:
    """Gaussian blur that ignores empty cells instead of pulling them towards zero."""
    covered = ~np.isnan(values)
    filled = np.where(covered, values, 0).astype(np.float32)
    blurred = gaussian_filter(filled, BLUR_CELLS)
    weight = gaussian_filter(covered.astype(np.float32), BLUR_CELLS)
    with np.errstate(invalid="ignore", divide="ignore"):
        result = blurred / weight
    result[weight < 0.3] = np.nan
    return result

def colour(values: np.ndarray) -> np.ndarray:
    positions = [stop for stop, _ in STOPS]
    rgba = np.zeros(values.shape + (4,), dtype=np.uint8)
    clipped = np.nan_to_num(values, nan=0.0)
    for channel in range(3):
        levels = [rgb[channel] for _, rgb in STOPS]
        rgba[..., channel] = np.interp(clipped, positions, levels).astype(np.uint8)
    rgba[..., 3] = np.where(np.isnan(values), 0, ALPHA)
    return rgba

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out-dir", required=True, help="frontend/public/canopy")
    args = parser.parse_args()
    out_dir = Path(args.out_dir)

    features = json.loads((out_dir / "canopyBlocks.geojson").read_text(encoding="utf-8"))["features"]
    width, height = grid_size()
    print(f"{len(features)} blocks -> {width} x {height} cells of {CELL_M} m")

    image = Image.fromarray(colour(smooth(paint_blocks(features, width, height))), "RGBA")
    out_path = out_dir / "canopyHeat.png"
    image.save(out_path, optimize=True)
    print(f"wrote {out_path} ({out_path.stat().st_size / 1e6:.1f} MB)")

if __name__ == "__main__":
    main()
