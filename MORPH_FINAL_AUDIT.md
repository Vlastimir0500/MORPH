# MORPH final audit

Audit date: 2026-12-11. Auditor: the repository owner with AI assistance
([docs/AI_ASSISTANCE_DISCLOSURE.md](docs/AI_ASSISTANCE_DISCLOSURE.md)).

## 1. Baseline identified

| Item | Value |
|:--|:--|
| Default branch | `submission/morph-x-2027` |
| Qualified commit | `1290ce43340776ee7572a82d46e6abbf18121240` (tagged locally `morph-x-qualified-baseline-1290ce4`) |
| Engineering CI at that commit | run `44727701671`, 2026-11-20: rtl-regression, tinytapeout-rtl, gds, physical-signoff, gate-level-test and precheck all passed |
| Formal CI at that commit | passed |
| Protected RTL | `rtl/morph_engine_v2.sv` sha256 `ebaad3f7…0895de98` ✔ matches |
| Protected firmware | `protocols/v2_uart_rx_a6.hex` sha256 `5a61cb59…2ac5a` ✔ matches |

Baseline re-run locally before any change:

| Check | Result |
|:--|:--|
| `pytest -q sim` | 321 passed |
| cocotb top-level suite | 31 / 31 |
| `scripts/audit_submission.py` | AUDIT PASSED |
| `scripts/morph_x_m6_release.py audit --strict` | completed; no files removed |
| `formal/qualification/run.sh` | gating PASS, fault PASS |

CI artifacts of run `44727701671` were downloaded and inspected: the GDS
logs, the TT submission, precheck reports, the physical-signoff gate,
gate-level results and synthesis. The metrics are in
[PHYSICAL_QUALIFICATION.md](PHYSICAL_QUALIFICATION.md).

## 2. Findings

| # | Finding | Severity | Action |
|:--|:--|:--|:--|
| F1 | The UART TX image runs at a 436-cycle bit period: 114,679 baud at 50 MHz, −0.45 % from 115,200. The documentation said "115200". | low: inside UART tolerance | Measured exactly and documented; firmware left unchanged |
| F2 | The I2C images have uneven SCL phases (62/64/66/68 cycles) | informational: I2C timing is minimum-only | documented |
| F3 | `src/config.json` `VERILOG_FILES` omits `morph_x_trace_capture.sv` | none: the TT flow's generated `user_config.json` includes all three files, and the GDS contains the capture block | documented, no change |
| F4 | `protocols/edge_timed_release.morph` uses V1 syntax and does not assemble with the V2 assembler | low | reported as "skip" by the audit, not hidden |
| F5 | Gate-level simulation with Icarus 12 leaves every IHP flop at X (`$setuphold` delayed nets are not driven) | tooling | the new GL flow requires Icarus ≥ 13 and checks the version; the TT action already installs 13 |
| F6 | No existing proof covered timing; the two formal proofs were safety-only | gap | T1–T5 added ([FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md)) |
| F7 | Protocol flexibility was demonstrated only for protocols designed together with the hardware | gap against the main criterion | five post-freeze protocols added and verified on the signed-off netlist |

## 3. Changes made on `competition/morph-x-final`

No file under `rtl/`, `tinytapeout-template-v2/src/` or `info.yaml` was
modified, and no evidence file was deleted. New:

| Path | Purpose |
|:--|:--|
| `compiler/morph_temporal.py` | exact temporal analyzer, synthesizer, certificate checker |
| `compiler/morph_postfreeze.py` | WS2812B / DMX512 / 1-Wire / Manchester templates and specs |
| `protocols/postfreeze/` | certified images: `.tmorph`, `.morph`, `.hex`, `.certificate.json` |
| `sim/test_morph_temporal.py`, `sim/test_morph_postfreeze.py`, `sim/morph_protocol_decoders.py` | 1,087 new tests, decoders, reactive 1-Wire slave |
| `tinytapeout-template-v2/test/test_postfreeze.py` | cocotb post-freeze suite (RTL and GL) |
| `qualification/frozen-1290ce4/` | signed-off gate-level netlist, gzip |
| `scripts/run_postfreeze_hw.sh` | RTL / frozen-netlist runner |
| `formal/temporal/` | T1–T5 properties, proof-copy generator, runner, negative controls |
| `scripts/morph_benchmarks.py`, `scripts/morph_figures.py`, `scripts/morph_demo.py` | benchmarks, figures, demo |
| `benchmark_results.csv`, `competition/figures/` | generated results |
| root `*.md` deliverables | this document set |

Modified: `.github/workflows/morph-engineering.yml` and
`morph-formal-qualification.yml` now run the new gates, in addition to the
existing ones and without weakening them. `docs/AI_ASSISTANCE_DISCLOSURE.md`
has been expanded.

## 4. State after the changes, local

| Check | Result |
|:--|:--|
| `pytest -q sim` | 1,408 passed |
| cocotb post-freeze, RTL / signed-off netlist | 5/5, 5/5 |
| temporal formal: proof / covers / negative controls | PASS / 6 of 6 / 7 of 7 |
| existing formal | gating PASS, fault PASS |
| `audit_submission.py` | AUDIT PASSED |
| `morph_x_m6_release.py audit --strict` | completed |
| benchmark CSV regenerated twice | byte-identical |

## 5. Open items

* No CI run exists for this branch yet; it has not been pushed. The
  workflow edits have been reviewed, but they have not been executed on
  GitHub.
* The PDR engine did not complete the temporal proof. k-induction did.
* The video and the submission form need the owner (see
  [COMPETITION_REQUIREMENTS.md](COMPETITION_REQUIREMENTS.md) §4).
