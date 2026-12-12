"""Summarise the CI builds the website refers to.

Input: the unpacked `tt_submission` artifacts of the two engineering runs and
the `morph-physical-signoff-gate` artifact of the later one.  GitHub deletes
artifacts after a while, so the result is stored in the repository.

    python3 scripts/export/build_qualification.py LAYOUT_DIR LATEST_DIR GATE_JSON

Writes src/data/qualification.json.
"""

import csv
import hashlib
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "src" / "data" / "qualification.json"
RUNS = {  # engineering run, formal run, commit, date
    "layout": (44727701671, 44727701632, "1290ce43340776ee7572a82d46e6abbf18121240", "2026-11-20"),
    "latest": (48825818455, 48825817776, "958614b4b82224006e5bf298905db2f79060d195", "2026-12-11"),
}


def build(root, run):
    engineering, formal, commit, date = run
    root = Path(root)
    assert json.loads((root / "commit_id.json").read_text())["commit"] == commit
    with open(root / "stats" / "metrics.csv", newline="") as f:
        m = {r[0]: r[1] for r in csv.reader(f) if len(r) == 2}
    pdk = json.loads((root / "pdk.json").read_text())
    gds, = root.glob("*.gds")
    corner = lambda key: [round(float(m[f"{key}__corner:{c}"]), 3)
                          for c in ("nom_slow_1p08V_125C", "nom_typ_1p20V_25C", "nom_fast_1p32V_m40C")]
    return {
        "run": engineering, "formalRun": formal, "commit": commit, "date": date,
        "flow": f"{pdk['FLOW_NAME']} {pdk['FLOW_VERSION']}", "pdk": pdk["PDK_VERSION"],
        "gds": hashlib.sha256(gds.read_bytes()).hexdigest(),
        "cells": int(m["design__instance__count__stdcell"]),
        "wireMm": round(float(m["route__wirelength"]) / 1000, 1),
        "setupNs": corner("timing__setup__ws"), "holdNs": round(float(m["timing__hold__ws"]), 3),
        "powerMw": round(float(m["power__total"]) * 1000, 3),
        "drc": int(m["magic__drc_error__count"]) + int(m["klayout__drc_error__count"]),
        "lvs": int(m["design__lvs_error__count"]), "antenna": int(m["route__antenna_violation__count"]),
        "diodes": int(m["antenna_diodes_count"]),
    }


def main(layout, latest, gate):
    assert json.loads(Path(gate).read_text())["status"] == "PASS"
    data = {"layout": build(layout, RUNS["layout"]), "latest": build(latest, RUNS["latest"])}
    OUT.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
    print(OUT.name, json.dumps(data, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:])
