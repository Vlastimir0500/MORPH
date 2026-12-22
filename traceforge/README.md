# TraceForge

TraceForge is a study of UART receiver robustness on MORPH. It generates valid and deliberately corrupted frames, runs them through the RTL and compares the outcome with an independent contract. It also explores a three-sample majority vote as a possible change to the receiver. That change is **not** part of the submitted hardware.

| Path | Contents |
|:--|:--|
| `traceforge_uart.py`, `contract_engine.py`, `build_protocol_evidence.py` | Trace generation, contract checks and evidence records |
| `test_*.py` | Unit tests |
| `contracts/` | UART, SPI and I2C trace contracts and their recorded evidence |
| `rtl_run/` | RTL experiments, results and logs |
| `reports/` | Recorded reports |

```bash
python3 -m unittest discover -s traceforge -p 'test_*.py'
```

Files under `contracts/`, `reports/` and `rtl_run/release_gate_*` are records of past runs. They keep the names and paths in use when they were written, some of which no longer exist. File versions such as `v0.2.4` identify those runs.
