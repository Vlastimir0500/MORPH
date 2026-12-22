# Timing Model

This document gives the mathematics behind [Programmable Time](programmable-time.md): the cost model of the engine, the theorems about it, and the synthesis problem built on it. Each statement is marked with its kind of evidence:

| Mark | Meaning |
|:--|:--|
| **[RTL-proved]** | Unbounded formal proof on the protected production RTL (`formal/temporal`, k-induction). |
| **[paper proof]** | Short mathematical argument given here, from the RTL-proved facts. |
| **[tested]** | Checked by tests against the cycle-accurate reference model; not proved. |

The labels T1–T5 and L1–L4 are this project's own names. They are not
results from the literature.

## 1. Machine

The engine is a synchronous machine clocked at frequency *f* (50 MHz in the
Tiny Tapeout reference configuration). It has 64 words of 16-bit program
memory and a state machine `FETCH → EXEC → (WAIT_STATE | EDGE_WAIT)* → FETCH`.
There are eight protocol pins, each with an output value `pin_out`, an output
enable `pin_oe`, and an input `pin_in` that passes through a two-flop
synchronizer. The instruction set is listed in [Instruction Set](instruction-set.md).

An *execution step* is a cycle in which `state = EXEC`. Number the execution
steps of a run 0, 1, 2, … and write `X_i` for the clock cycle of step *i*.
Every change to `pin_out`/`pin_oe` in fault-free execution happens at a clock
edge that leaves an execution step. A fault (an invalid word, or an EDGE
timeout) clears `pin_oe` and halts. The EDGE-timeout fault is raised from
`EDGE_WAIT`, so its release does not follow the step schedule.

## 2. Cost model

**T1 (step cost) [RTL-proved].** For consecutive execution steps *i*, *i+1*,
where step *i* executed the word *w*:

```
X_{i+1} − X_i = n + 2   if w = WAIT n
              = k + 2   if w = EDGE p,dir,t   (1 ≤ k, and k ≤ t when t ≠ 0)
              = 2       otherwise
```

Here *k* is the number of cycles spent in `EDGE_WAIT`. It depends on when the
environment produces the edge. `WAIT 0` costs 2. Properties `T1_wait_cost`,
`T1_unit_cost`, `T1_edge_min` and `T1_edge_max` state this directly in
terms of the monitor counter `f_since_exec`.

**First step [tested].** The first execution step after reset is at cycle 2
of the reference model (`FIRST_EXEC_CYCLE`). L_first_exec proves on the RTL
that this first step is at `pc = 0`.

**L1 (affine time) [paper proof].** Fix a control path, which is the sequence
of executed program counters. By T1, the cycle of step *m* on that path is

```
X_m = 2 + Σ_{i<m} c_i,      c_i ∈ { 2,  n_i + 2,  k_i + 2 }
```

So `X_m` is an affine function with integer coefficients of the WAIT
immediates *n* and the edge latencies *k* met along the path. When a WAIT
immediate is a template parameter, it enters `X_m` as a variable. Repeated
executions of the same parameterized WAIT, for example inside a `LOOP`,
contribute the parameter with a coefficient equal to the repeat count.
*Proof:* induction on *m* using T1. ∎

The analyzer `compiler/temporal_synthesis.py` represents every event time as such
an affine expression (`Affine`). The parameters are `p:<name>`, and the edge
latencies are environment variables `e:<pc>.<n>`, each with bounds
`1 ≤ k ≤ t` from T1, or `k ≥ 1` when `t = 0`.

## 3. Quantization of output timing

**T2 (gap lattice) [RTL-proved for gaps 1 and 3; paper proof for the rest].**
In fault-free execution, the number of cycles between two consecutive changes
of the output registers lies in

```
G = {2} ∪ {4, 5, 6, …}
```

and every element of *G* occurs.

*Proof.* The RTL proof establishes that gaps 1 and 3 are impossible
(`T2_no_gap_1`, `T2_no_gap_3`). The two-cycle-history monitor saturates, so
the proof says nothing about longer gaps, and none are excluded. For
completeness, a paper argument from T1 follows. Output-changing instructions
(DRIVE, RELEASE, OD_SHIFT, DRIVE_SHIFT) all have cost 2. If two of them are
adjacent, the gap is exactly 2. Otherwise at least one instruction lies
between them, and each costs at least 2, so the gap is at least 2 + 2 = 4.
Gap 0 is a single change, and gap 1 is below the minimum cost. Every *g* ≥ 4
is achieved by `DRIVE; WAIT g−4; DRIVE` when *g* ≥ 5 (cost 2 + (g−4+2) = g),
and *g* = 4 is achieved by `DRIVE; SAMPLE; DRIVE`. The formal covers
`C_gap2`, `C_gap4` and `C_gap5` reach gaps 2, 4 and 5 on the RTL. ∎

*History.* The replay compilers already treated 1- and 3-cycle gaps as
unrepresentable, based on the schedule (`docs/MORPH_X_TEMPORAL_IR_V1.md`).
T2 is the first proof of this on the RTL.

**Necessity of "fault-free".** The cover `C_gap3_with_fault` reaches a gap of
3 cycles once a fault is allowed, because an EDGE-timeout release does not
follow the instruction schedule. The negative control
`gap_three_without_fault_hypothesis` shows that dropping the hypothesis makes
the statement false.

**L2 (window feasibility) [paper proof].** Take a protocol interval that
must last between `a` ns and `b` ns, at clock *f*. Every achievable output
gap is an integer cycle count in *G*. So a single gap between two adjacent
output events can meet the window only if

```
G ∩ [ ⌈a·f⌉ , ⌊b·f⌋ ] ≠ ∅ .
```

For example, a 10 Mb/s Manchester half-bit is 50 ns ± 5%. At 50 MHz that is
[2.375, 2.625] cycles, which contains no integer, so the analyzer rejects it
with the window `[3, 2]`. This is an impossibility statement for the frozen
ISA at that clock. It is not a limitation of the solver.

## 4. Edge latency

**T4 (edge latency) [RTL-proved].** Let an `EDGE p, dir` instruction be
satisfied. The next execution step happens exactly four clock edges after the
first clock edge that sampled the new level on pin *p*. In the proof:

* `T4_edge_level_new`: `pin_in[p]` equalled `dir` four samples before that
  next execution step;
* `T4_edge_level_old`: `pin_in[p]` was different from `dir` five samples
  before it.

The lemmas `L_sync1`, `L_sync2` and `L_prev` prove that the synchronizer and
the previous-value register hold exactly the delayed input.

**Consequence used by the analyzer.** If an EDGE executes at `X_i` and the
environment first presents the new level in cycle `s ≥ X_i − 1`, then
`X_{i+1} = s + 4`. An edge presented earlier than `X_i − 1` is already in the
synchronizer history and is not seen as a fresh edge
(`EDGE_INPUT_TO_EXEC_LATENCY = 4`). The cycle-accurate model was also checked
exhaustively against this lemma, over every arrival offset, in
`test_edge_latency_lemma_exhaustive` [tested].

## 5. Reset determinism and progress

**T3 (reset completeness) [RTL-proved].** After a cycle with `rst_n = 0` or
`program_mode = 1`, every execution register holds a fixed value. These are
state, pc, ir, wait_count, all loop registers, pin_out, pin_oe, sample_reg,
shift_reg, fault and timed_out. Program memory is not reset.

**Corollary L3 [paper proof].** After reset, the run is a deterministic
function of the program memory contents and the synchronized input history.
The machine is a synchronous finite-state machine, and T3 fixes its whole
execution state, so the claim follows. This is the property that makes a
certificate checked on the model meaningful for the hardware.

**T5 (progress) [RTL-proved].** `WAIT_STATE` is left at most 256 cycles after
its execution step. A bounded `EDGE_WAIT` is left within 127 cycles. An
`EDGE` with timeout 0 may wait forever; this is by design and is exposed to
the analyzer as an unbounded environment variable.

## 6. Constraint semantics and the synthesis problem

A *template* is a MORPH program in which some WAIT immediates are named
parameters `{name}`, and some instructions carry tags `; @tag`. A *timing
constraint* says: for each occurrence of tag *A*, the next occurrence of tag
*B* (or of any tag in a set) follows within `[lo, hi]` cycles, with an
optional target and weight. Nanosecond windows are converted conservatively:
`lo = ⌈min·f⌉`, `hi = ⌊max·f⌋`, `target = round(target·f)`.

**Robust semantics.** If a gap contains environment variables, the constraint
must hold for *every* admissible value of those variables. The analyzer
substitutes the extreme values (`robust_range`): it takes the minimum of the
gap over the environment and requires it to be at least `lo`, and the maximum
and requires it to be at most `hi`. An unbounded maximum makes any finite
`hi` infeasible.

**L4 (problem class) [paper proof].** By L1, each constraint instance is

```
lo ≤ a·x + c ≤ hi ,     x ∈ ∏ [0, 255]   (integer WAIT parameters)
```

So *feasibility* is an integer linear feasibility problem over a finite box.
*Optimization* minimizes `Σ w_j · |a_j·x + c_j − target_j|` over the feasible
set. Both are decidable by exhaustive search, because the box is finite.

**Solver [paper proof of soundness and completeness; tested].** The
synthesizer alternates interval bounds propagation (sound: it removes only
values that violate a constraint in every completion) with branch and bound.
The optimization bound is the sum, over constraints, of the distance from the
target to the interval `_expr_bounds` of the constraint expression. This is a
lower bound on any completion's error, so pruning on it is admissible. If the
search finishes within its node budget, the answer is exact: infeasible, or
optimal. If the budget runs out, the result is reported as
`UNDECIDED` or `FEASIBLE_SUBOPTIMAL`, never as a proof.

**Certificates.**

* **FEASIBLE**: the assignment, the program image and its SHA-256, and every
  constraint instance with its achieved gap. `check_certificate` re-assembles
  the image and re-runs it on the cycle-accurate reference model. It then
  re-measures every constrained gap from the observed pin events, so the
  analyzer is not trusted.
* **INFEASIBLE**: a minimal conflicting subset of constraints, found by a
  deletion filter. Removing any single constraint makes the rest feasible.
  `check_certificate` re-checks the infeasibility of the core by brute-force
  enumeration of the involved parameters, independently of the solver.
* **INFEASIBLE (resource)**: the instantiated program needs more than 64
  words.

## 7. Path semantics of the analyzer

The analyzer `Explorer` runs the program symbolically. It uses three-valued
bit vectors for `pin_out`, `pin_oe`, `shift_reg` and `sample_reg`, where X
means "depends on input". It forks at `BRANCH_SAMPLE` when the sampled bit is
X; each branch learns the bit (path-sensitive refinement). It forks at
`EDGE`: either the edge arrives, which creates a new environment variable, or
the timeout fires. `LOOP` counts are constants, so loops are unrolled
exactly. A path ends at HALT, a fault, a step limit, or a repeated abstract
state. A repeated abstract state is reported as a periodic program.

Agreement between this abstract semantics and the reference model is
**[tested]**, not proved. Section 8 lists the tests.

## 8. What is proved and what is tested

| Statement | Evidence | Where |
|:--|:--|:--|
| T1–T5 on production RTL | k-induction, unbounded; 29 assertions; 6 covers; 7 negative controls refuted | `formal/temporal/` |
| Reference model ≡ RTL | Verilator differential tests, cycle by cycle on test programs | `tests/test_rtl_differential.py` |
| Analyzer ≡ reference model | 1,062 tests: 600 random programs, 150 loop-exit, 150 data-path, 150 edge-rich, exhaustive edge lemma, all 256 WAIT costs; 8/8 seeded analyzer mutants detected | `tests/test_temporal_synthesis.py` |
| Synthesized images ≡ RTL ≡ signed-off netlist | cocotb, cycle-for-cycle equality of pin levels over 154,065 cycles | `tinytapeout/test/test_synthesized_protocols.py` |
| Decoded protocol correctness | independent decoders and a reactive 1-Wire slave model | `models/protocol_decoders.py` |

There is no proof that the analyzer is sound for all programs. The
cycle-model equivalence and the analyzer–model agreement are test evidence.
The certificate re-check closes this gap for each certified image, because
every FEASIBLE certificate is re-validated on the model and not on the
analyzer.
