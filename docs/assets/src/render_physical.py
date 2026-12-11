"""Functional placement map and clock tree of the signed-off layout, drawn from
docs/assets/data/physical.json (extracted from the final DEF of CI run
44727701671 by extract_physical.py).  Also writes die-sized textures used by
render_3d.py.

    python3 docs/assets/src/render_physical.py
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
from brand import ASSETS, CYAN, OBSIDIAN, RULE, SILVER, STEEL, WHITE, font, hex_rgb  # noqa: E402

BUILD = ASSETS.parents[1] / "build" / "assets"
DATA = json.loads((ASSETS / "data" / "physical.json").read_text())

FUNCTION = {
    # class: (colour, legend label)
    "program_memory": ("#22d3ee", "Instruction memory · 64×16 flip-flops"),
    "capture_buffer": ("#a78bfa", "Capture buffer · 8×32 flip-flops"),
    "capture_control": ("#7c3aed", "Capture control"),
    "sequencer": ("#eef3f8", "Sequencer · pc, ir, state, loop"),
    "timing_engine": ("#f5b545", "Timing engine · wait counter"),
    "input_synchronizer": ("#5eead4", "Input synchronizer · 3×8"),
    "gpio_output": ("#f0abfc", "GPIO output · out/oe"),
    "datapath": ("#93c5fd", "Shift / sample datapath"),
}
BACKGROUND = {"mux": "#3c4a5e", "logic": "#323c4c", "buffer": "#262f3c", "tie": "#1c232d",
              "clock_tree": "#2d6f7c", "antenna": "#262f3c"}


def raster(scale, box, classes=None, clock=False):
    """Draws cells (and optionally clock edges) in die micrometres -> pixels."""
    x0, y0, x1, y1 = box
    w, h = round((x1 - x0) * scale), round((y1 - y0) * scale)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def px(x, y):
        return (x - x0) * scale, (y1 - y) * scale

    order = sorted(DATA["cells"], key=lambda c: c[4] in FUNCTION)
    for x, y, cw, ch, cls in order:
        if classes is not None and cls not in classes:
            continue
        col = FUNCTION.get(cls, (BACKGROUND.get(cls, "#262f3c"),))[0]
        a, b = px(x, y + ch)
        c, e = px(x + cw, y)
        d.rectangle([a, b, max(c - 1, a), max(e - 1, b)], fill=hex_rgb(col) + (255,))
    if clock:
        for ax, ay, bx, by, kind in DATA["clock_edges"]:
            col = (34, 211, 238, 230) if kind == "buf" else (34, 211, 238, 70)
            d.line([px(ax, ay), px(bx, by)], fill=col, width=2 if kind == "buf" else 1)
    return img


def panel(img, title, sub):
    pad, top = 36, 104
    canvas = Image.new("RGB", (img.width + 2 * pad, img.height + top + pad), hex_rgb(OBSIDIAN))
    bg = Image.new("RGB", img.size, hex_rgb("#0b0f16"))
    canvas.paste(bg, (pad, top))
    canvas.paste(img, (pad, top), img)
    d = ImageDraw.Draw(canvas)
    d.rectangle([pad - 1, top - 1, pad + img.width, top + img.height], outline=hex_rgb(RULE), width=2)
    d.text((pad, 28), title, font=font("sans_bold", 30), fill=hex_rgb(WHITE))
    d.text((pad, 68), sub, font=font("sans", 21), fill=hex_rgb(STEEL))
    return canvas


def main():
    box = (0.0, 180.0, 560.0, 710.64)  # the placed region; the rest of the die holds fill only
    s = 2.0
    fmap = panel(raster(s, box), "FUNCTION MAP · 9,409 placed cells",
                 "Flip-flops classified by the hierarchical name of their Q net in the final DEF")
    ctree = panel(raster(s, box, classes=set(FUNCTION) | {"clock_tree"}, clock=True),
                  "CLOCK TREE · 1 root, 616 buffers, 1,405 sinks",
                  "Buffer-to-buffer edges (bright) and buffer-to-flip-flop edges (faint), from the CTS netlist")
    gap = 30
    W = fmap.width + ctree.width + gap
    legend_h = 190
    out = Image.new("RGB", (W, fmap.height + legend_h), hex_rgb(OBSIDIAN))
    out.paste(fmap, (0, 0))
    out.paste(ctree, (fmap.width + gap, 0))
    d = ImageDraw.Draw(out)
    counts = DATA["flipflops_by_function"]
    x, y = 36, fmap.height + 10
    for i, (cls, (col, label)) in enumerate(FUNCTION.items()):
        cx = x + (i % 4) * 560
        cy = y + (i // 4) * 44
        d.rectangle([cx, cy + 4, cx + 22, cy + 26], fill=hex_rgb(col))
        d.text((cx + 34, cy), f"{label}  ({counts.get(cls, 0)})", font=font("sans", 22), fill=hex_rgb(SILVER))
    d.text((x, y + 104), "Grey: combinational logic, multiplexers, buffers and tie cells. "
           "Source: final DEF of CI run 44727701671 (sha256 " + DATA["source"]["def_sha256"][:12] + "…).",
           font=font("sans", 21), fill=hex_rgb(STEEL))
    out = out.resize((2400, round(out.height * 2400 / out.width)), Image.LANCZOS)
    out.save(ASSETS / "morph-floorplan.webp", quality=90, method=6)
    print("morph-floorplan.webp", (ASSETS / "morph-floorplan.webp").stat().st_size // 1024, "KiB")

    # die-sized textures for the 3D renders
    BUILD.mkdir(parents=True, exist_ok=True)
    die = (0.0, 0.0, DATA["die_um"][0], DATA["die_um"][1])
    raster(1.856, die).save(BUILD / "tex_function.png")
    raster(1.856, die, classes=set(), clock=True).save(BUILD / "tex_clock.png")
    print("textures ->", BUILD)


if __name__ == "__main__":
    main()
