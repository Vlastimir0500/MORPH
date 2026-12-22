# Capture and Replay

MORPH can record the transitions on its pins and compile the recording into a program that reproduces their relative timing.

![A captured waveform, its trace records, and the replay on the reference model](../assets/capture-replay.svg)

## Recording

The capture unit watches the eight synchronized inputs. Each change stores one 32-bit event, up to eight events:

| Bits | Content |
|:--|:--|
| 31:16 | Timestamp in clock cycles, modulo 65,536 |
| 15:8 | Mask of the pins that changed |
| 7:0 | Levels of all pins after the change |

Capture runs while the engine runs. Reset or program mode clears it. Reading the trace pauses both the recording and the timestamp counter, and transitions during a read are not recorded.

## Reading back

Hold `ui_in[7] = 0` and `ui_in[6] = 1`. The selected byte appears on `uo_out`.

| `ui_in[5]` | Result |
|:--|:--|
| 1 | Status byte |
| 0 | Event byte: `ui_in[2:0]` selects the event, `ui_in[4:3]` the byte (0 levels, 1 changed mask, 2 timestamp low, 3 timestamp high) |

| Status bit | Meaning |
|:--|:--|
| 3:0 | Number of events, 0–8 |
| 4 | Overflow: at least one transition was lost |
| 5 | Buffer full |
| 6 | Sampling active |

`compiler/trace_readback.py` implements this sequence. `compiler/trace_decoder.py` validates a capture and writes a VCD file:

```bash
python3 compiler/trace_decoder.py examples/single_pin_capture.json --vcd capture.vcd
```

## Replaying

```bash
# one pin
python3 compiler/deterministic_replay.py examples/single_pin_capture.json --pin 0 --output-dir build/replay

# several pins
python3 compiler/multi_pin_replay.py examples/multi_pin_capture.json --pins 0 1 --output-dir build/replay-multi

# a schedule written by hand
python3 compiler/multi_pin_replay.py examples/spi_two_bit_schedule.json --output-dir build/replay-spi
```

Each run writes the schedule, the assembly, the program image and a report. The compiler executes the program on the reference model before it reports success. A schedule looks like this:

```json
{
  "schema": "morph-x.multi-pin-ir.v1",
  "clock_hz": 50000000,
  "pins": [0, 1],
  "events": [
    {"cycle": 0,  "pin": 0, "value": 1},
    {"cycle": 6,  "pin": 1, "value": 1},
    {"cycle": 12, "pin": 0, "value": 0}
  ]
}
```

Cycles count from the first selected transition. Pins that were not selected are ignored, but the time they took is kept.

## What determinism means here

The replay reproduces the cycle distance between recorded transitions exactly, and repeats it on every run. It does not align itself with an external device, and it does not reproduce timing finer than one clock cycle.

The compiler rejects any recording that it cannot reproduce exactly:

| Condition | Reason |
|:--|:--|
| Two selected pins change in the same cycle | One pin changes per instruction |
| Transitions 1 or 3 cycles apart | These gaps do not exist (theorem T2) |
| Capture overflow or inconsistent records | The trace is incomplete |
| Program longer than 64 words | Does not fit in memory |

A gap longer than 65,535 cycles between two events cannot be recognized, because the timestamp wraps.

## Verification

- `tests/test_trace_decoder.py`, `test_trace_readback.py`, `test_deterministic_replay.py` and `test_multi_pin_replay.py` test the tools, including the rejections above.
- The matching `*_rtl.py` tests compare generated programs with the RTL cycle by cycle.
- The cocotb suite performs the whole round trip at the top level: stimulate, capture, read back, compile, load, replay.

Replay drives push-pull outputs. Recreating open-drain behavior or a bus turnaround from a capture is not implemented.
