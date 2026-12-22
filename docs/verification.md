# Verification

MORPH is checked in layers. Each layer tests a different claim, and none stands in for another.

![Layers of evidence and what each one establishes](../assets/verification-pipeline.svg)

| Layer | Claim | Method | Result |
|:--|:--|:--|:--|
| Tools and model | Compilers, model and analyzer agree | pytest | 1,409 passed (with the row below) |
| Model against RTL | State and pins match on every cycle | Verilator differential tests | Included above |
| Top level | Programs run through the real pin interface | cocotb and Icarus Verilog | 31 passed |
| Synthesized protocols | Pins match the model and a protocol decoder accepts them | cocotb on RTL and on the signed-off netlist | 5 passed on each |
| Trace contracts | The TraceForge checker accepts valid frames and rejects corrupted ones | unittest | 11 passed |
| Timing | The cost model holds for every program | Formal, k-induction | 29 assertions proved |
| Safety | Faults release the pins; output gating holds | Formal, PDR | 2 proved |
| Layout | Rules, connectivity and timing are clean | LibreLane signoff and Tiny Tapeout precheck | Passed at `1290ce4` |

These are 1,461 test runs in total: 1,409 with pytest, 31 at the top level, 5 protocols on each of two hardware descriptions, and 11 trace contract tests. Formal results are counted separately.

## Checking the checks

A passing test proves little if it could not have failed.

- **Reachability.** Six cover properties show that the situations in the theorems can occur.
- **Negative controls.** Seven deliberately false variants of the theorems must be refuted. All seven are.
- **Mutation.** Eight faults were seeded into the analyzer during development, and the test suite detected all eight.
- **Independent recheck.** A certificate is validated by running the program on the reference model. The solver that produced it is not trusted. Infeasible results are rechecked by enumeration.
- **Independent decoding.** Decoders are written from the protocol specifications, not from the programs.

## Running the suites

| Command | Runs |
|:--|:--|
| `make test` | pytest (model, compiler, RTL differential) and trace contract tests |
| `make cocotb` | Top-level cocotb suite |
| `make protocols` | Synthesized protocols on RTL and on the signed-off netlist |
| `make formal` | Safety and timing proofs, covers, negative controls |
| `make audit` | Protected hashes, required files, documentation links |

[Reproducibility](reproducibility.md) lists the required tools.

## Continuous integration

| Workflow | Job | Purpose |
|:--|:--|:--|
| [Hardware Verification](../.github/workflows/hardware-verification.yml) | `rtl-regression` | Protected hashes, pytest, benchmark regeneration, lint, synthesis |
| | `tinytapeout-rtl` | cocotb on the RTL top level |
| | `gds` | Layout from the same sources |
| | `Post-route physical signoff` | Timing, slew, fanout, DRC, LVS and antenna reports |
| | `gate-level-test` | cocotb on the new netlist, then the protocols on the signed-off netlist |
| | `precheck` | Tiny Tapeout acceptance checks |
| [Formal Verification](../.github/workflows/formal-verification.yml) | `formal-qualification` | All proofs, covers and negative controls |

## Scope

- Agreement between the analyzer, the model and the RTL is shown by tests. It is not a formal equivalence proof.
- Gate-level simulation uses functional cell models without annotated delays. Timing closure rests on static timing analysis.
- The timing theorems cover the engine. Trace capture is covered by simulation only.
- Decoders check digital timing and data. They do not establish electrical compliance or certification.
