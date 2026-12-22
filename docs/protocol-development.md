# Protocol Development

This guide takes a protocol from its datasheet to a tested program, using the WS2812B LED stream as the example.

## 1. Check that it fits

| Question | Limit |
|:--|:--|
| Must two pins change at the same instant? | Not possible; MORPH changes one pin per instruction |
| What is the shortest interval between output changes? | 2 cycles (40 ns at 50 MHz); 3 cycles is not available |
| How much payload is there? | It must fit in 64 words with the control code |
| Is an external driver or pull-up needed? | MORPH provides digital levels only |

## 2. Write the template

A template is ordinary assembly with named waits and tagged events. This fragment sends one byte:

```asm
        LOAD_IMM 0xA5
bit:    DRIVE 0, 1          ; @hi[msb]
        WAIT {th}
        DRIVE_SHIFT 0       ; @ds[last]
        WAIT {tm}
        DRIVE 0, 0          ; @lo[last]
        WAIT {tl}
        LOOP 8, bit
        HALT
```

- `{th}`, `{tm}` and `{tl}` are chosen by the solver, from 0 to 255.
- `@hi` names the event. The suffix `[msb]` adds `.0` or `.1` for the bit about to be sent, and `[last]` does so for the bit just sent, so a constraint can apply to one-bits only.

## 3. State the timing

Copy the windows from the datasheet:

```json
{
  "name": "ws2812b",
  "constraints": [
    {"id": "T0H", "from": "hi.0", "to": "ds", "min_ns": 250, "max_ns": 550, "target_ns": 400},
    {"id": "T1H", "from": "hi.1", "to": "lo", "min_ns": 650, "max_ns": 950, "target_ns": 800}
  ]
}
```

Each constraint applies to every occurrence of `from` and the next occurrence of `to`, on every path through the program.

## 4. Synthesize

```bash
python3 compiler/temporal_synthesis.py synth led.tmorph led.json \
    --clock-hz 50e6 -c led.certificate.json -o led.morph
python3 compiler/temporal_synthesis.py check led.certificate.json
```

| Status | Meaning | Next step |
|:--|:--|:--|
| `FEASIBLE` | A program was found and its timing measured on the reference model | Test it |
| `INFEASIBLE` | The certificate lists the conflicting windows, or reports that 64 words are not enough | Change the template or the clock |
| `UNDECIDED` | The search budget ran out | Not a proof; simplify or allow more budget |

Infeasibility usually applies to the template, not to MORPH as a whole. [Compiler](compiler.md) explains the difference.

## 5. Test the behavior

Correct timing does not guarantee a correct protocol. Write a decoder from the specification, not from the program, and check that it recovers the payload. Protocols that listen need a model of the other device. [`models/protocol_decoders.py`](../models/protocol_decoders.py) contains decoders and a responding 1-Wire device.

## 6. Test on the hardware description

1. Add a generator to [`compiler/protocol_library.py`](../compiler/protocol_library.py) and an entry to `DEMO`.
2. Run `python3 compiler/protocol_library.py` to write the program and certificate to `protocols/synthesized/`.
3. Add a case to [`tinytapeout/test/test_synthesized_protocols.py`](../tinytapeout/test/test_synthesized_protocols.py).
4. Run `make protocols`. It compares the pins with the reference model on every cycle, first on the RTL and then on the signed-off netlist.

## Programs without solved timing

Programs can also be written directly. The files in [`protocols/`](../protocols/) for UART, SPI and I2C are plain assembly:

```bash
python3 compiler/assembler.py assemble protocols/uart_tx_a5.morph -o uart_tx.hex
python3 compiler/temporal_synthesis.py analyze protocols/uart_tx_a5.morph --clock-hz 50e6
```
