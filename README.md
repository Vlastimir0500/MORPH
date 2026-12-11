<p align="center">
  <img src="docs/assets/morph-hero.webp" width="100%" alt="MORPH wordmark beside an isometric render of the signed-off layout: Metal2, Metal3 and Metal4 masks and the placed standard cells of the real GDS, lifted apart in false colour" />
</p>

<h1 align="center">MORPH</h1>

<p align="center"><strong>Modular Open Reprogrammable Protocol Hardware</strong></p>

<p align="center">
A 64-word protocol engine for Tiny Tapeout on IHP SG13CMOS5L. Its cycle-cost model is proved on the RTL that was signed off. The host toolchain turns datasheet timing windows into programs for the frozen chip, and certifies each result.
</p>

<p align="center">
  <a href="https://github.com/Vlastimir0500/MORPH/actions/workflows/morph-engineering.yml?query=branch%3Acompetition%2Fmorph-x-final"><img src="https://github.com/Vlastimir0500/MORPH/actions/workflows/morph-engineering.yml/badge.svg?branch=competition%2Fmorph-x-final" alt="Engineering workflow status on this branch" /></a>
  <a href="https://github.com/Vlastimir0500/MORPH/actions/workflows/morph-formal-qualification.yml?query=branch%3Acompetition%2Fmorph-x-final"><img src="https://github.com/Vlastimir0500/MORPH/actions/workflows/morph-formal-qualification.yml/badge.svg?branch=competition%2Fmorph-x-final" alt="Formal qualification workflow status on this branch" /></a>
  <a href="https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671"><img src="https://img.shields.io/badge/signoff-run%2044727701671-0e7490?style=flat-square" alt="Physical signoff CI run 44727701671" /></a>
  <img src="https://img.shields.io/badge/process-IHP%20SG13CMOS5L-151b25?style=flat-square" alt="Process IHP SG13CMOS5L" />
  <img src="https://img.shields.io/badge/clock-50%20MHz-151b25?style=flat-square" alt="Clock constraint 50 MHz" />
  <img src="https://img.shields.io/badge/silicon-not%20yet%20fabricated-6d28d9?style=flat-square" alt="Not yet fabricated" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-151b25?style=flat-square" alt="Apache 2.0 licence" /></a>
</p>

<p align="center">
  <a href="COMPETITION_SUBMISSION.md"><strong>Competition write-up</strong></a> ·
  <a href="SUBMISSION.md">Judge's guide</a> ·
  <a href="MATHEMATICAL_MODEL.md">Mathematics</a> ·
  <a href="FORMAL_VERIFICATION_REPORT.md">Formal report</a> ·
  <a href="BENCHMARK_RESULTS.md">Benchmarks</a> ·
  <a href="PHYSICAL_QUALIFICATION.md">Physical</a> ·
  <a href="DEMONSTRATION_GUIDE.md">Demo</a>
</p>

> [!NOTE]
> **Abstract.** MORPH is a small sequencer that drives and samples eight pins from a 64 × 16-bit program. Five theorems about its timing (T1–T5) are proved by unbounded k-induction on the protected production RTL. The main one says that every instruction costs exactly 2 cycles, except `WAIT n` (n + 2) and `EDGE` (k + 2). With that model, a host tool computes the exact time of every pin event on every control path as an affine expression. It then solves for the delay constants that put each event inside its datasheet window. A feasible answer comes with a certificate that is re-checked on an independent cycle-accurate model. An infeasible answer comes with a minimal set of conflicting windows. Five protocols were written this way **after** the layout was signed off. WS2812B, DMX512, 1-Wire and two Manchester variants run cycle for cycle identically on the RTL and on the signed-off gate-level netlist, over 154,065 cycles.

> [!IMPORTANT]
> No MORPH chip has been fabricated. All evidence here is simulation, formal proof, static timing analysis and physical-verification output. The images of the die are renders of the real GDS and DEF in false colour, not photographs. Each figure's source is listed in [docs/assets/PROVENANCE.md](docs/assets/PROVENANCE.md).

---

## Contents

[Motivation](#1-research-motivation) · [Architecture](#2-architecture) · [Instruction set](#3-instruction-set) · [Mathematics](#4-mathematical-foundations) · [Analyzer and synthesizer](#5-analyzer-and-synthesizer) · [Protocols](#6-protocol-matrix) · [Capture and replay](#7-capture-and-replay) · [Physical implementation](#8-physical-implementation) · [Benchmarks](#9-benchmarks) · [Verification](#10-formal-verification-and-testing) · [Reproduce](#11-reproducibility) · [Prior art](#12-novelty-and-prior-art) · [Competition](#13-competition-entry) · [Limitations](#14-limitations-and-future-work) · [Repository map](#15-repository-map) · [Licence and citation](#16-licence-and-citation)

---

## 1. Research motivation

A Tiny Tapeout design is frozen months before anyone can test it. A protocol bug found after signoff cannot be fixed in RTL, and a protocol that nobody thought of before the deadline cannot be added. A small programmable engine solves half of this problem: the protocol becomes software. The other half is whether that software meets the protocol's timing on a chip that has no debugger and no oscilloscope attached. A missed timing window is a bug just as surely as a wrong bit.

MORPH asks a narrow question: **can a frozen, very small engine be given new protocols after signoff, with a guarantee about their timing rather than a test-bench impression of it?** The answer here has three parts:

1. **A proved cost model.** The engine's timing is a theorem about the exact RTL that was signed off (T1–T5), not a table in a datasheet.
2. **Synthesis instead of hand-tuning.** The designer states timing windows in nanoseconds. The tool chooses the `WAIT` constants, or proves that none exist for the given program shape.
3. **Evidence on the frozen netlist.** The post-freeze protocols are checked on the signed-off gate-level netlist, identified by its hash.

The engine is deliberately weak: two cycles per instruction, one pin change per instruction, 64 words. The contribution is the guarantee layer around it, not raw I/O capability. [§9](#9-benchmarks) compares it with PIO, PRU, FlexIO, XMOS and FlexPRET.

---

## 2. Architecture

<p align="center"><img src="docs/assets/morph-architecture.svg" width="100%" alt="Block diagram. Left, host tooling: timing spec and template, morph_temporal.py, certificate, assembler, capture-replay compiler, reference model. Right, the frozen ASIC: programming interface, program memory (1,024 flip-flops), sequencer (46), timing engine (8), input synchronizer (24), datapath (9), trace capture (256 plus 22), GPIO output (16), and the eight protocol pins." /></p>

The frozen ASIC holds only what must run at clock speed. Everything that interprets protocols runs on a host and can change at any time.

| Frozen in silicon ([`rtl/`](rtl/), [`tinytapeout-template-v2/src/`](tinytapeout-template-v2/src/)) | Host software ([`compiler/`](compiler/), [`sim/`](sim/)) |
|:--|:--|
| 64 × 16-bit program memory, written through the programming port | `morph_temporal.py`: path analysis, timing synthesis, certificate checking |
| Sequencer `FETCH → EXEC → WAIT_STATE / EDGE_WAIT`, one counted `LOOP` | `morph_assembler_v2.py`: 13 opcodes, reserved-bit and branch checks |
| 8-bit `WAIT` counter; two-flop input synchronizer with edge detection | `morph_postfreeze.py`: the five post-freeze protocol templates |
| 8-bit shift register and 1-bit sample register | `morph_x_replay.py`, `morph_x_multireplay.py`: capture → replay |
| Per-pin `pin_out` and `pin_oe`; any fault clears every output enable | `morph_isa_model_v2.py`: cycle-accurate reference model |
| MORPH X trace capture: 8 events × 32 bit | `morph_protocol_decoders.py`: independent protocol decoders, 1-Wire slave model |

The program port is `ui_in[7]` (program mode), `ui_in[5:0]` (address), `ui_in[6]` (byte select) and `uio[7:0]` (data). Outside program mode, `ui_in[6]` selects trace readout on `uo_out`. Protocol pins are `uio[7:0]`. The top level holds `uio_oe` at zero during reset, during programming and while the design is not enabled. That gating is formally proved ([`formal/qualification/`](formal/qualification/)).

<p align="center"><img src="docs/assets/morph-exploded-view.webp" width="100%" alt="Exploded isometric view of the logic region of the real layout: devices coloured by function at the bottom, then Metal1, Metal2, Metal3 and Metal4 sheets lifted apart, with callouts at the placement centroids of instruction memory, capture buffer, execution core, timing engine, edge detection and GPIO output" /></p>
<p align="center"><sub>Exploded view of the logic region of the signed-off layout. Every sheet is real GDS or DEF data in false colour; only the vertical spacing is invented. Callouts sit at the placement centroids of the flip-flops of each function, classified by Q-net name.</sub></p>

---

## 3. Instruction set

<p align="center"><img src="docs/assets/instruction-encoding.svg" width="100%" alt="Bit-field diagram of all 13 MORPH V2 instructions plus the reserved opcodes, with the cycle cost of each" /></p>

Words are 16 bits with the opcode in `[15:12]`. A set reserved bit, a pin selector above 7, an invalid `LOOP`, or an opcode `0xD`–`0xF` **faults**: `fault` is set, every `pin_oe` is cleared and the engine halts. [`docs/isa_v2.md`](docs/isa_v2.md) is the normative specification.

| Op | Mnemonic | Operands | Semantics | Cycles |
|:--:|:--|:--|:--|:--:|
| `0x0` | `HALT` | — | stop; keeps pin values and enables | — |
| `0x1` | `DRIVE` | pin, v | `pin_out[p] ← v`, `pin_oe[p] ← 1` | 2 |
| `0x2` | `SAMPLE` | pin | `sample ← pin_in[p]` (synchronized) | 2 |
| `0x3` | `WAIT` | n ∈ 0..255 | idle | n + 2 |
| `0x4` | `EDGE` | pin, dir, timeout t ∈ 0..127 | wait for a rising or falling edge; t = 0 waits forever; timeout → fault | k + 2 |
| `0x5` | `SHIFT` | — | `shift ← (shift << 1) \| sample` | 2 |
| `0x6` | `BRANCH` | target | `pc ← target` | 2 |
| `0x7` | `RELEASE` | pin | `pin_oe[p] ← 0`, `pin_out[p] ← 0` | 2 |
| `0x8` | `BRANCH_SAMPLE` | e, target | branch if `sample = e` | 2 |
| `0x9` | `LOOP` | count 1..63, back target | repeat the region; one active loop; nesting faults | 2 |
| `0xA` | `LOAD_IMM` | imm8 | `shift ← imm8` | 2 |
| `0xB` | `OD_SHIFT` | pin | open-drain bit: pull low if `shift[7] = 0`, else release; shift | 2 |
| `0xC` | `DRIVE_SHIFT` | pin | `pin_out[p] ← shift[7]`, enable; shift | 2 |

Here k is the number of cycles spent in `EDGE_WAIT`. It depends on when the input changes (1 ≤ k ≤ t when bounded).

<p align="center"><img src="docs/assets/temporal-execution.svg" width="100%" alt="Animated state machine FETCH, EXEC, WAIT_STATE, EDGE_WAIT, HALT with a cycle-by-cycle trace from the reference model of a seven-word program; a cursor steps through the cycles and highlights the active state" /></p>

**Firmware example.** A template for WS2812B, from [`protocols/postfreeze/ws2812b_2led.tmorph`](protocols/postfreeze/ws2812b_2led.tmorph). The braces are parameters that the synthesizer solves for. The `@` tags name the events that timing constraints refer to.

```asm
DRIVE 0, 0                ; @reset
rst: WAIT 255
LOOP 56, rst              ; reset low > 280 us
LOAD_IMM 0x12             ; first byte
b0: DRIVE 0, 1            ; @hi[msb]   every bit starts high
WAIT {th}
DRIVE_SHIFT 0             ; @ds[last]  stays high for a 1, falls for a 0
WAIT {tm}
DRIVE 0, 0                ; @lo[last]
WAIT {tl}
LOOP 8, b0
```

The synthesizer returns `th = 16, tm = 16, tl = 15`. A 0-bit is then high for 4 + 16 = 20 cycles (400 ns) and a 1-bit for 40 cycles (800 ns). The whole two-LED image is [52 words](protocols/postfreeze/ws2812b_2led.morph).

<details>
<summary><strong>Limits of the instruction set</strong></summary>

* Fault-free output changes are at least 2 cycles apart, and never exactly 3 apart (T2). At 50 MHz the finest output step is 40 ns.
* One pin changes per instruction. Simultaneous edges on two pins cannot be produced; the analyzer rejects specs that need them.
* 64 words and one active `LOOP`. Long payloads and long delays compete for memory ([memory boundary](#9-benchmarks)).
* No FIFO and no host data path while running: payload bytes are compiled into the image.
* `EDGE` with timeout 0 may wait forever. This is intended, and the analyzer treats it as an unbounded environment variable.

</details>

---

## 4. Mathematical foundations

The full statements, proofs and evidence labels are in [MATHEMATICAL_MODEL.md](MATHEMATICAL_MODEL.md). The names T1–T5 and L1–L4 are this project's own labels, not results from the literature. Each result is marked **RTL-proved** (unbounded k-induction on the protected RTL), **paper proof** (argued from the RTL-proved facts) or **tested**.

**Machine.** The engine is a synchronous finite-state machine. Its execution state is

```math
\sigma = (\mathit{state},\ pc,\ ir,\ w,\ \lambda,\ o,\ e,\ s,\ r,\ f,\ \tau)
```

The components are the FSM state, program counter, instruction register, wait counter, loop registers, `pin_out`, `pin_oe`, sample register, shift register, fault flag and timeout flag. A clock edge computes $`\sigma_{t+1} = \delta(\sigma_t, M, x_t)`$ from program memory $`M`$ and the synchronized input $`x_t`$. An *execution step* is a cycle with $`\mathit{state} = \mathrm{EXEC}`$; let $`X_i`$ be the cycle of step $`i`$.

**T1 (step cost), RTL-proved.** If step $`i`$ executes word $`w_i`$, then

```math
X_{i+1} - X_i \;=\;
\begin{cases}
n + 2 & w_i = \texttt{WAIT}\ n \\[2pt]
k_i + 2 & w_i = \texttt{EDGE}\ p,d,t,\qquad 1 \le k_i,\ \ t \neq 0 \Rightarrow k_i \le t \\[2pt]
2 & \text{otherwise.}
\end{cases}
```

**L1 (affine time), paper proof.** Along any control path the first step is at cycle 2, so

```math
X_m \;=\; 2 + \sum_{i<m} c_i \;=\; \mathbf{a}_m^{\top}\mathbf{x} \;+\; \mathbf{b}_m^{\top}\mathbf{k} \;+\; c_m
```

This is an affine function with integer coefficients of the `WAIT` parameters $`\mathbf{x} \in [0,255]^p`$ and the edge latencies $`\mathbf{k}`$. A parameter inside a `LOOP` appears with its repeat count as its coefficient.

**T2 (gap lattice): RTL-proved for gaps 1 and 3, paper proof for the rest.** In fault-free execution, the gap between consecutive output changes lies in

```math
G \;=\; \{2\} \,\cup\, \{4, 5, 6, \dots\}, \qquad\text{and every } g \in G \text{ occurs.}
```

**Quantization.** A window $`[t_{\min}, t_{\max}]`$ in seconds becomes $`[\lceil t_{\min} f\rceil,\ \lfloor t_{\max} f\rfloor]`$ cycles at clock $`f`$; targets round to the nearest cycle. The conversion never admits a gap that lies outside the real window.

**L2 (window feasibility), paper proof.** A single gap between adjacent output events can meet the window only if

```math
G \,\cap\, \bigl[\lceil t_{\min} f\rceil,\ \lfloor t_{\max} f\rfloor\bigr] \;\neq\; \varnothing
```

*Example:* a 10 Mb/s Manchester half-bit is 50 ns ± 5 %. At 50 MHz that is $`[2.375, 2.625]`$ cycles. The integer window $`[3, 2]`$ is empty, so no MORPH program can meet it at that clock.

**T4 (edge latency), RTL-proved.** Suppose an `EDGE` executes at $`X_i`$ and the input first shows the awaited level in cycle $`s \ge X_i - 1`$. Then $`X_{i+1} = s + 4`$.

**T5 (bounded progress), RTL-proved.** `WAIT_STATE` is left within 256 cycles of its execution step; a bounded `EDGE_WAIT` within 127.

**T3 (reset completeness) is RTL-proved; L3 (determinism) has a paper proof.** One cycle of reset or program mode sets all 14 execution registers to fixed values, and program memory is kept. After reset the run is a deterministic function of $`(M, x_0, x_1, \dots)`$. This is why a certificate checked on the reference model also speaks about the hardware.

**L4 (problem class), paper proof.** Each constraint instance is a two-sided integer linear inequality. The optimization is a weighted absolute-error objective over a finite box:

```math
\min_{\mathbf{x} \in [0,255]^p}\ \sum_j w_j \,\bigl|\mathbf{a}_j^{\top}\mathbf{x} + c_j - \theta_j\bigr|
\quad\text{s.t.}\quad \ell_j \le \mathbf{a}_j^{\top}\mathbf{x} + c_j \le h_j \quad \forall j
```

**Robust semantics.** When a gap contains edge latencies $`\mathbf{k}`$ chosen by the environment, the constraint must hold for every admissible $`\mathbf{k}`$: $`\min_{\mathbf{k}} \text{gap} \ge \ell_j`$ and $`\max_{\mathbf{k}} \text{gap} \le h_j`$. An unbounded latency makes every finite upper bound infeasible.

> [!WARNING]
> **The fault-free hypothesis is necessary.** An `EDGE` timeout is raised from `EDGE_WAIT`, off the instruction schedule, so a fault can release pins 3 cycles after the previous change. The cover `C_gap3_with_fault` reaches exactly this. The negative control `gap_three_without_fault_hypothesis` shows that T2 without the hypothesis is false.

<details>
<summary><strong>What is proved and what is tested</strong></summary>

| Statement | Evidence | Where |
|:--|:--|:--|
| T1–T5 on production RTL | k-induction, unbounded: 29 assertions (11 theorem + 18 lemma), 6 covers, 7 negative controls refuted | [`formal/temporal/`](formal/temporal/) |
| Reference model ≡ RTL | Verilator differential tests, cycle by cycle | [`sim/test_morph_rtl_diff_v2.py`](sim/test_morph_rtl_diff_v2.py) |
| Analyzer ≡ reference model | 1,062 tests (600 random programs, loop exits, data paths, edges, all 256 `WAIT` costs); 8 / 8 seeded analyzer mutants detected | [`sim/test_morph_temporal.py`](sim/test_morph_temporal.py) |
| Synthesized images: RTL ≡ signed-off netlist ≡ model | cocotb, 154,065 cycles, pin for pin | [`test_postfreeze.py`](tinytapeout-template-v2/test/test_postfreeze.py) |
| Protocol correctness | independent decoders and a reactive 1-Wire slave | [`sim/morph_protocol_decoders.py`](sim/morph_protocol_decoders.py) |

The analyzer is not proved sound for all programs. Each certificate closes that gap for its own image, because it is re-validated on the reference model and not on the analyzer.

</details>

---

## 5. Analyzer and synthesizer

<p align="center"><img src="docs/assets/mta-pipeline.svg" width="100%" alt="Seven-stage pipeline from datasheet spec to constraints, integer synthesis, firmware, certificate, independent re-check and execution, with WS2812B values at each stage, and two kinds of infeasibility below" /></p>

**Input**: a template and a spec. The spec for WS2812B lists datasheet windows in nanoseconds; an excerpt:

```json
{"id": "T0H", "from": "hi.0", "to": "ds",  "min_ns": 250, "max_ns": 550, "target_ns": 400},
{"id": "T1H", "from": "hi.1", "to": "lo",  "min_ns": 650, "max_ns": 950, "target_ns": 800},
{"id": "RES", "from": "reset", "to": "hi", "min_ns": 280000, "max_ns": 10000000}
```

**Synthesis and check** (actual output):

```console
$ python3 compiler/morph_temporal.py synth protocols/postfreeze/ws2812b_2led.tmorph spec.json --clock-hz 50e6 -c cert.json -o ws.morph
ws2812b_6bytes: FEASIBLE assignment={'th': 16, 'tm': 16, 'tl': 15} words=52
$ python3 compiler/morph_temporal.py check cert.json
{"verified": true, "method": "cycle-accurate reference model"}
```

The certificate (`morph-temporal-certificate/1`) stores the full spec, the template hash, the assignment, the image and its SHA-256, and every constraint instance with its achieved gap. `check` re-assembles the image, runs it on the reference model, and re-measures every gap from the observed pin events. It does not trust the analyzer.

**An impossible request** (actual output):

```console
$ python3 compiler/morph_temporal.py synth protocols/postfreeze/manchester_exact_1mbps.tmorph man10.spec.json --clock-hz 50e6 -c man10.json
manchester_10mbps: INFEASIBLE reason=no integer WAIT assignment satisfies the timing windows
  core: HALF_BIT: gap ranges over [6, 261] for parameter domains {'hb': (0, 255)} but the window is [3, 2]
$ python3 compiler/morph_temporal.py check man10.json
{"verified": true, "method": "brute-force enumeration of core"}
```

**Two kinds of "no".** An INFEASIBLE certificate names a minimal set of conflicting constraints: removing any one of them makes the rest feasible.

* Usually this is a statement about *the template*, and another program shape may succeed.
* If the core is a single window that contains no achievable gap (L2), the statement is about *the ISA at that clock*: no program can meet it. 10 Mb/s Manchester at 50 MHz is of this kind.
* At 100 MHz the same window contains 5 cycles. This template needs at least 6 between half-bits (`DRIVE_SHIFT` plus `LOAD_IMM`), so there the result is template-relative.

A third outcome, resource infeasibility, means the instantiated program exceeds 64 words.

The solver is a branch and bound with an admissible bound and a node budget of 200,000. If the budget runs out, it reports `UNDECIDED` or `FEASIBLE_SUBOPTIMAL`, never a proof.

---

## 6. Protocol matrix

<p align="center"><img src="docs/assets/protocol-switching.gif" width="100%" alt="Animation: the same netlist loads five different program images in turn (UART TX, SPI mode 0, WS2812B, DMX512, Manchester); for each, the program memory map fills to its word count and the waveform from a reference-model run is drawn" /></p>

All programs run on the same frozen engine. The clock is 50 MHz (20 ns per cycle). "Post-freeze" means written after the signoff of 20 November 2026.

| Protocol | Timing requirement (source) | Words | Achieved | Verification | Max. error | Limitations |
|:--|:--|--:|:--|:--|:--|:--|
| **WS2812B**, 2 LEDs (post-freeze) | T0H 250–550 ns, T1H 650–950 ns, T0L 700–1000 ns, T1L 300–600 ns, reset ≥ 280 µs (Worldsemi datasheet) | 52 | T0H 400 ns, T1H 800 ns, T0L 820/860 ns, T1L 420/460 ns, reset 290 µs | certificate, decoder, RTL, gate-level | 1 cycle vs target, inside all windows | 6 bytes in the image; LED supply may need a level shifter |
| **DMX512**, start code + 5 slots (post-freeze) | bit 4 µs (3.92–4.08), break ≥ 92 µs, MAB ≥ 12 µs (ANSI E1.11) | 64 | bit 4.00 µs, break 103.6 µs, MAB 16 µs | certificate, decoder, RTL, gate-level | 0 | **logic level only: needs an external RS-485 transceiver**; uses all 64 words |
| **1-Wire READ ROM** (post-freeze) | reset 480–640 µs, presence sample 66–75 µs, write and read slots (Maxim AN126, standard speed) | 55, 2 paths | reset 485.1 µs, sample at 70.0 µs; ROM byte 0x28 read | certificate, reactive slave model, RTL, gate-level | 4 cycles (80 ns) vs target | open drain needs an external pull-up; the no-device path is checked on the model only |
| **Manchester 1 Mb/s, exact** (post-freeze) | half-bit 500 ns ± 5 % (tolerance chosen for this demo) | 38 | every half-bit 25 cycles | certificate, decoder, RTL, gate-level | 0 | one byte per image |
| **Manchester 1 Mb/s, compact** (post-freeze) | same | 36 | half-bits of 24 or 26 cycles | certificate, decoder, RTL, gate-level | 1 cycle | the loop's `LOAD_IMM` costs 2 cycles at nibble boundaries |
| **Manchester 10 Mb/s** | half-bit 50 ns ± 5 % | — | **infeasible**: empty window (L2) | certificate re-checked by enumeration | — | not possible at 50 MHz on this ISA |
| UART TX 0xA5 | 115,200 baud | 31 | bit 436 cycles: 114,679 baud (−0.45 %) | model, RTL tests | — | fixed byte; rate quantized to whole cycles |
| UART RX 0xA6 (protected image) | 115,200 baud | 18, 3 paths | samples with `EDGE` and `WAIT` | model, RTL tests | — | one byte |
| SPI modes 0–3, 0xA5 | CPOL / CPHA | 44 / 11 / 11 / 11 | SCK period 50 cycles (1 µs) | model, RTL tests | — | transmit only, single byte |
| I²C write and address probe | open drain, ACK / NACK | 44–61, 2–4 paths | pin-event gaps of 2–68 cycles | model, RTL tests | — | scoped tests of addressing, ACK/NACK and release |

The five post-freeze images ran on the RTL top level and on the **signed-off gate-level netlist** (sha256 `b88fda85…cfeb`). Pin levels matched the reference model in every cycle:

| Image | Cycles |
|:--|--:|
| WS2812B | 19,449 |
| DMX512 | 21,185 |
| 1-Wire | 107,205 |
| Manchester, exact | 2,538 |
| Manchester, compact | 3,688 |
| **Total** | **154,065** |

This is direct evidence that the flexibility exists on this frozen chip. It does not depend on an RTL that could still change.

<p align="center"><img src="docs/assets/protocol-waveforms.svg" width="100%" alt="Waveforms from reference-model runs: UART TX bit of 436 cycles, SPI mode 0 with CS, MOSI and SCK, WS2812B T0H 400 ns and T1H 800 ns, DMX512 break 103.6 microseconds and MAB 16 microseconds, 1-Wire reset of 485 microseconds with slave presence pulse and ROM bits, Manchester half-bit 25 cycles" /></p>

> [!CAUTION]
> **Not supported, and not claimed:** USB, Ethernet and other differential or high-speed interfaces. They need simultaneous edges on two pins, which T2 and the single-issue design exclude. They also need transceivers and electrical compliance that this design does not have. UART, SPI and I²C are shown for the tested byte patterns only. They are not standards certification and not interoperability with physical parts.

---

## 7. Capture and replay

<p align="center"><img src="docs/assets/capture-replay.svg" width="100%" alt="Capture to replay: a captured waveform on uio[0] with edges at t = 7, 13 and 19; three 32-bit trace records; temporal IR with events at cycles 0, 6 and 12; a seven-word firmware image; the replay on the reference model with edges at +0, +6 and +12; and the differential checks" /></p>

The MORPH X capture block records up to 8 input changes. Each record is 32 bits: a 16-bit timestamp, an 8-bit mask of changed pins and the 8 pin levels. The host reads the records through `ui_in`/`uo_out`. It then compiles one pin's edges into a program that reproduces their relative timing:

```console
$ python3 compiler/morph_x_replay.py examples/morph_x_replay_capture.json --pin 0 --output-dir build/replay
VERIFIED V2 MODEL TIMING: 3 events / 7 words
```

The generated program is `DRIVE 0,1 · WAIT 2 · DRIVE 0,0 · WAIT 2 · DRIVE 0,1 · RELEASE 0 · HALT`. On the model its edges fall at +0, +6 and +12 cycles, matching the capture. [`sim/test_morph_x_replay_rtl.py`](sim/test_morph_x_replay_rtl.py) checks the same images on the RTL. [`compiler/morph_x_multireplay.py`](compiler/morph_x_multireplay.py) extends replay to several pins and rejects collisions.

**Limits.** This is replay of recorded edges, not protocol inference.

* At most 8 events, and relative timing only.
* Gaps of 1 or 3 cycles are rejected (T2).
* A capture that overflows is refused.
* Timestamps that wrap more than once cannot be told apart.

See [`docs/MORPH_X_CAPTURE_V01.md`](docs/MORPH_X_CAPTURE_V01.md).

---

## 8. Physical implementation

<p align="center"><img src="docs/assets/morph-die-layout.webp" width="100%" alt="Full die, 1724.16 by 710.64 micrometres, rendered from 12 layers of the signed-off GDS in false colour; the standard-cell logic occupies the left third, the rest is filler and power straps" /></p>
<p align="center"><sub>The whole 8×4-tile die rendered from the signed-off GDS (12 layers, false colour). The logic occupies x = 3–544 µm; the rest of the tile area holds filler cells and the power grid.</sub></p>

<p align="center"><img src="docs/assets/morph-floorplan.webp" width="100%" alt="Placement of the logic region with every cell coloured by function (program memory, capture buffer, sequencer and others), next to the clock tree extracted from the DEF" /></p>

<p align="center"><img src="docs/assets/physical-design-summary.svg" width="100%" alt="Signoff numbers: die 1724.16 by 710.64 micrometres, 9,409 standard cells, 14.81 percent utilization, setup WNS 6.595 ns, hold WNS 0.102 ns, Fmax estimate 74.6 MHz, power 8.028 mW, DRC LVS antenna zero, 616 clock buffers, 346.9 mm of routed wire, and flip-flops by function" /></p>

| Item | Value | Source |
|:--|:--|:--|
| Process, flow | IHP SG13CMOS5L, Tiny Tapeout 8×4 tiles, LibreLane / OpenROAD | [run 44727701671](https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671), commit `1290ce4`, 2026-11-20 |
| Die | 1724.16 × 710.64 µm | `final/metrics.json` |
| Cells | 9,409 standard cells, 1,405 flip-flops, 178,938 µm² (14.81 %) | same |
| Clock | 50 MHz constraint; CTS: 616 buffers, 1,405 sinks | `cts.rpt` |
| Setup WNS | 6.595 / 8.581 / 9.671 ns (slow 1.08 V 125 °C / typical / fast); TNS 0 | STA, three corners |
| Hold WNS | 0.102 ns (fast corner); TNS 0 | STA |
| Fmax estimate | 74.6 / 87.6 / 96.8 MHz, from the 20 ns period minus setup slack | estimate, not a measurement |
| Power | 8.028 mW at 50 MHz, about 321 pJ per instruction | OpenROAD estimate |
| Checks | DRC 0, LVS 0, antenna 0 (6 diodes inserted), XOR 0 | signoff reports |
| Routing | 346.9 mm total; Metal2 158.1 mm, Metal3 177.1 mm, Metal4 11.6 mm | OpenROAD; per layer from the DEF |
| GDS | sha256 `a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd` | artifact `tt_submission` |

<details>
<summary><strong>Cell-level detail from the GDS</strong></summary>

<p align="center"><img src="docs/assets/morph-layout-zoom.webp" width="100%" alt="Logic region of the GDS and a 60 by 30 micrometre detail showing individual standard cells, contacts, Metal1 and Metal2" /></p>

Program memory is built from flip-flops (1,024 of the 1,405), because the design has no SRAM macro. The sequencer, timing engine and datapath together use 63 flip-flops. The full report, with the timing paths and the gate-level evidence, is [PHYSICAL_QUALIFICATION.md](PHYSICAL_QUALIFICATION.md).

</details>

---

## 9. Benchmarks

All numbers are rows of [`benchmark_results.csv`](benchmark_results.csv). `python3 scripts/morph_benchmarks.py` regenerates the file byte for byte, and CI checks this with `git diff --exit-code`. The analysis is in [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md).

<p align="center"><img src="docs/assets/feasibility-heatmap.svg" width="100%" alt="Feasibility map: six protocol templates by eighteen clock frequencies from 1 to 100 MHz; feasible cells show program words, others are timing-infeasible or over 64 words" /></p>

The map answers the question "where does this frozen ISA stop, and why?"

* WS2812B becomes feasible at 16 MHz.
* DMX512 is feasible from 2 to 60 MHz and runs out of memory from 66 MHz.
* 1-Wire is feasible from 2 to 66 MHz.
* Exact 1 Mb/s Manchester is feasible from 12 MHz; the compact variant from 40 MHz.
* 10 Mb/s Manchester is infeasible at every clock tried. At 16 of the 18 clocks the reason is architectural (L2).

All 108 certificates were re-checked.

<p align="center"><img src="docs/assets/timing-accuracy.svg" width="100%" alt="For each timing constraint of the five post-freeze protocols, the datasheet window as a bar, the nominal target as a tick and the achieved gap as a dot; all dots lie inside their windows" /></p>

<p align="center"><img src="docs/assets/memory-boundary.svg" width="100%" alt="Program words needed versus clock frequency for each protocol, with the 64-word limit; DMX512 and 1-Wire cross the limit at high clock rates" /></p>

<details>
<summary><strong>Static audit of the shipped firmware</strong></summary>

<p align="center"><img src="docs/assets/firmware-audit.svg" width="100%" alt="Gaps between pin events in the shipped UART, SPI, I2C and edge firmware on a log axis; no gap of 1 or 3 cycles occurs" /></p>

The analyzer enumerated every control path of the firmware that shipped before this work. No program contains a 1- or 3-cycle gap, as T2 requires. UART TX has a bit period of exactly 436 cycles: 114,679 baud at 50 MHz, 0.45 % below 115,200.

</details>

<p align="center"><img src="docs/assets/architecture-comparison.svg" width="100%" alt="Comparison table of MORPH with RP2040 PIO, TI PRU, NXP FlexIO, XMOS xCORE with XTA and FlexPRET on timing mechanism, cycles per instruction, program memory, static timing analysis, delay synthesis, proofs, data path and availability" /></p>

The other systems are far more capable I/O engines, and they exist as silicon; MORPH does not yet. Their entries are published facts from the sources in [§12](#12-novelty-and-prior-art). None of them was run or measured here. "Not found" means not found in the cited documentation; we did not verify absence.

---

## 10. Formal verification and testing

<p align="center"><img src="docs/assets/verification-pipeline.svg" width="100%" alt="Seven layers of evidence: model and analyzer tests, RTL differential tests, safety proofs, temporal theorems, non-vacuity covers and negative controls, post-freeze hardware tests, physical signoff; each with what it establishes and what it does not cover" /></p>

| Evidence | Result | Scope and limits |
|:--|:--|:--|
| `pytest sim` | **1,409 passed** | model, assembler, analyzer, synthesizer, decoders, replay, RTL differential tests (Verilator) |
| Temporal theorems T1–T5 | **PASS**, k-induction (bitwuzla): base case depth 12, induction at depth 8, 29 assertions | unbounded, on the protected RTL `ebaad3f7…0895de98`, for any of the $`2^{1024}`$ program images; the only assumption is reset in the first cycle |
| Covers | **6 / 6 reached** at steps 5–8 | shows the theorems are not vacuous |
| Negative controls | **7 / 7 refuted** | each false neighbour of a theorem yields a counterexample |
| Analyzer mutants | **8 / 8 detected** | the test suite catches seeded analyzer bugs |
| Existing safety proofs | **2 / 2 PASS** (ABC PDR) | top-level output gating; a fault releases every pin |
| Post-freeze hardware | **5 RTL + 5 gate-level PASS** | cocotb; zero-delay gate-level simulation, no SDF |
| ABC PDR on T1–T5 | **not completed** | an optional second engine; the k-induction proof is complete without it |

Run them with `bash formal/temporal/run.sh` (about 10 s) and `bash formal/qualification/run.sh`. The proofs treat the two-flop synchronizer as ideal. They do not cover metastability, analogue pin behaviour or the trace-capture block. The equivalence of model, RTL and netlist is shown by simulation, not by formal equivalence checking. The complete account is [FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md).

**CI.** [`morph-engineering.yml`](.github/workflows/morph-engineering.yml) does the following:

* runs the Python and RTL tests;
* checks that the post-freeze images and the benchmark CSV regenerate unchanged;
* builds the GDS with the Tiny Tapeout action and runs precheck;
* runs the gate-level tests, including the post-freeze images on the frozen netlist;
* runs the physical-signoff gate.

[`morph-formal-qualification.yml`](.github/workflows/morph-formal-qualification.yml) runs both proof suites. The badges at the top show the state of this branch.

<details>
<summary><strong>Earlier qualification evidence</strong></summary>

The M6 release [`morph-x-m6-v0.7`](https://github.com/Vlastimir0500/MORPH/tree/morph-x-m6-v0.7) and the cleanup commit [`c0594f0`](https://github.com/Vlastimir0500/MORPH/commit/c0594f09841c6d94d7867c43150640bb4b870ac2) passed engineering run [44441059766](https://github.com/Vlastimir0500/MORPH/actions/runs/44441059766) and formal run [44441059737](https://github.com/Vlastimir0500/MORPH/actions/runs/44441059737). The layout used here comes from the later signoff run [44727701671](https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671) at commit `1290ce4`, which is the qualified baseline of this branch. Check a run's `head_sha` before attributing its results to a source state. The previous README figures are kept in [`assets/readme/`](assets/readme/).

</details>

---

## 11. Reproducibility

Use Linux or WSL2. You need Python ≥ 3.10 with pytest, Verilator, and the oss-cad-suite (Yosys, SymbiYosys, bitwuzla, yices). Gate-level runs also need Icarus Verilog ≥ 13, cocotb 2.x and the IHP PDK cell models. [DEMONSTRATION_GUIDE.md](DEMONSTRATION_GUIDE.md) gives the expected output of each command.

```bash
git clone https://github.com/Vlastimir0500/MORPH.git && cd MORPH
git checkout competition/morph-x-final

python3 scripts/morph_demo.py                  # five-minute tour: UART, WS2812B synthesis, 1-Wire, an impossible spec
python3 -m pytest -q sim                       # 1,409 tests
bash formal/temporal/run.sh                    # T1–T5, covers, negative controls
bash formal/qualification/run.sh               # existing safety proofs
bash scripts/run_postfreeze_hw.sh rtl          # five post-freeze protocols on the RTL top level
bash scripts/run_postfreeze_hw.sh gl           # the same on the signed-off netlist (hash-checked)
```

Assemble, analyze, synthesize and check:

```bash
mkdir -p build
python3 compiler/morph_assembler_v2.py assemble protocols/v2_uart_tx_a5.morph -o build/uart.hex
python3 compiler/morph_temporal.py analyze protocols/v2_uart_tx_a5.morph --clock-hz 50e6 -o build/uart.json
python3 -c "import json; json.dump(json.load(open('protocols/postfreeze/ws2812b_2led.certificate.json'))['spec'], open('build/ws.spec.json', 'w'))"
python3 compiler/morph_temporal.py synth protocols/postfreeze/ws2812b_2led.tmorph build/ws.spec.json --clock-hz 50e6 -c build/ws.cert.json -o build/ws.morph
python3 compiler/morph_temporal.py check build/ws.cert.json
python3 compiler/morph_postfreeze.py --out build/postfreeze      # rebuild all five post-freeze images
python3 compiler/morph_x_replay.py examples/morph_x_replay_capture.json --pin 0 --output-dir build/replay
```

Benchmarks and figures:

```bash
python3 scripts/morph_benchmarks.py && git diff --exit-code benchmark_results.csv
pip install -r docs/assets/requirements.txt && bash docs/assets/src/make_assets.sh
```

---

## 12. Novelty and prior art

What we believe is new is listed below. The claims are scoped to the sources cited here ([RESEARCH_NOVELTY.md](RESEARCH_NOVELTY.md), [PRIOR_ART_COMPARISON.md](PRIOR_ART_COMPARISON.md)).

1. **Exact symbolic timing for every path.** Each pin event gets an exact affine time over the delay parameters and the symbolic edge latencies, rather than an interval or a simulation sample.
2. **Synthesis of delays from nanosecond windows.** The delays are optimized against nominal targets, and the results carry two-sided certificates. Feasible results are re-executed; infeasible ones come with a minimal core that is re-checked by enumeration.
3. **A cost model proved on the signed-off RTL**, with covers and negative controls, instead of an assumed cycle table.
4. **Post-freeze evidence**: protocols designed after signoff and checked on the frozen netlist.

**Related work.** Programmable I/O engines are well established:
[RP2040 PIO](https://docs.micropython.org/en/latest/rp2/tutorial/pio.html),
[TI PRU-ICSS](https://software-dl.ti.com/processor-sdk-linux/esd/AM64X/10_01_10_04/exports/docs/common/PRU-ICSS/Overview.html) and
[NXP FlexIO (AN12174)](https://www.nxp.com/docs/en/application-note/AN12174.pdf).
The closest work on the analysis side is the
[XMOS Timing Analyzer](https://www.xmos.ai/download/XMOS-Timing-Analyzer-Manual(1_2).pdf), which checks timing requirements on a deterministic core.
Precision-timed processors such as
[FlexPRET](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2013/EECS-2013-172.html) (Zimmer, Broman, Shaver, Lee, RTAS 2014) pursue repeatable timing at processor scale.
MORPH's synthesis problem is a decidable special case of parametric timing analysis, because the parameters lie in a finite box and the times are affine. In general, parametric timed automata are undecidable
([Alur, Henzinger, Vardi, STOC 1993](https://cis.upenn.edu/~alur/Stoc93.html)).
We did not find the features in points 1–4 in the cited documentation of the tools above. We have not verified that those tools lack them.

---

## 13. Competition entry

This repository is an entry to the Jane Street ASIC design competition. The judge-facing documents are:

* [COMPETITION_SUBMISSION.md](COMPETITION_SUBMISSION.md): the write-up, with the case for the entry and the evidence index;
* [SUBMISSION.md](SUBMISSION.md): a guide for reviewers and the reproducibility checklist;
* [COMPETITION_REQUIREMENTS.md](COMPETITION_REQUIREMENTS.md): how each rule is met;
* [FINAL_ENGINEERING_REPORT.md](FINAL_ENGINEERING_REPORT.md): what was changed, why, and an adversarial self-review;
* [MORPH_FINAL_AUDIT.md](MORPH_FINAL_AUDIT.md): the audit of the qualified baseline.

The case in brief: the chip was frozen first. Everything after that is software. That software still produces protocols with proved timing, from datasheet numbers, on the exact netlist that would be fabricated. Where it cannot, it says why, with a certificate.

---

## 14. Limitations and future work

**Limitations.**

* Not fabricated. Every number comes from simulation, proof or signoff tools; power and Fmax are tool estimates.
* Throughput is low: 2 cycles per instruction, one pin per instruction, and a finest output step of 40 ns at 50 MHz.
* 64 words, one active loop, no FIFO. Payloads are compiled into the image.
* The analyzer is tested, not proved. Each certificate is checked on the reference model, whose equivalence to the RTL is itself shown by tests.
* The theorems cover the engine only. They do not cover the trace-capture block, metastability or electrical behaviour. The wrapper's output gating has its own proof.
* The gate-level runs are zero-delay simulations. Timing closure rests on static timing analysis.

**Future work.**

* If the design is fabricated, bring it up on silicon and measure the five post-freeze protocols with a logic analyzer against their certificates.
* Run an external blind trial ([Protocol Zero](docs/MORPH_X_PROTOCOL_ZERO_CHALLENGE.md)), in which a reviewer picks a protocol after the freeze.
* Finish the PDR run as a second, independent proof engine.
* Synthesize the program *shape*, not only the `WAIT` constants, so that template-relative infeasibility can be searched away automatically.

---

## 15. Repository map

```text
rtl/                       protected V2 engine (formal subject; sha256-checked)
tinytapeout-template-v2/   Tiny Tapeout wrapper, trace capture, flow config, cocotb tests
compiler/                  assembler, temporal analyzer/synthesizer, post-freeze templates, replay
protocols/                 shipped firmware; postfreeze/ holds the five certified images
sim/                       reference model, decoders, 1,409 tests
formal/                    temporal/ (T1–T5) and qualification/ (safety) proof suites
scripts/                   demo, benchmarks, hardware runners, audits
qualification/             frozen signed-off netlist used by the gate-level checks
docs/                      ISA, capture format, specs; docs/assets/ holds README figures and their generators
```

---

## 16. Licence and citation

Original MORPH work is licensed under the [Apache License 2.0](LICENSE). Third-party material keeps its own licence; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The use of AI assistance in this project is described in [docs/AI_ASSISTANCE_DISCLOSURE.md](docs/AI_ASSISTANCE_DISCLOSURE.md).

```bibtex
@misc{morph2026,
  author       = {{Vlastimir0500}},
  title        = {{MORPH}: a timing-exact programmable protocol engine for Tiny Tapeout},
  year         = {2026},
  howpublished = {\url{https://github.com/Vlastimir0500/MORPH}},
  note         = {IHP SG13CMOS5L, Tiny Tapeout 8x4; ASIC design, not yet fabricated}
}
```

<p align="center"><img src="docs/assets/morph-wordmark.svg" width="300" alt="MORPH wordmark above a waveform with pulse widths of 2, 4, 5 and 6 cycles" /></p>
