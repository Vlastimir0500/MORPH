# Research and novelty

## 1. Question

MORPH's hardware is a tiny, deterministic pin sequencer. The competition
rewards flexibility on protocols the design was not built for. So the
research question for the final campaign was:

> Given hardware that can no longer change, can protocols it was never
> designed for be derived **from their published timing specifications**,
> with machine-checkable evidence for both outcomes: "here is a correct
> program" and "no program of this shape can work"?

## 2. Candidate improvements and selection

The campaign brief asked for every candidate to be scored out of 100:
differentiation 25, novelty 20, measurable 20, math/verification 15,
fabrication feasibility 15, practicality 5. The scores are the author's
judgement at selection time. They are recorded so the choice can be audited,
not presented as objective measurements.

| # | Candidate | Diff | Nov | Meas | Math | Fab | Prac | **Total** | Decision |
|:--|:--|--:|--:|--:|--:|--:|--:|--:|:--|
| A | Exact temporal analyzer + parametric synthesizer with two-sided certificates | 22 | 17 | 18 | 13 | 15 | 5 | **90** | **built** |
| B | RTL-proved timing theorems (cost, quantization, edge latency, reset, progress) | 18 | 14 | 15 | 15 | 15 | 4 | **81** | **built** |
| C | Post-freeze protocol suite run on the signed-off netlist | 23 | 10 | 19 | 10 | 15 | 5 | **82** | **built** |
| D | V3 hardware: multi-pin `PORT` opcode in reserved 0xD–0xF, with equivalence proof vs V2 | 15 | 10 | 12 | 11 | 6 | 3 | 57 | deferred: re-signoff risk before deadline |
| E | Larger program memory (SRAM macro) | 12 | 4 | 14 | 5 | 5 | 4 | 44 | rejected: re-floorplan; low novelty |
| F | USB low-speed / Ethernet support | 10 | 6 | 8 | 4 | 2 | 3 | 33 | rejected: requirements cannot be met (§5) |
| G | Second hardware thread | 10 | 5 | 10 | 6 | 3 | 3 | 37 | rejected: fabrication risk |

A, B and C together form one methodology: B proves the facts that A relies
on, and C is the experiment that tests A on the frozen silicon netlist.
Every selected item has zero fabrication risk, because none of them changes
the layout.

## 3. What is new

New relative to the repository before this campaign:

* `compiler/morph_contract_v2.py` (existing) checks **linear** programs
  against expected timings by simulation.
* `compiler/morph_x_replay.py` (existing) schedules a captured **linear**
  event sequence.
* The new `compiler/morph_temporal.py` handles **whole programs**:
  branches, data-dependent paths, loops, EDGE waits with symbolic latency,
  and periodic programs. It **synthesizes** WAIT values from nanosecond
  windows, with optimization. It produces **infeasibility certificates**
  with minimal cores, and checks its results independently.
* New: the timing model is **proved on the production RTL** (T1–T5), with
  covers and negative controls. Before, there were two safety proofs and no
  timing proofs. The impossibility of 1- and 3-cycle gaps was already used
  by the replay compilers as a scheduling rule (`docs/MORPH_X_TEMPORAL_IR_V1.md`,
  `compiler/morph_x_multireplay.py`). T2 turns that empirical rule into a
  theorem about the RTL, and adds the fault-free hypothesis, which the RTL
  shows is necessary.
* New: five protocols verified **on the signed-off netlist** after
  signoff, with spec-derived decoders and a reactive bus slave.
* New: an exact timing audit of the existing firmware. It found that the
  UART TX runs at 114,679 baud (−0.45 %) and that the I2C phases are uneven.

Relative to published work ([PRIOR_ART_COMPARISON.md](PRIOR_ART_COMPARISON.md)):
we found no source that combines (i) a timing cost model proved on the
production RTL, (ii) exact, not bounded, symbolic times for every pin event
on every path, (iii) parameter synthesis from nanosecond windows, and
(iv) independently re-checkable certificates for both feasibility and
infeasibility. This statement is scoped to the sources we reviewed. It is
not a claim of exhaustive search.

## 4. Why it matters for this competition

* **Flexibility, demonstrated rather than asserted.** Five protocols arrived
  after the chip design was frozen: one-wire bus with presence detection,
  LED chain, lighting bus, and line codes. Each is backed by a certificate
  and gate-level evidence.
* **Honest limits as a feature.** The feasibility frontier
  ([BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md)) shows where the design
  stops. The reason is given in the spec's own terms, for example "the
  10 Mb/s half-bit window contains no integer cycle count at 50 MHz".
* **Verification methodology.** The proof is about the shipped RTL, not a
  model. Each analyzer result is re-validated by a different engine. The
  verification tools themselves are tested by mutation (analyzer, 8/8) and
  by negative controls (formal, 7/7).

## 5. Rejected: demanding interfaces

USB, even low speed at 1.5 Mb/s, needs differential D+/D− transitions at the
same moment. MORPH changes one pin per instruction, so the two lines would
always be at least 2 cycles apart (T2). USB also needs NRZI with bit
stuffing, SE0 end-of-packet signalling, CRC, and a receiver with clock
recovery and a turnaround deadline. A 64-word sequencer with no CRC
hardware cannot provide these. Ethernet is further out still. **MORPH does
not claim compatibility with USB, Ethernet or any other interface beyond
those verified in this repository.**

## 6. Open problems

* A proof, rather than test evidence, that the analyzer's abstract
  semantics refines the RTL. A natural route is to extract the analyzer's
  transition relation and check it against the RTL in SymbiYosys.
* Synthesis of program **structure** (which instructions), not only WAIT
  values. This would remove the "relative to the template" qualifier from
  most infeasibility results.
* Silicon validation once the March 2027 shuttle returns parts, if
  selected.
