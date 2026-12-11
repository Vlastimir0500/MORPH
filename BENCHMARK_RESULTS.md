# Benchmark results

All numbers come from `python3 scripts/morph_benchmarks.py`, which writes
[benchmark_results.csv](benchmark_results.csv), and from the cocotb runs
named below. The CSV is deterministic: CI regenerates it and fails on any
difference. Every row has an `evidence` column:

| evidence | meaning |
|:--|:--|
| `model` | exact analysis or simulation of the cycle-accurate reference model |
| `synthesis` | certificate from the temporal synthesizer, re-checked on the model |
| `signoff` | taken from the CI signoff artifacts of run `44727701671` (pre-silicon) |

There are no silicon measurements; no fabricated part exists.

## 1. Post-freeze protocols at 50 MHz (the headline result)

Five protocols were written after the hardware was signed off. They use only
the frozen V2 ISA and fit in its 64-word memory:

| Image | Spec source | Words | Paths | WAIT values solved | Max deviation from nominal | Cycles run | RTL | Signed-off netlist |
|:--|:--|--:|--:|:--|:--|--:|:--|:--|
| ws2812b_2led | WS2812B datasheet windows | 52 | 1 | th 16, tm 16, tl 15 | 1 cycle (20 ns) | 19,449 | ✔ | ✔ |
| dmx512_5ch | ANSI E1.11 (DMX512-A) | 64 | 1 | mab 23, sb 196, db 194, st 137 | 0 | 21,185 | ✔ | ✔ |
| onewire_read_rom | Maxim AN126 standard speed | 55 | 2 | 7 parameters | 4 cycles (80 ns) | 107,205 | ✔ | ✔ |
| manchester_exact_1mbps | IEEE 802.3 bit convention, ±5 % half-bit | 38 | 1 | pre 127, h 21, hb 19 | 0 | 2,538 | ✔ | ✔ |
| manchester_compact_1mbps | same, 4-byte payload | 36 | 1 | pre 127, h 18 | 1 cycle (2 % of half-bit) | 3,688 | ✔ | ✔ |

✔ means: the pin level equals the reference model in every cycle, *and* an
independent decoder recovers the intended payload with no timing violations.
For 1-Wire, the check is against a reactive slave model: presence pulse,
READ ROM 0x33 received, ROM byte read back into `shift_reg`. The
no-device alarm path is tested on the model only. **Physical layers are
external and were not verified.** DMX512 is the logic-level serial stream
for an RS-485 transceiver; MORPH does not drive the differential bus.
WS2812B may need a level shifter. 1-Wire needs an external pull-up, and
MORPH's open-drain behaviour comes from toggling the output enable. The ±5 % Manchester
tolerance was chosen for this demonstration; it is not a standard value.
"Max deviation" is the
distance from the nominal value *inside* the legal window, not a spec
violation. Every constraint window is met in every case.

Reproduce: `pytest -q sim/test_morph_postfreeze.py`,
`bash scripts/run_postfreeze_hw.sh rtl`, `bash scripts/run_postfreeze_hw.sh gl`.

## 2. Feasibility frontier (108 certified cells)

Six protocol templates × 18 clock frequencies, 1–100 MHz. Each cell is one
synthesizer run with a certificate:

![feasibility frontier](competition/figures/feasibility_frontier.svg)

```
                                 1  2  4  5  8 10 12 16 20 25 32 40 48 50 60 66 75 100 MHz
WS2812B (2 LEDs)                 T  T  T  T  T  T  T  F  F  F  F  F  F  F  F  F  F  F
DMX512 (6 slots)                 T  F  F  F  F  F  F  F  F  F  F  F  F  F  F  M  M  M
1-Wire READ ROM                  T  F  F  F  F  F  F  F  F  F  F  F  F  F  F  F  M  M
Manchester 1 Mb/s exact (1 B)    T  T  T  T  T  T  F  F  F  F  F  F  F  F  F  F  F  F
Manchester 1 Mb/s compact (4 B)  T  T  T  T  T  T  T  T  T  T  T  F  F  F  F  F  F  F
Manchester 10 Mb/s exact (1 B)   T  T  T  T  T  T  T  T  T  T  T  T  T  T  T  T  T  T
F feasible (certificate re-checked)   T timing-infeasible (minimal core)   M exceeds 64 words
```

How to read it:

* **F** cells come with a program image that was re-run on the reference
  model, with every window re-measured. `certificates_not_rechecked = 0`.
* **M** cells: at high clocks the fixed-length delays need more 255-cycle
  WAIT words than the 64-word memory holds. Examples are the DMX512 88 µs
  BREAK and the 1-Wire 480 µs reset. This is a property of the template; a
  deeper loop nest could push the boundary higher.
* **T** cells carry a minimal set of conflicting windows. **Infeasibility is
  relative to the template**, except where the window itself contains no
  achievable gap (L2 in [MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md)).
  * Manchester 10 Mb/s at 50 MHz: the half-bit window is [2.375, 2.625]
    cycles, which contains no integer. **No MORPH program** can meet it at
    this clock.
  * Manchester 10 Mb/s at 100 MHz: the window is exactly 5 cycles, which is
    achievable in principle. The *DRIVE_SHIFT template*, however, needs
    `DRIVE_SHIFT; LOAD_IMM` between two half-bit edges at the byte boundary,
    and that costs at least 6 cycles. The certificate correctly says "this
    template cannot". It does not say that the ISA cannot. A constant-`DRIVE`
    program, for a payload known at compile time, would be a different
    template.
* Columns above **74.6 MHz** exceed the slow-corner Fmax estimate from
  signoff STA (§4). They describe the ISA, not the qualified silicon
  operating point, which is 50 MHz.

## 3. Audit of the firmware already in the repository

The analyzer audited every `.morph` file under `protocols/`:

| File | Words | Paths | Gaps between pin events (cycles × count) |
|:--|--:|--:|:--|
| v2_uart_tx_a5 | 31 | 1 | 436×6, 872×1 |
| v2_spi_mode0_a5 | 44 | 1 | 2×9, 24×15, 26×1 |
| v2_spi_mode1_a5 / mode3 | 11 | 1 | 2×8, 4×1, 24×7, 26×9 |
| v2_spi_mode2_a5 | 11 | 1 | 2×1, 4×8, 24×15, 28×1 |
| v2_i2c_address_probe | 44 | 2 | 2×11, 4×2, 6×4, 62×16, 64×20 |
| v2_i2c_write_00 | 61 | 3 | 2×17, 4×7, 6×5, 62×44, 64×46 |
| v2_i2c_write_a5_3c | 58 | 4 | 2×3, 4×48, 6×8, 62×118, 64×9, 66×32, 68×3 |
| v2_uart_rx_a6 | 18 | 3 | (receiver; no output events) |
| v2_edge_timed_release.expected | 4 | 2 | 8×1 (one path ends in a timeout fault) |

`edge_timed_release.morph` is V1 syntax and is reported as skipped, not
analyzed.

**Findings, exact and from the model:**

* The shipped UART TX bit period is **436 cycles**: 114,678.9 baud at 50 MHz,
  **−0.452 %** from 115,200. This is well inside normal UART tolerance. The
  repository previously described it only as "115200 baud".
* The I2C images have non-uniform SCL phases (62/64/66/68 cycles), because
  branch and loop overheads differ between bit positions. This is legal for
  I2C, which has minimum-only timing, but it was not visible before the audit.

## 4. Silicon figures (signoff, pre-silicon)

| Corner | Setup WNS @ 20 ns | Fmax estimate = 1000/(20 − WNS) |
|:--|--:|--:|
| slow 1.08 V 125 °C | 6.595 ns | 74.6 MHz |
| typ 1.20 V 25 °C | 8.581 ns | 87.6 MHz |
| fast 1.32 V −40 °C | 9.671 ns | 96.8 MHz |

Area: 178,938 µm² of standard cells in a 1,225,260 µm² 8×4 tile die
(14.8 %), 9,409 cells, 1,405 flip-flops. Power estimate at 50 MHz: 8.028 mW,
about 321 pJ per non-waiting instruction. All of these are estimates from
OpenROAD/OpenSTA, not measurements. See
[PHYSICAL_QUALIFICATION.md](PHYSICAL_QUALIFICATION.md).

## 5. Toolchain performance (local, informative only)

These wall-clock times were measured on one developer machine (WSL2). They
are kept out of the CSV so that the CSV stays reproducible.

| Task | Time |
|:--|:--|
| Full benchmark suite (108 synthesis runs + audit) | ≈ 15 s |
| Analyzer test suite, 1,062 tests | ≈ 4 s |
| Temporal formal suite (proof + covers + 7 controls) | ≈ 10 s |
| Post-freeze RTL cocotb, 5 protocols | ≈ 1 min |
| Post-freeze gate-level cocotb on the signed-off netlist | ≈ 1 min 5 s |

## 6. Verification volume

| Suite | Result |
|:--|:--|
| `pytest -q sim` (all Python, model and Verilator differential tests) | 1,409 passed |
| of which: new analyzer tests | 1,062 |
| of which: new post-freeze tests | 25 |
| Analyzer mutation campaign (8 seeded semantic bugs) | 8 / 8 detected |
| Existing cocotb top-level suite | 31 / 31 |
| New cocotb post-freeze suite (RTL / frozen netlist) | 5 / 5 and 5 / 5 |
| Formal: existing proofs / new temporal proof / covers / negative controls | 2 PASS / PASS / 6 of 6 / 7 of 7 |
