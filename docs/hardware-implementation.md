# Hardware Implementation

MORPH is implemented for IHP SG13CMOS5L, a 130 nm process, through the Tiny Tapeout flow. It occupies 8×4 tiles and is constrained to 50 MHz. It has passed physical signoff and has not been fabricated.

![Full die rendered from the signed-off GDS](../assets/morph-die-layout.webp)

## Flow

| Stage | Tool |
|:--|:--|
| Synthesis, placement, clock tree, routing | LibreLane, through the Tiny Tapeout GDS action |
| Static timing at three corners | OpenSTA |
| DRC, LVS, antenna | KLayout, Magic and Netgen, as configured by the flow |
| Acceptance | Tiny Tapeout precheck |
| Additional gate | [`scripts/check_physical_signoff.py`](../scripts/check_physical_signoff.py): fails on any timing, slew, fanout, capacitance, DRC, LVS or antenna violation |

Configuration: [`tinytapeout/src/config.json`](../tinytapeout/src/config.json) and the two SDC files beside it.

## Signoff results

Source: [run 44727701671](https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671) at commit `1290ce4`, 20 November 2026.

| Metric | Value | Kind |
|:--|:--|:--|
| Die (8×4 tiles) | 1,724.16 × 710.64 µm = 1,225,260 µm² | layout |
| Standard-cell area | 178,938 µm² (utilization 14.81 %) | layout |
| Standard cells / flip-flops | 9,409 / 1,405 | layout |
| Setup WNS @ 20 ns (slow 1.08 V 125 °C / typ / fast) | 6.595 / 8.581 / 9.671 ns | signoff STA |
| Hold WNS (worst, fast corner) | 0.102 ns | signoff STA |
| TNS | 0 | signoff STA |
| DRC / LVS / antenna violations | 0 / 0 / 0 (6 antenna diodes inserted) | signoff |
| XOR check | 0 differences | precheck |
| Tiny Tapeout precheck | all checks passed | precheck |
| Power @ 50 MHz | 8.028 mW (internal 6.65, switching 1.31, leakage 0.066) | **estimate** (OpenROAD, default activity) |
| Netlist sha256 | `b88fda85dd34690658e718e4fe4e4aa321e4fa4b7dec83d19717b4363cd9cfeb` | artifact |
| GDS sha256 (CI artifact) | `a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd` | artifact |

Derived numbers. These are estimates, not measurements:

* **Fmax estimate**: 1000 / (20 − WNS) → 74.6 MHz at the slow corner,
  87.6 MHz typical and 96.8 MHz fast. This is a static-timing extrapolation
  with the signoff constraints. It is not a silicon measurement.
* **Energy per instruction**: 8.028 mW / 50 MHz × 2 cycles ≈ 321 pJ for
  non-waiting instructions. This inherits the activity assumptions of the
  power estimate.

The KLayout screenshots in `assets/klayout/` show a layout from a local
hardening run (GDS hash `bb10938c…`). The CI artifact hash above is the one tied to run `44727701671`.

![Placement by function and the clock tree](../assets/morph-floorplan.webp)

Program memory holds 1,024 of the 1,405 flip-flops, and the capture buffer 256.

## Status of the design sources

The engine, the Tiny Tapeout sources, `info.yaml` and the physical configuration are identical to commit `1290ce4`. Later work changed only software, tests and documentation. To confirm:

```bash
git diff -M 1290ce4 HEAD --stat -- rtl tinytapeout/src tinytapeout/info.yaml tinytapeout-template-v2/src tinytapeout-template-v2/info.yaml
```

Git should list these files as renamed with no changed lines. The hashes of the protected files are in [Reproducibility](reproducibility.md#protected-files).

## Simulation of the signed-off netlist

The netlist from the signoff run is stored in [`qualification/`](../qualification/README.md). `scripts/run_protocol_hardware_tests.sh gl` checks its hash and runs the five synthesized protocols on it.

| Image | Cycles | RTL top level | Signed-off netlist |
|:--|--:|:--|:--|
| ws2812b_2led | 19,449 | identical to model | identical to model |
| dmx512_5ch | 21,185 | identical | identical |
| manchester_exact_1mbps | 2,538 | identical | identical |
| manchester_compact_1mbps | 3,688 | identical | identical |
| onewire_read_rom | 107,205 | identical | identical |

The comparison is "identical" in this sense: the bidirectional pin level
(driven 0/1 or released) equals the reference model in every cycle, and the
decoded protocol is correct. The gate-level run uses functional cell models without annotated delays.
It is a functional check of the netlist, not a timing simulation; timing is
covered by the STA above.

**Simulator note.** Gate-level simulation of the IHP cell library needs
Icarus Verilog ≥ 13. With Icarus 12, every flop output stayed X, because the
IHP flop models read their data through `$setuphold` delayed nets, which
Icarus 12 does not drive. The Tiny Tapeout `gl_test` action installs Icarus
13, and the following CI step uses it.

## Limits

* No fabricated part exists. Every number above is from design tools.
* A layout rebuilt from the same sources may have a different hash, because the tools are not guaranteed to be bit-reproducible. The figures here refer to the archived run.
