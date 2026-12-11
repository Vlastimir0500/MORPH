# MORPH architecture specification

MORPH has two layers. The hardware layer is a small timing-exact pin engine
that has been signed off and is frozen. The toolchain layer turns protocol
timing specifications into certified firmware for that engine. All new work
in this campaign is in the toolchain layer and its verification; the hardware
is unchanged ([PHYSICAL_QUALIFICATION.md](PHYSICAL_QUALIFICATION.md)).

## 1. Hardware (frozen at 1290ce4)

```
            Tiny Tapeout pins                       tt_um_rattandeep_morph_v2
  ui_in[7]  program_mode ─────────┐
  ui_in[6]  high byte / trace rd  │   ┌──────────────── morph_engine_v2 ───────────────┐
  ui_in[5:0] address ─────────────┼──▶│ 64 × 16-bit program memory                      │
  uio[7:0]  program data (prog)   │   │ FSM  FETCH → EXEC → WAIT_STATE / EDGE_WAIT      │
            protocol pins (run) ◀─┼──▶│ pc[5:0] ir[15:0] wait_count[7:0]                │
                                  │   │ one counted LOOP (count, target, remaining)     │
                                  │   │ sample_reg, shift_reg[7:0]                       │
                                  │   │ pin_out[7:0] pin_oe[7:0], 2-flop synchronizer    │
                                  │   │ fault, timed_out                                 │
                                  │   └──────────────────────────────────────────────────┘
  uo_out[7:0] shift_reg or trace ◀┘   morph_x_trace_capture: 8 events × 16-bit timestamp
```

* **Process / area:** IHP SG13CMOS5L, Tiny Tapeout 8×4 tiles, 50 MHz
  reference clock (20 ns constraint).
* **ISA:** 13 opcodes, 16-bit fixed encoding; reserved encodings fault. The
  normative definition is [docs/isa_v2.md](docs/isa_v2.md). Summary:

| Op | Mnemonic | Cost (cycles) | Effect |
|:--|:--|:--|:--|
| 0 | HALT | — | stop; keep pin state |
| 1 | DRIVE p,v | 2 | pin p = v, enabled |
| 2 | SAMPLE p | 2 | sample_reg = pin p |
| 3 | WAIT n | n+2 | delay |
| 4 | EDGE p,dir,t | k+2, 1 ≤ k ≤ t (t=0: unbounded) | wait for edge; timeout faults |
| 5 | SHIFT | 2 | shift_reg = shift_reg≪1 \| sample_reg |
| 6 | BRANCH t | 2 | pc = t |
| 7 | RELEASE p | 2 | pin p released |
| 8 | BRANCH_SAMPLE v,t | 2 | branch if sample_reg = v |
| 9 | LOOP c,t | 2 | repeat [t, here] c times (one active loop) |
| A | LOAD_IMM b | 2 | shift_reg = b |
| B | OD_SHIFT p | 2 | open-drain bit from shift_reg[7] |
| C | DRIVE_SHIFT p | 2 | push-pull bit from shift_reg[7] |

The cost column is theorem T1, proved on the RTL
([FORMAL_VERIFICATION_REPORT.md](FORMAL_VERIFICATION_REPORT.md)).

* **Determinism contract:** after reset, execution depends only on the
  program memory and the synchronized pin history (T3). An input edge
  becomes visible to the program after exactly 4 clocks (T4). Fault-free
  output edges are 2 or at least 4 cycles apart (T2).

## 2. Toolchain

```
 protocol spec (ns windows)          template (.tmorph)
   e.g. WS2812B T0H 250–550 ns         DRIVE 1 ; @hi[msb]
            │                          WAIT {th}
            │                          DRIVE_SHIFT 0 ; @ds[last] …
            ▼                                │
 ┌──────────────────────── compiler/morph_temporal.py ─────────────────────────┐
 │ parse_template ─▶ Explorer: symbolic execution of the real ISA semantics     │
 │                   • times as Affine(params p:*, edge latencies e:*)          │
 │                   • 3-valued pins/shift register, path forks on data/edges   │
 │                   • exact LOOP unrolling, periodicity detection             │
 │ constraints ─────▶ instances (from-tag → next to-tag on every path)          │
 │                   robust elimination of environment variables               │
 │ solver ──────────▶ bounds propagation + branch & bound (anytime, budgeted)   │
 │                   minimal infeasible core (deletion filter)                  │
 │ certificate ─────▶ morph-temporal-certificate/1 JSON                         │
 └──────────────────────────────────────────────────────────────────────────────┘
            │ FEASIBLE: image + sha256              │ INFEASIBLE: minimal core
            ▼                                        ▼
 check_certificate: re-assemble, run on the     brute-force re-check of the core
 cycle-accurate reference model, re-measure     (independent of the solver)
 every window from observed pin events
            │
            ▼
 .morph / .hex  ──▶  cocotb on RTL top level  ──▶  cocotb on signed-off netlist
                     (cycle-identical levels, then protocol decoders / reactive slave)
```

### 2.1 Template language

The template language is ordinary MORPH V2 assembly with two extensions:

* `WAIT {name}`: a parameter the solver chooses, in the range 0–255.
  Parameters anywhere other than a WAIT immediate are rejected.
* `; @tag`: names the pin event caused by this instruction. `@tag[msb]` and
  `@tag[last]` add the suffix `.0` or `.1`, taken from the data bit being
  driven. This lets one constraint apply only to 1-bits, for example. The
  analyzer also creates automatic tags `pinN:change`, `pinN:rise` and
  `pinN:fall`.

### 2.2 Constraint specification (JSON)

```json
{"id": "T0H", "from": "hi.0", "to": "ds", "min_ns": 250, "max_ns": 550, "target_ns": 400}
```

This is the real WS2812B T0H entry: from a 0-bit's rising edge to the next
`ds` event. Optional fields are `weight` (default 1) and `required`. With
`required`, the relation must occur on every path; otherwise the result is
INFEASIBLE.

Semantics: for every occurrence of `from` on every control path, the next
occurrence of any `to` tag must follow within the window. Cycle windows
(`min`/`max`) may be given instead of nanoseconds. Nanoseconds are converted
conservatively at the given clock.

### 2.3 Certificate (`morph-temporal-certificate/1`)

The certificate contains:

* status: `FEASIBLE` / `INFEASIBLE` / `UNDECIDED`, plus `solver_status`
  (`FEASIBLE_OPTIMAL`, `FEASIBLE_SUBOPTIMAL`, `INFEASIBLE`, `UNDECIDED`)
* the template hash, the full spec, the clock, the assignment, the program
  text, `words_hex` and `program_sha256`
* every constraint instance with its achieved gap, and
  `max_abs_target_error_cycles`
* for infeasible results, a `reason` and, when the conflict is between
  windows, a `core` with a human-readable `core_explanation`. Other reasons
  are a gap that depends on an unbounded EDGE, or a required relation that
  never occurs on some path.
* `resource` when the program exceeds 64 words

`python3 compiler/morph_temporal.py check cert.json` re-validates a
certificate without trusting the producer.

### 2.4 Command line

```
python3 compiler/morph_temporal.py analyze prog.morph [--spec s.json --params '{..}' --clock-hz 50e6]
python3 compiler/morph_temporal.py synth t.tmorph spec.json --clock-hz 50e6 -c cert.json [-o prog.morph]
python3 compiler/morph_temporal.py check cert.json
python3 compiler/morph_postfreeze.py                         # rebuild protocols/postfreeze/*
python3 scripts/morph_benchmarks.py                          # benchmark_results.csv
python3 scripts/morph_demo.py                                # 5-minute walkthrough
```

### 2.5 Protocol library (`compiler/morph_postfreeze.py`)

The library holds parametric generators. Each returns a template and a spec
built from public timing documents:

| Generator | Source of windows | Notes |
|:--|:--|:--|
| `ws2812(payload, clock)` | WS2812B datasheet | reset loop sized for ≥ 280 µs |
| `dmx512(slots, clock)` | ANSI E1.11 | BREAK ≥ 92 µs, MAB ≥ 12 µs, 4 µs bits, 2 stop bits; logic level only, needs an external RS-485 transceiver |
| `onewire(command, clock)` | Maxim AN126 (standard speed) | presence detect branch, write and read slots, LSB first |
| `manchester(data, bitrate, clock, style)` | IEEE 802.3 bit convention | `exact`: zero-error edges; `compact`: smaller image |

## 3. Verification architecture

| Layer | Check | Tool |
|:--|:--|:--|
| ISA semantics (RTL) | T1–T5 unbounded, covers, negative controls | SymbiYosys |
| Model ↔ RTL | cycle-by-cycle differential (existing) | Verilator |
| Analyzer ↔ model | 1,062 randomized and exhaustive tests; mutation 8/8 | pytest |
| Certificate ↔ model | per-certificate re-execution | `check_certificate` |
| Image ↔ RTL ↔ netlist | cycle-identical pin levels | cocotb (Icarus ≥ 13 for GL) |
| Image ↔ protocol | spec decoders, reactive 1-Wire slave | pytest + cocotb |
| Layout | GDS, DRC, LVS, antenna, STA, precheck (existing) | LibreLane / TT actions |
