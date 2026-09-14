# melbourne-canopy.geojson

Generated 2026-09-14T06:06:07Z by `build_canopy_heatmap.py`.

## Sources

- **Geometry, mesh block code, land-use category**: Australian Bureau of
  Statistics, ASGS 2016 Mesh Blocks (MB_GEN layer), fetched from
  https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1
  Fields used: `MB_CODE_2016` -> `mb`, `MB_CATEGORY_NAME_2016` -> `cat`.
- **Tree canopy percentage**: Victorian Department of Transport and
  Planning, "Metropolitan Melbourne Urban Heat Islands and Urban
  Vegetation 2018" (resource HEATURBANHEAT2018), downloaded 2026-09-14
  from https://discover.data.vic.gov.au/dataset/metropolitan-melbourne-urban-heat-islands-and-urban-vegetation-2018
  Field `PerAnyTree` ("percentage cover of any type of tree, height > 3m",
  already the sum of the PerTr3_10m / PerTr10_15m / PerTr15mPl height
  bands) -> `canopy`, rounded to 1 decimal place.
- Both licensed CC BY 4.0.
- **Neighbourhood score** (`nbhd_canopy`/`nbhd_grade`): not a separate data
  source -- computed by this script itself, see Method step 4 below.

## Mesh block edition

2016 ASGS mesh blocks (both sources use this edition; codes match exactly,
joined 1:1 on `MB_CODE_2016` / `MB_CODE16`).

## Properties on each feature

- `mb`: 2016 ABS mesh block code (string).
- `canopy`: this mesh block's own tree canopy percentage, 0-100, 1 decimal
  place.
- `cat`: ABS mesh block land-use category (Residential, Commercial,
  Industrial, Primary Production, Education, Hospital/Medical, Parkland,
  Transport, Water, or Other).
- `nbhd_canopy`: area-weighted mean `canopy` over every mesh block within
  200m of this one (this one included), 0-100, 1 decimal place.
  This is what the frontend's address-search "neighbourhood score" should
  read -- not `canopy`, which is only this one parcel's figure.
- `nbhd_grade`: `nbhd_canopy` graded 1-5 (thresholds: <5, <15, <30, <50,
  else), the same fixed thresholds used everywhere else in Grey-to-Green.

## Method

1. Fetched every Victorian MB_GEN mesh block intersecting
   (144.15, -38.6) - (145.65, -37.45) (Greater Melbourne) via
   the ABS ArcGIS REST API, already reprojected to EPSG:4326 by the server.
2. Read `PerAnyTree` per mesh block from the DTP shapefile's attribute
   table (its own geometry was not used).
3. Joined on mesh block code. Mesh blocks with no canopy figure in the DTP
   dataset were dropped, not filled with 0 -- and don't contribute to any
   neighbour's nbhd_canopy either, since there's no reliable figure to
   contribute.
4. Computed `nbhd_canopy`/`nbhd_grade` for every remaining mesh block: the
   area-weighted mean `canopy` of every mesh block (itself included) whose
   boundary is within 200m, then graded the same way `canopy`
   would be if you graded it directly.
5. Simplified each polygon (8.0m tolerance, in EPSG:7855) and
   rounded coordinates to 5 decimal places.

## Counts

- 55305 mesh blocks in the output
- 5847 dropped: no canopy figure in the DTP dataset
- 0 dropped: simplified to an empty geometry
- Output file size: 18.5 MB
