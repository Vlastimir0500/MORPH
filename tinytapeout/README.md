# Tiny Tapeout Project

This directory contains the design submitted to the Tiny Tapeout flow for IHP SG13CMOS5L.

| Path | Contents |
|:--|:--|
| [`info.yaml`](info.yaml) | Project metadata, pinout, tile size (8×4) and clock (50 MHz) |
| [`src/project.v`](src/project.v) | Top level and pin mapping |
| [`src/morph_temporal_engine.sv`](src/morph_temporal_engine.sv) | Protocol engine, identical to [`rtl/morph_temporal_engine.sv`](../rtl/morph_temporal_engine.sv) |
| [`src/morph_x_trace_capture.sv`](src/morph_x_trace_capture.sv) | Input trace capture |
| [`src/config.json`](src/config.json), `src/*.sdc` | Physical design configuration and timing constraints |
| [`docs/info.md`](docs/info.md) | Project datasheet |
| [`test/`](test/README.md) | cocotb tests |

The [Hardware Verification workflow](../.github/workflows/hardware-verification.yml) builds the layout, runs the precheck and simulates the resulting netlist. See [Hardware Implementation](../docs/hardware-implementation.md).

The directory layout and configuration derive from the [Tiny Tapeout IHP Verilog template](https://github.com/TinyTapeout/ttihp-verilog-template), under the license in [`LICENSE`](LICENSE).
