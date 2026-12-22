# Blind Challenge

**Status: not yet performed by an independent reviewer.** The included cases are self-tests, because the project generated them.

The challenge asks whether MORPH can reproduce a waveform nobody on the project has seen. A reviewer writes it after the hardware is frozen, and the result is judged against the reviewer's file, not against the project's own model. The tools and file formats use the name *Protocol Zero*.

## Procedure

1. Record the commit and the hashes of the RTL, netlist and tools.
2. The reviewer writes a challenge file and publishes its SHA-256 before compilation.
3. Prepare the program. With `--capture`, the recording is checked against the challenge first.

   ```bash
   python3 compiler/waveform_challenge.py prepare challenge.json --output-dir build/challenge
   ```

4. Run the program and record the observed pin transitions.
5. Judge the observation against the challenge.

   ```bash
   python3 compiler/waveform_challenge.py judge challenge.json observation.json --output build/challenge/judgment.json
   ```

`judge` exits with 0 for an exact match, 1 for a mismatch and 2 for invalid input. It compares edge cycles, pins, values, pin release, faults and unexpected outputs. Success from `prepare` means only that the model accepted the program.

[`examples/pulse_link_challenge.json`](../examples/pulse_link_challenge.json) shows the format. `generate-selftest --seed N --output FILE` creates more examples.

![Animation of the example challenge](../assets/pulse-link.gif)

## Rules

- Two pins may not change in the same cycle, and gaps of 1 or 3 cycles are impossible. Such challenges are rejected, and rejections are published.
- The RTL, the model and the judge may not change after the challenge is published.
- The source label in an observation file is a statement by its author, not proof of origin. Keep the simulator or instrument logs.

## Required for an independent result

- [ ] Frozen commit and hashes published before the challenge exists
- [ ] Independent reviewer named, with the time of selection
- [ ] Challenge hash recorded before compilation
- [ ] Program built without changes to hardware, model or judge
- [ ] Raw observation from RTL, gate-level simulation or a device, labelled as such
- [ ] Judgment, logs, tool versions and any rejected cases published
- [ ] Reviewer's written acceptance
