"""Placement of every architectural register bit in the signed-off layout.

Reads the final routed DEF of signoff run 44727701671 (commit 1290ce4) and
finds, for each flip-flop, the net on its Q pin.  Yosys keeps hierarchical
register names on those nets (for example engine.prog_mem[12][3]), so the
position of each bit of program memory, the instruction register, the
program counter, the wait counter, the shift register and the pin drivers can
be read directly.  Positions are cell centres in micrometres.

    python3 scripts/export/extract_registers.py FINAL.def STDCELL.lef

Writes src/data/registers.json.
"""

import hashlib
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

SITE = Path(__file__).resolve().parents[2]
REGS = ["prog_mem", "ir", "pc", "state", "wait_count", "shift_reg", "sample_reg", "pin_oe", "pin_out",
        "pin_sync_1", "pin_sync_2", "pin_prev", "loop_remaining", "loop_pc", "loop_target", "loop_active",
        "trace_events", "trace_ticks", "trace_event_count", "trace_overflow", "trace_primed"]


def lef_sizes(path):
    sizes = {}
    for name, body in re.findall(r"^MACRO (\S+)(.*?)^END \1", Path(path).read_text(), re.M | re.S):
        m = re.search(r"SIZE ([\d.]+) BY ([\d.]+)", body)
        if m:
            sizes[name] = (float(m.group(1)), float(m.group(2)))
    return sizes


def main(def_path, lef_path):
    raw = Path(def_path).read_bytes()
    txt = raw.decode()
    sizes = lef_sizes(lef_path)
    units = int(re.search(r"UNITS DISTANCE MICRONS (\d+)", txt).group(1))
    comps = txt[txt.index("\nCOMPONENTS"):txt.index("END COMPONENTS")]
    place = {}
    for name, macro, rest in re.findall(r"^\s*-\s+(\S+)\s+(\S+)(.*?);", comps, re.M | re.S):
        m = re.search(r"(?:PLACED|FIXED) \( (-?\d+) (-?\d+) \) (\S+)", rest)
        if m:
            w, h = sizes.get(macro, (0.0, 0.0))
            place[name] = (macro, int(m.group(1)) / units + w / 2, int(m.group(2)) / units + h / 2)
    nets = txt[txt.index("\nNETS"):txt.index("END NETS")]
    bits = defaultdict(dict)
    for block in re.split(r"\n\s*-\s+", nets)[1:]:
        net = block.split(None, 1)[0]
        head = block.split("+", 1)[0]
        for inst, pin in re.findall(r"\(\s*(\S+)\s+(\S+)\s*\)", head):
            if pin != "Q" or inst not in place or "dfrbp" not in place[inst][0]:
                continue
            clean = net.replace("\\", "")
            m = re.match(r"(engine\.|trace_engine\.)?([a-z_0-9]+)((?:\[\d+\])*)$", clean)
            if not m:
                continue
            reg = {"uio_out": "pin_out"}.get(m.group(2), m.group(2))
            if m.group(1) == "trace_engine.":
                reg = "trace_" + reg
            elif m.group(1) is None and reg != "pin_out":
                continue
            if reg not in REGS:
                continue
            idx = [int(i) for i in re.findall(r"\[(\d+)\]", m.group(3))]
            if reg == "prog_mem":
                key = idx[0] * 16 + idx[1]
            elif reg == "trace_events":
                key = idx[0] * 32 + idx[1]
            else:
                key = idx[0] if idx else 0
            _, x, y = place[inst]
            bits[reg][key] = [round(x, 2), round(y, 2)]
    out = {"source": {"run": 44727701671, "commit": "1290ce43340776ee7572a82d46e6abbf18121240",
                      "def_sha256": hashlib.sha256(raw).hexdigest()},
           "note": "cell centre of the flip-flop driving each register bit, micrometres",
           "registers": {k: [v[i] for i in sorted(v)] for k, v in sorted(bits.items())},
           "widths": {k: len(v) for k, v in sorted(bits.items())}}
    assert out["widths"].get("prog_mem") == 1024, out["widths"]
    (SITE / "src" / "data" / "registers.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(out["widths"])


if __name__ == "__main__":
    main(*sys.argv[1:3])
