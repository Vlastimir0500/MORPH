# Compiler

MORPH has three ways to produce a program: write assembly, let the timing synthesizer choose the delays, or compile a timing contract. Captured traces are handled by the [replay compilers](capture-and-replay.md).

## Assembler

```bash
python3 compiler/assembler.py assemble program.morph -o program.hex
python3 compiler/assembler.py disassemble program.hex
```

The assembler checks field ranges, resolves labels and rejects programs longer than 64 words. [Instruction Set](instruction-set.md) defines the encodings. Comments start with `;`.

## Timing synthesizer

`compiler/temporal_synthesis.py` takes a program template and a set of timing windows. It returns `WAIT` values that satisfy every window, or evidence that none exist.

![From datasheet windows to a checked program](../assets/timing-synthesis-pipeline.svg)

```bash
python3 compiler/temporal_synthesis.py synth template.tmorph spec.json --clock-hz 50e6 -c cert.json -o program.morph
python3 compiler/temporal_synthesis.py check cert.json
python3 compiler/temporal_synthesis.py analyze program.morph --clock-hz 50e6
```

### Templates

A template is assembly with two additions:

- `WAIT {name}` is an unknown between 0 and 255. Unknowns are allowed only in `WAIT`.
- `; @tag` names the pin event that the instruction causes. `@tag[msb]` and `@tag[last]` add `.0` or `.1` from the data bit, so a constraint can apply to one bit value. The tags `pinN:change`, `pinN:rise` and `pinN:fall` always exist.

### Constraints

```json
{"id": "T0H", "from": "hi.0", "to": "ds", "min_ns": 250, "max_ns": 550, "target_ns": 400}
```

After every occurrence of `from`, on every path, the next occurrence of a `to` event must fall inside the window. Windows may be given in cycles with `min` and `max`. Nanoseconds are rounded inward, so a converted window is never wider than the original. `weight` changes the influence of a target. `required` makes the result infeasible if the relation is missing on any path.

### How it works

1. **Explore.** The template is executed symbolically. Loops are unrolled exactly, and execution forks on sampled data and edge timeouts.
2. **Time.** Each pin event gets an exact expression: a constant plus multiples of the unknown waits and edge latencies.
3. **Constrain.** Each window becomes an integer inequality that must hold for every allowed edge latency.
4. **Solve.** Bounds propagation and branch and bound find values that meet every window and stay close to the targets.
5. **Certify.** The program is assembled and run on the reference model, and every window is measured again.

[Timing Model](timing-model.md) gives the mathematics.

### Results

| Status | Evidence in the certificate |
|:--|:--|
| `FEASIBLE` | Program, hash, chosen values and the measured gap of every constraint |
| `INFEASIBLE` | A minimal set of conflicting windows, or the reason, such as more than 64 words |
| `UNDECIDED` | None. The search budget ran out |

`check` does not trust the solver. It re-executes feasible programs and enumerates the parameters of an infeasible core.

An infeasible result applies to the template, except when a single window contains no gap the hardware can produce. In that case no MORPH program can meet it at that clock.

### Protocol library

`compiler/protocol_library.py` generates templates and constraints from public timing documents:

| Generator | Source |
|:--|:--|
| `ws2812(payload, clock)` | WS2812B datasheet |
| `dmx512(slots, clock)` | ANSI E1.11 |
| `onewire(command, clock)` | Maxim AN126, standard speed |
| `manchester(data, bitrate, clock, style)` | IEEE 802.3 bit convention |

Running the file rebuilds `protocols/synthesized/`. CI compares the result with the committed images.

## Timing contracts

`compiler/timing_contract.py` compiles a JSON description of a short linear program and checks it against expected cycle-by-cycle behavior.

```bash
python3 compiler/timing_contract.py protocols/edge_timed_release.contract.json \
    -o build/contract-report.json -a build/generated.morph
```

A contract contains typed operations (`drive`, `wait_cycles`, `wait_edge`, `release`, `sample`, `shift`, `halt`), resource limits, and scenarios with input traces and expected transitions. Unknown fields, unsupported operations and unbounded edge waits are errors. Branches and loops are not supported.

In the included example, pin 0 is driven high at cycle 3. If the expected edge arrives, the pin is released at cycle 11. If it does not, the engine times out at cycle 11, sets `fault` and `timed_out`, and releases the pin. The report records the hashes of the contract, the generated source and the program. The test suite runs the same program and inputs through the RTL.

## Limits

- The synthesizer chooses delays, not program structure.
- Agreement between its symbolic execution and the reference model is tested, not proved. The recheck closes this gap for each program it accepts.
- All results are digital. Voltage levels, pull-ups and edge quality are outside the model.
