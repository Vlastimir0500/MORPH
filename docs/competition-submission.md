# Competition Submission

**Jane Street and Tiny Tapeout Protocol Emulator ASIC Competition.** Status: prepared, not yet submitted. The deadline is 18 January 2027, 23:59 AoE.

## Summary

MORPH is a protocol engine whose programs are made of time: exact waits, event-driven transitions and pin operations with a fixed cost. That cost model is proved on the RTL. A synthesizer built on it takes the timing windows of a protocol from its datasheet and returns either a program with a checkable certificate or the windows that conflict.

To test whether the design supports protocols it was not made for, the hardware was signed off first. Programs for WS2812B, DMX512, 1-Wire and Manchester were written afterwards. Their pins match the reference model on every cycle, on the RTL and on the signed-off gate-level netlist, and independent decoders accept the waveforms.

## Where to look

| Time | Start here |
|:--|:--|
| 2 minutes | [Programmable Time](programmable-time.md) and the [feasibility map](../assets/feasibility-heatmap.svg) |
| 5 minutes | `python3 scripts/protocol_demo.py` |
| 15 minutes | [Timing Model](timing-model.md) and [Formal Properties](formal-properties.md) |
| Longer | [Architecture](architecture.md), [Design Decisions](design-decisions.md), [Prior Art](prior-art.md) |

## Judging criteria

| Criterion | Response |
|:--|:--|
| Flexibility for new protocols | Five programs written after signoff and run on the signed-off netlist. A map of 108 cases shows where the architecture stops and why ([Benchmarks](benchmarks.md)) |
| Protocols demonstrated | UART, SPI modes 0–3 and I2C; WS2812B, DMX512, 1-Wire and Manchester |
| Distinctive architecture | Timing as part of the instruction set, with a proved cost model, and capture in the same time units |
| Design and verification method | Proofs on the production RTL with negative controls, certificates checked by an independent model, and differential tests ([Verification](verification.md)) |

USB and Ethernet, named as stretch goals, are not supported. [Limitations](limitations.md) explains why.

## Requirements

Checked on 22 December 2026 against the [announcement](https://blog.janestreet.com/protocol-emulator-asic-competition/) and the [Tiny Tapeout page](https://tinytapeout.com/competitions/jane-street-tt-protocol-emulator/). The official pages take precedence.

| Requirement | Where it is met |
|:--|:--|
| Public open-source repository | This repository, Apache-2.0 |
| RTL and tests | [`rtl/`](../rtl/), [`tinytapeout/src/`](../tinytapeout/src/), [`tests/`](../tests/), [`tinytapeout/test/`](../tinytapeout/test/) |
| IHP CMOS5L, at most 8×4 tiles | [`tinytapeout/info.yaml`](../tinytapeout/info.yaml) |
| Passing GDS and precheck | [Hardware Verification workflow](https://github.com/Vlastimir0500/MORPH/actions/workflows/hardware-verification.yml) |
| Architecture and instruction set documentation | [Architecture](architecture.md), [Instruction Set](instruction-set.md) |
| Assembler or toolchain with example programs | [Compiler](compiler.md), [`protocols/`](../protocols/) |
| Verification write-up | [Verification](verification.md), [Formal Properties](formal-properties.md) |
| Gate-level simulation (recommended) | Run in CI on the new netlist and on the signed-off netlist |
| Description of AI use | [Below](#ai-assistance) |
| Video (optional) | Not provided |
| Submission form | To be completed by the entrant when published |

## Evidence classes

| Claim | Kind of evidence |
|:--|:--|
| Instruction cost, output gaps, edge latency, reset, bounded waits | Formal proof on the production RTL |
| Correct protocol output | Simulation on RTL and on the signed-off netlist, with decoders |
| Timing closure at 50 MHz, clean DRC and LVS, precheck | Physical signoff, run 44727701671 |
| Agreement between analyzer, model and RTL | Tests |
| Power and maximum frequency | Tool estimates |

Nothing has been measured on silicon.

## AI assistance

The competition permits AI tools and asks entrants to describe their use.

- **Engineering.** AI assistants were used for parts of the code, review, documentation and visualization. In December 2026 the maintainer used Anthropic Claude, through Claude Code, and set the goals, constraints and protected files. The assistant wrote the timing synthesizer, the protocol library, the decoders, their tests, the timing properties, the benchmark, figure and demonstration scripts, and related CI steps. It ran the checks reported here.
- **Hardware.** In that work the assistant did not modify the RTL, the Tiny Tapeout sources or the physical configuration. They are identical to the signed-off commit `1290ce4`.
- **Documentation and repository structure.** Claude Code also produced the current README, documentation, generated figures and repository organization, under the maintainer's direction.
- **Manuscript.** The [research manuscript](research/research-manuscript.pdf) was created with OpenAI ChatGPT, as recorded in its embedded content credential. Its byline and author metadata were edited later, so that credential refers to the original file.

The results do not depend on trusting generated text. Programs are re-executed on the reference model, proofs come with properties that must fail, and hardware tests use a netlist identified by its hash.
