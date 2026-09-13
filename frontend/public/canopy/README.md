# melbourne-canopy.geojson

Generated 2026-09-13T08:53:15Z by `build_canopy_heatmap.py`.

## Sources

- **Geometry, mesh block code, land-use category**: Australian Bureau of
  Statistics, ASGS 2016 Mesh Blocks (MB_GEN layer), fetched from
  https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1
  Fields used: `MB_CODE_2016` -> `mb`, `MB_CATEGORY_NAME_2016` -> `cat`.
- **Tree canopy percentage**: Victorian Department of Transport and
  Planning, "Metropolitan Melbourne Urban Heat Islands and Urban
  Vegetation 2018" (resource HEATURBANHEAT2018), downloaded 2026-09-13
  from https://discover.data.vic.gov.au/dataset/metropolitan-melbourne-urban-heat-islands-and-urban-vegetation-2018
  Field `PerAnyTree` ("percentage cover of any type of tree, height > 3m",
  already the sum of the PerTr3_10m / PerTr10_15m / PerTr15mPl height
  bands) -> `canopy`, rounded to 1 decimal place.
- Both licensed CC BY 4.0.

## Mesh block edition

2016 ASGS mesh blocks (both sources use this edition; codes match exactly,
joined 1:1 on `MB_CODE_2016` / `MB_CODE16`).

## Method

1. Fetched every Victorian MB_GEN mesh block intersecting
   (144.15, -38.6) - (145.65, -37.45) (Greater Melbourne) via
   the ABS ArcGIS REST API, already reprojected to EPSG:4326 by the server.
2. Read `PerAnyTree` per mesh block from the DTP shapefile's attribute
   table (its own geometry was not used).
3. Joined on mesh block code. Mesh blocks with no canopy figure in the DTP
   dataset were dropped, not filled with 0.
4. Simplified each polygon (8.0m tolerance, in EPSG:7855) and
   rounded coordinates to 5 decimal places.

## Counts

- 55305 mesh blocks in the output
- 5847 dropped: no canopy figure in the DTP dataset
- 0 dropped: simplified to an empty geometry
- Output file size: 16.7 MB
