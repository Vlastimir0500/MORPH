# Competition requirements and compliance

Competition: Jane Street × Tiny Tapeout **Protocol Emulator ASIC
Competition**. Deadline **18 January 2027, 23:59 AoE**. About four winners
get space on the IHP SG13CMOS5L shuttle in March 2027; results are expected
in early February 2027.

Sources, read on 2026-12-11:

* https://blog.janestreet.com/protocol-emulator-asic-competition/
* https://tinytapeout.com/competitions/jane-street-tt-protocol-emulator/

Paraphrased below. If anything conflicts, the official pages win; they
should be re-read before submission.

## 1. Judging criteria

| Criterion (official) | How MORPH addresses it | Evidence |
|:--|:--|:--|
| **Flexibility** (primary): reprogrammable for protocols it was not designed for | Five protocols written after signoff, derived from public specs by a synthesizer and verified on the signed-off netlist. A 108-cell feasibility frontier says exactly where the design stops. | [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md) §1–2 |
| Protocols demonstrated | UART TX/RX, SPI modes 0–3, I2C (pre-existing). WS2812B, DMX512, 1-Wire READ ROM, Manchester ×2 (new). | `protocols/`, `protocols/postfreeze/` |
| Unique architecture | A deterministic 2-cycle sequencer whose timing model is a proved theorem; a trace-capture block | [ARCHITECTURE_SPECIFICATION.md](ARCHITECTURE_SPECIFICATION.md) |
| Design and verification approach (novel methods especially valued) | Proof of RTL timing, certificate-producing synthesis, independent re-checks, mutation and negative controls | [FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md), [MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md) |
| Write-up (weighted heavily) | This document set; [COMPETITION_SUBMISSION.md](COMPETITION_SUBMISSION.md) is the entry point | — |

## 2. Submission contents

| Requirement | Status | Where / blocker |
|:--|:--|:--|
| Public open-source repository | ✔ repository is public, Apache-2.0 | `LICENSE`. **This branch is not yet pushed**; needs the owner's decision. |
| RTL | ✔ | `rtl/`, `tinytapeout-template-v2/src/` |
| Tests | ✔ | `sim/` (1,409), cocotb (31 + 5) |
| Passing Tiny Tapeout GDS and precheck | ✔ at `1290ce4`, run `44727701671` | **Pending for this branch's CI run.** RTL and TT sources are byte-identical to `1290ce4`. |
| Architecture and ISA documentation | ✔ | `docs/isa_v2.md`, ARCHITECTURE_SPECIFICATION.md |
| Assembler / toolchain with examples | ✔ | `compiler/`, `protocols/`, `scripts/morph_demo.py` |
| Verification write-up | ✔ | FORMAL_VERIFICATION_REPORT.md, BENCHMARK_RESULTS.md |
| Gate-level simulation (recommended) | ✔ | existing GL job; new post-freeze GL on this run's netlist and on the frozen netlist |
| Video (optional) | ✘ not produced | Needs the owner to record. A script is in [DEMONSTRATION_GUIDE.md](DEMONSTRATION_GUIDE.md) §3. |
| Disclosure of AI use | ✔ updated | [docs/AI_ASSISTANCE_DISCLOSURE.md](docs/AI_ASSISTANCE_DISCLOSURE.md) |
| Submission form | ✘ **not available** | Not posted when the official page was checked. Submitting is reserved to the owner. |

## 3. Tiny Tapeout technical constraints

| Constraint | Status |
|:--|:--|
| IHP SG13CMOS5L, tile allocation 8×4 | ✔ unchanged |
| Top module (as declared in `info.yaml`), standard TT pinout | ✔ unchanged |
| `info.yaml` valid; precheck passes | ✔ at `1290ce4` |
| Clock: design constrained to 20 ns | ✔ setup slack ≥ 6.595 ns at every corner |

## 4. Actions reserved to the owner

1. Approve pushing `competition/morph-x-final` and opening a pull request,
   so that CI produces exact-commit evidence for this branch.
2. Decide whether to merge it into the default branch before the deadline.
3. Record the optional video.
4. Fill in and send the official submission form once it is published.
   Questions go to asic-competition@janestreet.com.
