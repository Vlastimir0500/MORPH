# Final engineering report

Branch `competition/morph-x-final`, based on `1290ce4`. Period: December
2026. Not yet pushed or run in CI.

## 1. Objective and outcome

**Objective.** Strengthen the competition entry where it is judged hardest,
on flexibility and on the design and verification method, without putting
the fabrication-ready design at risk.

**Outcome.**

| Goal | Result |
|:--|:--|
| Keep the signed-off design intact | ✔ RTL, TT sources and protected files byte-identical to `1290ce4` |
| Show flexibility beyond the original protocol set | ✔ 5 post-freeze protocols, verified on the signed-off netlist |
| New design methodology | ✔ certificate-producing timing synthesizer (`compiler/morph_temporal.py`) |
| New verification methodology | ✔ timing theorems T1–T5 proved on the production RTL; mutation-tested analyzer; formal negative controls |
| Quantified limits | ✔ 108-cell feasibility frontier with machine-checked reasons |
| Complete document set | ✔ 13 deliverables (§6) |
| CI evidence for this branch | ✘ pending: needs the owner's approval to push |

## 2. Work performed

1. **Baseline.** Identified the latest fully qualified commit, `1290ce4`,
   whose CI run `44727701671` was all green. Downloaded and inspected the
   signoff artifacts, re-ran the full local regression, and created an
   isolated worktree.
2. **Analyzer.** Built a symbolic executor over the real V2 semantics, with
   affine times, three-valued data, edge-latency variables, exact loops and
   periodicity detection. It is validated against the cycle model by 1,062
   tests. A mutation campaign found two weak spots in the test suite (loop
   exit, LOOP target = pc). A third (SAMPLE data reaching DRIVE_SHIFT) was
   found after a test redesign. New tests were added for all three, and the
   final score is 8/8.
3. **Synthesizer.** Bounds propagation, branch and bound with an admissible
   error bound, anytime budgets, minimal infeasible cores, and independent
   re-checking of certificates.
4. **Post-freeze protocols.** Templates and specs for WS2812B, DMX512,
   1-Wire and Manchester, with independent decoders and a reactive 1-Wire
   slave. The protocols were run on the RTL and on the signed-off netlist.
5. **Formal.** Wrote T1–T5 with 18 supporting lemmas, k-induction, covers
   and negative controls, and added them to CI.
6. **Benchmarks, figures, demo, CI integration, documentation.**

## 3. Problems met and how they were resolved

| Problem | Resolution |
|:--|:--|
| Gate-level simulation of IHP cells gave all-X outputs | Root cause: Icarus 12 does not drive `$setuphold` delayed nets. Switched to Icarus ≥ 13; the runner now checks the version. |
| 1-Wire template overflowed 64 words | Replaced straight-line delays with loop-based delays |
| 1-Wire write-1 window reported infeasible | A spec bug, not a hardware limit: the window crossed slot boundaries. Fixed with data-qualified tags (`[msb]`). The certificate's minimal core pointed straight at it. |
| WS2812B infeasible at 100 MHz | Reset loop saturated; the WAIT count per loop body is now adaptive |
| Solver hit its node limit in the frontier sweep | Made the solver anytime. Budget exhaustion is now reported as UNDECIDED or SUBOPTIMAL, never as a proof. |
| Path-matching tests failed on non-terminating programs | Replaced them with a guided replay through the analyzer's own transition function |
| ABC PDR did not finish the temporal proof | Added phase lemmas, which made the property set 8-inductive; k-induction proves it in 2 s |
| A negative control returned UNKNOWN (counterexample beyond depth) | Replaced it with an equivalent short-trace control; documented |
| The `analyze`, `synth` and `check` commands of `morph_temporal.py` crashed (found while checking the README commands) | The analyzer's control-path class `Path` shadowed `pathlib.Path` inside the CLI handlers. They now use `pathlib.Path` explicitly, and `test_cli_analyze_synth_check` runs all three commands. The library API, the tests and the certificates were not affected. |

## 4. Remaining risks and open items

* **CI not run for this branch.** The workflow changes add steps that have
  never executed on GitHub. The main risk is the gate-level step after the
  Tiny Tapeout `gl_test` action, which depends on the action leaving Icarus,
  the PDK and cocotb installed in the job. If it fails, the evidence from the
  local frozen-netlist run stands, but the CI evidence must be fixed before
  merging.
* The PDR engine did not complete. Only k-induction proves T1–T5.
* Agreement between the analyzer and the RTL rests on tests. A proof is
  future work.
* No silicon.
* Physical layers (RS-485 for DMX512, level shifting, pull-ups) are outside
  the scope of what was verified.

## 5. Self-review by three reviewers

Before finishing, three review passes were made, each from a different
reviewer's point of view. Every finding was either fixed or documented.

**Reviewer 1: competition judge (flexibility and write-up)**

| Finding | Disposition |
|:--|:--|
| 13 documents: a judge needs one entry point and a reading order | fixed: `COMPETITION_SUBMISSION.md` with a time-boxed reading path; README and SUBMISSION.md link to it |
| Four of the five new protocols are output-only encoders | accepted and stated. 1-Wire is the bidirectional, reactive case; the table lists the evidence level per protocol |
| Payloads are compiled into the image, with no runtime data path | documented in PRIOR_ART_COMPARISON §4 |

**Reviewer 2: formal-methods reviewer**

| Finding | Disposition |
|:--|:--|
| A 2-second unbounded proof looks too easy: is it vacuous? | 6 covers reached; 7 negative controls refuted; the only assumption is reset in cycle 0 |
| Lemmas could hide assumptions | they are assertions, proved together with the theorems, not `assume`s |
| The T2 claim "{2} ∪ [4, ∞)" goes beyond what the monitor checks | the report separates the RTL-proved part (no 1, no 3) from the paper proof (all g ≥ 4 occur) |
| The start-up guards in T3/T4 were not documented | fixed in FORMAL_VERIFICATION_REPORT §5 |
| T2 was presented as new, but the 1/3-gap rule already existed | fixed: RESEARCH_NOVELTY and MATHEMATICAL_MODEL credit the earlier empirical rule |

**Reviewer 3: skeptical hardware engineer**

| Finding | Disposition |
|:--|:--|
| DMX512 is an RS-485 bus: "DMX512 support" overclaims | fixed: every mention now says logic level only, with an external transceiver |
| Gate-level runs are zero-delay functional runs, not timing simulation | stated in PHYSICAL_QUALIFICATION; timing rests on signoff STA |
| The Fmax extrapolation from WNS is crude | labelled as an estimate everywhere; frontier columns above 74.6 MHz flagged |
| "10 Mb/s Manchester impossible" at 100 MHz is template-relative | fixed: BENCHMARK_RESULTS separates ISA-wide impossibility (L2) from template-relative results |
| The 1-Wire demo ROM byte 0x5A is bit-symmetric, so it hides LSB-first reversal | fixed: the demo uses 0x28 |

## 6. Deliverables

| File | Content |
|:--|:--|
| [MORPH_FINAL_AUDIT.md](MORPH_FINAL_AUDIT.md) | baseline, findings, changes |
| [COMPETITION_REQUIREMENTS.md](COMPETITION_REQUIREMENTS.md) | rules, compliance matrix, owner actions |
| [RESEARCH_NOVELTY.md](RESEARCH_NOVELTY.md) | question, scored candidates, contributions |
| [PRIOR_ART_COMPARISON.md](PRIOR_ART_COMPARISON.md) | PIO, PRU, FlexIO, XMOS XTA, FlexPRET, PTA |
| [MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md) | theorems, lemmas, solver, certificates |
| [ARCHITECTURE_SPECIFICATION.md](ARCHITECTURE_SPECIFICATION.md) | hardware and toolchain |
| [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md) + [benchmark_results.csv](benchmark_results.csv) | results with evidence classes |
| [FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md) | proofs, covers, controls, limits |
| [PHYSICAL_QUALIFICATION.md](PHYSICAL_QUALIFICATION.md) | frozen-hardware decision and signoff data |
| [DEMONSTRATION_GUIDE.md](DEMONSTRATION_GUIDE.md) | demo, reproduction, video script |
| [COMPETITION_SUBMISSION.md](COMPETITION_SUBMISSION.md) | entry write-up |
| this file | campaign report |
