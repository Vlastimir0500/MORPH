# Reproducibility

Every result in this documentation can be regenerated from the repository. No hardware is needed.

## Tools

| Task | Requirements |
|:--|:--|
| Demonstration, compilers, benchmarks | Python 3.10 or later |
| Test suite | `pytest` 8, Verilator 5 |
| Top-level simulation | `cocotb` 2, Icarus Verilog |
| Gate-level simulation | Icarus Verilog 13 or later, and the IHP PDK at `PDK_ROOT` |
| Formal proofs | Yosys, SymbiYosys, bitwuzla, yices and ABC, all in [OSS CAD Suite](https://github.com/YosysHQ/oss-cad-suite-build) |
| Figures | `pip install -r assets/requirements.txt` |

Linux or WSL2 is assumed. Icarus Verilog 12 cannot simulate the IHP flip-flop models: it does not drive the delayed nets of `$setuphold`, so every output stays unknown.

If OSS CAD Suite and a separate cocotb installation are both on `PATH`, put cocotb first. The suite ships its own Python, which otherwise hides the cocotb modules.

## Demonstration

```bash
python3 scripts/protocol_demo.py
```

The script checks the RTL hash, audits the UART transmitter, synthesizes WS2812B and 1-Wire programs from their datasheet windows, and shows an infeasible request with its explanation:

```text
synthesizer: FEASIBLE WAIT values {'th': 16, 'tm': 16, 'tl': 15} - 28 words, max deviation 1 cycle(s)
independent certificate re-check: True
...
synthesizer: INFEASIBLE - no integer WAIT assignment satisfies the timing windows
  proof core: HALF_BIT: gap ranges over [6, 261] for parameter domains {'hb': (0, 255)} but the window is [3, 2]
```

## Rerunning the evidence

| Command | Expected result |
|:--|:--|
| `make test` | 1,409 passed, then 11 passed |
| `make cocotb` | 31 passed |
| `make protocols` | 5 passed on RTL, then 5 passed on the signed-off netlist |
| `make formal` | 2 safety proofs, the timing proof, 6 covers, 7 of 7 false properties refuted |
| `make benchmarks` | No difference in `reports/protocol-benchmarks.csv` |
| `make figures` | No difference in the generated SVG files |
| `make audit` | Protected hashes, required files and documentation links verified |

`make protocols` stops unless the netlist matches its recorded SHA-256.

## Protected files

| File | SHA-256 |
|:--|:--|
| `rtl/morph_temporal_engine.sv` | `a867c2b5865f126659ecd20854548e9b1029313295b11a7fa6c0d55176d68a2e` |
| `protocols/uart_rx_a6.hex` | `5a61cb59f5ccfabe6c10e92fc70b94a8bf3da34a136b76e1cc6e07adecb2ac5a` |
| Signed-off netlist, uncompressed | `b88fda85dd34690658e718e4fe4e4aa321e4fa4b7dec83d19717b4363cd9cfeb` |

CI verifies the first two on every run, and that the engine copy used for layout is identical to `rtl/`.

## Evidence for one commit

Results from different commits must not be combined into one claim. `scripts/release_evidence.py` collects them for a single commit:

```bash
python3 scripts/release_evidence.py audit --strict
python3 scripts/run_full_qualification.py --github-run-id HARDWARE_RUN_ID \
    --output build/qualification/qualification-report.json
python3 scripts/release_evidence.py check-ci --engineering HARDWARE_RUN_ID --formal FORMAL_RUN_ID
python3 scripts/release_evidence.py bundle
```

`bundle` refuses to continue unless all three reports name the same commit. A stage reported as `BLOCKED` is incomplete, not passed.

A rebuilt layout may have a different file hash, because the layout tools are not guaranteed to be bit-reproducible. The signoff figures therefore refer to the archived run `44727701671`.

## On silicon

No chip exists yet. The loading sequence for a future device is:

1. Set `rst_n = 1` and `ui_in[7] = 1` for program mode.
2. For each address, put it on `ui_in[5:0]`. Write the low byte with `ui_in[6] = 0` and the high byte with `ui_in[6] = 1`, each on a rising clock edge with the data on `uio_in`.
3. Set `ui_in[7] = 0` and pulse reset.

`write_word` and `start_program` in [`tinytapeout/test/test.py`](../tinytapeout/test/test.py) implement this sequence. Programs are timed for 50 MHz; for another clock, regenerate them with `python3 compiler/protocol_library.py --clock-hz F`.
