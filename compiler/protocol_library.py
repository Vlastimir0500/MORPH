"""Post-signoff protocol suite: firmware for protocols MORPH was never designed for.

Every protocol here was written after the signed-off GDS of commit 1290ce4
(Tiny Tapeout run 44727701671).  Each builder returns a *timing-parametric
template* (MORPH assembly with ``WAIT {param}`` holes and ``; @tag`` event
annotations) and a *timing specification* whose windows come from the public
protocol documents cited below.  ``compiler/temporal_synthesis.py`` then decides,
for a given clock frequency, whether the protocol is feasible on the frozen
hardware and, if so, chooses every WAIT immediate.

Timing sources (nominal values; windows as stated by each document):
  WS2812B  - Worldsemi WS2812B datasheet: T0H 0.4us, T1H 0.8us, T0L 0.85us,
             T1L 0.45us, each +/-150 ns; RES low > 50 us (we use 280 us,
             the value required by later WS2812B-V5 parts).
  DMX512   - ANSI E1.11 (USITT DMX512-A): 250 kbit/s, bit 4 us (3.92-4.08 us
             transmitted), 1 start bit, 8 data bits LSB first, 2 stop bits;
             transmitted BREAK >= 92 us, MARK-after-BREAK >= 12 us.
  1-Wire   - Maxim/Analog Devices Application Note 126, standard speed:
             A=6, B=64, C=60, D=10, E=9, F=55, H=480, I=70, J=410 microseconds.
             We sample at A+E-1 = 14 us to stay inside the 15 us master window.
  Manchester - IEEE 802.3 convention (0 = high-to-low, 1 = low-to-high at
             mid-bit), 1 Mbit/s for the demonstrations.

Data bytes are compiled into the firmware (LOAD_IMM); MORPH V2 has no runtime
host-to-engine data path, so changing the payload means reprogramming.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))

from temporal_synthesis import synthesize, check_certificate  # noqa: E402

DEFAULT_CLOCK_HZ = 50_000_000


def rev8(value: int) -> int:
    return int(f"{value & 0xFF:08b}"[::-1], 2)


class Delay:
    """Emits a delay of approximately ``target`` cycles as constant
    ``WAIT 255`` instructions followed by one tunable ``WAIT {name}``.
    ``overhead`` is the number of cycles of the surrounding instructions
    already counted by the caller."""

    @staticmethod
    def lines(name: str, target_cycles: float, overhead: int = 0) -> List[str]:
        remaining = target_cycles - overhead - 2  # the tunable WAIT costs p + 2
        fixed = 0
        while remaining > 255:
            remaining -= 257
            fixed += 1
        return ["WAIT 255"] * fixed + [f"WAIT {{{name}}}"]


def loop_delay(label: str, name: str, target_cycles: float, overhead: int = 0) -> List[str]:
    """Delay realized as ``label: WAIT {name}; LOOP n, label``: n * (p + 4)
    cycles in two words.  Only legal outside another active LOOP."""
    remaining = max(8.0, target_cycles - overhead)
    n = min(63, max(2, math.ceil(remaining / 259)))
    return [f"{label}: WAIT {{{name}}}", f"LOOP {n}, {label}"]


def _cycles(ns: float, clock_hz: float) -> float:
    return ns * 1e-9 * clock_hz


# ---------------------------------------------------------------------------
# WS2812B
# ---------------------------------------------------------------------------


def ws2812(grb_bytes: Sequence[int], clock_hz: float = DEFAULT_CLOCK_HZ, pin: int = 0):
    reset_cycles = _cycles(285_000, clock_hz)
    waits = max(1, math.ceil(reset_cycles / (63 * 257)))  # WAIT 255 per loop body
    loop_n = min(63, max(2, math.ceil(reset_cycles / (257 * waits + 2))))
    lines = [f"DRIVE {pin}, 0                ; @reset", "rst: WAIT 255"]
    lines += ["WAIT 255"] * (waits - 1)
    lines += [f"LOOP {loop_n}, rst"]
    for index, value in enumerate(grb_bytes):
        lines += [
            f"LOAD_IMM 0x{value & 0xFF:02X}",
            f"b{index}: DRIVE {pin}, 1       ; @hi[msb]",
            "WAIT {th}",
            f"DRIVE_SHIFT {pin}             ; @ds[last]",
            "WAIT {tm}",
            f"DRIVE {pin}, 0                ; @lo[last]",
            "WAIT {tl}",
            f"LOOP 8, b{index}",
        ]
    lines.append("HALT                          ; @latch")
    spec = {
        "name": f"ws2812b_{len(grb_bytes)}bytes",
        "clock_hz": clock_hz,
        "source": "Worldsemi WS2812B datasheet, data transfer time table",
        "constraints": [
            {"id": "T0H", "from": "hi.0", "to": "ds", "min_ns": 250, "max_ns": 550, "target_ns": 400},
            {"id": "T1H", "from": "hi.1", "to": "lo", "min_ns": 650, "max_ns": 950, "target_ns": 800},
            {"id": "T0L", "from": "ds.0", "to": "hi", "min_ns": 700, "max_ns": 1000, "target_ns": 850},
            {"id": "T1L", "from": "lo.1", "to": "hi", "min_ns": 300, "max_ns": 600, "target_ns": 450},
            {"id": "RES", "from": "reset", "to": "hi", "min_ns": 280_000, "max_ns": 10_000_000},
        ],
    }
    return "\n".join(lines) + "\n", spec


# ---------------------------------------------------------------------------
# DMX512 (ANSI E1.11)
# ---------------------------------------------------------------------------


def dmx512(slots: Sequence[int], clock_hz: float = DEFAULT_CLOCK_HZ, pin: int = 0):
    bit = _cycles(4000, clock_hz)
    brk = _cycles(100_000, clock_hz)
    loop_n = min(63, max(2, math.ceil(brk / 259)))
    lines = [
        f"DRIVE {pin}, 1             ; @idle",
        f"DRIVE {pin}, 0             ; @break",
        "brk: WAIT 255",
        f"LOOP {loop_n}, brk",
        f"DRIVE {pin}, 1             ; @mab",
    ]
    lines += Delay.lines("mab", _cycles(16_000, clock_hz), overhead=4)
    for index, value in enumerate(slots):
        lines += [f"LOAD_IMM 0x{rev8(value):02X}", f"DRIVE {pin}, 0             ; @start"]
        lines += Delay.lines("sb", bit, overhead=4)
        lines += [f"d{index}: DRIVE_SHIFT {pin}       ; @bit"]
        lines += Delay.lines("db", bit, overhead=6)
        lines += [f"LOOP 8, d{index}", f"DRIVE {pin}, 1             ; @stop"]
        lines += Delay.lines("st", 2 * bit, overhead=6)
    lines.append("HALT")
    spec = {
        "name": f"dmx512_{len(slots)}slots",
        "clock_hz": clock_hz,
        "source": "ANSI E1.11 DMX512-A transmitter timing",
        "constraints": [
            {"id": "BREAK", "from": "break", "to": "mab", "min_ns": 92_000, "max_ns": 1_000_000},
            {"id": "MAB", "from": "mab", "to": "start", "min_ns": 12_000, "max_ns": 1_000_000, "target_ns": 16_000},
            {"id": "START_BIT", "from": "start", "to": "bit", "min_ns": 3920, "max_ns": 4080, "target_ns": 4000},
            {"id": "DATA_BIT", "from": "bit", "to": ["bit", "stop"], "min_ns": 3920, "max_ns": 4080, "target_ns": 4000},
            {"id": "STOP_BITS", "from": "stop", "to": "start", "min_ns": 7840, "max_ns": 8160, "target_ns": 8000},
        ],
    }
    return "\n".join(lines) + "\n", spec


# ---------------------------------------------------------------------------
# 1-Wire master (reset/presence, write byte, read byte)
# ---------------------------------------------------------------------------


def onewire(command: int, clock_hz: float = DEFAULT_CLOCK_HZ, pin: int = 0, alarm_pin: int = 7):
    c = lambda us: _cycles(us * 1000, clock_hz)  # noqa: E731
    lines = [f"DRIVE {pin}, 0             ; @reset"]
    n_reset = min(63, max(2, math.ceil(c(485) / 516)))
    lines += ["rl: WAIT 255", "WAIT 255", f"LOOP {n_reset}, rl"]
    lines += [f"RELEASE {pin}              ; @release"]
    lines += loop_delay("pw", "presence_wait", c(70), overhead=2)
    lines += [f"SAMPLE {pin}               ; @presence_sample",
              "BRANCH_SAMPLE 1, absent"]
    n_tail = min(63, max(2, math.ceil(c(410) / 516)))
    lines += ["rt: WAIT 255", "WAIT 255", f"LOOP {n_tail}, rt"]
    # write byte, LSB first: OD_SHIFT sends shift_reg[7], so bit-reverse
    lines += [f"LOAD_IMM 0x{rev8(command):02X}",
              f"w: DRIVE {pin}, 0          ; @slot_w[msb]"]
    lines += Delay.lines("w_low", c(6), overhead=2)
    lines += [f"OD_SHIFT {pin}              ; @w_data[last]"]
    lines += Delay.lines("w_hold", c(54), overhead=2)
    lines += [f"RELEASE {pin}              ; @w_end"]
    lines += Delay.lines("w_rec", c(10), overhead=4)
    lines += ["LOOP 8, w"]
    # read byte: bits arrive LSB first and are shifted in at bit 0
    lines += [f"r: DRIVE {pin}, 0          ; @slot_r"]
    lines += Delay.lines("r_low", c(6), overhead=2)
    lines += [f"RELEASE {pin}"]
    lines += Delay.lines("r_samp", c(8), overhead=2)
    lines += [f"SAMPLE {pin}               ; @r_sample", "SHIFT"]
    lines += Delay.lines("r_tail", c(55), overhead=6)
    lines += ["LOOP 8, r", "HALT                       ; @done",
              f"absent: DRIVE {alarm_pin}, 1", "HALT"]
    spec = {
        "name": f"onewire_cmd_{command:02X}_read1",
        "clock_hz": clock_hz,
        "source": "Analog Devices (Maxim) Application Note 126, standard speed",
        "constraints": [
            {"id": "H_reset_low", "from": "reset", "to": "release", "min_ns": 480_000, "max_ns": 640_000, "target_ns": 485_000},
            {"id": "I_presence_sample", "from": "release", "to": "presence_sample", "min_ns": 66_000, "max_ns": 75_000, "target_ns": 70_000},
            {"id": "J_reset_tail", "from": "presence_sample", "to": "slot_w", "min_ns": 410_000, "max_ns": 1_000_000},
            {"id": "A_write1_low", "from": "slot_w.1", "to": "w_data", "min_ns": 1_000, "max_ns": 15_000, "target_ns": 6_000},
            {"id": "C_write0_low", "from": "slot_w.0", "to": "w_end", "min_ns": 60_000, "max_ns": 120_000, "target_ns": 62_000},
            {"id": "write_slot", "from": "slot_w", "to": "w_end", "min_ns": 60_000, "max_ns": 120_000},
            {"id": "D_recovery", "from": "w_end", "to": ["slot_w", "slot_r"], "min_ns": 5_000, "max_ns": 20_000, "target_ns": 10_000},
            {"id": "read_sample", "from": "slot_r", "to": "r_sample", "min_ns": 13_000, "max_ns": 15_000, "target_ns": 14_000},
            {"id": "read_slot", "from": "slot_r", "to": ["slot_r", "done"], "min_ns": 65_000, "max_ns": 120_000, "target_ns": 70_000},
        ],
    }
    return "\n".join(lines) + "\n", spec


# ---------------------------------------------------------------------------
# Manchester (IEEE 802.3 convention)
# ---------------------------------------------------------------------------


def manchester_halfbits(data: Sequence[int]) -> List[int]:
    """Half-bit levels, MSB first: bit 0 -> (1, 0), bit 1 -> (0, 1)."""
    out = []
    for value in data:
        for i in range(7, -1, -1):
            b = (value >> i) & 1
            out += [1 - b, b]
    return out


def _pack(halfbits: Sequence[int]) -> List[int]:
    return [int("".join(map(str, halfbits[i:i + 8])), 2) for i in range(0, len(halfbits), 8)]


def manchester(data: Sequence[int], bitrate: float = 1e6, clock_hz: float = DEFAULT_CLOCK_HZ,
               style: str = "exact", pin: int = 0):
    """style='exact': unrolled DRIVE_SHIFT with a dedicated WAIT before each
    LOAD_IMM so every half-bit is identical (18 words per byte).
    style='compact': looped (8 words per byte); LOAD_IMM adds 2 cycles at each
    nibble boundary, which the analyzer reports as bounded timing error."""
    half_ns = 1e9 / bitrate / 2
    half = _cycles(half_ns, clock_hz)
    chunks = _pack(manchester_halfbits(data))
    lines = [f"DRIVE {pin}, 0                ; @idle"]
    lines += Delay.lines("pre", 4 * half, overhead=2)
    for ci, chunk in enumerate(chunks):
        lines.append(f"LOAD_IMM 0x{chunk:02X}")
        if style == "compact":
            lines += [f"m{ci}: DRIVE_SHIFT {pin}       ; @half"]
            lines += Delay.lines("h", half, overhead=4)
            lines += [f"LOOP 8, m{ci}"]
        else:
            for k in range(8):
                lines.append(f"DRIVE_SHIFT {pin}          ; @half")
                last = k == 7 and ci != len(chunks) - 1
                lines += Delay.lines("hb" if last else "h", half, overhead=2 + (2 if last else 0))
    lines.append(f"DRIVE {pin}, 0                ; @half")
    lines.append("HALT")
    tol = 0.05 * half_ns
    spec = {
        "name": f"manchester_{style}_{int(bitrate)}bps_{len(data)}bytes",
        "clock_hz": clock_hz,
        "source": "IEEE 802.3 Manchester convention; +/-5% half-bit tolerance chosen for this demo",
        "constraints": [
            {"id": "HALF_BIT", "from": "half", "to": "half", "min_ns": half_ns - tol, "max_ns": half_ns + tol,
             "target_ns": half_ns},
        ],
    }
    return "\n".join(lines) + "\n", spec


# ---------------------------------------------------------------------------
# Catalogue and build
# ---------------------------------------------------------------------------

DEMO = {
    "ws2812b_2led": lambda f: ws2812([0x12, 0x34, 0x56, 0xA5, 0x0F, 0xF0], f),
    "dmx512_5ch": lambda f: dmx512([0x00, 0xFF, 0x80, 0x01, 0x7E, 0xC3], f),
    "onewire_read_rom": lambda f: onewire(0x33, f),
    "manchester_exact_1mbps": lambda f: manchester([0xA5], 1e6, f, "exact"),
    "manchester_compact_1mbps": lambda f: manchester([0xA5, 0x3C, 0x0F, 0xF0], 1e6, f, "compact"),
}


def build(name: str, clock_hz: float = DEFAULT_CLOCK_HZ):
    template, spec = DEMO[name](clock_hz)
    return synthesize(template, spec, clock_hz)


def main(argv=None):
    import argparse

    parser = argparse.ArgumentParser(description="Build the post-signoff protocol suite")
    parser.add_argument("--clock-hz", type=float, default=DEFAULT_CLOCK_HZ)
    parser.add_argument("--out", default=str(ROOT / "protocols" / "synthesized"))
    args = parser.parse_args(argv)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    status = 0
    for name in DEMO:
        cert = build(name, args.clock_hz)
        check = check_certificate(cert) if cert["status"] == "FEASIBLE" else {"verified": False}
        (out / f"{name}.certificate.json").write_text(json.dumps(cert, indent=2) + "\n")
        template, _ = DEMO[name](args.clock_hz)
        (out / f"{name}.tmorph").write_text(template)
        if cert["status"] == "FEASIBLE":
            (out / f"{name}.morph").write_text(cert["program"])
            (out / f"{name}.hex").write_text("\n".join(cert["words_hex"]) + "\n")
        print(f"{name:28s} {cert['status']:10s} words={cert['resource']['program_words']:2d} "
              f"paths={cert.get('paths')} assignment={cert.get('assignment')} "
              f"max_err={cert.get('max_abs_target_error_cycles')} recheck={check['verified']}"
              + ("" if cert["status"] == "FEASIBLE" else f" reason={cert.get('reason')}"))
        status |= cert["status"] != "FEASIBLE" or not check["verified"]
    return status


if __name__ == "__main__":
    raise SystemExit(main())
