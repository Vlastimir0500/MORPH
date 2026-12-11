# MORPH: competition submission

**Jane Street × Tiny Tapeout Protocol Emulator ASIC Competition**
Design: `tt_um_rattandeep_morph_v2`, IHP SG13CMOS5L, Tiny Tapeout 8×4 tiles.
Repository: https://github.com/Vlastimir0500/MORPH (Apache-2.0).

> **Status: draft. Not submitted.** Submission is done by the owner through
> the official form, which had not been published as of 2026-12-11.

## In one paragraph

MORPH is a small, deterministic pin sequencer: 64 words of program memory,
13 instructions, 8 pins. Its timing model is a **theorem proved on the
production RTL**. On top of that theorem sits a toolchain that takes a
protocol's published timing windows in nanoseconds and **synthesizes the
firmware**. It returns either a program with a certificate, which is checked
again by re-execution, or a **minimal proof that no program of that shape can
meet the specification**. To test the flexibility claim honestly, we froze
the hardware at a signed-off layout, then built five protocols it was never
designed for: WS2812B, DMX512, 1-Wire READ ROM with presence detection, and
two Manchester encoders. All five run cycle-for-cycle identically on the
reference model, the RTL and the **signed-off gate-level netlist**, and
independent protocol decoders accept them.

## What to look at first

| If you have… | Read / run |
|:--|:--|
| 2 minutes | [competition/figures/feasibility_frontier.svg](competition/figures/feasibility_frontier.svg) and §1 of [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md) |
| 5 minutes | `python3 scripts/morph_demo.py` ([DEMONSTRATION_GUIDE.md](DEMONSTRATION_GUIDE.md)) |
| 15 minutes | [MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md) → [FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md) |
| more | [ARCHITECTURE_SPECIFICATION.md](ARCHITECTURE_SPECIFICATION.md), [RESEARCH_NOVELTY.md](RESEARCH_NOVELTY.md), [PRIOR_ART_COMPARISON.md](PRIOR_ART_COMPARISON.md), [FINAL_ENGINEERING_REPORT.md](FINAL_ENGINEERING_REPORT.md) |

## Protocols

| Protocol | Designed with the hardware? | Evidence level |
|:--|:--|:--|
| UART TX / RX | yes | model, RTL, gate level (existing CI) |
| SPI modes 0–3 | yes | model, RTL (existing) |
| I2C write / address probe | yes | model, RTL (existing) |
| **WS2812B (2 LEDs)** | **no (post-freeze)** | certificate, model, RTL, signed-off netlist, datasheet decoder |
| **DMX512 (5 slots + start code)** | **no** | same, E1.11 decoder |
| **1-Wire READ ROM** | **no** | same, reactive slave with presence pulse |
| **Manchester 1 Mb/s (exact / compact)** | **no** | same, Manchester decoder |

## Claims, and what kind of evidence backs each

| Claim | Kind |
|:--|:--|
| Instruction cost, output-gap lattice {2} ∪ [4, ∞), 4-cycle edge latency, reset determinism, bounded waits | **formal proof** on the production RTL (k-induction, unbounded), with covers and 7 refuted negative controls |
| The analyzer agrees with the cycle model | **tests**: 1,062 tests, mutation score 8/8 |
| The five post-freeze images are correct | **simulation** on RTL and signed-off netlist, plus decoders |
| 50 MHz timing closure, slack ≥ 6.595 ns, DRC/LVS clean, precheck passed | **signoff** artifacts of CI run 44727701671 (pre-silicon) |
| 8.0 mW, ~321 pJ per instruction | **estimate** (OpenROAD power analysis) |

Not claimed: compatibility with USB, Ethernet or any other interface not
listed above; electrical physical layers (for example, DMX512 needs an
external RS-485 transceiver, and MORPH generates only its logic-level
timing); silicon behaviour; or a proof that the analyzer is sound for
every program (that agreement is test evidence; see
[MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md) §8).

## Reproduce

```bash
python3 -m pytest -q sim
bash scripts/run_postfreeze_hw.sh rtl && bash scripts/run_postfreeze_hw.sh gl
bash formal/temporal/run.sh && bash formal/qualification/run.sh
python3 scripts/morph_benchmarks.py && git diff --exit-code benchmark_results.csv
```

## AI assistance

AI tools were used, as the competition permits. The required description is
in [docs/AI_ASSISTANCE_DISCLOSURE.md](docs/AI_ASSISTANCE_DISCLOSURE.md).
