"""Technical diagrams for the README (pure SVG, no dependencies beyond brand.py).

Every number that appears in a diagram is read from a repository artifact at
generation time (certificates, capture example, reference-model runs,
docs/assets/data/physical.json) or quoted from a signoff report that is cited
in docs/assets/PROVENANCE.md.  Structural diagrams (architecture, FSM,
pipelines) are schematic drawings, not layout.

    python3 docs/assets/src/diagrams.py
"""

import json
import sys

from brand import (ASSETS, CYAN, CYAN_DEEP, CYAN_SOFT, GRAPHITE, GRAPHITE_2, OBSIDIAN, PANEL, RED,
                   AMBER, ROOT, RULE, SILVER, STEEL, VIOLET, VIOLET_DEEP, WHITE, Svg)

sys.path[:0] = [str(ROOT / "compiler"), str(ROOT / "sim")]

from morph_isa_model_v2 import MorphISAModelV2  # noqa: E402
from morph_x_replay import capture_to_ir, compile_and_verify  # noqa: E402
from morph_x_trace import decode_capture  # noqa: E402

PHYS = json.loads((ASSETS / "data" / "physical.json").read_text())


def box(s, x, y, w, h, title, lines=(), stroke=RULE, fill=GRAPHITE, title_fill=WHITE, size=15,
        mono_lines=False, line_fill=STEEL, rx=8, sw=1.2):
    s.rect(x, y, w, h, fill=fill, stroke=stroke, sw=sw, rx=rx)
    s.text(x + 14, y + 25, title, size, title_fill, 600)
    for i, ln in enumerate(lines):
        s.text(x + 14, y + 47 + i * 19, ln, 12.5 if mono_lines else 13, line_fill, mono=mono_lines)


# --------------------------------------------------------------------- wordmark
def wordmark():
    """Geometric wordmark: five letters drawn on a 2-unit grid, underlined by a
    waveform whose pulse widths are the achievable gaps 2, 4, 5 cycles (T2)."""
    s = Svg(760, 200, "MORPH wordmark",
            "The word MORPH in geometric strokes above a digital waveform.")
    s.rect(0.5, 0.5, 759, 199, fill=OBSIDIAN, stroke=RULE, rx=14)
    u, x0, y0, hgt = 22, 60, 40, 96
    st = f'stroke="{WHITE}" stroke-width="9" fill="none" stroke-linecap="square" stroke-linejoin="miter"'
    w = 3.6 * u
    gap = 1.5 * u
    xs = [x0 + i * (w + gap) for i in range(5)]
    b = y0 + hgt
    m = xs[0]
    s.add(f'<path d="M{m},{b} V{y0} L{m + w / 2},{y0 + hgt * 0.55} L{m + w},{y0} V{b}" {st}/>')
    o = xs[1]
    s.add(f'<rect x="{o}" y="{y0}" width="{w}" height="{hgt}" rx="{w / 2 - 6}" {st}/>')
    r = xs[2]
    s.add(f'<path d="M{r},{b} V{y0} H{r + w - 24} A24,24 0 0 1 {r + w - 24},{y0 + hgt * 0.55} H{r} '
          f'" {st}/>')
    s.add(f'<path d="M{r + w * 0.5},{y0 + hgt * 0.55 + 6} L{r + w},{b}" {st}/>')
    p = xs[3]
    s.add(f'<path d="M{p},{b} V{y0} H{p + w - 24} A24,24 0 0 1 {p + w - 24},{y0 + hgt * 0.55} H{p}" {st}/>')
    h = xs[4]
    s.add(f'<path d="M{h},{y0} V{b} M{h + w},{y0} V{b} M{h},{y0 + hgt / 2} H{h + w}" {st}/>')
    # waveform: gaps 2,4,5,2,4 (cycles) scaled
    seq = [2, 4, 5, 2, 4, 5, 2, 2, 4, 6, 2, 4]
    scale = (xs[4] + w - x0) / sum(seq)
    x, lvl, pts = x0, 1, []
    yh, yl = 162, 176
    pts.append(f"M{x:.1f},{yh}")
    for g in seq:
        y = yh if lvl else yl
        pts.append(f"V{y}")
        x += g * scale
        pts.append(f"H{x:.1f}")
        lvl ^= 1
    s.add(f'<path d="{" ".join(pts)}" stroke="{CYAN}" stroke-width="3" fill="none"/>')
    return s.save("morph-wordmark.svg")


# ------------------------------------------------------------------ architecture
def architecture():
    ff = PHYS["flipflops_by_function"]
    s = Svg(1200, 800, "MORPH architecture: frozen ASIC and host tooling",
            "Left: host software that can change after tape-out. Right: the blocks of the signed-off "
            "Tiny Tapeout design with flip-flop counts from the final DEF. Arrows show the program image "
            "entering through the programming port and capture records leaving through the trace readout.")
    s.frame("Architecture", "Software decides the protocol; the frozen silicon executes it with a proved timing model")

    # host side
    s.rect(28, 96, 380, 676, fill=PANEL, stroke=VIOLET, sw=1.2, rx=12, extra='stroke-dasharray="6 5"')
    s.text(48, 126, "HOST TOOLING", 12, VIOLET, 700, spacing=2)
    s.text(48, 146, "Python · runs on a PC · can change after tape-out", 12.5, STEEL)
    host = [
        ("Timing spec + template", ["datasheet windows in ns", "*.tmorph with {WAIT} parameters"]),
        ("morph_temporal.py", ["analyze · synth · check", "affine event times, branch and bound"]),
        ("Certificate", ["morph-temporal-certificate/1", "FEASIBLE witness or minimal core"]),
        ("morph_assembler_v2.py", ["13 opcodes → 16-bit words", "≤ 64 words, reserved bits checked"]),
        ("morph_x_replay.py", ["capture records → Temporal IR", "→ firmware, checked on the model"]),
        ("morph_isa_model_v2.py", ["cycle-accurate reference model", "differentially tested against RTL"]),
    ]
    for i, (t, ls) in enumerate(host):
        y = 166 + i * 98
        box(s, 48, y, 340, 84, t, ls, stroke=RULE, fill=GRAPHITE, size=14.5, mono_lines=False)

    # boundary arrows
    s.arrow(392, 470, 480, 470, stroke=CYAN, sw=2)
    s.text(436, 456, ".hex image", 12, CYAN, 600, anchor="middle")
    s.text(436, 492, "program port", 11, STEEL, anchor="middle")
    s.line(480, 640, 396, 640, stroke=VIOLET, sw=2, extra='marker-end="url(#arrow)"')
    s.text(436, 626, "trace records", 12, VIOLET, 600, anchor="middle")
    s.text(436, 662, "readout", 11, STEEL, anchor="middle")

    # asic side
    s.rect(484, 96, 688, 676, fill=PANEL, stroke=CYAN, sw=1.4, rx=12)
    s.text(504, 126, "FROZEN ASIC · tt_um_rattandeep_morph_v2", 12, CYAN, 700, spacing=2)
    s.text(504, 146, "IHP SG13CMOS5L · Tiny Tapeout 8×4 tiles · 50 MHz · signed off 2026-11-20", 12.5, STEEL)
    A, B, W = 504, 842, 310

    def blk(x, y, h, t, ls, key=None, accent=CYAN_DEEP):
        title = t + (f"  ·  {ff[key]:,} FF" if key else "")
        box(s, x, y, W, h, title, ls, stroke=accent, fill=GRAPHITE, size=14.5)

    blk(A, 166, 92, "Programming interface", ["ui_in[7] program_mode · ui_in[5:0] address",
                                              "ui_in[6] byte select · uio[7:0] data"], accent=RULE)
    blk(B, 166, 92, "Program memory", ["64 words × 16 bit, retained across reset",
                                       "written only in program mode"], "program_memory")
    blk(A, 300, 100, "Timing engine", ["8-bit WAIT counter", "WAIT n costs n + 2 cycles (T1)"], "timing_engine")
    blk(B, 300, 100, "Sequencer", ["FETCH → EXEC → WAIT / EDGE_WAIT", "pc · ir · one LOOP counter · fault"],
        "sequencer")
    blk(A, 442, 100, "Input synchronizer", ["two flops + previous value per pin",
                                            "EDGE fires 4 cycles after sampling (T4)"], "input_synchronizer")
    blk(B, 442, 100, "Datapath", ["shift_reg (8 bit) · sample_reg", "LOAD_IMM · SHIFT · *_SHIFT"], "datapath")
    blk(A, 584, 110, "MORPH X trace capture", ["8 events × 32 bit: timestamp,",
                                               "changed mask, pin levels",
                                               f"+ {ff['capture_control']} FF capture control"], "capture_buffer",
        accent=VIOLET_DEEP)
    blk(B, 584, 110, "GPIO output", ["pin_out · pin_oe per pin", "push-pull or open-drain style",
                                     "faults clear every pin_oe"], "gpio_output")

    # internal arrows
    s.arrow(A + W, 212, B, 212, CYAN_SOFT)
    s.arrow(B + W / 2, 258, B + W / 2, 300, CYAN_SOFT)
    s.arrow(B, 350, A + W, 350, CYAN_SOFT)
    s.path(f"M{A + W},470 H{A + W + 14} V372 H{B - 2}", stroke=CYAN_SOFT, sw=1.6, extra='marker-end="url(#arrow)"')
    s.arrow(A + W, 515, B - 2, 515, CYAN_SOFT)
    s.arrow(B + W / 2, 400, B + W / 2, 442, CYAN_SOFT)
    s.arrow(B + W / 2, 542, B + W / 2, 584, CYAN_SOFT)
    # pins
    s.rect(A, 720, 648, 36, fill=OBSIDIAN, stroke=RULE, rx=6)
    s.text(A + 14, 743, "uio[7:0]  8 protocol pins (in / out / enable)", 13, WHITE, 600, mono=True)
    s.text(A + 634, 743, "uo_out: shift_reg or trace byte", 12, STEEL, anchor="end", mono=True)
    s.arrow(B + W / 2, 694, B + W / 2, 720, CYAN_SOFT)
    s.arrow(A + W / 2, 720, A + W / 2, 694, VIOLET)
    s.path(f"M{A + 60},720 V706 H{A - 8} V492 H{A - 2}", stroke=CYAN_SOFT, sw=1.2,
           extra='stroke-dasharray="3 3" marker-end="url(#arrow)"')
    s.text(1160, 790, "flip-flop counts: final DEF of CI run 44727701671, classified by Q-net name", 11,
           STEEL, anchor="end")
    return s.save("morph-architecture.svg")


# ------------------------------------------------------- temporal execution (animated)
STATE_NAME = {"WAIT": "WAIT_STATE"}
MNEMONIC = {"DRIVE", "SAMPLE", "WAIT", "EDGE", "SHIFT", "BRANCH", "RELEASE", "BRANCH_SAMPLE", "LOOP",
            "LOAD_IMM", "OD_SHIFT", "DRIVE_SHIFT", "HALT"}


class Cycle:
    """One clock cycle: the state the engine was in during the cycle, the
    instruction it executed (EXEC cycles only) and the pin registers after it."""

    def __init__(self, cycle, state, executed, pin_oe, pin_out):
        self.cycle, self.state, self.executed = cycle, state, executed
        self.pin_oe, self.pin_out = pin_oe, pin_out


def model_trace(words, cycles=40, halt_tail=1):
    m = MorphISAModelV2()
    m.load_program(words)
    prev = m.step(rst_n=False)
    out, tail = [], 0
    for _ in range(cycles):
        snap = m.step(pin_in=0)
        during = STATE_NAME.get(prev.state, prev.state)
        ex = snap.executed if (prev.state == "EXEC" and snap.executed in MNEMONIC) else ""
        out.append(Cycle(snap.cycle, during, ex, snap.pin_oe, snap.pin_out))
        if during == "HALT":
            tail += 1
            if tail > halt_tail:
                break
        prev = snap
    return out


def temporal_execution():
    frame = json.loads((ROOT / "examples" / "morph_x_replay_capture.json").read_text())
    ir = capture_to_ir(frame, 0)
    res = compile_and_verify(ir)
    words = [int(w, 16) for w in res["hex"].split()]
    asm = res["assembly"].strip().splitlines()
    trace = model_trace(words, 30)
    n = len(trace)
    step = 0.5  # seconds per clock cycle in the animation
    dur = n * step

    s = Svg(1200, 664, "MORPH temporal execution",
            "State machine FETCH, EXEC, WAIT_STATE, EDGE_WAIT and HALT with their cycle costs, and a "
            "cycle-by-cycle trace of a 7-word program from the reference model. A cursor steps through "
            "the trace and highlights the active state.")
    s.frame("Temporal execution", "Every instruction has an exact, proved cycle cost")

    nodes = {"FETCH": (150, 210), "EXEC": (420, 210), "WAIT_STATE": (760, 150), "EDGE_WAIT": (760, 290),
             "HALT": (1060, 210)}
    s.defs.append(f'<marker id="arrowv" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                  f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{VIOLET}"/></marker>')

    def edge(d, label, lx, ly, col=STEEL, mk="arrow"):
        s.path(d, stroke=col, sw=1.6, extra=f'marker-end="url(#{mk})"')
        s.text(lx, ly, label, 12, col, anchor="middle")

    edge("M210,198 L352,198", "1 cycle", 281, 188)
    edge("M352,226 C300,262 262,262 212,226", "DRIVE, SAMPLE, SHIFT, … : 2 cycles total", 336, 280)
    edge("M488,196 L686,156", "WAIT n ≥ 1", 585, 162)
    edge("M688,138 C520,60 300,80 168,180", "after n cycles", 420, 86)
    edge("M488,226 L686,284", "EDGE", 585, 274)
    edge("M688,306 C560,430 250,430 150,240", "edge seen: k cycles, 1 ≤ k ≤ timeout", 560, 414)
    edge("M834,290 L992,226", "timeout → fault, pins released", 930, 300, RED)
    edge("M490,210 C700,215 860,215 992,212", "HALT · invalid word → fault", 868, 236, STEEL)

    for name, (x, y) in nodes.items():
        w = 140 if "_" in name else 120
        vals = ";".join("1" if t.state == name else "0.0" for t in trace)
        s.rect(x - w / 2, y - 26, w, 52, fill=GRAPHITE, stroke=RULE, rx=26)
        s.add(f'<rect x="{x - w / 2:.1f}" y="{y - 26}" width="{w}" height="52" rx="26" fill="{CYAN_DEEP}" '
              f'stroke="{CYAN}" stroke-width="2" opacity="0"><animate attributeName="opacity" '
              f'values="{vals}" dur="{dur}s" calcMode="discrete" repeatCount="indefinite"/></rect>')
        s.text(x, y + 5, name, 13.5, WHITE, 600, anchor="middle", mono=True)

    s.text(1172, 346, "Cost of one instruction (T1, proved on the RTL):", 13, SILVER, 600, anchor="end")
    s.text(1172, 368, "2 cycles · WAIT n: n + 2 · EDGE: k + 2", 13, CYAN, anchor="end", mono=True)

    # timeline
    x0, cw, ty = 150, 50, 454
    s.text(28, 442, "REFERENCE-MODEL TRACE", 11, CYAN, 700, spacing=2)
    s.text(28, ty + 20, "cycle", 12, STEEL)
    s.text(28, ty + 52, "state", 12, STEEL)
    s.text(28, ty + 84, "executes", 12, STEEL)
    s.text(28, ty + 130, "uio[0]", 12, STEEL)
    pin = []
    for i, t in enumerate(trace):
        x = x0 + i * cw
        s.text(x + cw / 2, ty + 20, str(t.cycle), 10.5, STEEL, anchor="middle", mono=True)
        col = {"FETCH": RULE, "EXEC": CYAN_DEEP, "WAIT_STATE": VIOLET_DEEP, "HALT": GRAPHITE_2}.get(t.state, RULE)
        s.rect(x + 1, ty + 34, cw - 2, 26, fill=col, rx=3)
        s.text(x + cw / 2, ty + 51, {"FETCH": "F", "EXEC": "E", "WAIT_STATE": "W", "EDGE_WAIT": "G",
                                     "HALT": "H"}[t.state], 11, WHITE, 600, anchor="middle", mono=True)
        if t.executed:
            s.text(x + cw / 2, ty + 84, {"DRIVE": "DRV", "WAIT": "WT", "RELEASE": "REL", "HALT": "HLT"}.get(
                t.executed, t.executed[:3]), 10, CYAN_SOFT, anchor="middle", mono=True)
        pin.append((t.pin_oe & 1, t.pin_out & 1))
    # waveform
    hi, lo = ty + 110, ty + 140
    d, prev = [], None
    pin = [pin[0]] + pin[:-1]   # registers update on the clock edge that ends the cycle
    for i, (oe, v) in enumerate(pin):
        x = x0 + i * cw
        y = (hi if v else lo) if oe else (hi + lo) / 2
        if prev is None:
            d.append(f"M{x:.1f},{y:.1f}")
        elif prev != y:
            d.append(f"V{y:.1f}")
        d.append(f"H{x + cw:.1f}")
        prev = y
    s.path(" ".join(d), stroke=CYAN, sw=2.4)
    edges = [i for i in range(1, n) if pin[i] != pin[i - 1]]
    for a, b in zip(edges, edges[1:]):
        xa, xb = x0 + a * cw, x0 + b * cw
        s.line(xa, lo + 16, xb, lo + 16, stroke=AMBER, sw=1, extra='marker-end="url(#arrow)" marker-start="url(#arrow)"')
        s.text((xa + xb) / 2, lo + 34, f"{b - a} cycles", 11.5, AMBER, anchor="middle")
    cur_vals = ";".join(f"{x0 + i * cw:.1f}" for i in range(n))
    s.add(f'<rect x="{x0}" y="{ty + 30}" width="{cw:.1f}" height="124" fill="none" stroke="{WHITE}" '
          f'stroke-width="1.5" rx="4" opacity="0.9"><animate attributeName="x" values="{cur_vals}" '
          f'dur="{dur}s" calcMode="discrete" repeatCount="indefinite"/></rect>')
    s.text(28, 646, "Program (from the capture-replay example): " + " · ".join(asm), 12, SILVER, mono=True)
    s.text(1172, 442, "F fetch · E execute · W wait · H halt · one column = one clock cycle (20 ns at 50 MHz)",
           11, STEEL, anchor="end")
    return s.save("temporal-execution.svg")


# ------------------------------------------------------------- instruction encoding
ISA = [
    ("0x0", "HALT", [(11, 0, "0", "res")], "terminal"),
    ("0x1", "DRIVE", [(11, 8, "pin", "pin"), (7, 1, "0", "res"), (0, 0, "v", "imm")], "2"),
    ("0x2", "SAMPLE", [(11, 8, "pin", "pin"), (7, 0, "0", "res")], "2"),
    ("0x3", "WAIT", [(11, 8, "0", "res"), (7, 0, "n  (0–255)", "imm")], "n + 2"),
    ("0x4", "EDGE", [(11, 8, "pin", "pin"), (7, 1, "timeout (0 = none)", "imm"), (0, 0, "d", "flag")], "k + 2"),
    ("0x5", "SHIFT", [(11, 0, "0", "res")], "2"),
    ("0x6", "BRANCH", [(11, 6, "0", "res"), (5, 0, "target", "tgt")], "2"),
    ("0x7", "RELEASE", [(11, 8, "pin", "pin"), (7, 0, "0", "res")], "2"),
    ("0x8", "BRANCH_SAMPLE", [(11, 8, "0", "res"), (7, 7, "e", "flag"), (6, 6, "0", "res"),
                              (5, 0, "target", "tgt")], "2"),
    ("0x9", "LOOP", [(11, 6, "count (1–63)", "imm"), (5, 0, "back target", "tgt")], "2"),
    ("0xA", "LOAD_IMM", [(11, 8, "0", "res"), (7, 0, "imm8", "imm")], "2"),
    ("0xB", "OD_SHIFT", [(11, 8, "pin", "pin"), (7, 0, "0", "res")], "2"),
    ("0xC", "DRIVE_SHIFT", [(11, 8, "pin", "pin"), (7, 0, "0", "res")], "2"),
    ("0xD–F", "reserved", [(11, 0, "any value faults", "fault")], "fault"),
]
KIND = {"op": (CYAN_DEEP, WHITE), "pin": (VIOLET_DEEP, WHITE), "imm": ("#164e63", CYAN_SOFT),
        "tgt": ("#3b2a6b", VIOLET), "flag": ("#5b4a17", AMBER), "res": (GRAPHITE, STEEL),
        "fault": ("#4a1d24", RED)}


def instruction_encoding():
    rows = len(ISA)
    rh, top = 40, 150
    s = Svg(1200, top + rows * rh + 90, "MORPH V2 instruction encoding",
            "All 13 opcodes of the 16-bit MORPH V2 instruction word with field positions, reserved bits "
            "that must be zero, and the cycle cost of each instruction.")
    s.frame("Instruction set", "16-bit words, 4-bit opcode, reserved bits must be zero (a set reserved bit faults)")
    bx, bw = 250, 52
    for b in range(16):
        s.text(bx + (15 - b) * bw + bw / 2, top - 14, str(b), 11, STEEL, anchor="middle", mono=True)
    s.text(40, top - 14, "opcode  mnemonic", 11, STEEL, mono=True)
    s.text(1160, top - 14, "cycles", 11, STEEL, anchor="end", mono=True)
    for r, (op, name, fields, cost) in enumerate(ISA):
        y = top + r * rh
        if r % 2 == 0:
            s.rect(28, y - 2, 1144, rh, fill=PANEL, rx=4)
        s.text(40, y + 24, op, 13, CYAN, 600, mono=True)
        s.text(104, y + 24, name, 13, WHITE, 600, mono=True)
        for hi, lo, label, kind in [(15, 12, op if op != "0xD–F" else "1101–1111", "op")] + fields:
            fill, tf = KIND[kind]
            x = bx + (15 - hi) * bw
            w = (hi - lo + 1) * bw
            s.rect(x + 1.5, y + 3, w - 3, rh - 8, fill=fill, stroke=OBSIDIAN, rx=4)
            if kind == "res" and hi != lo:
                for k in range(lo, hi):
                    xx = bx + (15 - k) * bw
                    s.line(xx, y + 8, xx, y + rh - 10, stroke=RULE, sw=1)
            s.text(x + w / 2, y + 22, label if kind != "op" else (op if len(op) <= 4 else "11xx"),
                   12, tf, 600 if kind != "res" else 400, anchor="middle", mono=True)
        s.text(1160, y + 24, cost, 13, AMBER if cost not in ("2",) else SILVER, 600, anchor="end", mono=True)
    ly = top + rows * rh + 30
    legend = [("op", "opcode"), ("pin", "pin selector 0–7 (8–15 faults)"), ("imm", "immediate / count"),
              ("tgt", "branch target (6 bit)"), ("flag", "d: 1 = rising · e: expected sample"),
              ("res", "reserved, must be 0")]
    x = 40
    for kind, label in legend:
        s.rect(x, ly - 12, 16, 16, fill=KIND[kind][0], rx=3)
        s.text(x + 24, ly + 1, label, 12, STEEL)
        x += 24 + len(label) * 6.6 + 28
    s.text(40, ly + 34, "k = cycles spent in EDGE_WAIT (environment-dependent, 1 ≤ k ≤ timeout when bounded). "
           "Source: docs/isa_v2.md; costs proved as T1 in formal/temporal.", 12, STEEL)
    return s.save("instruction-encoding.svg")


# --------------------------------------------------------------------- MTA pipeline
def mta_pipeline():
    cert = json.loads((ROOT / "protocols/postfreeze/ws2812b_2led.certificate.json").read_text())
    t0h = next(c for c in cert["spec"]["constraints"] if c["id"] == "T0H")
    chk = next(c for c in cert["checks"] if c["constraint"] == "T0H")
    a = cert["assignment"]
    man = json.loads((ROOT / "protocols/postfreeze/manchester_exact_1mbps.certificate.json").read_text())
    s = Svg(1200, 640, "MORPH timing analyzer and synthesizer pipeline",
            "Seven stages from a datasheet timing specification to execution on the frozen hardware, with the "
            "real WS2812B values at each stage, and the two kinds of infeasibility result.")
    s.frame("Analyzer and synthesizer", "From datasheet windows to a certified program image")
    stages = [
        ("1  Spec", ["T0H " + f"{t0h['min_ns']}–{t0h['max_ns']} ns", f"target {t0h['target_ns']} ns",
                     "WS2812B datasheet"]),
        ("2  Constraints", [f"gap = {chk['gap']}", f"window [{chk['window'][0]},{chk['window'][1]}]",
                            f"{cert['constraint_instances']} constraints"]),
        ("3  Synthesis", ["branch & bound", "WAIT ∈ [0,255]³", cert["solver_status"].replace("_", " ").lower()]),
        ("4  Firmware", [f"th={a['th']} tm={a['tm']} tl={a['tl']}", f"{cert['resource']['program_words']} of 64 words",
                         f"{len(cert['paths']) if isinstance(cert['paths'], list) else cert['paths']} path"]),
        ("5  Certificate", ["morph-temporal-", "certificate/1", "sha " + cert["program_sha256"][:10] + "…"]),
        ("6  Re-check", ["re-assemble,", "re-run on model,", "re-measure gaps"]),
        ("7  Execute", ["RTL + signed-off", "netlist identical", "to the model"]),
    ]
    w, gx, y = 148, 18, 110
    for i, (t, ls) in enumerate(stages):
        x = 28 + i * (w + gx)
        accent = CYAN if i in (2, 4) else RULE
        box(s, x, y, w, 124, t, ls, stroke=accent, fill=GRAPHITE, size=14, mono_lines=True, line_fill=SILVER)
        if i:
            s.arrow(x - gx + 1, y + 62, x - 2, y + 62, CYAN_SOFT)
    s.text(1172, 262, "Real values above: protocols/postfreeze/ws2812b_2led.certificate.json "
           f"(max deviation from target {cert['max_abs_target_error_cycles']} cycle)", 12, STEEL, anchor="end")

    # infeasible branch
    s.path(f"M{28 + 2 * (w + gx) + w / 2},{y + 124} V340", stroke=RED, sw=1.6, extra='marker-end="url(#arrow)"')
    s.text(28 + 2 * (w + gx) + w / 2 + 10, 326, "INFEASIBLE", 12, RED, 700)
    s.rect(28, 346, 560, 250, fill=GRAPHITE, stroke=RED, rx=8)
    s.text(44, 374, "Architectural impossibility (empty window, L2)", 15, WHITE, 600)
    for i, ln in enumerate(["10 Mb/s Manchester at 50 MHz: half-bit 50 ns ± 5 %",
                            "= [2.375, 2.625] cycles → integer window [3, 2] is empty.",
                            "No program for this ISA can meet it at this clock,",
                            "whatever the template. Minimal core: {HALF_BIT};",
                            "re-checked by brute force, independently of the solver.",
                            "",
                            "In the frontier this holds at 16 of 18 clocks; at 40",
                            "and 100 MHz the window contains 2 and 5 cycles."]):
        s.text(44, 402 + i * 21, ln, 13, SILVER if ln else STEEL, mono=(i < 5))
    s.rect(612, 346, 560, 250, fill=GRAPHITE, stroke=AMBER, rx=8)
    s.text(628, 374, "Template-relative infeasibility", 15, WHITE, 600)
    for i, ln in enumerate(["The core names constraints of this program shape.",
                            "A different template may succeed. Examples:",
                            "",
                            "· 10 Mb/s Manchester at 100 MHz: the window is",
                            "  non-empty, but DRIVE_SHIFT + LOAD_IMM between",
                            "  half-bits needs ≥ 6 cycles > 5 allowed.",
                            "· DMX512 at ≥ 66 MHz, 1-Wire at ≥ 75 MHz: delays",
                            "  no longer fit in 64 words (resource infeasible)."]):
        s.text(628, 402 + i * 21, ln, 13, SILVER)
    mw = " ".join(f"{k}={v}" for k, v in man["assignment"].items())
    s.text(1172, 626, f"Manchester exact 1 Mb/s (feasible): WAIT {mw} · "
           f"{man['resource']['program_words']} words · max deviation {man['max_abs_target_error_cycles']}",
           11.5, STEEL, anchor="end", mono=True)
    return s.save("mta-pipeline.svg")


# ------------------------------------------------------------------ capture/replay
def capture_replay():
    frame = json.loads((ROOT / "examples" / "morph_x_replay_capture.json").read_text())
    dec = decode_capture(frame)
    ir = capture_to_ir(frame, 0)
    res = compile_and_verify(ir)
    ver = res["report"]["verification"]
    asm = res["assembly"].strip().splitlines()
    hexw = res["hex"].split()
    s = Svg(1200, 620, "MORPH X capture to replay",
            "A captured input waveform is decoded from three 32-bit trace records into a timing IR, compiled "
            "into seven instructions and replayed on the reference model with identical relative timing.")
    s.frame("Capture → compile → replay", "Recorded edges become a firmware image with the same relative timing")

    def wave(x, y, w, events, span, label, col):
        hi, lo = y, y + 34
        d = [f"M{x},{lo}"]
        lvl = 0
        for c, v in events:
            xx = x + c / span * w
            d.append(f"H{xx:.1f}")
            d.append(f"V{(hi + lo) / 2 if v is None else (hi if v else lo)}")
            lvl = v
        d.append(f"H{x + w}")
        s.path(" ".join(d), stroke=col, sw=2.4)
        s.text(x, y - 12, label, 12, STEEL)

    # 1 capture
    box(s, 28, 96, 360, 210, "1  Captured on uio[0]", [], stroke=VIOLET_DEEP)
    ev = dec["events"]
    span = ev[-1]["timestamp"] + 5
    wave(48, 170, 320, [(e["timestamp"], (e["levels"] & 1)) for e in ev], span, "synchronized input", VIOLET)
    for e in ev:
        xx = 48 + e["timestamp"] / span * 320
        s.text(xx, 230, f"t={e['timestamp']}", 11.5, VIOLET, anchor="middle", mono=True)
    s.text(48, 270, f"status 0x{frame['status']:02X}: {dec['count']} events, overflow "
           f"{'yes' if dec['overflow'] else 'no'}", 12, SILVER, mono=True)
    # 2 records
    box(s, 418, 96, 360, 210, "2  Trace records (32 bit)", [], stroke=VIOLET_DEEP)
    s.text(438, 150, "timestamp   changed  levels", 12, STEEL, mono=True)
    for i, e in enumerate(ev):
        word = (e["timestamp"] << 16) | (e["changed"] << 8) | e["levels"]
        s.text(438, 176 + i * 24, f"0x{e['timestamp']:04X}      0x{e['changed']:02X}     0x{e['levels']:02X}"
               f"   = 0x{word:08X}", 12.5, SILVER, mono=True)
    s.text(438, 270, "read back page by page through ui_in", 12, STEEL)
    # 3 IR
    box(s, 808, 96, 364, 210, "3  Temporal IR", [], stroke=RULE)
    s.text(828, 150, ir["schema"], 12, STEEL, mono=True)
    for i, e in enumerate(ir["events"]):
        s.text(828, 176 + i * 24, f"cycle {e['cycle']:>3}  →  level {e['value']}", 12.5, SILVER, mono=True)
    s.text(828, 270, "relative to the first edge; pin 0", 12, STEEL)
    s.arrow(390, 200, 416, 200, CYAN_SOFT)
    s.arrow(780, 200, 806, 200, CYAN_SOFT)
    # 4 firmware
    box(s, 28, 336, 360, 250, "4  Firmware (V2 ISA)", [], stroke=CYAN_DEEP)
    for i, (a_, h_) in enumerate(zip(asm, hexw)):
        s.text(48, 390 + i * 24, f"{h_}   {a_}", 12.5, SILVER, mono=True)
    s.text(48, 572, f"{len(hexw)} words · WAIT 2 = 4 cycles, + DRIVE 2 = gap 6", 12, STEEL)
    s.path("M208,308 V334", stroke=CYAN_SOFT, sw=1.6, extra='marker-end="url(#arrow)"')
    # 5 replay
    box(s, 418, 336, 360, 250, "5  Replay on the reference model", [], stroke=CYAN_DEEP)
    trace = model_trace([int(h, 16) for h in hexw], 30)
    first = ver["first_drive_model_cycle"]
    pts = []
    prev = None
    for t in trace:
        lvl = (t.pin_out & 1) if (t.pin_oe & 1) else None
        if lvl != prev and t.cycle >= first:
            pts.append((t.cycle - first, lvl))
        prev = lvl
    wave(438, 420, 320, [(c, v) for c, v in pts if c <= span], span, "uio[0] driven by MORPH", CYAN)
    for o in ver["observed"]:
        xx = 438 + o["cycle"] / span * 320
        s.text(xx, 480, f"+{o['cycle']}", 11.5, CYAN, anchor="middle", mono=True)
    s.text(438, 520, f"first DRIVE at model cycle {ver['first_drive_model_cycle']},", 12, SILVER)
    s.text(438, 540, f"RELEASE (mid level: not driven), HALT at cycle {ver['halt_model_cycle']}", 12, SILVER)
    s.arrow(390, 460, 416, 460, CYAN_SOFT)
    # 6 checks
    box(s, 808, 336, 364, 250, "6  Differential checks", [], stroke=CYAN)
    checks = [("model", "observed gaps == captured gaps", True),
              ("RTL", "sim/test_morph_x_replay_rtl.py", True),
              ("limits", "1 pin · ≤ 8 events · relative time", None),
              ("", "gaps of 1 or 3 cycles rejected (T2)", None),
              ("", "no protocol inference", None)]
    for i, (k, t, ok) in enumerate(checks):
        y = 390 + i * 30
        s.text(828, y, k, 12, CYAN if ok else STEEL, 600, mono=True)
        s.text(900, y, t, 12.5, SILVER)
    s.arrow(780, 460, 806, 460, CYAN_SOFT)
    s.text(1172, 608, "Data: examples/morph_x_replay_capture.json → compiler/morph_x_replay.py --pin 0", 11.5,
           STEEL, anchor="end", mono=True)
    return s.save("capture-replay.svg")


# --------------------------------------------------------------- verification pipeline
def verification_pipeline():
    s = Svg(1200, 720, "MORPH verification pipeline",
            "Seven layers of evidence from model tests to physical signoff, with counts and the scope "
            "each layer does and does not cover.")
    s.frame("Verification", "Each layer states what it establishes and what it leaves open")
    rows = [
        ("Reference model + analyzer", "pytest · 1,409 tests", "tested",
         "analyzer ≡ model on 1,062 programs incl. 600 random; 8 / 8 seeded analyzer mutants detected",
         "not a proof of analyzer soundness"),
        ("RTL differential", "Verilator · cycle by cycle", "tested",
         "reference model ≡ production RTL on the test programs",
         "simulation, not equivalence checking"),
        ("Safety proofs (existing)", "SymbiYosys · ABC PDR", "proved",
         "top-level output gating; a fault releases every pin_oe",
         "unchanged since the qualified baseline"),
        ("Temporal theorems T1–T5", "k-induction · 29 assertions", "proved",
         "11 theorem + 18 lemma assertions on the protected RTL, any of 2^1024 program images",
         "PDR run not completed; synchronizer modelled as ideal"),
        ("Non-vacuity", "6 covers · 7 negative controls", "proved",
         "covers reached at steps 5–8; each false neighbour of a theorem is refuted",
         "covers show reachability, not coverage"),
        ("Post-freeze hardware", "cocotb · 5 RTL + 5 gate-level", "tested",
         "5 synthesized protocols: 154,065 cycles identical on RTL and the signed-off netlist",
         "zero-delay gate-level simulation, no SDF"),
        ("Physical signoff", "OpenROAD · KLayout · Magic", "signed off",
         "DRC 0 · LVS 0 · antenna 0 · setup WNS ≥ 6.595 ns · hold WNS 0.102 ns",
         "no silicon yet: nothing is measured on a chip"),
    ]
    y0, rh = 100, 82
    colors = {"tested": CYAN_SOFT, "proved": VIOLET, "signed off": AMBER}
    for i, (name, tool, kind, est, limit) in enumerate(rows):
        y = y0 + i * rh
        s.rect(28, y, 1144, rh - 10, fill=GRAPHITE, stroke=RULE, rx=8)
        s.rect(28, y, 6, rh - 10, fill=colors[kind], rx=3)
        s.text(50, y + 28, name, 15, WHITE, 600)
        s.text(50, y + 52, tool, 12.5, STEEL, mono=True)
        s.rect(330, y + 14, 92, 24, fill=OBSIDIAN, stroke=colors[kind], rx=12)
        s.text(376, y + 31, kind, 12, colors[kind], 600, anchor="middle")
        s.text(446, y + 30, est, 13, SILVER)
        s.text(446, y + 53, "does not cover: " + limit, 12, STEEL)
        if i < len(rows) - 1:
            s.line(80, y + rh - 10, 80, y + rh, stroke=RULE, sw=2)
    s.text(28, 700, "CI: .github/workflows/morph-engineering.yml (tests, Tiny Tapeout GDS, precheck, gate-level, "
           "signoff gate) and morph-formal-qualification.yml (formal).", 12, STEEL)
    return s.save("verification-pipeline.svg")


# -------------------------------------------------------------- physical summary
def physical_summary():
    ff = PHYS["flipflops_by_function"]
    wl = PHYS["wirelength_um_by_layer"]
    ct = PHYS["clock_tree"]
    s = Svg(1200, 560, "MORPH physical design summary",
            "Signoff figures of the Tiny Tapeout IHP SG13CMOS5L implementation: die, cells, timing, power, "
            "checks, and flip-flops by function.")
    s.frame("Physical implementation", "Signed-off numbers from CI run 44727701671 (2026-11-20, commit 1290ce4)")
    cards = [
        ("Die", "1724.16 × 710.64", "µm · Tiny Tapeout 8×4 tiles"),
        ("Standard cells", "9,409", "1,405 flip-flops · 178,938 µm²"),
        ("Utilization", "14.81 %", "of the core area"),
        ("Setup WNS", "6.595 ns", "slow 1.08 V 125 °C · 20 ns period"),
        ("Hold WNS", "0.102 ns", "fast 1.32 V −40 °C · TNS 0"),
        ("Fmax estimate", "74.6 MHz", "slow corner · 87.6 typ · 96.8 fast"),
        ("Power", "8.028 mW", "OpenROAD estimate at 50 MHz"),
        ("Signoff checks", "0 / 0 / 0", "DRC · LVS · antenna (6 diodes)"),
        ("Clock tree", f"{ct.get('buffers', 616)} buffers", f"{sum(ff.values()):,} flip-flop sinks"),
        ("Routed wire", "346.9 mm", f"M2 {wl['Metal2'] / 1000:.1f} · M3 {wl['Metal3'] / 1000:.1f} · "
                                     f"M4 {wl['Metal4'] / 1000:.1f}"),
    ]
    cw, ch = 220, 96
    for i, (k, v, sub) in enumerate(cards):
        x = 28 + (i % 5) * (cw + 11)
        y = 96 + (i // 5) * (ch + 12)
        s.rect(x, y, cw, ch, fill=GRAPHITE, stroke=RULE, rx=8)
        s.text(x + 14, y + 24, k.upper(), 10.5, CYAN, 700, spacing=1.5)
        s.text(x + 14, y + 56, v, 22, WHITE, 500)
        s.text(x + 14, y + 80, sub, 11, STEEL)
    # flip-flops by function bar
    y = 334
    s.text(28, y, "FLIP-FLOPS BY FUNCTION (final DEF, classified by Q-net name)", 11, CYAN, 700, spacing=1.5)
    total = sum(ff.values())
    order = sorted(ff.items(), key=lambda kv: -kv[1])
    pal = [CYAN_DEEP, VIOLET_DEEP, "#155e75", "#4c1d95", "#0f766e", "#334155", "#1e3a5f", "#3f3f46"]
    x = 28.0
    for j, (k, v) in enumerate(order):
        w = 1144 * v / total
        s.rect(x, y + 14, max(w - 1, 1), 34, fill=pal[j % len(pal)])
        x += w
    for j, (k, v) in enumerate(order):
        col, row = j % 4, j // 4
        lx, ly = 28 + col * 286, y + 84 + row * 26
        s.rect(lx, ly - 11, 12, 12, fill=pal[j % len(pal)], rx=2)
        s.text(lx + 20, ly, f"{k.replace('_', ' ')}", 12.5, SILVER)
        s.text(lx + 250, ly, f"{v:,}", 12.5, WHITE, 600, anchor="end", mono=True)
    s.text(28, y + 156, f"total {total:,}. Program memory is built from flip-flops (no SRAM macro), which is why it "
           "dominates; sequencer, timing engine and datapath together use "
           f"{ff['sequencer'] + ff['timing_engine'] + ff['datapath']} flip-flops.", 12.5, STEEL)
    s.text(28, 540, "Sources: final/metrics.json, cts.rpt and final DEF of the signoff run; "
           "see docs/assets/PROVENANCE.md and PHYSICAL_QUALIFICATION.md.", 11.5, STEEL)
    return s.save("physical-design-summary.svg")


# ----------------------------------------------------------- architecture comparison
def comparison():
    cols = ["", "MORPH", "RP2040 PIO", "TI PRU", "NXP FlexIO", "XMOS xCORE + XTA", "FlexPRET"]
    rows = [
        ("How timing is set", ["WAIT immediates", "delay field + WAIT", "instruction counting",
                               "timer configuration", "timers in code", "timing instructions"]),
        ("Cycles per instruction", ["2 (WAIT n: n + 2)", "1", "mostly 1", "n/a (configured)",
                                    "deterministic", "fine-grained threads"]),
        ("Program memory", ["64 × 16 bit", "32 per block", "per-core RAM", "n/a", "per-tile RAM", "core RAM"]),
        ("Static timing analysis", ["exact, all paths", "by inspection", "hand counting", "n/a",
                                    "best / worst case", "not found*"]),
        ("Delay synthesis from ns windows", ["yes, certified", "not found*", "not found*", "not found*",
                                               "not found*", "not found*"]),
        ("Timing model proved on RTL", ["T1–T5, k-induction", "not found*", "not found*", "not found*",
                                        "not found*", "not found*"]),
        ("Data path", ["payload in image", "FIFOs, DMA, side-set", "32-bit RISC",
                                    "shifters + timers", "multicore", "RISC-V"]),
        ("Available as silicon", ["no (not yet fabricated)", "yes", "yes", "yes", "yes", "research processor"]),
    ]
    cw0, cwm, cw = 268, 214, 172
    rh = 52
    W = 28 * 2 + cw0 + cwm + 5 * cw
    s = Svg(W, 120 + len(rows) * rh + 80, "Comparison of MORPH with programmable I/O engines",
            "Published facts about RP2040 PIO, TI PRU, NXP FlexIO, XMOS with XTA and FlexPRET next to MORPH. "
            "MORPH is far less capable; its contribution is the certified timing toolchain and proofs.")
    s.frame("Fair comparison", "MORPH is far smaller than these engines; it differs in what is proved and synthesized")
    y = 96
    for j, c in enumerate(cols):
        x = 28 + (0 if j == 0 else cw0 if j == 1 else cw0 + cwm + (j - 2) * cw)
        s.text(x + 12, y + 20, c, 13.5, CYAN if j == 1 else WHITE, 700)
    for i, (k, vals) in enumerate(rows):
        yy = y + 34 + i * rh
        s.rect(28, yy, W - 56, rh - 4, fill=GRAPHITE if i % 2 == 0 else PANEL, rx=6)
        s.text(40, yy + 29, k, 13, SILVER, 600)
        for j, v in enumerate(vals):
            x = 28 + cw0 + (0 if j == 0 else cwm + (j - 1) * cw)
            col = CYAN_SOFT if j == 0 else (STEEL if v in ("—", "not found*", "n/a", "n/a (configured)") else SILVER)
            s.text(x + 12, yy + 29, v, 12.5, col, 600 if j == 0 else 400)
    s.text(28, y + 34 + len(rows) * rh + 22,
           "* not found in the cited public documentation; we did not verify absence. None of the other systems was "
           "run or measured. Sources: PRIOR_ART_COMPARISON.md.", 12, STEEL)
    s.text(28, y + 34 + len(rows) * rh + 44,
           "Where MORPH is weaker: 2-cycle instructions, one pin change per instruction, 64 words, no host data path "
           "during execution, not fabricated.", 12, AMBER)
    return s.save("architecture-comparison.svg")


def main():
    for fn in (wordmark, architecture, temporal_execution, instruction_encoding, mta_pipeline, capture_replay,
               verification_pipeline, physical_summary, comparison):
        p = fn()
        print(f"{p.name:36s} {p.stat().st_size / 1024:6.1f} KiB")


if __name__ == "__main__":
    main()
