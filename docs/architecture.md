# Architecture

MORPH is a programmable temporal hardware architecture: its programs state when things happen as well as what happens. It has two layers. The hardware is a small engine that executes timed pin operations. The toolchain turns protocol timing into programs for it.

```text
 datasheet windows (ns) ─┐
 program template ───────┴─▶ timing synthesizer ─▶ program + certificate
 captured trace ───────────▶ replay compiler ────▶ program
 assembly source ──────────▶ assembler ──────────▶ program
                                                      │ load over the pins
                                                      ▼
                      64 × 16-bit memory ─▶ sequencer ─▶ 8 bidirectional pins
                                                      ▲
                                  trace capture ◀─────┘
```

## Hardware

![Block diagram of the host tools and the hardware](../assets/morph-architecture.svg)

| Module | File | Role |
|:--|:--|:--|
| Protocol engine | [`rtl/morph_temporal_engine.sv`](../rtl/morph_temporal_engine.sv) | Program memory, sequencer, timing, pins, faults |
| Trace capture | [`tinytapeout/src/morph_x_trace_capture.sv`](../tinytapeout/src/morph_x_trace_capture.sv) | Timestamped record of input transitions |
| Top level | [`tinytapeout/src/project.v`](../tinytapeout/src/project.v) | Tiny Tapeout pin mapping and output gating |

`tinytapeout/src/morph_engine.sv` is a byte-identical copy of the engine, because the Tiny Tapeout flow needs its sources in one directory. CI compares the two.

### Execution

The engine is a state machine: `FETCH`, `EXEC`, `WAIT_STATE`, `EDGE_WAIT` and `HALT`. A plain instruction passes through `FETCH` and `EXEC`, two cycles. `WAIT` adds cycles in `WAIT_STATE`, and `EDGE` adds cycles in `EDGE_WAIT` until the transition or timeout. The first instruction executes at address 0 after reset.

| State held | Size |
|:--|:--|
| Program counter / instruction register | 6 / 16 bits |
| Wait counter | 8 bits |
| Loop count, target and remaining | one active loop |
| Sample register / shift register | 1 / 8 bits |
| Pin output and output enable | 8 + 8 bits |

[Instruction Set](instruction-set.md) defines the encodings. [Programmable Time](programmable-time.md) explains the cost of each operation.

### Input synchronization

Every pin input passes through two flip-flops before `SAMPLE` or `EDGE` uses it. A new level therefore reaches the program a fixed number of clocks after it is first sampled: the instruction after an `EDGE` executes exactly four clocks later (theorem T4). The synchronizer reduces metastability risk, but its failure rate has not been characterized.

### Faults

An invalid opcode, a nonzero reserved bit, an invalid pin or loop, or an expired `EDGE` timeout sets `fault`, clears every output enable and halts. The engine leaves this state only through reset or program mode. `HALT` is not a fault and keeps the pins as they are.

### Pin interface

| Pins | Program mode (`ui_in[7] = 1`) | Run mode (`ui_in[7] = 0`) |
|:--|:--|:--|
| `ui_in[6]` | Byte select: 0 low, 1 high | 1 selects trace readback |
| `ui_in[5:0]` | Program address | Readback selector |
| `uio[7:0]` | Program byte input | Protocol pins |
| `uo_out[7:0]` | — | Shift register, or trace data during readback |

Output enables are gated by `ena`, `rst_n` and run mode, so the pins cannot be driven while a program is being loaded.

### Resources

| Resource | Limit | Effect |
|:--|:--|:--|
| Program memory | 64 words | Bounds payload and delay code |
| Loops | One active | Long delays use a loop around `WAIT 255` |
| `WAIT` | 0–255 cycles | Longer delays need several words or a loop |
| `EDGE` timeout | 1–127 cycles, or unbounded | Longer deadlines cannot be expressed in one instruction |
| Pin changes | One per instruction | Simultaneous edges are impossible |
| Trace capture | 8 events | Overflow is flagged |

## Toolchain

| Component | File |
|:--|:--|
| Assembler and disassembler | [`compiler/assembler.py`](../compiler/assembler.py) |
| Timing analyzer and synthesizer | [`compiler/temporal_synthesis.py`](../compiler/temporal_synthesis.py) |
| Protocol generators | [`compiler/protocol_library.py`](../compiler/protocol_library.py) |
| Timing contracts | [`compiler/timing_contract.py`](../compiler/timing_contract.py) |
| Trace decoder and readback | [`compiler/trace_decoder.py`](../compiler/trace_decoder.py), [`compiler/trace_readback.py`](../compiler/trace_readback.py) |
| Replay compilers | [`compiler/deterministic_replay.py`](../compiler/deterministic_replay.py), [`compiler/multi_pin_replay.py`](../compiler/multi_pin_replay.py) |
| Reference model | [`models/reference_model.py`](../models/reference_model.py) |

[Compiler](compiler.md) describes the synthesizer and its certificates.

## Names

The engine module is `morph_temporal_engine` and the top level is `tt_um_vlastimir_morph`. The second-generation instruction set is called V2 where it must be told apart from the earlier single-pin architecture in [`prototype/`](../prototype/). These names appear in the signed-off netlist and layout, so they are kept unchanged.
