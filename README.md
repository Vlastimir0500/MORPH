# MORPH

**Modular Open Reprogrammable Protocol Hardware**

[![Hardware Verification](https://github.com/Vlastimir0500/MORPH/actions/workflows/hardware-verification.yml/badge.svg?branch=competition%2Fmorph-x-final)](https://github.com/Vlastimir0500/MORPH/actions/workflows/hardware-verification.yml?query=branch%3Acompetition%2Fmorph-x-final)
[![Formal Verification](https://github.com/Vlastimir0500/MORPH/actions/workflows/formal-verification.yml/badge.svg?branch=competition%2Fmorph-x-final)](https://github.com/Vlastimir0500/MORPH/actions/workflows/formal-verification.yml?query=branch%3Acompetition%2Fmorph-x-final)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

MORPH is a programmable hardware architecture that treats time as a first-class component of protocol execution. Protocol behavior is expressed through timed operations, event-driven transitions and programmable execution rules, and the cycle cost of every operation is a property proved on the RTL.

![The routed layout, with its metal layers and placed cells lifted apart](assets/morph-hero.webp)

*Rendered from the signed-off GDS. MORPH has not been fabricated.*

## Overview

MORPH is a small protocol engine for the [Jane Street protocol emulator ASIC competition](docs/competition-submission.md). It targets IHP SG13CMOS5L through Tiny Tapeout (8×4 tiles, 50 MHz). A 64-word program controls eight bidirectional pins, and loading a different program gives a different protocol on the same hardware.

The repository contains the RTL, an assembler, a timing synthesizer, a cycle-accurate reference model, capture and replay tools, formal proofs and the physical design flow.

## Programmable Time

Conventional protocol hardware fixes its timing in counters and state machines. MORPH puts timing in the instruction stream:

- `WAIT n` holds the current pin state for an exact number of cycles.
- `EDGE pin, direction, timeout` suspends execution until an input transition or a deadline.
- Every other non-terminal instruction takes exactly two cycles.

The time of each pin event is therefore the sum of the instruction costs before it. A tool can compute that time exactly, or solve for the `WAIT` values that satisfy a datasheet. [Programmable Time](docs/programmable-time.md) develops the idea.

## Architecture

![Host tools on the left; program memory, sequencer, timing engine, trace capture and pins on the right](assets/morph-architecture.svg)

| Block | Implementation |
|:--|:--|
| Program memory | 64 × 16-bit words, loaded over the pins |
| Sequencer | 13 instructions, one counted loop, conditional branch on a sampled bit |
| Timing unit | 8-bit wait counter, edge detector with optional timeout |
| Pins | 8 bidirectional, push-pull or open-drain style, two-flop input synchronizer |
| Trace capture | 8 events with 16-bit timestamps, read back over the pins |
| Fault behavior | Invalid instruction or edge timeout releases every pin and halts |

See [Architecture](docs/architecture.md) and the [instruction set](docs/instruction-set.md).

## Execution Model

![State machine with a cycle-by-cycle trace of a short program](assets/temporal-execution.svg)

| Operation | Cycles from its execution to the next |
|:--|:--|
| `WAIT n` | n + 2 |
| `EDGE` | k + 2, where k ≥ 1 is the time spent waiting |
| All other non-terminal instructions | 2 |

Reset fixes the complete execution state, so a run depends only on the program and the sampled inputs. These rules are [proved on the production RTL](docs/formal-properties.md), not measured.

## Supported Protocols

| Protocol | Scope | Highest level of evidence |
|:--|:--|:--|
| UART | Transmit and receive, 8N1, 115,200 baud nominal | Gate-level simulation |
| SPI | Transmit, modes 0–3 | Gate-level simulation |
| I2C | Address probe and writes with ACK checking | Gate-level simulation |
| WS2812B | LED data stream | Signed-off netlist |
| DMX512 | Logic-level stream, external RS-485 transceiver needed | Signed-off netlist |
| 1-Wire | Reset, presence detect, READ ROM | Signed-off netlist |
| Manchester | 1 Mb/s encoder, two variants | Signed-off netlist |

The last four were written after the hardware was signed off, without changing it. These are tested programs, not certified protocol implementations; see [Limitations](docs/limitations.md).

## Quick Start

The software demonstration needs only Python 3.10 or later:

```bash
git clone https://github.com/Vlastimir0500/MORPH.git
cd MORPH
python3 scripts/protocol_demo.py
```

The test suite also needs `pytest` and Verilator:

```bash
python3 -m pip install pytest
make test
```

`make help` lists the other targets. [Reproducibility](docs/reproducibility.md) covers the full toolchain.

## Example Program

Wait for a rising edge on pin 1, then drive a pulse of exactly 10 cycles (200 ns at 50 MHz) on pin 0:

```asm
EDGE 1, RISE, FOREVER   ; suspend until pin 1 rises
DRIVE 0, 1              ; start of pulse
WAIT 8                  ; 8 + 2 = 10 cycles between the two DRIVE instructions
DRIVE 0, 0              ; end of pulse
RELEASE 0
HALT
```

```bash
python3 compiler/assembler.py assemble pulse.morph -o pulse.hex
```

The `WAIT` values need not be worked out by hand. The [timing synthesizer](docs/compiler.md) takes the windows from a datasheet in nanoseconds and returns either a program with a checkable certificate or the set of windows that conflict.

## Capture and Replay

MORPH records input transitions with cycle timestamps. The host reads them back and compiles them into a program that reproduces the same relative edge times.

![A captured waveform, its trace records, and the replay on the reference model](assets/capture-replay.svg)

Schedules the hardware cannot reproduce are rejected, never silently retimed. See [Capture and Replay](docs/capture-and-replay.md).

## Verification

| Method | Result |
|:--|:--|
| Model, compiler and RTL differential tests | 1,409 passed |
| Top-level simulation (cocotb) | 31 passed |
| Synthesized protocols on RTL and on the signed-off netlist | 5 passed on each |
| Timing theorems (k-induction, unbounded) | 29 assertions proved, 6 covers reached |
| Deliberately false properties | 7 of 7 refuted |
| Safety proofs (output gating, fault release) | 2 proved |

[Verification](docs/verification.md) explains what each layer establishes and what it does not.

## Measured Results

![Feasibility of six protocol templates across eighteen clock frequencies](assets/feasibility-heatmap.svg)

- **Model:** all timing windows of the five synthesized programs are met, with a worst deviation from nominal of 4 cycles (80 ns, 1-Wire).
- **Model:** 108 protocol and clock combinations were synthesized; each result, feasible or infeasible, was checked independently.
- **RTL and netlist simulation:** pin levels equal the reference model in all 154,065 compared cycles.

There are no silicon measurements. See [Benchmarks](docs/benchmarks.md).

## Hardware Implementation

![Full die rendered from the signed-off GDS](assets/morph-die-layout.webp)

| Signoff quantity | Value |
|:--|:--|
| Die | 1,724.16 × 710.64 µm |
| Standard cells / flip-flops | 9,409 / 1,405 |
| Worst setup slack at 50 MHz | 6.595 ns |
| DRC / LVS / antenna violations | 0 / 0 / 0 |
| Power at 50 MHz | 8.0 mW, tool estimate |

Source: [CI run 44727701671](https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671) at commit `1290ce4`. The RTL has not changed since. See [Hardware Implementation](docs/hardware-implementation.md).

## Repository Structure

```text
rtl/             production protocol engine
tinytapeout/     Tiny Tapeout top level, flow configuration and cocotb tests
compiler/        assembler, timing synthesizer, capture and replay compilers
models/          cycle-accurate reference model and protocol decoders
protocols/       protocol programs; synthesized/ holds the certified ones
examples/        capture and replay inputs
tests/           model, compiler and RTL differential tests
formal/          safety and timing proofs
qualification/   signed-off gate-level netlist
scripts/         demonstration, benchmarks, signoff checks and audits
reports/         generated benchmark data
docs/            documentation
prototype/       earlier single-pin architecture and its tests
traceforge/      UART receiver robustness study
```

## Documentation

Start with the [documentation index](docs/README.md). Competition reviewers can go directly to the [submission write-up](docs/competition-submission.md).

## Reproducibility

`make test`, `make formal`, `make protocols` and `make benchmarks` rerun the evidence above. The signed-off netlist is stored in the repository and its hash is checked before use, and CI fails if the regenerated benchmark data differs from the committed file. See [Reproducibility](docs/reproducibility.md).

## Limitations

- Not fabricated. Results come from proofs, simulation and signoff tools.
- One pin changes per instruction, so simultaneous edges on two pins are impossible.
- The finest output step is two cycles (40 ns at 50 MHz), and gaps of one or three cycles cannot occur.
- Programs hold 64 words with one active loop, and payloads are part of the program.
- USB and Ethernet are not supported.

[Limitations](docs/limitations.md) gives the full list.

## License

[Apache License 2.0](LICENSE). Third-party material is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
