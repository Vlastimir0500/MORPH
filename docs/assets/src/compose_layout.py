"""Colour-composites the per-layer GDS masks (render_gds_masks.py) into the
layout figures.  Geometry is untouched: each pixel is the KLayout raster of the
signed-off GDS (sha256 a8591564...81dd, CI run 44727701671); only the colour
mapping is ours.

    python3 docs/assets/src/compose_layout.py [--masks build/assets/gds]
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
from brand import (ASSETS, CYAN, OBSIDIAN, SILVER, STEEL, VIOLET, WHITE, font, hex_rgb)  # noqa: E402

# draw order bottom -> top: (layer, colour, alpha)
STACK = [
    ("nwell", "#3b2a63", 0.35),
    ("activ", "#2c3a4a", 0.85),
    ("gatpoly", "#7c5cd6", 0.55),
    ("cont", "#9aa6b6", 0.55),
    ("metal1", "#8c97a8", 0.42),
    ("via1", "#e6edf5", 0.75),
    ("metal2", "#22d3ee", 0.50),
    ("via2", "#e6edf5", 0.75),
    ("metal3", "#3d8bfd", 0.55),
    ("via3", "#f1f5fa", 0.85),
    ("metal4", "#a78bfa", 0.62),
]
# overview stack: suppress the decap/fill texture so routing reads at die scale
OVERVIEW = [
    ("nwell", "#2a2147", 0.20),
    ("activ", "#1f2a37", 0.55),
    ("gatpoly", "#5b46a8", 0.16),
    ("metal1", "#6f7a8c", 0.12),
    ("metal2", "#22d3ee", 0.85),
    ("metal3", "#3d8bfd", 0.80),
    ("via3", "#f1f5fa", 0.50),
    ("metal4", "#a78bfa", 0.60),
]
LEGEND = [("Activ", "#2c3a4a"), ("GatPoly", "#7c5cd6"), ("Metal1", "#8c97a8"), ("Metal2", "#22d3ee"),
          ("Metal3", "#3d8bfd"), ("Metal4", "#a78bfa"), ("Via", "#e6edf5")]
GDS_SHA = "a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd"


def composite(masks, view, layers=STACK, gain=1.0):
    base = Image.open(masks / f"{view}_activ.png")
    w, h = base.size
    out = np.zeros((h, w, 3), np.float32)
    out[:] = np.array(hex_rgb(OBSIDIAN), np.float32)
    for name, colour, alpha in layers:
        m = np.asarray(Image.open(masks / f"{view}_{name}.png").convert("L"), np.float32) / 255.0
        a = np.clip(m * alpha * gain, 0, 1)[..., None]
        out = out * (1 - a) + np.array(hex_rgb(colour), np.float32) * a
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def die_figure(masks, meta):
    img = composite(masks, "die", OVERVIEW)
    W = 2400
    img = img.resize((W, round(img.height * W / img.width)), Image.LANCZOS)
    pad_t, pad_b, pad_x = 120, 150, 60
    canvas = Image.new("RGB", (W + 2 * pad_x, img.height + pad_t + pad_b), hex_rgb(OBSIDIAN))
    canvas.paste(img, (pad_x, pad_t))
    d = ImageDraw.Draw(canvas)
    d.rectangle([pad_x - 1, pad_t - 1, pad_x + W, pad_t + img.height], outline=hex_rgb(CYAN), width=2)
    d.text((pad_x, 34), "SIGNED-OFF LAYOUT  ·  tt_um_rattandeep_morph_v2", font=font("sans_bold", 34), fill=hex_rgb(WHITE))
    d.text((pad_x, 80), "IHP SG13CMOS5L  ·  Tiny Tapeout 8×4 tiles  ·  1724.16 × 710.64 µm  ·  rendered from the GDS of CI run 44727701671",
           font=font("sans", 24), fill=hex_rgb(STEEL))
    # scale bar: 200 um
    px_per_um = W / meta["die_um"][0]
    y = pad_t + img.height + 46
    x0 = pad_x
    d.rectangle([x0, y, x0 + 200 * px_per_um, y + 8], fill=hex_rgb(SILVER))
    d.text((x0, y + 18), "200 µm", font=font("sans", 22), fill=hex_rgb(SILVER))
    lx = x0 + 330
    for name, col in LEGEND:
        d.rectangle([lx, y - 2, lx + 22, y + 20], fill=hex_rgb(col))
        d.text((lx + 32, y - 4), name, font=font("sans", 23), fill=hex_rgb(SILVER))
        lx += 175
    d.text((pad_x, y + 58), f"GDS sha256 {GDS_SHA[:16]}…  ·  actual mask geometry, false colour  ·  not a photograph of fabricated silicon",
           font=font("mono", 21), fill=hex_rgb(STEEL))
    return canvas


def zoom_figure(masks, meta):
    logic = composite(masks, "logic", OVERVIEW)
    detail = composite(masks, "detail")
    H = 1100
    logic = logic.resize((round(logic.width * H / logic.height), H), Image.LANCZOS)
    detail = detail.resize((round(detail.width * H / detail.height), H), Image.LANCZOS)
    gap, pad_x, pad_t, pad_b = 40, 50, 110, 110
    W = logic.width + detail.width + gap + 2 * pad_x
    canvas = Image.new("RGB", (W, H + pad_t + pad_b), hex_rgb(OBSIDIAN))
    canvas.paste(logic, (pad_x, pad_t))
    dx = pad_x + logic.width + gap
    canvas.paste(detail, (dx, pad_t))
    d = ImageDraw.Draw(canvas)
    lb = meta["views"]["logic"]["box_um"]
    db = meta["views"]["detail"]["box_um"]
    sx = logic.width / (lb[2] - lb[0])
    sy = H / (lb[3] - lb[1])
    rx0 = pad_x + (db[0] - lb[0]) * sx
    ry0 = pad_t + (lb[3] - db[3]) * sy
    rx1 = pad_x + (db[2] - lb[0]) * sx
    ry1 = pad_t + (lb[3] - db[1]) * sy
    d.rectangle([rx0, ry0, rx1, ry1], outline=hex_rgb(CYAN), width=4)
    d.line([rx1, ry0, dx, pad_t], fill=hex_rgb(CYAN), width=2)
    d.line([rx1, ry1, dx, pad_t + H], fill=hex_rgb(CYAN), width=2)
    d.rectangle([dx - 1, pad_t - 1, dx + detail.width, pad_t + H], outline=hex_rgb(CYAN), width=2)
    d.text((pad_x, 30), "PLACED-AND-ROUTED LOGIC  ·  560 × 531 µm", font=font("sans_bold", 30), fill=hex_rgb(WHITE))
    d.text((dx, 30), "DETAIL  ·  60 × 30 µm near the sequencer", font=font("sans_bold", 30), fill=hex_rgb(WHITE))
    d.text((pad_x, 70), "Metal2 (cyan) and Metal3 (blue) signal routing over standard-cell rows; Metal4 (violet) power straps",
           font=font("sans", 22), fill=hex_rgb(STEEL))
    d.text((pad_x, H + pad_t + 36), "Rendered from the signed-off GDS (CI run 44727701671). Actual geometry, false colour; not a micrograph.",
           font=font("sans", 22), fill=hex_rgb(STEEL))
    return canvas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--masks", default=str(ASSETS.parents[1] / "build/assets/gds"))
    masks = Path(ap.parse_args().masks)
    meta = json.loads((masks / "masks.json").read_text())
    die = die_figure(masks, meta)
    die.save(ASSETS / "morph-die-layout.webp", quality=90, method=6)
    zoom = zoom_figure(masks, meta)
    zoom = zoom.resize((2400, round(zoom.height * 2400 / zoom.width)), Image.LANCZOS)
    zoom.save(ASSETS / "morph-layout-zoom.webp", quality=90, method=6)
    for n in ("morph-die-layout.webp", "morph-layout-zoom.webp"):
        print(n, (ASSETS / n).stat().st_size // 1024, "KiB")


if __name__ == "__main__":
    main()
