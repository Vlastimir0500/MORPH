# Design Decisions

This document records the main choices made after signoff, the alternatives, and the problems that shaped the result.

## Keep the hardware fixed

The layout at commit `1290ce4` had passed every physical check. The competition values support for protocols the design was not made for. Extending the software on finished hardware tests that directly, and it carries no fabrication risk.

Seven directions were scored by the author before the work began. The scores are judgements, recorded so that the choice can be examined.

| Direction | Score / 100 | Decision |
|:--|--:|:--|
| Exact timing analysis and synthesis with certificates | 90 | Built |
| New protocols tested on the signed-off netlist | 82 | Built |
| Timing theorems proved on the RTL | 81 | Built |
| Instruction that changes several pins at once | 57 | Deferred: needs new signoff |
| Larger program memory in SRAM | 44 | Not pursued: new floorplan |
| Second hardware thread | 37 | Not pursued: fabrication risk |
| USB or Ethernet | 33 | Not possible with one pin change per instruction |

The three that were built depend on one another. The theorems provide the cost model, the synthesizer uses it, and the protocols test the synthesizer on hardware that could no longer change.

## Certificates instead of trust

The solver could contain errors, so its answers are not accepted on their own. A feasible program is run on the reference model, and each window is measured from the observed pins. An infeasible core is checked by enumeration. A search that runs out of budget reports `UNDECIDED`, never infeasible.

## Unbounded proof by k-induction

The first attempt used PDR without helper properties and did not finish in 15 minutes. Eighteen lemmas relate the monitor to the wait counter and to the synchronizer history. The lemmas are proved together with the theorems, not assumed. With them, k-induction completes in seconds.

## Problems found

| Problem | Resolution |
|:--|:--|
| Gate-level simulation produced only unknown values | Icarus Verilog 12 does not drive the delayed nets of `$setuphold`. The runner requires version 13 or later |
| The 1-Wire template exceeded 64 words | Straight-line delays were replaced with loops |
| A 1-Wire window was reported as infeasible | The specification was wrong: the window crossed a slot boundary. The conflict set identified it, and data-dependent tags corrected it |
| WS2812B failed at 100 MHz | The reset loop saturated; the number of waits in its body now adapts |
| A false property returned an unknown result | Its counterexample was longer than the search depth. An equivalent property with a short counterexample replaced it |
| Seeded faults in the analyzer went undetected | Tests were added for loop exit, a loop target equal to its own address, and sampled data reaching an output. All eight seeded faults are now detected |

## Findings about the existing design

| Finding | Assessment |
|:--|:--|
| The UART transmitter uses a 436-cycle bit: 114,679 baud, 0.45 % below 115,200 | Inside normal UART tolerance; program unchanged |
| I2C clock phases vary between 62 and 68 cycles | Permitted, because I2C sets minimum times; program unchanged |
| `VERILOG_FILES` in `tinytapeout/src/config.json` omits the trace capture source | No effect: the flow generates its own file list, and the layout contains the block |

## Limits accepted

- Four of the five synthesized programs only transmit. 1-Wire covers the bidirectional case.
- Payloads are compiled into the program.
- Agreement between the analyzer and the RTL rests on tests. A proof remains future work.
