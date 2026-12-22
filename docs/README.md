# Documentation

New to MORPH? Read [Programmable Time](programmable-time.md), then [Architecture](architecture.md).

## Concepts

| Document | Contents |
|:--|:--|
| [Programmable Time](programmable-time.md) | The central idea: timing as part of the program |
| [Architecture](architecture.md) | Hardware blocks, execution, input synchronization, resources |
| [Instruction Set](instruction-set.md) | Encodings and semantics of the 13 instructions |
| [Timing Model](timing-model.md) | Cost model, theorems and the synthesis problem |

## Using MORPH

| Document | Contents |
|:--|:--|
| [Reproducibility](reproducibility.md) | Tool setup, demonstration, and commands that rerun each result |
| [Protocol Development](protocol-development.md) | From a datasheet to a tested program |
| [Compiler](compiler.md) | Assembler, timing synthesizer, certificates, timing contracts |
| [Capture and Replay](capture-and-replay.md) | Trace format, readback, replay compilers |

## Evidence

| Document | Contents |
|:--|:--|
| [Verification](verification.md) | Methods, results and what each one establishes |
| [Formal Properties](formal-properties.md) | Theorems, covers, negative controls and scope |
| [Benchmarks](benchmarks.md) | Protocol timing, feasibility limits, firmware audit |
| [Hardware Implementation](hardware-implementation.md) | Physical design and signoff data |
| [Limitations](limitations.md) | What is unsupported, unproven or unmeasured |

## Competition and background

| Document | Contents |
|:--|:--|
| [Competition Submission](competition-submission.md) | Write-up, requirements and AI assistance |
| [Design Decisions](design-decisions.md) | Alternatives considered and problems solved |
| [Prior Art](prior-art.md) | Comparison with other programmable I/O engines |
| [Blind Challenge](blind-challenge.md) | Procedure for an independent test on an unknown protocol |
| [Research manuscript](research/research-manuscript.pdf) | Earlier manuscript (November 2026) |

## Terms used for results

| Term | Meaning |
|:--|:--|
| Proved | Unbounded formal proof on the RTL |
| Simulated | Observed on the reference model, the RTL or a gate-level netlist, as stated |
| Synthesized | Produced by the timing synthesizer and checked again on the reference model |
| Signed off | Reported by the physical design tools at commit `1290ce4` |
| Estimated | Computed by a tool from assumptions, such as power |
| Proposed | Not implemented |

No result in this repository was measured on silicon.
