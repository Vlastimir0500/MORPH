"""Negative controls for the temporal proof.

Each control replaces one proved statement by a false neighbour (off by one
cycle, or claiming an impossible gap) and runs the same k-induction flow.
Every control must FAIL with a counterexample; a control that passes would
mean the proof set-up cannot tell true from false statements.

    python3 formal/temporal/negative_controls.py
"""

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROPS = ROOT / "formal/temporal/temporal_props.svh"
WORK = ROOT / "build/formal/temporal_negative"

CONTROLS = [
    ("wait_cost_off_by_one",
     "T1_wait_cost: assert (f_since_exec == {2'b00, f_prev_ir[7:0]} + 10'd2);",
     "T1_wait_cost: assert (f_since_exec == {2'b00, f_prev_ir[7:0]} + 10'd3);"),
    ("unit_cost_is_one",
     "T1_unit_cost: assert (f_since_exec == 10'd2);",
     "T1_unit_cost: assert (f_since_exec == 10'd1);"),
    ("edge_min_four",
     "T1_edge_min: assert (f_since_exec >= 10'd3);",
     "T1_edge_min: assert (f_since_exec >= 10'd4);"),
    ("gap_two_impossible",
     "T2_no_gap_3: assert (f_since_chg != 3'd3);",
     "T2_no_gap_3: assert (f_since_chg != 3'd2);"),
    ("gap_three_without_fault_hypothesis",
     "if (f_chg && !fault && f_since_chg != 3'd7) begin",
     "if (f_chg && f_since_chg != 3'd7) begin"),
    ("edge_latency_three",
     "T4_edge_level_new: assert (f_in4[f_edge_pin] == f_prev_ir[0]);",
     "T4_edge_level_new: assert (f_in3[f_edge_pin] == f_prev_ir[0]);"),
    # Tightness of the timeout bound.  (T5's absolute 127 bound has a
    # ~130-cycle counterexample, beyond this depth-12 base case, so the
    # off-by-one check is made on T1_edge_max, which a short trace reaches.)
    ("edge_timeout_bound_one_less",
     "T1_edge_max: assert (f_since_exec <= {3'b000, f_prev_ir[7:1]} + 10'd2);",
     "T1_edge_max: assert (f_since_exec <= {3'b000, f_prev_ir[7:1]} + 10'd1);"),
]

SBY = """[options]
mode prove
depth 12

[engines]
smtbmc bitwuzla

[script]
read -formal -sv -D FORMAL morph_temporal_engine_proof.sv
prep -top morph_temporal_engine
chformal -lower

[files]
{src}
{props}
"""


def main():
    src = ROOT / "build/formal/temporal_src/morph_temporal_engine_proof.sv"
    if not src.exists():
        subprocess.run([sys.executable, str(ROOT / "formal/temporal/make_proof_copy.py"),
                        str(src.parent)], check=True)
    text = PROPS.read_text()
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir(parents=True)
    failures = 0
    for name, old, new in CONTROLS:
        if text.count(old) != 1:
            print(f"{name}: anchor not found exactly once", file=sys.stderr)
            failures += 1
            continue
        d = WORK / name
        d.mkdir()
        (d / "temporal_props.svh").write_text(text.replace(old, new))
        (d / "control.sby").write_text(SBY.format(src=src, props=d / "temporal_props.svh"))
        subprocess.run(["sby", "-f", "-d", str(d / "run"), str(d / "control.sby")],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        status = (d / "run/status").read_text().split()[0] if (d / "run/status").exists() else "ERROR"
        ok = status == "FAIL"
        failures += not ok
        print(f"{name:40s} {status:6s} {'refuted as expected' if ok else 'NOT REFUTED'}")
    print(f"negative controls: {len(CONTROLS) - failures}/{len(CONTROLS)} refuted")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
