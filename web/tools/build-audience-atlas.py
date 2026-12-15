"""Build the public-domain Natural Earth reference, offline at runtime.

Pass the directory with ne_110m_admin_0_countries.geojson and
ne_10m_populated_places.geojson from github.com/nvkelso/natural-earth-vector/geojson.
"""
import json
from pathlib import Path
import sys

def features(name):
    return json.loads((Path(sys.argv[1]) / ("ne_" + name + ".geojson")).read_text())["features"]

def position(x, y):
    return [round(2*(180+x), 1), round(2*(90-y), 1)]

def names(p):
    return list(dict.fromkeys(v for v in (p.get("NAME_RU"), p["NAME"]) if v))

regions = []
for f in features("110m_admin_0_countries"):
    p, g = f["properties"], f["geometry"]
    polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
    path = ""
    for polygon in polys:
        for ring in polygon:
            coords = (position(x,y) for x,y in ring)
            path += "M" + " ".join(f"{x:g},{y:g}" for x,y in coords) + "Z"
    regions.append([p["ADM0_A3"], names(p), *position(p["LABEL_X"], p["LABEL_Y"]), path])

towns = []
for f in features("10m_populated_places"):
    p = f["properties"]
    towns.append([p["ADM0_A3"], names(p), *position(p["LONGITUDE"],p["LATITUDE"])])
dst = Path(__file__).resolve().parents[1] / "static" / "audience-atlas.json"
dst.write_text(json.dumps(dict(regions=regions,towns=towns), separators=(',',':'),ensure_ascii=False)+'\n')
