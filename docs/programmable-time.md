# Programmable Time

A digital protocol is a set of agreements about time. A UART bit lasts a fixed period. A WS2812B LED tells a one from a zero only by the width of a pulse. A 1-Wire device answers inside a window that opens when the bus is released.

Conventional hardware builds these agreements into counters and state machines, so new timing means new hardware. A microcontroller moves them into software, where instruction timing, interrupts and caches can disturb them. MORPH makes time part of the instruction set and gives every instruction an exact cost.

## Four elements

**1. Timed operations.** `WAIT n` holds the pin state. `DRIVE`, `DRIVE_SHIFT`, `OD_SHIFT` and `RELEASE` change it. The interval between two pin changes is the sum of the costs of the instructions between them:

```asm
DRIVE 0, 1
WAIT 18        ; 18 + 2 = 20 cycles, 400 ns at 50 MHz
DRIVE 0, 0
```

**2. Event-driven transitions.** `EDGE pin, direction, timeout` suspends the program until a pin changes. The transition, not a polling loop, restarts execution. The next instruction always executes four clocks after the engine first samples the new level. A nonzero timeout turns the wait into a deadline: if it passes, the engine sets `timed_out` and `fault`, and releases every pin.

**3. Execution rules.** `BRANCH`, `BRANCH_SAMPLE` and `LOOP` choose what happens next from sampled data and counts. Their cost does not depend on whether a branch is taken, so data does not disturb timing.

**4. Observation in the same units.** The capture unit records input transitions with cycle timestamps. A recorded trace and a program describe time in the same units, so one can be compiled into the other ([Capture and Replay](capture-and-replay.md)).

## The cost rule

| Instruction | Cycles to the next instruction |
|:--|:--|
| `WAIT n` | n + 2 |
| `EDGE` | k + 2, where k ≥ 1 is the number of cycles spent waiting |
| Any other non-terminal instruction | 2 |

This is theorem T1. It is proved for every program on the production RTL ([Formal Properties](formal-properties.md)).

## Consequences

**Time can be computed.** Along a path through the program, the time of each event is a constant plus a sum of `WAIT` values and edge latencies. There is nothing to sample or estimate.

**Time can be solved for.** Leave the `WAIT` values unknown and state the datasheet windows. Choosing the values becomes an integer problem with a definite answer. The [timing synthesizer](compiler.md) returns a program, or a minimal set of windows that cannot hold together.

**The limits are known.** Output changes can be 2 cycles apart, or 4 or more, but never 1 or 3. This decides some questions outright. A 10 Mb/s Manchester half-bit at 50 MHz with a ±5 % tolerance needs a gap between 2.375 and 2.625 cycles. No integer lies in that range, so no MORPH program can produce it.

**Runs repeat.** One reset cycle fixes the whole execution state. After that, behavior depends only on the program and the sampled inputs.

## One device, several protocols

| Protocol | How time carries meaning | MORPH construct |
|:--|:--|:--|
| UART | Fixed bit period | `DRIVE` and `WAIT` pairs, one or two waits per bit |
| SPI | Clock and data in a set order | `DRIVE` and `DRIVE_SHIFT` sequences |
| I2C | Open-drain levels and acknowledgment | `OD_SHIFT`, `SAMPLE`, `BRANCH_SAMPLE` |
| WS2812B | Pulse width | Two pin changes per bit around solved waits |
| 1-Wire | Response inside a window | `RELEASE`, `WAIT`, `SAMPLE` |

The hardware is the same in every row. Only the program changes.

## What it does not mean

- Resolution is bounded by the clock. Each instruction takes at least two cycles.
- An edge is located to the clock cycle in which the synchronizer samples it, not to the analog instant.
- Exact digital timing says nothing about voltage levels, rise times or pull-ups.
