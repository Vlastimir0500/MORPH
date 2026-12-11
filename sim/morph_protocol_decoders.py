"""Independent protocol decoders and peripheral models.

These modules know nothing about MORPH firmware, the temporal analyzer or the
templates.  They read a sampled line waveform (one level per clock cycle) and
apply the public protocol timing rules directly, so a firmware bug, an
analyzer bug and a decoder bug would all have to coincide to hide an error.

Levels: 1, 0, or None (line not driven by MORPH; resolved per protocol).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Sequence, Tuple


def runs(levels: Sequence[Optional[int]], idle: int) -> List[Tuple[int, int, int]]:
    """(level, start_cycle, length) runs, with undriven samples = ``idle``."""
    out = []
    current = None
    start = 0
    for i, v in enumerate(levels):
        v = idle if v is None else v
        if v != current:
            if current is not None:
                out.append((current, start, i - start))
            current, start = v, i
    if current is not None:
        out.append((current, start, len(levels) - start))
    return out


def _ns(cycles: int, clock_hz: float) -> float:
    return cycles * 1e9 / clock_hz


# ---------------------------------------------------------------------------
# WS2812B (Worldsemi datasheet)
# ---------------------------------------------------------------------------


def decode_ws2812(levels, clock_hz, reset_ns=280_000):
    violations = []
    rs = runs(levels, idle=0)
    # first high pulse must be preceded by a reset low period
    first_high = next((i for i, r in enumerate(rs) if r[0] == 1), None)
    if first_high is None:
        return [], ["no data"]
    if first_high == 0 or _ns(rs[first_high - 1][2], clock_hz) < reset_ns:
        violations.append("reset low period too short before first bit")
    bits = []
    for i in range(first_high, len(rs)):
        level, start, length = rs[i]
        if level != 1:
            continue
        width = _ns(length, clock_hz)
        if 250 <= width <= 550:
            bit = 0
        elif 650 <= width <= 950:
            bit = 1
        else:
            violations.append(f"high pulse {width:.0f} ns at cycle {start} is neither T0H nor T1H")
            continue
        low = rs[i + 1] if i + 1 < len(rs) else None
        if low is not None and i + 2 < len(rs):  # not the final latch period
            lw = _ns(low[2], clock_hz)
            lo, hi = (700, 1000) if bit == 0 else (300, 600)
            if not lo <= lw <= hi:
                violations.append(f"low after bit {len(bits)} is {lw:.0f} ns, outside [{lo}, {hi}]")
        bits.append(bit)
    if len(bits) % 8:
        violations.append(f"{len(bits)} bits is not a whole number of bytes")
    data = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits) - len(bits) % 8, 8)]
    return data, violations


# ---------------------------------------------------------------------------
# DMX512 (ANSI E1.11) receiver
# ---------------------------------------------------------------------------


def decode_dmx512(levels, clock_hz):
    violations = []
    bit_ns = 4000.0
    rs = runs(levels, idle=1)
    brk = next((i for i, r in enumerate(rs) if r[0] == 0 and _ns(r[2], clock_hz) >= 88_000), None)
    if brk is None:
        return [], ["no BREAK >= 88 us"]
    if brk + 1 >= len(rs) or _ns(rs[brk + 1][2], clock_hz) < 8_000:
        violations.append("MARK after BREAK shorter than 8 us")
    t_ns = [_ns(i, clock_hz) for i in range(len(levels))]
    lv = [1 if v is None else v for v in levels]
    slots = []
    i = rs[brk + 1][1] if brk + 1 < len(rs) else len(lv)
    n = len(lv)
    while i < n:
        # find start bit falling edge
        while i < n and lv[i] == 1:
            i += 1
        if i >= n:
            break
        t0 = t_ns[i]

        def level_at(ns):
            idx = int(round((t0 + ns) * clock_hz / 1e9))
            return lv[idx] if idx < n else 1

        if level_at(0.5 * bit_ns) != 0:
            violations.append(f"start bit not low at its centre (cycle {i})")
        byte = 0
        for b in range(8):
            byte |= level_at((1.5 + b) * bit_ns) << b
        if level_at(9.5 * bit_ns) != 1 or level_at(10.5 * bit_ns) != 1:
            violations.append(f"stop bits not high in slot {len(slots)}")
        # every transition inside the frame must sit on the bit grid (+/-2%)
        end = min(n, int((t0 + 11 * bit_ns) * clock_hz / 1e9))
        for k in range(i + 1, end):
            if lv[k] != lv[k - 1]:
                rel = t_ns[k] - t0
                nearest = round(rel / bit_ns) * bit_ns
                if abs(rel - nearest) > 0.02 * bit_ns:
                    violations.append(f"edge {rel:.0f} ns into slot {len(slots)} off the 4 us grid")
        slots.append(byte)
        i = int((t0 + 10.5 * bit_ns) * clock_hz / 1e9)
    return slots, violations


# ---------------------------------------------------------------------------
# Manchester (IEEE 802.3 convention), clock recovered from mid-bit edges
# ---------------------------------------------------------------------------


def decode_manchester(levels, clock_hz, bitrate, tolerance=0.05):
    """Assumes the frame starts with a '1' bit after idle-low, so the first
    transition is a mid-bit transition (rising).  ``tolerance`` is a fraction
    of the bit period: a clock-recovering receiver re-synchronizes on every
    mid-bit edge, so each edge is judged against the previous mid-bit edge."""
    violations = []
    lv = [0 if v is None else v for v in levels]
    edges = [(i, lv[i]) for i in range(1, len(lv)) if lv[i] != lv[i - 1]]
    if not edges:
        return [], ["no transitions"]
    period = clock_hz / bitrate
    half = period / 2
    bits = []
    mid = edges[0][0]
    if edges[0][1] != 1:
        violations.append("first transition is not a rising mid-bit edge")
    bits.append(1)
    k = 1
    while k < len(edges):
        # an optional boundary edge near mid+half, then a mid edge near mid+period
        cycle, level = edges[k]
        if abs(cycle - (mid + half)) <= 0.25 * period:
            if abs(cycle - (mid + half)) > tolerance * period:
                violations.append(f"boundary edge at {cycle} deviates {cycle - mid - half:+.1f} cycles")
            k += 1
            if k >= len(edges):
                break  # return to idle after the last bit
            cycle, level = edges[k]
        if abs(cycle - (mid + period)) > 0.25 * period:
            break  # end of frame
        if abs(cycle - (mid + period)) > tolerance * period:
            violations.append(f"mid-bit edge at {cycle} deviates {cycle - mid - period:+.1f} cycles")
        bits.append(1 if level == 1 else 0)
        mid = cycle
        k += 1
    data = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits) - len(bits) % 8, 8)]
    return data, violations


# ---------------------------------------------------------------------------
# 1-Wire slave (reactive) with protocol monitor (AN126 / DS18B20 timings)
# ---------------------------------------------------------------------------


@dataclass
class OneWireSlave:
    """Cycle-level slave on an open-drain line with pull-up.

    Answers RESET with a presence pulse, receives a command byte LSB first,
    and on READ ROM (0x33) transmits ``rom`` LSB first in read slots.
    """

    clock_hz: float
    rom: Sequence[int] = (0x28,)
    present: bool = True
    presence_delay_us: float = 30.0
    presence_len_us: float = 120.0
    sample_at_us: float = 30.0
    hold_zero_us: float = 30.0
    violations: List[str] = field(default_factory=list)
    received: List[int] = field(default_factory=list)
    sent_bits: List[int] = field(default_factory=list)

    def __post_init__(self):
        self.us = self.clock_hz / 1e6
        self.prev_master_low = False
        self.fall = None
        self.last_rise = None
        self.windows: List[Tuple[int, int]] = []  # slave pull-low intervals [start, end)
        self.sample_cycle = None
        self.mode = "idle"
        self.bits: List[int] = []
        self.tx: List[int] = []
        self.presence_pulses = 0
        self.fall_mode = "idle"

    def _pulls(self, cycle: int) -> bool:
        self.windows = [w for w in self.windows if w[1] > cycle]
        return any(a <= cycle < b for a, b in self.windows)

    def line(self, cycle: int, master_low: bool) -> int:
        """Returns the bus level for this cycle and advances the slave."""
        fall = master_low and not self.prev_master_low
        rise = (not master_low) and self.prev_master_low
        self.prev_master_low = master_low
        if fall:
            self.fall = cycle
            self.fall_mode = self.mode  # a slot is classified by the mode at its start
            if self.last_rise is not None and (cycle - self.last_rise) < 1 * self.us:
                self.violations.append(f"recovery < 1 us before cycle {cycle}")
            if self.mode == "cmd":
                self.sample_cycle = cycle + int(self.sample_at_us * self.us)
            elif self.mode == "tx" and self.tx:
                bit = self.tx.pop(0)
                self.sent_bits.append(bit)
                if bit == 0:
                    self.windows.append((cycle, cycle + int(self.hold_zero_us * self.us)))
        if rise:
            self.last_rise = cycle
            low_us = (cycle - self.fall) / self.us if self.fall is not None else 0.0
            if low_us >= 480:
                if self.present:
                    start = cycle + int(self.presence_delay_us * self.us)
                    self.windows.append((start, start + int(self.presence_len_us * self.us)))
                    self.presence_pulses += 1
                self.mode = "cmd" if self.present else "idle"
                self.bits = []
            elif self.fall_mode == "cmd" and not (1 <= low_us <= 15 or 60 <= low_us <= 120):
                self.violations.append(f"write slot low {low_us:.2f} us is neither 1-15 nor 60-120")
            elif self.fall_mode == "tx" and not 1 <= low_us <= 15:
                self.violations.append(f"read slot master low {low_us:.2f} us outside 1-15")
            self.fall = None
        level = 0 if (master_low or self._pulls(cycle)) else 1
        if self.sample_cycle is not None and cycle == self.sample_cycle:
            self.bits.append(level)
            self.sample_cycle = None
            if len(self.bits) == 8:
                byte = sum(b << i for i, b in enumerate(self.bits))
                self.received.append(byte)
                self.bits = []
                if byte == 0x33:
                    self.mode = "tx"
                    self.tx = [(b >> i) & 1 for b in self.rom for i in range(8)]
                else:
                    self.mode = "idle"
        return level


# ---------------------------------------------------------------------------
# Running MORPH firmware against a line model (cycle-accurate reference model)
# ---------------------------------------------------------------------------


def run_reference_model(words, cycles, pin=0, slave=None, settle_after_halt=2000):
    """Returns (levels, final_snapshot). ``levels[c]`` is the line at cycle c.

    Without a slave the line is the MORPH drive level (None when released).
    With a 1-Wire slave the line is open-drain with pull-up.
    """
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from morph_isa_model_v2 import MorphISAModelV2

    model = MorphISAModelV2()
    model.load_program(list(words))
    levels = []
    line = 1
    model.step(rst_n=False, pin_in=0)
    snap = None
    halted_at = None
    for cycle in range(1, cycles):
        master_low = bool((model.pin_oe >> pin) & 1) and not ((model.pin_out >> pin) & 1)
        if slave is not None:
            line = slave.line(cycle, master_low)
            pin_in = line << pin
            levels.append(line)
        else:
            drive = (model.pin_oe >> pin) & 1
            levels.append(((model.pin_out >> pin) & 1) if drive else None)
            pin_in = 0
        snap = model.step(pin_in=pin_in)
        if snap.state == "HALT":
            if halted_at is None:
                halted_at = cycle
            elif cycle - halted_at > settle_after_halt:
                break
    return levels, snap
