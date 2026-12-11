"""Isometric renders of the signed-off MORPH die: the README hero and the
exploded layer view.

Each sheet is a real layer of the signed-off design, projected with an affine
isometric transform:
  * Metal1-4 and the device layers are KLayout rasters of the GDS
    (render_gds_masks.py);
  * the device sheet is coloured by function from the final DEF
    (render_physical.py);
  * callouts point at the placement centroid of each function class
    (docs/assets/data/physical.json).
Vertical spacing between sheets is exaggerated for legibility; colours are
false colours.  This is a visualization of layout data, not a photograph.

    python3 docs/assets/src/render_3d.py
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from brand import (ASSETS, CYAN, GRAPHITE, OBSIDIAN, RULE, SILVER, STEEL, VIOLET, WHITE,  # noqa: E402
                   font, hex_rgb)

BUILD = ASSETS.parents[1] / "build" / "assets"
MASKS = BUILD / "gds"
DATA = json.loads((ASSETS / "data" / "physical.json").read_text())
L, D = DATA["die_um"]            # 1724.16 x 710.64 um


class Iso:
    """Die (x east, y north, z up) in micrometres/pixels -> screen pixels."""

    def __init__(self, k, origin, angle=27.0, region=None):
        a = math.radians(angle)
        self.region = region or (0.0, 0.0, L, D)
        self.L = self.region[2] - self.region[0]
        self.D = self.region[3] - self.region[1]
        self.e = np.array([math.cos(a), math.sin(a)]) * k          # +x (east) goes right-down
        self.n = np.array([math.cos(a), -math.sin(a)]) * k * 0.92  # +y (north) goes right-up
        self.o = np.array(origin, float)

    def p(self, x, y, z=0.0):
        """x, y in region-local micrometres."""
        v = self.o + x * self.e + y * self.n
        return float(v[0]), float(v[1] - z)

    def warp(self, tex, z, size):
        """Affine-warp a die-sized texture (row 0 = north edge) onto plane z,
        cropped to the region."""
        w, h = tex.size
        x0, y0, x1, y1 = self.region
        tex = tex.crop((round(x0 * w / L), round((D - y1) * h / D), round(x1 * w / L), round((D - y0) * h / D)))
        w, h = tex.size
        A = np.column_stack([self.e * (self.L / w), -self.n * (self.D / h)])
        t = self.o + self.D * self.n - np.array([0.0, z])
        inv = np.linalg.inv(A)
        c = -inv @ t
        data = (inv[0, 0], inv[0, 1], c[0], inv[1, 0], inv[1, 1], c[1])
        return tex.transform(size, Image.AFFINE, data, resample=Image.BICUBIC)


def mask_layer(name, colour, alpha, scale=0.5, glow=False):
    m = Image.open(MASKS / f"die_{name}.png").convert("L")
    m = m.resize((round(m.width * scale), round(m.height * scale)), Image.LANCZOS)
    arr = np.asarray(m, np.float32) / 255.0
    rgba = np.zeros(arr.shape + (4,), np.uint8)
    rgba[..., :3] = hex_rgb(colour)
    rgba[..., 3] = np.clip(arr * alpha * 255, 0, 255).astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA")
    if glow:
        halo = img.filter(ImageFilter.GaussianBlur(3))
        img = Image.alpha_composite(halo, img)
    return img


def function_layer(scale=0.5):
    tex = Image.open(BUILD / "tex_function.png")
    tex = tex.resize((round(tex.width * scale * 3200 / tex.width / 1.0), round(tex.height * scale * 3200 / tex.width)),
                     Image.LANCZOS)
    base = mask_layer("activ", "#1d2633", 0.9, scale=tex.width / 3200)
    return Image.alpha_composite(base.resize(tex.size), tex)


def sheet(iso, z, size, fill=(12, 16, 24, 55), edge=(34, 211, 238, 120)):
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    Lr, Dr = iso.L, iso.D
    pts = [iso.p(0, 0, z), iso.p(Lr, 0, z), iso.p(Lr, Dr, z), iso.p(0, Dr, z)]
    d.polygon(pts, fill=fill)
    d.line(pts + [pts[0]], fill=edge, width=2)
    return img


def slab(iso, z_top, thick, size):
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    L, D = iso.L, iso.D
    a, b, c = iso.p(0, 0, z_top), iso.p(L, 0, z_top), iso.p(L, D, z_top)
    a2, b2, c2 = iso.p(0, 0, z_top - thick), iso.p(L, 0, z_top - thick), iso.p(L, D, z_top - thick)
    d.polygon([a, b, b2, a2], fill=(21, 27, 37, 255))   # south face
    d.polygon([b, c, c2, b2], fill=(14, 19, 27, 255))   # east face
    d.polygon([iso.p(0, 0, z_top), iso.p(L, 0, z_top), iso.p(L, D, z_top), iso.p(0, D, z_top)], fill=(9, 12, 18, 255))
    d.line([a2, b2, c2], fill=(42, 51, 66, 255), width=2)
    d.line([a, a2], fill=(42, 51, 66, 255), width=2)
    d.line([b, b2], fill=(103, 232, 249, 160), width=2)
    return img


def centroid(cls):
    pts = [(c[0] + c[2] / 2, c[1] + c[3] / 2) for c in DATA["cells"] if c[4] == cls]
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


def exploded():
    W, H = 2400, 1960
    region = (0.0, 160.0, 600.0, 710.64)   # all placed logic lies in x 3..544, y 193..703
    iso = Iso(1.75, (170, 1300), angle=19.0, region=region)
    rx, ry = region[0], region[1]
    size = (W, H)
    canvas = Image.new("RGBA", size, hex_rgb(OBSIDIAN) + (255,))
    wl = DATA["wirelength_um_by_layer"]
    gap = 215
    stack = [
        ("devices", 0, function_layer(), "DEVICES · 9,409 standard cells",
         "placement coloured by function (final DEF)"),
        ("metal1", 1, mask_layer("metal1", "#7d8798", 0.38), "METAL1", "cell interconnect and power rails"),
        ("metal2", 2, mask_layer("metal2", "#22d3ee", 1.0, glow=True), "METAL2",
         f"signal routing · {wl['Metal2'] / 1000:.1f} mm"),
        ("metal3", 3, mask_layer("metal3", "#3d8bfd", 1.0, glow=True), "METAL3",
         f"signal routing · {wl['Metal3'] / 1000:.1f} mm"),
        ("metal4", 4, mask_layer("metal4", "#a78bfa", 0.95, glow=True), "METAL4",
         f"power straps + routing · {wl['Metal4'] / 1000:.1f} mm signal"),
    ]
    canvas = Image.alpha_composite(canvas, slab(iso, 0, 40, size))
    draw = ImageDraw.Draw(canvas)
    for name, level, tex, title, sub in stack:
        z = level * gap
        if level:
            canvas = Image.alpha_composite(canvas, sheet(iso, z, size))
        canvas = Image.alpha_composite(canvas, iso.warp(tex, z, size))
        draw = ImageDraw.Draw(canvas)
        ex, ey = iso.p(iso.L, iso.D * 0.5, z)
        lx = 1900
        draw.line([(ex + 8, ey), (lx - 14, ey)], fill=hex_rgb(RULE), width=2)
        draw.ellipse([ex + 2, ey - 5, ex + 12, ey + 5], fill=hex_rgb(CYAN))
        draw.text((lx, ey - 30), title, font=font("sans_bold", 28), fill=hex_rgb(WHITE))
        draw.text((lx, ey + 6), sub, font=font("sans", 21), fill=hex_rgb(STEEL))

    # function callouts on the device sheet
    callouts = [
        ("program_memory", "Instruction memory", "1,024 flip-flops (64×16)"),
        ("capture_buffer", "Capture buffer", "256 flip-flops (8×32)"),
        ("sequencer", "Temporal execution core", "pc · ir · FSM · loop"),
        ("timing_engine", "Timing engine", "8-bit wait counter"),
        ("input_synchronizer", "Edge detection", "2-flop sync + previous"),
        ("gpio_output", "GPIO output", "pin_out · pin_oe"),
    ]
    placed = []
    for cls, t1, t2 in callouts:
        cx, cy = centroid(cls)
        placed.append((iso.p(cx - rx, cy - ry, 0), t1, t2))
    placed.sort(key=lambda item: item[0][0])          # labels in screen order: no crossing leaders
    for i, ((px, py), t1, t2) in enumerate(placed):
        tx, ty = 110 + i * 290, H - 200
        draw.line([(px, py), (tx + 10, ty - 14)], fill=(103, 232, 249, 255), width=2)
        draw.ellipse([px - 7, py - 7, px + 7, py + 7], outline=hex_rgb(WHITE), width=3)
        draw.text((tx, ty), t1, font=font("sans_bold", 23), fill=hex_rgb(WHITE))
        draw.text((tx, ty + 32), t2, font=font("sans", 20), fill=hex_rgb(STEEL))

    draw.text((80, 50), "EXPLODED VIEW OF THE SIGNED-OFF DIE", font=font("sans_bold", 34), fill=hex_rgb(WHITE))
    draw.text((80, 98), "Each sheet is a real layer of tt_um_rattandeep_morph_v2 (GDS + DEF of CI run 44727701671). "
              "False colour; vertical spacing exaggerated.", font=font("sans", 22), fill=hex_rgb(STEEL))
    draw.text((80, H - 70), "Logic region 600 × 551 µm of the 1724.16 × 710.64 µm die (the remainder holds fill cells and "
              "power straps) · callouts: placement centroid of each flip-flop class", font=font("sans", 20), fill=hex_rgb(STEEL))
    out = canvas.convert("RGB")
    out.save(ASSETS / "morph-exploded-view.webp", quality=90, method=6)
    return out


def hero():
    W, H = 2400, 1040
    size = (W, H)
    bg = np.zeros((H, W, 3), np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    r = np.hypot((xx - 1600) / 1300, (yy - 520) / 700)
    base = np.array(hex_rgb(OBSIDIAN), np.float32)
    lift = np.array([14, 26, 38], np.float32)
    bg[:] = base + lift * np.clip(1 - r, 0, 1)[..., None] ** 1.6
    canvas = Image.fromarray(bg.astype(np.uint8)).convert("RGBA")
    grid = Image.new("RGBA", size, (0, 0, 0, 0))
    g = ImageDraw.Draw(grid)
    for x in range(0, W, 48):
        g.line([(x, 0), (x, H)], fill=(120, 150, 180, 14))
    for y in range(0, H, 48):
        g.line([(0, y), (W, y)], fill=(120, 150, 180, 14))
    canvas = Image.alpha_composite(canvas, grid)

    iso = Iso(0.55, (1110, 585), angle=24.0)
    canvas = Image.alpha_composite(canvas, slab(iso, 0, 34, size))
    layers = [(0, function_layer(0.4)),
              (95, mask_layer("metal2", "#22d3ee", 1.0, 0.4, glow=True)),
              (175, mask_layer("metal3", "#3d8bfd", 1.0, 0.4, glow=True)),
              (250, mask_layer("metal4", "#a78bfa", 0.9, 0.4, glow=True))]
    for z, tex in layers:
        if z:
            canvas = Image.alpha_composite(canvas, sheet(iso, z, size, fill=(10, 14, 22, 90), edge=(34, 211, 238, 70)))
        canvas = Image.alpha_composite(canvas, iso.warp(tex, z, size))
    clock = Image.open(BUILD / "tex_clock.png")
    clock = clock.resize((clock.width // 2, clock.height // 2), Image.LANCZOS)
    canvas = Image.alpha_composite(canvas, iso.warp(clock, 2, size))

    d = ImageDraw.Draw(canvas)
    x0 = 110
    d.text((x0, 250), "MORPH", font=font("sans_light", 168), fill=hex_rgb(WHITE))
    d.rectangle([x0 + 6, 452, x0 + 120, 458], fill=hex_rgb(CYAN))
    d.text((x0, 488), "Modular Open Reprogrammable Protocol Hardware", font=font("sans", 34), fill=hex_rgb(SILVER))
    d.text((x0, 548), "A timing-exact protocol engine whose", font=font("sans_light", 34), fill=hex_rgb(STEEL))
    d.text((x0, 592), "timing model is a proved theorem.", font=font("sans_light", 34), fill=hex_rgb(STEEL))
    d.text((x0, 690), "IHP SG13CMOS5L  ·  Tiny Tapeout 8×4  ·  50 MHz", font=font("mono", 25), fill=hex_rgb(CYAN))
    d.text((x0, 730), "64 × 16-bit program memory  ·  8 protocol pins", font=font("mono", 25), fill=hex_rgb(CYAN))
    d.text((x0, H - 70), "Render of the signed-off GDS and DEF (CI run 44727701671): metal layers and cell placement are real "
           "layout data in false colour, layers lifted apart for legibility. Not a photograph of silicon.",
           font=font("sans", 19), fill=(138, 148, 166, 200))
    out = canvas.convert("RGB")
    out.save(ASSETS / "morph-hero.webp", quality=90, method=6)
    out.resize((1200, 520), Image.LANCZOS).save(ASSETS / "morph-hero-social.png", optimize=True)
    return out


def main():
    hero()
    exploded()
    for n in ("morph-hero.webp", "morph-exploded-view.webp", "morph-hero-social.png"):
        print(n, (ASSETS / n).stat().st_size // 1024, "KiB")


if __name__ == "__main__":
    main()
