# Physical qualification

## Decision: the hardware is frozen

This campaign changes **no** RTL, no Tiny Tapeout source configuration, and
no physical-design constraint. The silicon candidate is the design already
qualified at commit `1290ce4` (Tiny Tapeout IHP SG13CMOS5L, 8×4 tiles, top
module as declared in `tinytapeout-template-v2/info.yaml`). The commit is tagged locally as
`morph-x-qualified-baseline-1290ce4`.

Reasons:

1. The competition's main criterion is flexibility on protocols the design
   was not built for. The new work shows that flexibility on the existing
   hardware, which is the stronger claim: the hardware was frozen before the
   new protocols existed.
2. Any RTL change would need a full rerun of GDS, precheck, signoff and
   gate-level testing, with real risk of regressions such as hold, antenna or
   congestion problems. It would add no measured benefit to the
   protocol-flexibility claim.
3. The protected files are unchanged:

| File | sha256 | Status |
|:--|:--|:--|
| `rtl/morph_engine_v2.sv` | `ebaad3f79ba71e2f958133a92d7d24a269396c161d89b4f51fda201d0895de98` | unchanged, checked by `scripts/audit_submission.py` and `make_proof_copy.py` |
| `protocols/v2_uart_rx_a6.hex` | `5a61cb59f5ccfabe6c10e92fc70b94a8bf3da34a136b76e1cc6e07adecb2ac5a` | unchanged |

`git diff 1290ce4 -- rtl tinytapeout-template-v2/src tinytapeout-template-v2/info.yaml`
is empty on this branch.

## Signed-off baseline (measured in CI)

Source: GitHub Actions run `44727701671` at head SHA `1290ce4`. All six
engineering jobs passed (rtl-regression, tinytapeout-rtl, gds,
physical-signoff, gate-level-test, precheck), and the formal workflow passed.
The artifacts were downloaded and inspected.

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

The README's KLayout GDS hash (`bb10938c…`) comes from a local hardening
run. The CI artifact hash above is the one tied to run `44727701671`.

## New hardware-level evidence for the frozen design

The new protocols were run on the **signed-off gate-level netlist itself**.
It is stored gzip-compressed (373,779 bytes) in
`qualification/frozen-1290ce4/`. `scripts/run_postfreeze_hw.sh gl` checks
the sha256 above before simulating.

| Image | Cycles | RTL top level | Signed-off netlist |
|:--|--:|:--|:--|
| ws2812b_2led | 19,449 | identical to model | identical to model |
| dmx512_5ch | 21,185 | identical | identical |
| manchester_exact_1mbps | 2,538 | identical | identical |
| manchester_compact_1mbps | 3,688 | identical | identical |
| onewire_read_rom | 107,205 | identical | identical |

The comparison is "identical" in this sense: the bidirectional pin level
(driven 0/1 or released) equals the reference model in every cycle, and the
decoded protocol is correct. The gate-level run uses unit-delay cell models.
It is a functional check of the netlist, not a timing simulation; timing is
covered by the STA above.

**Simulator note.** Gate-level simulation of the IHP cell library needs
Icarus Verilog ≥ 13. With Icarus 12, every flop output stayed X, because the
IHP flop models read their data through `$setuphold` delayed nets, which
Icarus 12 does not drive. The Tiny Tapeout `gl_test` action installs Icarus
13, and the new CI step reuses that installation.

## Evidence still to be produced

* A CI run of this branch. The GDS job will rebuild the layout from
  unchanged sources. LibreLane is not guaranteed to be bit-reproducible, so
  the rebuilt GDS hash may differ from `a85915…`. The qualification claim
  rests on the signed-off artifact of run `44727701671`, which the frozen
  netlist test checks directly.
* Silicon. No fabricated part exists yet. Every physical number above is
  pre-silicon.
