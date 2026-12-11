"""Reproducible MORPH benchmark suite.

Writes benchmark_results.csv (machine readable) and
build/benchmarks/benchmarks.json.  Every row states its evidence class:

  model      - cycle-accurate reference model / temporal analyzer (exact)
  synthesis  - solver result, independently re-checked by certificate checker
  signoff    - post-route OpenROAD/LibreLane report of Tiny Tapeout run
               44727701671 (commit 1290ce4); estimates, not silicon
  published  - architecture facts from vendor documentation (not measured here)

Run:  python3 scripts/morph_benchmarks.py
"""

import csv
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "sim"))

from morph_assembler_v2 import assemble  # noqa: E402
from morph_postfreeze import dmx512, manchester, onewire, ws2812  # noqa: E402
from morph_temporal import Explorer, check_certificate, quantization_profile, synthesize  # noqa: E402

CLOCKS_MHZ = [1, 2, 4, 5, 8, 10, 12, 16, 20, 25, 32, 40, 48, 50, 60, 66, 75, 100]
FROZEN_SIGNOFF = {
    "commit": "1290ce43340776ee7572a82d46e6abbf18121240",
    "run": "https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671",
    "die_area_um2": 1225260,
    "stdcell_area_um2": 178938,
    "stdcell_utilization": 0.148106,
    "stdcell_instances": 9409,
    "sequential_cells": 1405,
    "setup_wns_ns": {"slow_1p08V_125C": 6.595, "typ_1p20V_25C": 8.581, "fast_1p32V_m40C": 9.671},
    "hold_wns_ns": {"fast_1p32V_m40C": 0.102},
    "clock_period_ns": 20.0,
    "power_total_w_at_50mhz": 0.008028,
    "drc_errors": 0, "lvs_errors": 0, "antenna_violations": 0,
}

FRONTIER = {
    "WS2812B (2 LEDs)": lambda f: ws2812([0x12, 0x34, 0x56, 0xA5, 0x0F, 0xF0], f),
    "DMX512 (6 slots)": lambda f: dmx512([0x00, 0xFF, 0x80, 0x01, 0x7E, 0xC3], f),
    "1-Wire READ ROM": lambda f: onewire(0x33, f),
    "Manchester 1 Mb/s exact (1 B)": lambda f: manchester([0xA5], 1e6, f, "exact"),
    "Manchester 1 Mb/s compact (4 B)": lambda f: manchester([0xA5, 0x3C, 0x0F, 0xF0], 1e6, f, "compact"),
    "Manchester 10 Mb/s exact (1 B)": lambda f: manchester([0xA5], 10e6, f, "exact"),
}


def classify(cert):
    if cert["status"] == "FEASIBLE":
        return "feasible"
    if cert.get("resource", {}).get("passed") is False:
        return "memory"
    return "timing"


def frontier_rows():
    rows = []
    for name, builder in FRONTIER.items():
        for mhz in CLOCKS_MHZ:
            f = mhz * 1e6
            template, spec = builder(f)
            t0 = time.perf_counter()
            cert = synthesize(template, spec, f)
            dt = time.perf_counter() - t0
            check = check_certificate(cert)
            rows.append({
                "benchmark": "feasibility_frontier",
                "subject": name,
                "clock_mhz": mhz,
                "result": classify(cert),
                "program_words": cert["resource"]["program_words"],
                "max_target_error_cycles": cert.get("max_abs_target_error_cycles", ""),
                "max_target_error_ns": (round(cert["max_abs_target_error_cycles"] * 1e3 / mhz, 1)
                                        if cert["status"] == "FEASIBLE" else ""),
                "solver_seconds": round(dt, 4),
                "certificate_rechecked": check["verified"],
                "core": ";".join(c["constraint"] for c in cert.get("core", [])),
                "evidence": "synthesis",
            })
    return rows


def firmware_rows():
    rows = []
    for path in sorted((ROOT / "protocols").glob("*.morph")):
        try:
            words = assemble(path.read_text())
        except Exception as exc:  # e.g. V1-format files
            rows.append({"benchmark": "firmware_audit", "subject": path.name, "result": f"skip: {exc}",
                         "evidence": "model"})
            continue
        t0 = time.perf_counter()
        paths = Explorer(words).explore()
        dt = time.perf_counter() - t0
        profile = quantization_profile(paths)
        const_gaps = sorted(int(k) for k in profile if k.isdigit())
        rows.append({
            "benchmark": "firmware_audit",
            "subject": path.name,
            "program_words": len(words),
            "paths": len(paths),
            "outcomes": "/".join(sorted({p.outcome for p in paths})),
            "pin_event_gaps_cycles": " ".join(f"{g}x{profile[str(g)]}" for g in const_gaps),
            "min_gap_cycles": const_gaps[0] if const_gaps else "",
            "analysis_seconds": round(dt, 4),
            "result": "analyzed",
            "evidence": "model",
        })
    return rows


def uart_rows():
    """Exact baud rate of the shipped UART TX firmware at candidate clocks."""
    words = assemble((ROOT / "protocols" / "v2_uart_tx_a5.morph").read_text())
    (path,) = Explorer(words).explore()
    bit_cycles = int(min(k for k in quantization_profile([path]) if k.isdigit()))
    rows = []
    for mhz in (48, 50, 50.0016):
        baud = mhz * 1e6 / bit_cycles
        rows.append({"benchmark": "uart_tx_exact_rate", "subject": "v2_uart_tx_a5.morph", "clock_mhz": mhz,
                     "bit_cycles": bit_cycles, "baud": round(baud, 1),
                     "error_vs_115200_pct": round(100 * (baud / 115200 - 1), 3), "evidence": "model"})
    return rows


def silicon_rows():
    s = FROZEN_SIGNOFF
    rows = []
    for corner, wns in s["setup_wns_ns"].items():
        path = s["clock_period_ns"] - wns
        rows.append({"benchmark": "signoff_timing", "subject": corner, "setup_wns_ns": wns,
                     "reg_to_reg_path_ns": round(path, 3),
                     "fmax_estimate_mhz": round(1e3 / path, 1), "evidence": "signoff"})
    rows.append({"benchmark": "signoff_area", "subject": "8x4 tiles", "die_area_um2": s["die_area_um2"],
                 "stdcell_area_um2": s["stdcell_area_um2"], "utilization": s["stdcell_utilization"],
                 "stdcell_instances": s["stdcell_instances"], "sequential_cells": s["sequential_cells"],
                 "evidence": "signoff"})
    rows.append({"benchmark": "signoff_power", "subject": "OpenROAD estimate @50 MHz",
                 "power_mw": round(s["power_total_w_at_50mhz"] * 1e3, 3),
                 "energy_per_instruction_pj": round(s["power_total_w_at_50mhz"] / 25e6 * 1e12, 1),
                 "evidence": "signoff"})
    return rows


def main():
    out_dir = ROOT / "build" / "benchmarks"
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = firmware_rows() + uart_rows() + frontier_rows() + silicon_rows()
    fields = []
    for r in rows:
        for k in r:
            if k not in fields:
                fields.append(k)
    # wall-clock timings vary between machines: JSON only, CSV stays byte-stable
    volatile = {"solver_seconds", "analysis_seconds"}
    fields = [f for f in fields if f not in volatile]
    with open(ROOT / "benchmark_results.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=fields, extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    (out_dir / "benchmarks.json").write_text(json.dumps({"signoff": FROZEN_SIGNOFF, "rows": rows}, indent=2))
    # compact console summary of the frontier
    print("feasibility frontier (F=feasible, T=timing-infeasible, M=memory-infeasible):")
    print(" " * 34 + " ".join(f"{m:>4}" for m in CLOCKS_MHZ))
    for name in FRONTIER:
        cells = [r for r in rows if r.get("subject") == name and r["benchmark"] == "feasibility_frontier"]
        print(f"{name:34s}" + " ".join(f"{r['result'][0].upper():>4}" for r in cells))
    bad = [r for r in rows if r.get("certificate_rechecked") is False]
    print(f"rows={len(rows)} certificates_not_rechecked={len(bad)}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
