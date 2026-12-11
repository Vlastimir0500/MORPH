# Prior art comparison

Rows marked **[published]** summarise public documentation; the source is
given. Rows marked **[assessment]** are this project's own judgement. We did
not run or measure any of the other systems.

## 1. Programmable I/O engines

| System | Published facts | Relation to MORPH |
|:--|:--|:--|
| **Raspberry Pi RP2040 PIO** | [published] Each PIO block has 4 state machines sharing a 32-instruction memory. There are nine instruction types (JMP, WAIT, IN, OUT, PUSH, PULL, MOV, IRQ, SET). Every instruction has a delay field and optional side-set, which share 5 bits. Source: RP2040 datasheet ch. 3; MicroPython `rp2` docs. | [assessment] PIO is far more capable: 1-cycle instructions, FIFOs, autopush and autopull, side-set, and DMA. MORPH is a much smaller, single-threaded engine. Its contribution is not raw capability; it is the toolchain and proof layer around a tiny engine. |
| **TI PRU-ICSS** | [published] Dual 32-bit RISC cores, typically 200 MHz, with no pipeline. Most instructions take one cycle, so timing is deterministic, and pins are accessed through core registers. Source: TI Processor SDK "PRU Subsystem overview". | [assessment] PRU is a full processor and is timed by hand-counted instructions. MORPH is a fixed-function sequencer with a formally proved cost model. |
| **NXP FlexIO** | [published] Configurable timers and shifters that emulate UART, SPI and I2C. App notes give resource tables, e.g. AN12174 lists I2C master as 2 timers + 2 shifters. Source: NXP AN12174, AN5133. | [assessment] FlexIO is configured, not programmed. Its flexibility is bounded by the timer and shifter modes. MORPH is programmed. |
| **XMOS xCORE + XTA** | [published] A deterministic multicore architecture. The XMOS Timing Analyzer reports best-case and worst-case times between code endpoints, including I/O instructions. It reports failed timing requirements as compile errors, and needs extra information when an I/O operation can pause for an unknown time. Source: XMOS Timing Analyzer manual and whitepaper. | [assessment] **Closest prior art for the analysis side.** XTA checks timing on a deterministic core. MORPH differs in the points listed in §3. We found no XTA documentation of automatic synthesis of delay parameters, or of minimal infeasibility cores, but we have not verified that XTA lacks these. |
| **FlexPRET / PRET machines** | [published] FlexPRET (Zimmer, Broman, Shaver, Lee, RTAS 2014) is a fine-grained multithreaded RISC-V processor with hardware thread scheduling and timing instructions for mixed-criticality and precision-timed I/O. | [assessment] Same goal of repeatable timing, at processor scale. MORPH applies the idea to a Tiny Tapeout sequencer with 0.18 mm² of standard cells and adds certificate-producing synthesis. |

## 2. Timing theory

| Topic | Published | Relation |
|:--|:--|:--|
| **Parametric timed automata** | [published] Alur, Henzinger, Vardi, "Parametric real-time reasoning", STOC 1993, pp. 592–601. They introduce parametric timed automata and show that emptiness is undecidable in general. | [assessment] MORPH's synthesis problem is a decidable special case. Programs have finitely many unrolled paths, every time is affine in bounded integer parameters (L1, L4), and the parameters lie in a finite box. That is why exact search with complete certificates is possible here. |
| **WCET static analysis** | [published] A mature field: abstract interpretation of the pipeline and caches, giving upper bounds. | [assessment] MORPH needs no bounds. T1 gives the exact cost of every instruction, so event times are exact affine expressions, not intervals, except where the environment decides (EDGE), and those terms are kept symbolic. |

## 3. What MORPH contributes that we did not find in the sources above

[assessment, scoped to the sources listed]

1. **Exact symbolic timing over the whole program.** Every pin event on
   every control path gets an exact affine time over the WAIT parameters and
   symbolic environment edge latencies. There is no simulation sampling.
2. **Synthesis instead of checking.** The protocol designer writes timing
   windows in nanoseconds. The tool chooses the delay constants, and
   optimizes them against nominal targets.
3. **Two-sided certificates.** A FEASIBLE result is re-checked by
   re-executing it on an independent model. An INFEASIBLE result comes with a
   minimal conflicting set of windows, re-checked by brute force. For a
   single-gap window (L2), it can be an ISA-wide impossibility statement.
4. **The cost model is a theorem about the silicon RTL.** T1–T5 are proved
   unbounded on the exact RTL that was signed off, and they are guarded by
   negative controls. The analyzer does not assume a datasheet cycle table;
   it uses a proved one.
5. **Post-freeze evidence.** The protocols were written and verified after
   the layout was signed off, on the signed-off netlist. This shows directly
   that the flexibility is real for this chip.

## 4. Where MORPH is weaker [assessment]

* Throughput: every instruction takes 2 cycles, and fault-free output edges
  can be no closer than 2 cycles (T2). At 50 MHz, the finest output step is
  40 ns.
* One pin changes per instruction. Simultaneous multi-pin transitions are
  impossible; a test asserts that the analyzer rejects them. **Differential
  interfaces such as USB and Ethernet are therefore not supported, and no
  such claim is made.**
* 64 words of program memory and one active LOOP limit payload length and
  delay depth; see the memory boundary in the feasibility frontier.
* No FIFO or host data path during execution. Payloads are compiled into
  the image.

## Sources

* RP2040 datasheet (Raspberry Pi Ltd), PIO chapter; MicroPython `rp2` PIO tutorial: https://docs.micropython.org/en/latest/rp2/tutorial/pio.html
* TI Processor SDK, PRU subsystem overview: https://software-dl.ti.com/processor-sdk-linux/esd/AM64X/10_01_10_04/exports/docs/common/PRU-ICSS/Overview.html
* NXP AN12174, "Emulating UART, SPI and I2C with FlexIO": https://www.nxp.com/docs/en/application-note/AN12174.pdf
* XMOS Timing Analyzer manual: https://www.xmos.ai/download/XMOS-Timing-Analyzer-Manual(1_2).pdf
* XMOS Timing Analyzer whitepaper: https://www.xmos.ai/download/XMOS-Timing-Analyzer-Whitepaper(1_1).pdf
* Zimmer et al., FlexPRET, RTAS 2014; tech report: https://www2.eecs.berkeley.edu/Pubs/TechRpts/2013/EECS-2013-172.html
* Alur, Henzinger, Vardi, STOC 1993: https://cis.upenn.edu/~alur/Stoc93.html
