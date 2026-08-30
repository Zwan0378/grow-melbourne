"""
Grow Melbourne — ABS suburb enrichment build.

Produces, per Greater-Melbourne suburb in src/data/suburbs.ts:
  - population        (ABS 2021 Census Usual Resident Population, from SEIFA cube)
  - area_sqkm         (ASGS Ed3 Suburbs & Localities, AREA_ALBERS_SQKM)
  - density_per_km2   (population / area)
  - irsd_score        (SEIFA 2021 IRSD score)
  - irsd_decile       (national decile, 1 = most disadvantaged .. 10 = least)
  - irsd_percentile   (national percentile)

Sources
  SEIFA 2021, Suburbs and Localities (SAL), Table 2 = IRSD:
    https://www.abs.gov.au/statistics/people/people-and-communities/socio-economic-indexes-areas-seifa-australia/2021/Suburbs%20and%20Localities%2C%20Indexes%2C%20SEIFA%202021.xlsx
  SAL areas via ABS ArcGIS REST (ASGS2021/SAL, AREA_ALBERS_SQKM):
    https://geo.abs.gov.au/arcgis/rest/services/ASGS2021/SAL/MapServer/0

Note: SAL-level SEIFA is the population-weighted average of the SA1 scores
within each suburb (standard ABS method). Suburbs with little/no residential
population (Table 6 "Excluded Areas") receive no IRSD score -> null.

Run:  py build_abs_enrichment.py  (needs: requests, openpyxl)
Outputs: abs_suburb_enrichment.csv, absEnrichment.ts, unmatched.txt
"""
import csv, json, re, sys
from pathlib import Path
import requests
import openpyxl

HERE = Path(__file__).parent
SUBURBS_TS = Path(__file__).resolve().parents[3] / "src/data/suburbs.ts"
SEIFA_URL = ("https://www.abs.gov.au/statistics/people/people-and-communities/"
             "socio-economic-indexes-areas-seifa-australia/2021/"
             "Suburbs%20and%20Localities%2C%20Indexes%2C%20SEIFA%202021.xlsx")
SAL_QUERY = "https://geo.abs.gov.au/arcgis/rest/services/ASGS2021/SAL/MapServer/0/query"


def norm(s: str) -> str:
    s = s.lower()
    s = re.sub(r"\(.*?\)", "", s)          # drop " (Vic.)" suffix
    s = s.replace("&", " and ")
    s = re.sub(r"\bmt\b", "mount", s)
    s = re.sub(r"\bst\b", "saint", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def suburb_key(name: str) -> str:               # mirrors suburbKey() in the app
    return re.sub(r"[^a-z0-9]+", "-", name.lower())


def target_suburbs():
    src = SUBURBS_TS.read_text(encoding="utf-8")
    rows = re.findall(r"'([^'|]+\|\d{3,4}\|[a-z-]+\|[^']*)'", src)
    out, seen = [], set()
    for r in rows:
        name, postcode, council = r.split("|")[:3]
        if name in seen:
            continue
        seen.add(name)
        out.append({"name": name, "postcode": postcode, "council": council})
    return out


def load_seifa(path: Path):
    """Return (irsd_by_norm, excluded_urp_by_norm) for Victoria."""
    if not path.exists():
        print("downloading SEIFA cube ...")
        path.write_bytes(requests.get(SEIFA_URL, timeout=180).content)
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    irsd = {}
    for r in wb["Table 2"].iter_rows(min_row=7, values_only=True):
        code, name, urp, score = r[0], r[1], r[2], r[3]
        dec, pct, state = r[6], r[7], r[9]      # national decile/percentile, state
        if name and state == "VIC":
            irsd[norm(name)] = {"urp": urp, "score": score, "decile": dec, "pct": pct}
    excl = {}
    for r in wb["Table 6"].iter_rows(min_row=7, values_only=True):
        if r[1]:
            excl[norm(r[1])] = r[2]             # URP for excluded areas
    return irsd, excl


def load_areas():
    areas, off = {}, 0
    while True:
        p = {"where": "state_name_2021='Victoria'",
             "outFields": "sal_name_2021,area_albers_sqkm",
             "returnGeometry": "false", "f": "json",
             "resultOffset": off, "resultRecordCount": 2000,
             "orderByFields": "sal_name_2021"}
        j = requests.get(SAL_QUERY, params=p, timeout=90).json()
        feats = j.get("features", [])
        for f in feats:
            a = f["attributes"]
            areas[norm(a["sal_name_2021"])] = a["area_albers_sqkm"]
        if not j.get("exceededTransferLimit") and len(feats) < 2000:
            break
        off += len(feats)
        if off > 8000:
            break
    return areas


def main():
    targets = target_suburbs()
    irsd, excl = load_seifa(HERE / "seifa_sal.xlsx")
    areas = load_areas()

    rows = []
    for t in targets:
        n = norm(t["name"])
        s = irsd.get(n)
        area = areas.get(n)
        pop = s["urp"] if s else excl.get(n)
        dens = round(pop / area) if (pop is not None and area) else None
        rows.append({
            "suburbKey": suburb_key(t["name"]), "name": t["name"],
            "postcode": t["postcode"], "council": t["council"],
            "population": pop,
            "area_sqkm": round(area, 4) if area else None,
            "density_per_km2": dens,
            "irsd_score": round(s["score"], 1) if s else None,
            "irsd_decile": s["decile"] if s else None,
            "irsd_percentile": s["pct"] if s else None,
        })

    with open(HERE / "abs_suburb_enrichment.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader(); w.writerows(rows)

    with open(HERE / "absEnrichment.ts", "w", encoding="utf-8") as f:
        f.write("// Generated by build_abs_enrichment.py — ABS 2021 (SEIFA IRSD + Census pop + ASGS area).\n")
        f.write("// 1 = most disadvantaged .. 10 = least. null where ABS has no residential index.\n")
        f.write("export interface AbsEnrichment {\n")
        f.write("  population: number | null\n  areaSqKm: number | null\n")
        f.write("  densityPerKm2: number | null\n  irsdScore: number | null\n")
        f.write("  irsdDecile: number | null\n  irsdPercentile: number | null\n}\n\n")
        f.write("export const ABS_ENRICHMENT: Record<string, AbsEnrichment> = {\n")
        for r in rows:
            def v(x): return "null" if x is None else x
            f.write(f'  {json.dumps(r["suburbKey"])}: {{ '
                    f'population: {v(r["population"])}, areaSqKm: {v(r["area_sqkm"])}, '
                    f'densityPerKm2: {v(r["density_per_km2"])}, irsdScore: {v(r["irsd_score"])}, '
                    f'irsdDecile: {v(r["irsd_decile"])}, irsdPercentile: {v(r["irsd_percentile"])} }},\n')
        f.write("}\n")

    no_seifa = [r["name"] for r in rows if r["irsd_decile"] is None]
    no_area = [r["name"] for r in rows if r["area_sqkm"] is None]
    (HERE / "unmatched.txt").write_text(
        "No SEIFA IRSD (excluded / no residential population):\n  " + ", ".join(no_seifa) +
        "\n\nNo SAL area (new locality):\n  " + (", ".join(no_area) or "(none)") + "\n",
        encoding="utf-8")

    print(f"suburbs: {len(rows)}  density: {sum(r['density_per_km2'] is not None for r in rows)}"
          f"  SEIFA: {sum(r['irsd_decile'] is not None for r in rows)}")
    print("wrote abs_suburb_enrichment.csv, absEnrichment.ts, unmatched.txt")


if __name__ == "__main__":
    sys.exit(main())
