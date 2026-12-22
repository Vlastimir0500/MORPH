# Top-Level Tests

These [cocotb](https://docs.cocotb.org/en/stable/) tests drive the Tiny Tapeout pins, as an external host would.

| File | Contents |
|:--|:--|
| `test.py` | Program loading, UART, SPI, I2C, faults, trace capture and replay (31 tests) |
| `test_synthesized_protocols.py` | Synthesized protocols compared with the reference model on every cycle (5 tests) |
| `tb.v` | Testbench wrapper |

```bash
make                                                    # test.py on the RTL
make COCOTB_TEST_MODULES=test_synthesized_protocols     # synthesized protocols on the RTL
```

Gate-level runs need `gate_level_netlist.v` in this directory, `PDK_ROOT`, and Icarus Verilog 13 or later:

```bash
make GATES=yes
```

`bash scripts/run_protocol_hardware_tests.sh gl`, run from the repository root, prepares the signed-off netlist and checks its hash.

Waveforms are written to `tb.fst` and open in GTKWave or Surfer.
