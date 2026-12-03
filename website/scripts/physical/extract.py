"""Convert the pinned M6 submission into layer previews and integer-grid vectors.

Usage: python extract.py tt_submission.zip sg13cmos5l.lyp OUTPUT_DIRECTORY
Requires gdstk==1.0.2, Pillow==13.0.0, numpy==2.4.6.
"""
import argparse
import collections
import gzip
import hashlib
import json
import math
from pathlib import Path
import tempfile
import xml.etree.ElementTree as ET
import zipfile

import gdstk
import numpy as np
from PIL import Image, ImageDraw

COMMIT = "f61366b14cb5677476c5b029c5d621502015c400"
ARCHIVE = "1e2e67642460c50a6688197d00a3a26ddf518d4adf5e6c69e4e6ef8e967f0a70"
GDS = "80b9ca6f67562a7149d9a62934955d684361ec486a490467eb855e8086d6f1b6"
PDK = "89d42ee6d2fd9b50b86a1aada6fee6673c3e6008"
TOP = "tt_um_rattandeep_morph_v2"
LAYERS = [
    ("Metal1.drawing", "#89749B"), ("Via1.drawing", "#F3D9CE"),
    ("Metal2.drawing", "#7C99AC"), ("Via2.drawing", "#E6D6B0"),
    ("Metal3.drawing", "#C5A572"), ("Via3.drawing", "#EFE9CD"),
    ("Metal4.drawing", "#EAC986"), ("prBoundary.boundary", "#ECE7DD")
]

def digest(data):
    return hashlib.sha256(data).hexdigest()

def int_points(poly):
    return np.rint(poly.points * 1000).astype(int)

def encode_poly(poly, layer):
    points = int_points(poly)
    if len(points) == 4 and len(set(points[:, 0])) == 2 and len(set(points[:, 1])) == 2:
        return [layer, *points.min(axis=0).tolist(), *points.max(axis=0).tolist()]
    return [layer, *points.flatten().tolist()]

def write(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

def extract(archive, mapping, output):
    assert digest(archive.read_bytes()) == ARCHIVE, "CI submission archive digest differs"
    output.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive) as bundle:
        commit = json.loads(bundle.read("tt_submission/commit_id.json"))
        pdk = json.loads(bundle.read("tt_submission/pdk.json"))
        assert commit["commit"] == COMMIT and pdk["PDK_VERSION"] == PDK
        gds = bundle.read(f"tt_submission/{TOP}.gds")
        assert digest(gds) == GDS
    with tempfile.TemporaryDirectory() as scratch:
        path = Path(scratch) / "source.gds"
        path.write_bytes(gds)
        library = gdstk.read_gds(path)
    assert abs(library.unit - 1e-6) < 1e-15 and abs(library.precision - 1e-9) < 1e-18
    (output / "morph-m6.gds.gz").write_bytes(gzip.compress(gds, mtime=0))
    (top,) = library.top_level()
    assert top.name == TOP
    pdk_map = {p.findtext("name"): p.findtext("source") for p in ET.parse(mapping).iter("properties")}
    layers = []
    indices = {}
    for name, color in LAYERS:
        layer, datatype = map(int, pdk_map[name].split("/"))
        indices[layer, datatype] = len(layers)
        layers.append({"name": name.split(".")[0], "layer": layer, "datatype": datatype, "color": color})
    boundary = next(p for p in top.polygons if indices.get((p.layer,p.datatype)) == 7)
    (x0,y0),(width,height) = boundary.bounding_box()
    assert (x0,y0) == (0,0)
    pixels = 2304
    scale = pixels / width
    size = (pixels, round(height*scale))
    masks = [Image.new("L",size) for _ in layers]
    # Use full hierarchy for raster overview. The vector representation below
    # retains reference transforms and cell definitions for precise zooming.
    for i, item in enumerate(layers[:-1]):
        draw = ImageDraw.Draw(masks[i])
        polys = top.get_polygons(layer=item["layer"], datatype=item["datatype"])
        item["polygonCount"] = len(polys)
        for poly in polys:
            points = poly.points.copy()
            points[:,1] = height - points[:,1]
            points *= scale
            draw.polygon(points.flatten().tolist(), fill=255)
        del polys
    ImageDraw.Draw(masks[-1]).rectangle((0,0,size[0]-1,size[1]-1),outline=255)
    layers[-1]["polygonCount"] = 1
    combined = Image.new("RGB",size,"#121119")
    for i,item in enumerate(layers):
        colored=Image.new("RGBA",size,item["color"])
        colored.putalpha(masks[i])
        colored.save(output / f"layer-{i}.webp",lossless=True,method=4)
        combined.paste(colored,mask=masks[i])
    combined.save(output / "routing.webp",quality=92,method=5)
    cells = [c for c in library.cells if c is not top]
    ids = {cell.name:i for i,cell in enumerate(cells)}
    definitions = []
    for cell in cells:
        assert not cell.references
        polygons, cell_boundary = [], None
        for p in cell.get_polygons(depth=0):
            i = indices.get((p.layer,p.datatype))
            if i is None:
                continue
            poly = encode_poly(p,i)
            if i == 7:
                cell_boundary = poly[1:]
            else:
                polygons.append(poly)
        box = [round(n*1000) for pair in cell.bounding_box() for n in pair]
        definitions.append({"name":cell.name, "box":box, "boundary":cell_boundary, "polygons":polygons})
    polygons = [encode_poly(p, indices[(p.layer,p.datatype)]) for p in top.get_polygons(depth=0)
                if (p.layer,p.datatype) in indices and indices[(p.layer,p.datatype)] != 7]
    refs = []
    density = [[0]*48 for _ in range(20)]
    names = collections.Counter()
    for r in top.references:
        assert r.repetition.size == 0 and r.magnification == 1 and abs(math.sin(r.rotation)) < 1e-8
        sx = 1 if math.cos(r.rotation)>0 else -1
        sy = -sx if r.x_reflection else sx
        ix = ids[r.cell.name]
        ox,oy = (round(n*1000) for n in r.origin)
        refs.append([ix,ox,oy,sx,sy])
        names[r.cell.name] += 1
        if r.cell.name.startswith("sg13") and not any(s in r.cell.name for s in ("_fill_","_decap_")):
            x1,y1,x2,y2=definitions[ix]["boundary"]
            cx=(ox+sx*(x1+x2)/2)/1000
            cy=(oy+sy*(y1+y2)/2)/1000
            density[min(19,int(cy/height*20))][min(47,int(cx/width*48))] += 1
    data={"cells":definitions, "polygons":polygons, "references":refs}
    vector = gzip.compress(json.dumps(data,separators=(",",":")).encode(),mtime=0)
    (output/"vectors.json.gz").write_bytes(vector)
    write(output/"manifest.json",{"schema":1,"commit":COMMIT,"archiveSha256":ARCHIVE,
        "gdsSha256":GDS,"artifact":14493101485,"run":44436083832,"pdk":pdk,
        "top":TOP,"width":width,"height":height,"dbuMicrons":0.001,"cellDefinitions":len(library.cells),
        "instances":len(refs),"rootPolygons":len(polygons),"cellCounts":dict(names),
        "layers":layers,"density":density,"vectorSha256":digest(vector)})
    print(TOP,len(polygons),"top-level drawing polygons;",len(refs),"placements;",len(vector),"compressed vector bytes")

if __name__ == "__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    for arg in ("archive","mapping","output"):
        ap.add_argument(arg,type=Path)
    a=ap.parse_args()
    extract(a.archive,a.mapping,a.output)

