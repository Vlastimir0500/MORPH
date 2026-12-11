"""Pack the GDS layer masks of the signed-off layout into RGB textures.

Input: the binary masks rendered by docs/assets/src/render_gds_masks.py
(KLayout, one mask per GDS layer) from the GDS of signoff run 44727701671,
sha256 a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd.
Each output texture carries three layers, one per colour channel, so the
browser recolours real geometry without any other processing.

    python3 scripts/export/build_layers.py MASK_DIR

Writes public/layers/<view>-<n>.webp (lossless) and src/data/layers.json.
"""

import hashlib
import json
import sys
from pathlib import Path

from PIL import Image

SITE = Path(__file__).resolve().parents[2]
GDS_SHA = "a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd"
PACKS = [("nwell", "activ", "gatpoly"), ("cont", "metal1", "via1"),
         ("metal2", "via2", "metal3"), ("via3", "metal4", None)]
VIEWS = {  # box in um (left, bottom, right, top) as rendered; output width px
    "die": ((0.0, 0.0, 1724.16, 710.64), 3200),
    "logic": ((0.0, 180.0, 560.0, 710.64), 2240),
    "detail": ((100.0, 590.0, 160.0, 620.0), 2400),
}


def main(mask_dir):
    mask_dir = Path(mask_dir)
    out = SITE / "public" / "layers"
    out.mkdir(parents=True, exist_ok=True)
    meta = {"gdsSha256": GDS_SHA, "packs": [list(p) for p in PACKS], "views": {}}
    for view, (box, width) in VIEWS.items():
        files = []
        for i, pack in enumerate(PACKS):
            chans = []
            for name in pack:
                if name is None:
                    chans.append(Image.new("L", chans[0].size, 0))
                    continue
                m = Image.open(mask_dir / f"{view}_{name}.png").convert("L")
                chans.append(m.point(lambda v: 255 if v > 0 else 0))
            img = Image.merge("RGB", chans)
            path = out / f"{view}-{i}.webp"
            img.save(path, "WEBP", lossless=True, quality=100, method=6)
            files.append({"file": f"layers/{path.name}", "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                          "bytes": path.stat().st_size})
            print(path.name, img.size, path.stat().st_size // 1024, "KiB")
        meta["views"][view] = {"boxUm": list(box), "px": list(img.size), "files": files}
    (SITE / "src" / "data" / "layers.json").write_text(json.dumps(meta, indent=1) + "\n", encoding="utf-8")
    fallback(mask_dir)


COLOURS = {"activ": "#1b6a78", "gatpoly": "#7f47d9", "metal1": "#1f9fc0", "metal2": "#2fd9f5", "metal3": "#8d63ff", "metal4": "#c4ccd8"}


def fallback(mask_dir):
    """Plain composite of the whole die for browsers without WebGL2: masks only, no text."""
    size = Image.open(mask_dir / "die_metal1.png").size
    img = Image.new("RGB", size, (5, 7, 11))
    for name, colour in COLOURS.items():
        m = Image.open(mask_dir / f"die_{name}.png").convert("L").point(lambda v: 150 if v > 0 else 0)
        img.paste(Image.new("RGB", size, colour), (0, 0), m)
    out = SITE / "public" / "fallback" / "die-composite.webp"
    img = img.resize((1800, round(1800 * size[1] / size[0])), Image.LANCZOS)
    img.save(out, "WEBP", quality=80, method=6)
    print(out.name, out.stat().st_size // 1024, "KiB")


if __name__ == "__main__":
    main(sys.argv[1])
