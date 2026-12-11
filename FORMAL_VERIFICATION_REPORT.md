# Formal verification report

All results below were reproduced locally on 2026-12-11 with oss-cad-suite
(Yosys 0.69, SymbiYosys, bitwuzla, yices, ABC). CI runs the same scripts in
`.github/workflows/morph-formal-qualification.yml`. This branch has not yet
run in CI; see [COMPETITION_SUBMISSION.md](COMPETITION_SUBMISSION.md) for the
evidence that still has to be collected.

## 1. Subject under proof

Every proof is about the **unmodified production engine**
`rtl/morph_engine_v2.sv` (sha256 `ebaad3f7…0895de98`, protected).
`formal/temporal/make_proof_copy.py` checks that hash, then writes a copy into
`build/` with a single `` `include "temporal_props.svh" `` before
`endmodule`. The include contains only monitor registers, `assert`, `assume`
and `cover` under `ifdef FORMAL`. The only assumption is that reset is
asserted in the first cycle (`f_init → !rst_n`). Inputs `pin_in`,
`program_mode`, `rst_n` and the program-memory write port are otherwise
unconstrained in every cycle, so the program memory may hold any of the
2^1024 possible images.

## 2. Results

| Suite | Engine | Result | Time |
|:--|:--|:--|:--|
| Existing: top-level output gating | abc pdr | PASS (unchanged) | ~s |
| Existing: fault releases `pin_oe` | abc pdr | PASS (unchanged) | ~s |
| **New: temporal T1–T5, 29 assertions** | smtbmc/bitwuzla k-induction | **PASS** (base case 12, induction at depth 8) | 2 s |
| **New: 6 reachability covers** | smtbmc/yices | **PASS** (all reached, steps 5–8) | <1 s |
| **New: 7 negative controls** | smtbmc/bitwuzla | **7/7 refuted** (each yields a counterexample) | 7 s |
| New: temporal T1–T5 | abc pdr | **not completed**; see §5 | — |

Command: `bash formal/temporal/run.sh`. It exits non-zero unless all of the
above, except PDR, hold.

## 3. Theorems

The precise statements are in [MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md).
The property names are in `formal/temporal/temporal_props.svh`.

| Id | Statement | Assertions |
|:--|:--|:--|
| T1 | step cost: 2; WAIT n → n+2; EDGE → k+2, 1 ≤ k ≤ timeout | `T1_wait_cost`, `T1_unit_cost`, `T1_edge_min`, `T1_edge_max` |
| T2 | fault-free gaps between output changes are never 1 or 3 cycles | `T2_no_gap_1`, `T2_no_gap_3` |
| T3 | one reset / program-mode cycle fixes all 14 execution registers | `T3_reset` |
| T4 | EDGE successor executes exactly 4 clocks after the new level is sampled | `T4_edge_level_new`, `T4_edge_level_old` |
| T5 | WAIT leaves its wait state within 256 cycles; bounded EDGE within 127 | `T5_wait_bounded`, `T5_edge_bounded` |
| lemmas | phase relation between the monitor and `wait_count`; synchronizer history | 18 `L_*` assertions, each also proved |

The lemmas are not extra assumptions. They are assertions, and they are
proved together with the theorems. They make the property set inductive,
which is why the proof is unbounded and still fast.

## 4. Non-vacuity and sensitivity

**Covers** show that the interesting situations are reachable:

| Cover | Reached at step |
|:--|:--|
| `C_gap2` (two output changes 2 cycles apart) | 5 |
| `C_edge_exec` (instruction after an EDGE executes) | 5 |
| `C_gap3_with_fault` (gap 3 needs a fault) | 6 |
| `C_gap4` | 7 |
| `C_wait_exec` (instruction after `WAIT 3` executes) | 7 |
| `C_gap5` | 8 |

**Negative controls** (`formal/temporal/negative_controls.py`) each replace
one theorem with a false neighbour, then run the same flow, which must find a
counterexample:

| Control | Change | Result |
|:--|:--|:--|
| `wait_cost_off_by_one` | WAIT n costs n+3 | refuted |
| `unit_cost_is_one` | unit cost 1 | refuted |
| `edge_min_four` | EDGE costs ≥ 4 | refuted |
| `gap_two_impossible` | gap 2 forbidden | refuted |
| `gap_three_without_fault_hypothesis` | T2 without "fault-free" | refuted |
| `edge_latency_three` | edge latency 3 | refuted |
| `edge_timeout_bound_one_less` | EDGE ≤ timeout+1 | refuted |

A first version of the last control checked T5's absolute bound of 127
against 126. That counterexample needs about 130 cycles, longer than the
depth-12 base case, so the result was UNKNOWN rather than a counterexample.
It was replaced by the off-by-one check on `T1_edge_max`, which states the
same bound relative to the encoded timeout and has a short counterexample.
T5 itself is still proved by induction.

## 5. Honest limits

* **PDR did not finish.** The first attempt had no lemmas. It ran for 15
  minutes without a result and was stopped. With the lemmas, ABC PDR had
  proved 21 of the 29 assertions after about 2 minutes and was still working
  on 8 when it was stopped. That run was cut short by an operator mistake: a
  second run was started in the same output directory. PDR is therefore
  reported as *not completed*. It can be run with `MORPH_TEMPORAL_PDR=1`.
  The k-induction proof is complete on its own.
* **Start-up guards.** T3 is checked from the second cycle and T4 from the
  sixth. Before that, the monitor's input history registers are not filled
  yet. T1, T2 and T5 hold from the first execution step.
* **Scope.** The theorems are about the engine module. The output gating at
  the top level is covered by the existing gating proof. The trace-capture
  block and the Tiny Tapeout wrapper are not covered by T1–T5.
* **Abstraction.** The proofs are about RTL semantics at the clock level.
  They do not cover metastability (the two-flop synchronizer is modelled as
  ideal), analogue pin behaviour, or timing closure. Timing closure is
  covered by static timing analysis in [PHYSICAL_QUALIFICATION.md](PHYSICAL_QUALIFICATION.md).
* **Model and netlist.** The equivalence of the reference model, the RTL and
  the gate-level netlist is established by simulation, not by formal
  equivalence checking.

## 6. Earlier formal work, unchanged

`formal/qualification/` still proves output gating and fault release with ABC
PDR. Both pass on this branch with unchanged scripts.
