# Single-Pin Prototype

This is the first MORPH architecture, kept as the origin of the current design. It has one protocol pin, its own instruction encoding and an experimental event-driven transition engine. It is not part of the submitted hardware.

| Directory | Contents |
|:--|:--|
| `rtl/` | Prototype engine, event-driven core, timer and instruction decoder |
| `testbench/` | SystemVerilog testbenches |
| `compiler/` | Assembler and contract checker for the prototype encoding |
| `models/` | Reference models and two small demonstrations |
| `protocols/` | Example program and contract |
| `reports/` | Recorded contract report and synthesis statistics |

The regression tests are in [`tests/prototype/`](../tests/prototype/) and run with the main suite. Programs for the prototype do not assemble with the current assembler. The current architecture is described in [Architecture](../docs/architecture.md).
