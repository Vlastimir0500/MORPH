"""Extract a compact, committed physical-design dataset from the signed-off
Tiny Tapeout run of commit 1290ce4 (GitHub Actions run 44727701671).

Inputs (download with `gh run download 44727701671 -n GDS_logs`):
  runs/wokwi/final/def/tt_um_rattandeep_morph_v2.def   final routed DEF
  sg13cmos5l_stdcell.lef                               IHP cell sizes (PDK)

Output: docs/assets/data/physical.json, used by render_physical.py and
render_3d.py.  Every number in it is read from these files; nothing is
estimated.  Flip-flops are classified by the hierarchical name of the net on
their Q pin (e.g. `engine.prog_mem[..]`), which survives flattening.

    python3 docs/assets/src/extract_physical.py --def FINAL.def --lef STDCELL.lef
"""

import argparse
import collections
import hashlib
import json
import re
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data" / "physical.json"

# function classes for flip-flops, keyed by Q-net prefix
FF_CLASSES = [
    ("engine.prog_mem", "program_memory"),
    ("trace_engine.events", "capture_buffer"),
    ("trace_engine", "capture_control"),
    ("engine.pin_sync", "input_synchronizer"),
    ("engine.pin_prev", "input_synchronizer"),
    ("engine.wait_count", "timing_engine"),
    ("engine.loop", "sequencer"),
    ("engine.pc", "sequencer"),
    ("engine.state", "sequencer"),
    ("engine.ir", "sequencer"),
    ("engine.pin_oe", "gpio_output"),
    ("uio_out", "gpio_output"),
    ("engine.shift_reg", "datapath"),
    ("engine.sample_reg", "datapath"),
]


def lef_sizes(path):
    sizes = {}
    macro = None
    for line in open(path):
        t = line.split()
        if t[:1] == ["MACRO"]:
            macro = t[1]
        elif macro and t[:1] == ["SIZE"]:
            sizes[macro] = (float(t[1]), float(t[3]))
    return sizes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--def", dest="deffile", required=True)
    ap.add_argument("--lef", required=True)
    args = ap.parse_args()
    raw = open(args.deffile, "rb").read()
    txt = raw.decode()
    units = int(re.search(r"UNITS DISTANCE MICRONS (\d+)", txt).group(1))
    x0, y0, x1, y1 = map(int, re.search(r"DIEAREA \( (\d+) (\d+) \) \( (\d+) (\d+) \)", txt).groups())
    sizes = lef_sizes(args.lef)

    comps = txt[txt.index("\nCOMPONENTS"):txt.index("END COMPONENTS")]
    cells = {}
    for name, macro, rest in re.findall(r"^\s*-\s+(\S+)\s+(\S+)(.*?);", comps, re.M | re.S):
        m = re.search(r"(?:PLACED|FIXED) \( (-?\d+) (-?\d+) \) (\S+)", rest)
        if m:
            cells[name] = (macro, int(m.group(1)), int(m.group(2)), m.group(3))

    nets = txt[txt.index("\nNETS"):txt.index("END NETS")]
    ff_class = {}
    clock_edges = []
    wire = collections.Counter()
    for block in nets.split("\n    - ")[1:]:
        name = block.split()[0].replace("\\", "")
        head = block.split("+")[0]
        pins = re.findall(r"\(\s*(\S+)\s+(\S+)\s*\)", head)
        for inst, pin in pins:
            if pin == "Q" and "dfrbp" in cells.get(inst, ("",))[0]:
                cls = next((c for p, c in FF_CLASSES if name.startswith(p)), "other_state")
                ff_class[inst] = cls
        if name.startswith("clknet_"):
            drv = [i for i, p in pins if p == "X"]
            for inst, pin in pins:
                if drv and inst != drv[0]:
                    clock_edges.append((drv[0], inst))
        # routed wire length per layer
        for seg in re.finditer(r"(?:ROUTED|NEW) (\S+) ((?:\( [-\d*]+ [-\d*]+(?: [-\d]+)? \) ?)+)", block):
            layer = seg.group(1)
            pts = re.findall(r"\( ([-\d*]+) ([-\d*]+)", seg.group(2))
            px = py = None
            for sx, sy in pts:
                nx = px if sx == "*" else int(sx)
                ny = py if sy == "*" else int(sy)
                if px is not None:
                    wire[layer] += abs(nx - px) + abs(ny - py)
                px, py = nx, ny

    def cls_of(name, macro):
        if name in ff_class:
            return ff_class[name]
        short = macro.replace("sg13cmos5l_", "")
        if name.startswith("clkbuf") or name.startswith("clkload"):
            return "clock_tree"
        if short.startswith(("decap", "fill", "tap")) or name.startswith(("FILLER", "TAP", "PHY")):
            return None
        if short.startswith("antenna"):
            return "antenna"
        if short.startswith("tie"):
            return "tie"
        if short.startswith(("buf", "dlygate")):
            return "buffer"
        if short.startswith("mux"):
            return "mux"
        return "logic"

    out_cells = []
    counts = collections.Counter()
    for name, (macro, x, y, orient) in cells.items():
        cls = cls_of(name, macro)
        if cls is None:
            continue
        w, h = sizes.get(macro, (0.0, 0.0))
        counts[cls] += 1
        out_cells.append([round(x / units, 2), round(y / units, 2), w, h, cls])
    out_cells.sort()

    pos = {n: (c[1] / units, c[2] / units) for n, c in cells.items()}
    tree = [[*map(lambda v: round(v, 2), pos[a]), *map(lambda v: round(v, 2), pos[b]),
             "buf" if b.startswith(("clkbuf", "clkload")) else "sink"]
            for a, b in clock_edges if a in pos and b in pos]

    pins = []
    pinsec = txt[txt.index("\nPINS"):txt.index("END PINS")]
    for name, x, y in re.findall(r"^\s*-\s+(\S+).*?PLACED \( (\d+) (\d+) \)", pinsec, re.M | re.S):
        pins.append([name, int(x) / units, int(y) / units])

    data = {
        "source": {
            "run": 44727701671,
            "commit": "1290ce43340776ee7572a82d46e6abbf18121240",
            "def_sha256": hashlib.sha256(raw).hexdigest(),
        },
        "die_um": [(x1 - x0) / units, (y1 - y0) / units],
        "cell_counts": dict(counts),
        "flipflops_by_function": dict(collections.Counter(ff_class.values())),
        "clock_tree": {"edges": len(tree), "buffers": sum(1 for n in cells if n.startswith("clkbuf"))},
        "wirelength_um_by_layer": {k: round(v / units, 1) for k, v in sorted(wire.items())},
        "pins": pins,
        "cells": out_cells,
        "clock_edges": tree,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    summary = {k: v for k, v in data.items() if k not in ("cells", "clock_edges", "pins")}
    print(json.dumps(summary, indent=1))
    print("cells:", len(out_cells), "clock edges:", len(tree), "pins:", len(pins), "->", OUT)


if __name__ == "__main__":
    main()
