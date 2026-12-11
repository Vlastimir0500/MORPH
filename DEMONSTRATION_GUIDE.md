# Demonstration guide

Every demonstration here runs without silicon. No MORPH chip has been
fabricated yet; §4 describes the board procedure for when one exists.

## 0. Environment

Linux or WSL2 with:

* Python ≥ 3.10 and `pytest`
* Verilator, used by the existing differential tests
* Icarus Verilog **≥ 13** for gate-level runs (Icarus 12 leaves the IHP flops
  at X), and cocotb 2.x
* oss-cad-suite: Yosys, SymbiYosys, bitwuzla, yices, ABC
* for gate-level runs, the IHP PDK cell models (`PDK_ROOT`), installed as
  in the Tiny Tapeout `gl_test` action

```bash
git clone https://github.com/Vlastimir0500/MORPH.git && cd MORPH
git checkout competition/morph-x-final     # once published
```

## 1. Five-minute software demonstration

```bash
python3 scripts/morph_demo.py
```

Expected output, abridged:

```
1. One fixed piece of hardware
protected engine RTL sha256 : ebaad3f79ba71e2f958133a92d7d24a269396c161d89b4f51fda201d0895de98
2. A protocol MORPH shipped with: UART TX 0xA5
31 words, 1 control path(s); gaps between pin events: {'436': 6, '872': 1}
=> bit period is exactly 436 cycles: 114,679 baud at 50 MHz (-0.45% vs 115200)
3. A protocol it was never designed for: WS2812B, from datasheet windows
  spec T0H: 250..550 ns (target 400)
synthesizer: FEASIBLE WAIT values {'th': 16, 'tm': 16, 'tl': 15} - 28 words, max deviation 1 cycle(s)
independent certificate re-check: True
datasheet decoder sees: ['0xff', '0x0', '0x80'] violations: none
4. A bidirectional protocol: 1-Wire READ ROM against a reactive slave
synthesizer: FEASIBLE 55 words, 2 paths (device present / absent)
slave received command ['0x33'], presence pulses 1, timing violations none
MORPH shift register = 0x14 -> reversed (LSB-first) = 0x28
5. Asking for the impossible: 10 Mb/s Manchester at 50 MHz
synthesizer: INFEASIBLE - no integer WAIT assignment satisfies the timing windows
  proof core: HALF_BIT: gap ranges over [6, 261] for parameter domains {'hb': (0, 255)} but the window is [3, 2]
independent brute-force re-check of the core: True
```

Points to make while presenting:

* (3) The input is the datasheet window. The WAIT values are an output.
* (4) The slave model sees only the line waveform. It answers the reset
  pulse with a presence pulse and transmits its ROM byte, 0x28. MORPH reads
  that byte into its shift register. 1-Wire sends the least significant bit
  first, so the register shows it bit-reversed as 0x14.
* (5) The window `[3, 2]` is empty. 50 ns ± 5 % is 2.375–2.625 cycles, and
  no integer lies in that range. This is a proof that **no** MORPH program
  can do this at 50 MHz, not a failure of the search.

## 2. Hardware-level evidence

```bash
python3 -m pytest -q sim                       # 1,409 tests, ~60 s
bash scripts/run_postfreeze_hw.sh rtl          # 5 protocols on the RTL top level
bash scripts/run_postfreeze_hw.sh gl           # same images on the signed-off netlist
bash formal/temporal/run.sh                    # T1–T5 proof, covers, 7 negative controls, ~10 s
bash formal/qualification/run.sh               # existing safety proofs
python3 scripts/morph_benchmarks.py            # regenerates benchmark_results.csv
python3 scripts/morph_figures.py               # competition/figures/*.svg
```

`run_postfreeze_hw.sh gl` prints `gate_level_netlist.v: OK` after checking
the signed-off netlist hash. For each protocol it then prints a line such as
`ws2812b_2led: 19449 cycles identical to the reference model`, and finally
`POSTFREEZE_SUMMARY tests=5 failures=0`.

Try a change live. Edit the WS2812B payload, or the clock, in
`compiler/morph_postfreeze.py` (`DEMO`), then rerun
`python3 compiler/morph_postfreeze.py`. The synthesizer re-solves the WAIT
values, and the tests check that the new images still decode.

## 3. Video script (optional deliverable, about 4 minutes)

1. 0:00–0:30. The GDS view (`assets/readme/real-gds.png`) and the protected
   hash: "this layout was signed off on 20 November 2026 (CI run 44727701671);
   everything that follows was written after that."
2. 0:30–1:30. `morph_demo.py`, steps 3 and 4. Show the WAIT values coming
   out of the datasheet numbers.
3. 1:30–2:15. `competition/figures/ws2812_waveform.svg`, then the gate-level
   run printing "identical to the reference model".
4. 2:15–3:00. `competition/figures/feasibility_frontier.svg`: where MORPH
   stops, and why (step 5 of the demo).
5. 3:00–3:45. `formal/temporal/run.sh`: theorems proved; false neighbours
   refuted.

## 4. On silicon, once parts exist (not yet possible)

The programming interface is unchanged from V2:

* hold `ui_in[7] = 1` (program mode)
* write each 16-bit word as two bytes on `uio[7:0]`, with the address on
  `ui_in[5:0]` and the high/low byte selected by `ui_in[6]`
* release program mode and pulse reset

The exact cycle-level sequence is the one used by `write_word` and
`start_program` in `tinytapeout-template-v2/test/test.py`. The host-side
helpers are in `compiler/morph_x_host.py`. Load
`protocols/postfreeze/ws2812b_2led.hex`, connect `uio[0]` to a WS2812B data
input through a level shifter if the LED supply needs one, and run at the
50 MHz reference clock. Clock frequencies other than 50 MHz need the images
to be re-synthesized: `python3 compiler/morph_postfreeze.py --clock-hz F`.
