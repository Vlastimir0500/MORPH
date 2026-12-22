"""Deterministic SVG figures of the benchmark results (standard library only).

  assets/feasibility-frontier.svg  protocol x clock feasibility
  assets/ws2812-waveform.svg       first WS2812B bits, model run
  assets/gap-lattice.svg           achievable output-event gaps

Run after scripts/benchmark_protocol_execution.py:  python3 scripts/render_result_figures.py
"""

import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "models"))

from protocol_decoders import run_reference_model  # noqa: E402

OUT = ROOT / "assets"
FIGURES = ("feasibility-frontier.svg", "gap-lattice.svg", "ws2812-waveform.svg")
FONT = "font-family='DejaVu Sans, Arial, sans-serif'"
COLORS = {"feasible": "#2e7d32", "timing": "#c62828", "memory": "#ef6c00"}


def svg(width, height, body):
    return (f"<svg xmlns='http://www.w3.org/2000/svg' width='{width}' height='{height}' "
            f"viewBox='0 0 {width} {height}'>\n<rect width='100%' height='100%' fill='white'/>\n"
            + "\n".join(body) + "\n</svg>\n")


def frontier():
    rows = [r for r in csv.DictReader(open(ROOT / "reports/protocol-benchmarks.csv"))
            if r["benchmark"] == "feasibility_frontier"]
    subjects = list(dict.fromkeys(r["subject"] for r in rows))
    clocks = list(dict.fromkeys(r["clock_mhz"] for r in rows))
    cw, ch, left, top = 38, 30, 250, 60
    body = [f"<text x='{left}' y='24' {FONT} font-size='16' font-weight='bold'>"
            "Feasibility frontier on the frozen MORPH V2 ISA (certified per cell)</text>"]
    for j, c in enumerate(clocks):
        body.append(f"<text x='{left + j * cw + cw / 2}' y='{top - 8}' {FONT} font-size='11' "
                    f"text-anchor='middle'>{c}</text>")
    body.append(f"<text x='{left + len(clocks) * cw / 2}' y='{top - 26}' {FONT} font-size='12' "
                "text-anchor='middle'>engine clock (MHz)</text>")
    for i, s in enumerate(subjects):
        y = top + i * ch
        body.append(f"<text x='{left - 8}' y='{y + ch / 2 + 4}' {FONT} font-size='12' text-anchor='end'>{s}</text>")
        for j, c in enumerate(clocks):
            r = next(x for x in rows if x["subject"] == s and x["clock_mhz"] == c)
            body.append(f"<rect x='{left + j * cw}' y='{y}' width='{cw - 2}' height='{ch - 2}' "
                        f"fill='{COLORS[r['result']]}'><title>{s} @ {c} MHz: {r['result']} "
                        f"({r['program_words']} words)</title></rect>")
    ly = top + len(subjects) * ch + 24
    for k, (name, label) in enumerate([("feasible", "feasible (certificate re-checked on the model)"),
                                       ("timing", "timing-infeasible (minimal conflicting windows)"),
                                       ("memory", "exceeds 64-word program memory")]):
        x = left + k * 260
        body.append(f"<rect x='{x}' y='{ly}' width='14' height='14' fill='{COLORS[name]}'/>")
        body.append(f"<text x='{x + 20}' y='{ly + 12}' {FONT} font-size='11'>{label}</text>")
    return svg(left + len(clocks) * cw + 20, ly + 30, body)


def waveform():
    words = [int(w, 16) for w in (ROOT / "protocols/synthesized/ws2812b_2led.hex").read_text().split()]
    levels, _ = run_reference_model(words, 20_000)
    first = next(i for i, v in enumerate(levels) if v == 1)
    span = 62 * 9
    seg = [0 if v is None else v for v in levels[first - 20:first - 20 + span]]
    scale, left, top, h = 1.6, 40, 50, 60
    pts = []
    for i, v in enumerate(seg):
        x = left + i * scale
        y = top + (0 if v else h)
        if i and seg[i - 1] != v:
            pts.append(f"{x:.1f},{top + (h if v else 0)}")
        pts.append(f"{x:.1f},{y}")
    body = [f"<text x='{left}' y='24' {FONT} font-size='16' font-weight='bold'>"
            "WS2812B on MORPH (reference model; RTL and signed-off netlist are cycle-identical)</text>",
            f"<polyline fill='none' stroke='#1565c0' stroke-width='2' points='{' '.join(pts)}'/>"]
    # annotate bits: 0x12 = 0001 0010
    bits = [int(b) for b in f"{0x12:08b}"]
    for k, b in enumerate(bits):
        x = left + (20 + k * 62) * scale
        label = "T1H 40 cyc = 800 ns" if b else "T0H 20 cyc = 400 ns"
        body.append(f"<text x='{x:.1f}' y='{top + h + 20}' {FONT} font-size='10'>{b}</text>")
        if k < 2 or (b and k == 3):
            body.append(f"<text x='{x:.1f}' y='{top - 6}' {FONT} font-size='9'>{label}</text>")
    body.append(f"<text x='{left}' y='{top + h + 42}' {FONT} font-size='11'>first byte 0x12, "
                "MSB first; 1 cycle = 20 ns at 50 MHz; bit period 62 cycles (64 at byte boundary)</text>")
    return svg(int(left * 2 + span * scale), top + h + 60, body)


def lattice():
    left, top = 40, 60
    body = [f"<text x='{left}' y='24' {FONT} font-size='16' font-weight='bold'>"
            "Theorem T2: gaps between output events (cycles)</text>"]
    for g in range(1, 13):
        x = left + (g - 1) * 46
        ok = g == 2 or g >= 4
        body.append(f"<rect x='{x}' y='{top}' width='40' height='40' fill='{'#2e7d32' if ok else '#c62828'}'/>")
        body.append(f"<text x='{x + 20}' y='{top + 25}' {FONT} font-size='14' fill='white' "
                    f"text-anchor='middle'>{g}</text>")
    body.append(f"<text x='{left}' y='{top + 64}' {FONT} font-size='11'>green: reachable (C_gap2/4/5 covers); "
                "red: impossible in fault-free execution (proved, unbounded)</text>")
    return svg(left * 2 + 12 * 46, top + 80, body)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "feasibility-frontier.svg").write_text(frontier())
    (OUT / "ws2812-waveform.svg").write_text(waveform())
    (OUT / "gap-lattice.svg").write_text(lattice())
    print("figures:", ", ".join(FIGURES))


if __name__ == "__main__":
    main()
