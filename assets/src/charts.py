"""Benchmark charts for the README, drawn from reports/protocol-benchmarks.csv and the
post-signoff certificates.  Nothing here is typed in by hand: change the CSV
(python3 scripts/benchmark_protocol_execution.py) or the certificates and re-run.

    python3 assets/src/charts.py
"""

import csv
import json
import math

from brand import (AMBER, CYAN, CYAN_DEEP, CYAN_SOFT, GRAPHITE, PANEL, RED, ROOT, RULE, SILVER, STEEL,
                   VIOLET, WHITE, Svg)

ROWS = list(csv.DictReader((ROOT / "reports/protocol-benchmarks.csv").open()))
FRONTIER = [r for r in ROWS if r["benchmark"] == "feasibility_frontier"]
SUBJECTS = list(dict.fromkeys(r["subject"] for r in FRONTIER))
CLOCKS = sorted({int(float(r["clock_mhz"])) for r in FRONTIER})
COL = {"feasible": CYAN_DEEP, "timing": "#4a1d24", "memory": "#5b4a17"}
TXT = {"feasible": WHITE, "timing": RED, "memory": AMBER}


def cell(subject, mhz):
    return next(r for r in FRONTIER if r["subject"] == subject and int(float(r["clock_mhz"])) == mhz)


def heatmap():
    lw, cw, rh, top = 270, 48, 50, 140
    W = 28 + lw + cw * len(CLOCKS) + 28
    H = top + rh * len(SUBJECTS) + 136
    s = Svg(W, H, "MORPH feasibility frontier",
            f"{len(SUBJECTS)} protocol templates times {len(CLOCKS)} clock frequencies = {len(FRONTIER)} synthesis "
            "runs. Each cell is feasible, timing-infeasible or memory-infeasible; feasible cells show program words.")
    s.frame("Feasibility frontier",
            f"{len(FRONTIER)} synthesis runs from reports/protocol-benchmarks.csv: where the frozen ISA works, and why it stops")
    for j, m in enumerate(CLOCKS):
        s.text(28 + lw + j * cw + cw / 2, top - 14, str(m), 12, STEEL, anchor="middle", mono=True)
    s.text(28 + lw + len(CLOCKS) * cw / 2, top - 40, "clock (MHz)", 12, STEEL, anchor="middle")
    for i, sub in enumerate(SUBJECTS):
        y = top + i * rh
        s.text(40, y + rh / 2 + 5, sub, 13.5, SILVER, 600)
        for j, m in enumerate(CLOCKS):
            r = cell(sub, m)
            x = 28 + lw + j * cw
            res = r["result"]
            s.rect(x + 2, y + 2, cw - 4, rh - 4, fill=COL[res], rx=5,
                   stroke=CYAN if (m == 50 and res == "feasible") else "none", sw=1.6)
            label = r["program_words"] if res == "feasible" else ("T" if res == "timing" else "M")
            s.text(x + cw / 2, y + rh / 2 + 5, label, 12, TXT[res], 600 if res != "feasible" else 400,
                   anchor="middle", mono=True)
    ly = top + rh * len(SUBJECTS) + 36
    x = 40
    for res, label in [("feasible", "feasible (number = program words of 64)"),
                       ("timing", "T  timing-infeasible: minimal core certified"),
                       ("memory", "M  needs more than 64 words")]:
        s.rect(x, ly - 13, 18, 18, fill=COL[res], rx=4)
        s.text(x + 26, ly + 1, label, 12.5, SILVER)
        x += 26 + len(label) * 7 + 40
    s.text(40, ly + 34, "Outlined: 50 MHz, the Tiny Tapeout reference clock. Every certificate is re-checked "
           "independently (certificate_rechecked = True in all cells).", 12, STEEL)
    s.text(40, ly + 54, "T is relative to the template, except Manchester 10 Mb/s at 16 of 18 clocks: there the "
           "half-bit window contains no achievable gap at all (L2); at 40 and 100 MHz it is template-relative.",
           12, STEEL)
    return s.save("feasibility-heatmap.svg")


def memory():
    W, H = 1200, 540
    x0, y0, pw, ph = 90, 110, 1060, 300
    s = Svg(W, H, "Program memory used by each synthesized protocol",
            "Program words needed per clock frequency for each protocol template, against the 64-word memory.")
    s.frame("Memory boundary", "Program words needed versus clock: longer delays need more WAIT words")
    ymax = 96
    lx = lambda m: x0 + (math.log(m) - math.log(CLOCKS[0])) / (math.log(CLOCKS[-1]) - math.log(CLOCKS[0])) * pw
    ly = lambda v: y0 + ph - v / ymax * ph
    for v in range(0, ymax + 1, 16):
        s.line(x0, ly(v), x0 + pw, ly(v), stroke=RULE, sw=1)
        s.text(x0 - 10, ly(v) + 4, str(v), 11.5, STEEL, anchor="end", mono=True)
    for m in CLOCKS:
        if m != 48:  # too close to 50 on a log axis
            s.text(lx(m), y0 + ph + 20, str(m), 11, STEEL, anchor="middle", mono=True)
    s.text(x0 + pw / 2, y0 + ph + 42, "clock (MHz, log scale)", 12, STEEL, anchor="middle")
    s.line(x0, ly(64), x0 + pw, ly(64), stroke=AMBER, sw=1.6, dash="6 4")
    s.text(x0 + 8, ly(64) - 8, "64-word program memory", 12, AMBER, 600)
    pal = [CYAN, VIOLET, CYAN_SOFT, "#5eead4", "#c4b5fd", STEEL]
    for k, sub in enumerate(SUBJECTS):
        pts = [(lx(m), ly(int(cell(sub, m)["program_words"])), cell(sub, m)["result"]) for m in CLOCKS]
        d = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y, _ in pts)
        s.path(d, stroke=pal[k], sw=2, opacity=0.9)
        for x, y, res in pts:
            if res == "memory":
                s.rect(x - 5, y - 5, 10, 10, fill=AMBER)
            elif res == "timing":
                s.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4" fill="none" stroke="{pal[k]}" stroke-width="1.5"/>')
            else:
                s.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4" fill="{pal[k]}"/>')
        s.text(40 + (k % 3) * 380, H - 46 + (k // 3) * 20, "— " + sub, 12, pal[k], 600)
    s.text(1160, 92, "filled: feasible · ring: timing-infeasible · square: over 64 words", 11.5, STEEL, anchor="end")
    return s.save("memory-boundary.svg")


def windows():
    certs = ["ws2812b_2led", "dmx512_5ch", "onewire_read_rom", "manchester_exact_1mbps", "manchester_compact_1mbps"]
    rows = []
    for name in certs:
        c = json.loads((ROOT / "protocols/synthesized" / f"{name}.certificate.json").read_text())
        for ch in c["checks"]:
            rows.append((name, c, ch))
    rh, top = 27, 120
    W, H = 1200, top + rh * len(rows) + 30 * len(certs) + 60
    s = Svg(W, H, "Achieved timing of the five post-signoff protocols inside their datasheet windows",
            "For each timing constraint of the five synthesized protocols at 50 MHz, the datasheet window, the "
            "nominal target and the achieved gap in clock cycles, taken from the certificates.")
    s.frame("Timing accuracy at 50 MHz",
            "Every constrained gap of every post-signoff image: window (bar), target (tick), achieved (dot)")
    bx, bw = 330, 440
    y = top
    for name in certs:
        c = json.loads((ROOT / "protocols/synthesized" / f"{name}.certificate.json").read_text())
        s.text(40, y + 4, name, 13.5, CYAN, 700, mono=True)
        s.text(1160, y + 4, f"{c['solver_status'].replace('_', ' ').lower()} · "
               f"{c['resource']['program_words']} words · max deviation {c['max_abs_target_error_cycles']} cycle(s)",
               12, STEEL, anchor="end")
        y += 14
        for nm, cc, ch in [r for r in rows if r[0] == name]:
            lo, hi = ch["window"]
            g = ch["gap_range"][0]
            tgt = ch["target"]
            s.rect(28, y, 1144, rh - 3, fill=GRAPHITE, rx=3)
            s.text(56, y + 17, ch["constraint"], 12.5, SILVER, mono=True)
            s.text(270, y + 17, f"×{ch['occurrences']}", 11.5, STEEL, mono=True)
            s.rect(bx, y + 8, bw, 8, fill="#123744", rx=4)
            pos = lambda v: bx + (v - lo) / (hi - lo) * bw
            if tgt is not None:
                s.line(pos(tgt), y + 4, pos(tgt), y + 20, stroke=WHITE, sw=1.5)
            s.add(f'<circle cx="{pos(g):.1f}" cy="{y + 12}" r="5.5" fill="{CYAN}" stroke="#07090d" stroke-width="1.5"/>')
            txt = f"gap {g:,}  window [{lo:,}, {hi:,}]" + (f"  target {tgt:,}" if tgt is not None else "  (no target)")
            s.text(800, y + 17, txt, 11.5, SILVER, mono=True)
            y += rh
        y += 16
    s.text(40, H - 22, "Units: clock cycles at 50 MHz (20 ns). Source: protocols/synthesized/*.certificate.json; "
           "every gap re-measured on the reference model by check_certificate.", 12, STEEL)
    return s.save("timing-accuracy.svg")


def firmware_audit():
    fw = [r for r in ROWS if r["benchmark"] == "firmware_audit" and r["pin_event_gaps_cycles"]]
    rh, top = 40, 130
    W, H = 1200, top + rh * len(fw) + 104
    x0, pw = 380, 760
    gmax = 1000
    lx = lambda g: x0 + math.log(g) / math.log(gmax) * pw
    s = Svg(W, H, "Static audit of the shipped MORPH firmware",
            "Gaps in cycles between consecutive pin events found by the analyzer in every shipped firmware "
            "image; no gap of 1 or 3 cycles occurs, as theorem T2 requires.")
    s.frame("Firmware audit", "Every gap between pin events in the shipped firmware, found by the analyzer")
    # forbidden gaps
    for g in (1, 3):
        x = lx(g) if g > 1 else x0
        s.rect(x - 6, top - 10, 12, rh * len(fw) + 10, fill="#4a1d24", opacity=0.7, rx=3)
        s.text(x, top - 18, f"{g}", 11.5, RED, 700, anchor="middle", mono=True)
    s.text(x0 + 40, top - 34, "1 and 3 cycles: impossible without a fault (T2)", 11.5, RED, anchor="start")
    for g in (2, 4, 10, 30, 100, 300, 1000):
        s.line(lx(g), top - 6, lx(g), top + rh * len(fw), stroke=RULE, sw=1)
        s.text(lx(g), top + rh * len(fw) + 20, str(g), 11, STEEL, anchor="middle", mono=True)
    s.text(x0 + pw / 2, top + rh * len(fw) + 42, "gap between pin events (cycles, log scale)", 12, STEEL,
           anchor="middle")
    for i, r in enumerate(fw):
        y = top + i * rh
        s.text(40, y + 22, r["subject"].replace(".morph", ""), 12.5, SILVER, mono=True)
        s.text(330, y + 22, f"{r['program_words']}w", 11.5, STEEL, anchor="end", mono=True)
        for tok in r["pin_event_gaps_cycles"].split():
            g, n = (int(v) for v in tok.split("x"))
            rad = 3 + 2.2 * math.log2(n + 1)
            s.add(f'<circle cx="{lx(g):.1f}" cy="{y + 17}" r="{rad:.1f}" fill="{CYAN}" opacity="0.75"/>')
    s.text(40, H - 34, "Dot area grows with the number of occurrences. UART RX is input-driven (no fixed output "
           "gaps); the prototype edge_timed_release.morph", 11.5, STEEL)
    s.text(40, H - 16, "uses an older EDGE syntax and is skipped by the audit. Source: reports/protocol-benchmarks.csv "
           "(rows firmware_audit).", 11.5, STEEL)
    return s.save("firmware-audit.svg")


def main():
    for fn in (heatmap, memory, windows, firmware_audit):
        p = fn()
        print(f"{p.name:30s} {p.stat().st_size / 1024:6.1f} KiB")


if __name__ == "__main__":
    main()
