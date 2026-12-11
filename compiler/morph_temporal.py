"""MORPH Temporal Analyzer and Parametric Timing Synthesizer (MTA).

This module answers three questions about a MORPH V2 firmware image without
running RTL:

1. *Analysis*: on every feasible control path, at which exact clock cycle does
   every pin event happen?  Times are exact affine expressions over the WAIT
   parameters of a template and over environment-controlled edge latencies.
2. *Synthesis*: given timing windows (e.g. a protocol specification in
   nanoseconds at a chosen clock), choose integer WAIT immediates so that every
   window holds on every path, minimizing deviation from nominal targets.
3. *Certification*: emit a JSON certificate.  A feasible certificate carries
   the instantiated program and the predicted schedule; an infeasible one
   carries a minimal conflicting set of constraints.  ``check_certificate``
   re-validates either kind with code paths independent of the solver (the
   cycle-accurate reference model for feasible results, brute-force
   enumeration for infeasible ones).

Cost model (proved against the protected RTL in formal/temporal/):

    EXEC(i_{k+1}) = EXEC(i_k) + cost(i_k)
    cost(WAIT n)  = n + 2                (n = 0..255)
    cost(EDGE)    = k + 2                (k >= 1 cycles in EDGE_WAIT)
    cost(other)   = 2

Time 0 is the last cycle with reset (or program mode) asserted; the first
FETCH is cycle 1 and the first EXEC is cycle 2.  A pin event is timed at the
EXEC cycle of the instruction that causes it, which is the first cycle in
which the new value is visible on ``pin_out``/``pin_oe``.

For EDGE the analyzer introduces a fresh environment variable ``k`` (cycles
spent in EDGE_WAIT).  Measured against the stimulus, the instruction after a
detected edge executes exactly four cycles after the first cycle in which the
external pin carries its new level (two synchronizer stages, one
previous-value register, one FETCH); see ``EDGE_INPUT_TO_EXEC_LATENCY``.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import math
import re
import sys
from dataclasses import dataclass, field, replace
import pathlib
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "sim"))

from morph_assembler_v2 import AssemblyError, assemble  # noqa: E402

PROGRAM_DEPTH = 64
FIRST_EXEC_CYCLE = 2
EDGE_INPUT_TO_EXEC_LATENCY = 4
WAIT_MAX = 255
EDGE_TIMEOUT_MAX = 127

PIN_OPS = {0x1, 0x7, 0xB, 0xC}


class TemporalError(ValueError):
    """Raised for malformed templates, specifications or certificates."""


# ---------------------------------------------------------------------------
# Affine expressions over parameters (p:name) and environment variables (e:N)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Affine:
    const: int
    terms: Tuple[Tuple[str, int], ...] = ()

    @staticmethod
    def constant(value: int) -> "Affine":
        return Affine(int(value), ())

    @staticmethod
    def var(name: str, coef: int = 1) -> "Affine":
        return Affine(0, ((name, coef),))

    def __add__(self, other: "Affine | int") -> "Affine":
        if isinstance(other, int):
            return Affine(self.const + other, self.terms)
        merged: Dict[str, int] = dict(self.terms)
        for name, coef in other.terms:
            merged[name] = merged.get(name, 0) + coef
        terms = tuple(sorted((n, c) for n, c in merged.items() if c != 0))
        return Affine(self.const + other.const, terms)

    def __neg__(self) -> "Affine":
        return Affine(-self.const, tuple((n, -c) for n, c in self.terms))

    def __sub__(self, other: "Affine | int") -> "Affine":
        if isinstance(other, int):
            return Affine(self.const - other, self.terms)
        return self + (-other)

    def variables(self) -> List[str]:
        return [n for n, _ in self.terms]

    def evaluate(self, values: Dict[str, int]) -> int:
        return self.const + sum(coef * values[name] for name, coef in self.terms)

    def substitute(self, values: Dict[str, int]) -> "Affine":
        result = Affine.constant(self.const)
        for name, coef in self.terms:
            if name in values:
                result = result + coef * values[name]
            else:
                result = result + Affine.var(name, coef)
        return result

    def is_constant(self) -> bool:
        return not self.terms

    def text(self) -> str:
        parts = [str(self.const)] if self.const or not self.terms else []
        for name, coef in self.terms:
            parts.append(name if coef == 1 else f"{coef}*{name}")
        return " + ".join(parts) if parts else "0"

    def to_json(self):
        return {"const": self.const, "terms": {n: c for n, c in self.terms}}

    @staticmethod
    def from_json(obj) -> "Affine":
        terms = tuple(sorted((str(n), int(c)) for n, c in obj["terms"].items()))
        return Affine(int(obj["const"]), terms)


# ---------------------------------------------------------------------------
# Instruction decoding (mirrors docs/isa_v2.md and rtl/morph_engine_v2.sv)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Decoded:
    opcode: int
    valid: bool
    pin: int = 0
    value: int = 0
    imm: int = 0
    target: int = 0
    count: int = 0
    rise: bool = False
    timeout: int = 0


def decode(word: int, pc: int) -> Decoded:
    op = (word >> 12) & 0xF
    sel = (word >> 8) & 0xF
    low = word & 0xFF
    pin = sel & 7
    if op == 0x0:
        return Decoded(op, (word & 0x0FFF) == 0)
    if op == 0x1:
        return Decoded(op, sel <= 7 and (low & 0xFE) == 0, pin=pin, value=word & 1)
    if op in (0x2, 0x7, 0xB, 0xC):
        return Decoded(op, sel <= 7 and low == 0, pin=pin)
    if op == 0x3:
        return Decoded(op, sel == 0, imm=low)
    if op == 0x4:
        return Decoded(op, sel <= 7, pin=pin, rise=bool(word & 1), timeout=(word >> 1) & 0x7F)
    if op == 0x5:
        return Decoded(op, (word & 0x0FFF) == 0)
    if op == 0x6:
        return Decoded(op, (word & 0x0FC0) == 0, target=word & 0x3F)
    if op == 0x8:
        return Decoded(op, (word & 0x0F40) == 0, target=word & 0x3F, value=(word >> 7) & 1)
    if op == 0x9:
        count = (word >> 6) & 0x3F
        target = word & 0x3F
        # Validity of LOOP depends on pc (target must be backward).
        return Decoded(op, count != 0 and target < pc, target=target, count=count)
    if op == 0xA:
        return Decoded(op, sel == 0, imm=low)
    return Decoded(op, False)


# ---------------------------------------------------------------------------
# Three-valued bit vectors for data that may depend on the environment
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Bits:
    value: int
    known: int  # 1 = bit is known

    def bit(self, index: int) -> Optional[int]:
        return (self.value >> index) & 1 if (self.known >> index) & 1 else None

    def set_bit(self, index: int, bit: Optional[int]) -> "Bits":
        mask = 1 << index
        if bit is None:
            return Bits(self.value & ~mask, self.known & ~mask)
        return Bits((self.value & ~mask) | (mask if bit else 0), self.known | mask)

    def shl(self, insert: Optional[int]) -> "Bits":
        value = (self.value << 1) & 0xFF
        known = ((self.known << 1) & 0xFF) | 1
        shifted = Bits(value, known)
        return shifted.set_bit(0, insert)

    def text(self) -> str:
        return "".join(
            "x" if self.bit(i) is None else str(self.bit(i)) for i in range(7, -1, -1)
        )


ZERO8 = Bits(0, 0xFF)


# ---------------------------------------------------------------------------
# Machine state for symbolic path exploration
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class State:
    pc: int = 0
    loop_active: bool = False
    loop_pc: int = 0
    loop_target: int = 0
    loop_remaining: int = 0
    sample: Optional[int] = 0
    shift: Bits = ZERO8
    pin_out: Bits = ZERO8
    pin_oe: Bits = ZERO8
    last_bit: Optional[int] = None
    time: Affine = Affine.constant(FIRST_EXEC_CYCLE)  # EXEC cycle of instruction at pc

    def key(self):
        return (
            self.pc, self.loop_active, self.loop_pc, self.loop_target, self.loop_remaining,
            self.sample, self.shift, self.pin_out, self.pin_oe, self.last_bit,
        )


@dataclass
class Event:
    index: int  # order on the path
    address: int
    mnemonic: str
    time: Affine
    tags: Tuple[str, ...]
    changes: Tuple[Tuple[int, str, str], ...]  # (pin, old level, new level); level in 0/1/Z/X

    def to_json(self):
        return {
            "index": self.index,
            "address": self.address,
            "mnemonic": self.mnemonic,
            "time": self.time.text(),
            "time_affine": self.time.to_json(),
            "tags": list(self.tags),
            "changes": [{"pin": p, "from": a, "to": b} for p, a, b in self.changes],
        }


@dataclass
class EnvVar:
    name: str
    address: int
    low: int
    high: Optional[int]  # None = unbounded


@dataclass
class Path:
    pid: int
    decisions: List[str]
    events: List[Event]
    env: List[EnvVar]
    outcome: str  # HALT, FAULT, TIMEOUT_FAULT, PERIODIC, STEP_LIMIT
    end_time: Affine
    final_pins: Tuple[str, ...]
    period: Optional[Affine] = None
    executed: List[Tuple[int, Affine]] = field(default_factory=list)

    def to_json(self, include_trace=False):
        out = {
            "path": self.pid,
            "decisions": self.decisions,
            "outcome": self.outcome,
            "end_time": self.end_time.text(),
            "final_levels": "".join(reversed(self.final_pins)),
            "environment": [
                {"name": e.name, "address": e.address, "low": e.low, "high": e.high} for e in self.env
            ],
            "events": [e.to_json() for e in self.events],
        }
        if self.period is not None:
            out["period"] = self.period.text()
        return out


def _level(out: Bits, oe: Bits, pin: int) -> str:
    enable = oe.bit(pin)
    if enable is None:
        return "X"
    if enable == 0:
        return "Z"
    value = out.bit(pin)
    return "X" if value is None else str(value)


MNEMONIC = {
    0x0: "HALT", 0x1: "DRIVE", 0x2: "SAMPLE", 0x3: "WAIT", 0x4: "EDGE", 0x5: "SHIFT",
    0x6: "BRANCH", 0x7: "RELEASE", 0x8: "BRANCH_SAMPLE", 0x9: "LOOP", 0xA: "LOAD_IMM",
    0xB: "OD_SHIFT", 0xC: "DRIVE_SHIFT",
}


# ---------------------------------------------------------------------------
# Template handling: WAIT {param} placeholders and ; @tag annotations
# ---------------------------------------------------------------------------

PARAM_RE = re.compile(r"\{([A-Za-z_][A-Za-z0-9_]*)\}")
TAG_RE = re.compile(r"@([A-Za-z_][A-Za-z0-9_.]*)(\[(msb|last)\])?")
LABEL_RE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$")


@dataclass
class Template:
    source: str
    params: Dict[int, str]  # address -> parameter name (always a WAIT)
    tags: Dict[int, List[Tuple[str, Optional[str]]]]  # address -> [(tag, qualifier)]
    param_names: List[str]

    def instantiate(self, values: Dict[str, int]) -> str:
        def repl(match):
            name = match.group(1)
            if name not in values:
                raise TemporalError(f"missing value for parameter '{name}'")
            value = values[name]
            if not 0 <= value <= WAIT_MAX:
                raise TemporalError(f"parameter '{name}'={value} outside 0..{WAIT_MAX}")
            return str(value)

        return PARAM_RE.sub(repl, self.source)

    def words(self, values: Optional[Dict[str, int]] = None) -> List[int]:
        values = values or {name: 0 for name in self.param_names}
        try:
            return assemble(self.instantiate(values))
        except AssemblyError as exc:
            raise TemporalError(f"template does not assemble: {exc}") from exc


def parse_template(source: str) -> Template:
    params: Dict[int, str] = {}
    tags: Dict[int, List[Tuple[str, Optional[str]]]] = {}
    names: List[str] = []
    address = 0
    for line_number, original in enumerate(source.splitlines(), 1):
        code, _, comment = original.partition(";")
        code = code.split("#", 1)[0].strip()
        line_tags = [(m.group(1), m.group(3)) for m in TAG_RE.finditer(comment)]
        match = LABEL_RE.match(code)
        if match:
            code = match.group(2).strip()
        if not code:
            if line_tags:
                raise TemporalError(f"line {line_number}: tag without an instruction")
            continue
        found = PARAM_RE.findall(code)
        if found:
            mnemonic = code.split()[0].upper()
            if mnemonic != "WAIT" or len(found) != 1:
                raise TemporalError(
                    f"line {line_number}: parameters are only allowed as the WAIT operand"
                )
            params[address] = found[0]
            if found[0] not in names:
                names.append(found[0])
        if line_tags:
            tags[address] = line_tags
        address += 1
    tpl = Template(source, params, tags, names)
    tpl.length = address
    return tpl


# ---------------------------------------------------------------------------
# Exploration
# ---------------------------------------------------------------------------


@dataclass
class Limits:
    max_paths: int = 4096
    max_instructions: int = 200_000


class Explorer:
    """Enumerates every control path of a program symbolically.

    Branch outcomes that depend on sampled inputs and EDGE outcomes (edge vs.
    timeout) fork the path.  Durations of EDGE waits become environment
    variables.  WAIT immediates at parameter addresses are kept symbolic.
    """

    def __init__(self, words: Sequence[int], template: Optional[Template] = None,
                 limits: Optional[Limits] = None):
        if len(words) > PROGRAM_DEPTH:
            raise TemporalError(f"program has {len(words)} words; memory holds {PROGRAM_DEPTH}")
        self.words = list(words) + [0] * (PROGRAM_DEPTH - len(words))
        self.length = len(words)
        self.template = template
        self.limits = limits or Limits()
        self.params = template.params if template else {}
        self.tags = template.tags if template else {}

    # -- semantics shared by exhaustive and guided exploration -------------
    def wait_cost(self, address: int, imm: int) -> Affine:
        if address in self.params:
            return Affine.var("p:" + self.params[address]) + 2
        return Affine.constant(imm + 2)

    def successors(self, st: State, env_counter: int):
        """Yield (label, next_state, event_info, env_vars, terminal) tuples.

        ``terminal`` is None or an outcome string.  ``event_info`` is a tuple of
        (mnemonic, changes, extra_tags) or None.
        """
        word = self.words[st.pc]
        d = decode(word, st.pc)
        mnem = MNEMONIC.get(d.opcode, f"OP{d.opcode:X}")
        nxt = (st.pc + 1) & 0x3F
        t2 = st.time + 2

        def fault(label="fault", outcome="FAULT"):
            oe = Bits(0, 0xFF)
            changes = _changes(st.pin_out, st.pin_oe, st.pin_out, oe)
            new = replace(st, pin_oe=oe, loop_active=False, loop_remaining=0)
            return (label, new, (mnem + "!FAULT", changes, ()), [], outcome)

        if not d.valid:
            yield fault()
            return

        op = d.opcode
        if op == 0x0:
            yield ("halt", st, (mnem, (), ()), [], "HALT")
            return
        if op == 0x1:
            out = st.pin_out.set_bit(d.pin, d.value)
            oe = st.pin_oe.set_bit(d.pin, 1)
            yield ("", replace(st, pc=nxt, pin_out=out, pin_oe=oe, time=t2),
                   (mnem, _changes(st.pin_out, st.pin_oe, out, oe), ()), [], None)
            return
        if op == 0x2:
            yield ("", replace(st, pc=nxt, sample=None, time=t2), (mnem, (), ()), [], None)
            return
        if op == 0x3:
            yield ("", replace(st, pc=nxt, time=st.time + self.wait_cost(st.pc, d.imm)),
                   (mnem, (), ()), [], None)
            return
        if op == 0x4:
            # Named by address and per-path occurrence; bounds depend only on
            # the address, so equal names always carry equal domains.
            name = f"e:{st.pc}.{env_counter}"
            high = d.timeout if d.timeout else None
            var = EnvVar(name, st.pc, 1, high)
            # Edge detected after k cycles in EDGE_WAIT.
            yield ("edge", replace(st, pc=nxt, time=st.time + 2 + Affine.var(name)),
                   (mnem, (), ()), [var], None)
            if d.timeout:
                # No edge for `timeout` cycles: fault in the timeout-th EDGE_WAIT cycle.
                oe = Bits(0, 0xFF)
                changes = _changes(st.pin_out, st.pin_oe, st.pin_out, oe)
                new = replace(st, pin_oe=oe, loop_active=False, loop_remaining=0,
                              time=st.time + d.timeout)
                yield ("timeout", new, (mnem + "!TIMEOUT", changes, ()), [], "TIMEOUT_FAULT")
            return
        if op == 0x5:
            yield ("", replace(st, pc=nxt, shift=st.shift.shl(st.sample), time=t2),
                   (mnem, (), ()), [], None)
            return
        if op in (0x6, 0x8):
            def taken():
                active, remaining = st.loop_active, st.loop_remaining
                if active and not (st.loop_target <= d.target <= st.loop_pc):
                    active, remaining = False, 0
                return replace(st, pc=d.target, loop_active=active, loop_remaining=remaining, time=t2)

            if op == 0x6:
                yield ("", taken(), (mnem, (), ()), [], None)
                return
            if st.sample is None:
                # Each branch learns the sampled value (path-sensitive refinement).
                yield (f"sample={d.value}", replace(taken(), sample=d.value), (mnem, (), ()), [], None)
                yield (f"sample={1 - d.value}", replace(st, pc=nxt, time=t2, sample=1 - d.value),
                       (mnem, (), ()), [], None)
            elif st.sample == d.value:
                yield ("", taken(), (mnem, (), ()), [], None)
            else:
                yield ("", replace(st, pc=nxt, time=t2), (mnem, (), ()), [], None)
            return
        if op == 0x7:
            out = st.pin_out.set_bit(d.pin, 0)
            oe = st.pin_oe.set_bit(d.pin, 0)
            yield ("", replace(st, pc=nxt, pin_out=out, pin_oe=oe, time=t2),
                   (mnem, _changes(st.pin_out, st.pin_oe, out, oe), ()), [], None)
            return
        if op == 0x9:
            if not st.loop_active:
                if d.count == 1:
                    yield ("", replace(st, pc=nxt, loop_remaining=0, time=t2), (mnem, (), ()), [], None)
                else:
                    yield ("", replace(st, pc=d.target, loop_active=True, loop_pc=st.pc,
                                       loop_target=d.target, loop_remaining=d.count - 1, time=t2),
                           (mnem, (), ()), [], None)
            elif st.loop_pc == st.pc:
                if st.loop_remaining > 1:
                    yield ("", replace(st, pc=st.loop_target, loop_remaining=st.loop_remaining - 1,
                                       time=t2), (mnem, (), ()), [], None)
                else:
                    yield ("", replace(st, pc=nxt, loop_active=False, loop_remaining=0, time=t2),
                           (mnem, (), ()), [], None)
            else:
                yield fault("nested_loop")
            return
        if op == 0xA:
            yield ("", replace(st, pc=nxt, shift=Bits(d.imm, 0xFF), time=t2), (mnem, (), ()), [], None)
            return
        if op in (0xB, 0xC):
            msb = st.shift.bit(7)
            if op == 0xB:
                out = st.pin_out.set_bit(d.pin, 0)
                oe = st.pin_oe.set_bit(d.pin, None if msb is None else 1 - msb)
            else:
                out = st.pin_out.set_bit(d.pin, msb)
                oe = st.pin_oe.set_bit(d.pin, 1)
            yield ("", replace(st, pc=nxt, pin_out=out, pin_oe=oe, shift=st.shift.shl(0),
                               last_bit=msb, time=t2),
                   (mnem, _changes(st.pin_out, st.pin_oe, out, oe), ()), [], None)
            return
        yield fault()

    def _tags_for(self, st_before: State, st_after: State) -> Tuple[str, ...]:
        result = []
        for name, qualifier in self.tags.get(st_before.pc, []):
            if qualifier is None:
                result.append(name)
            else:
                bit = st_before.shift.bit(7) if qualifier == "msb" else st_after.last_bit
                result.append(name)
                result.append(f"{name}.{'x' if bit is None else bit}")
        return tuple(result)

    # -- exhaustive exploration --------------------------------------------
    def explore(self) -> List[Path]:
        paths: List[Path] = []
        stack = [(State(), [], [], [], 0, {}, [])]
        while stack:
            st, decisions, events, env, executed, seen, trace = stack.pop()
            while True:
                if executed > self.limits.max_instructions:
                    paths.append(self._finish(len(paths), decisions, events, env, "STEP_LIMIT", st, trace))
                    break
                key = st.key()
                if key in seen and st.pc < self.length:
                    first_time = seen[key]
                    path = self._finish(len(paths), decisions, events, env, "PERIODIC", st, trace)
                    path.period = st.time - first_time
                    paths.append(path)
                    break
                seen[key] = st.time
                succ = list(self.successors(st, len(env)))
                executed += 1
                if len(succ) > 1:
                    if len(paths) + len(stack) + len(succ) > self.limits.max_paths:
                        raise TemporalError(
                            f"path limit {self.limits.max_paths} exceeded; restructure the program"
                        )
                    for label, nst, info, newenv, terminal in succ[1:]:
                        ev2 = list(events)
                        self._record(ev2, st, nst, info)
                        tr2 = list(trace)
                        tr2.append((st.pc, st.time))
                        if terminal:
                            paths.append(self._finish(len(paths), decisions + [f"@{st.pc}:{label}"],
                                                      ev2, env + newenv, terminal, nst, tr2))
                        else:
                            stack.append((nst, decisions + [f"@{st.pc}:{label}"], ev2,
                                          env + newenv, executed, dict(seen), tr2))
                label, nst, info, newenv, terminal = succ[0]
                if len(succ) > 1:
                    decisions = decisions + [f"@{st.pc}:{label}"]
                self._record(events, st, nst, info)
                trace.append((st.pc, st.time))
                if newenv:
                    env = env + newenv
                if terminal:
                    paths.append(self._finish(len(paths), decisions, events, env, terminal, nst, trace))
                    break
                st = nst
        paths.sort(key=lambda p: p.decisions)
        for i, p in enumerate(paths):
            p.pid = i
        return paths

    def _record(self, events: List[Event], before: State, after: State, info):
        mnem, changes, _ = info
        tags = self._tags_for(before, after)
        if mnem.endswith("!TIMEOUT"):
            tags = ()  # an EDGE tag marks a detected transition, never a timeout
        pin_change = bool(changes)
        if not pin_change and not tags:
            return
        time = before.time
        if mnem == "EDGE" and tags:
            # A tag on EDGE marks the external transition (stimulus) cycle.
            time = after.time - EDGE_INPUT_TO_EXEC_LATENCY
        if mnem.endswith("!TIMEOUT"):
            time = after.time
        auto = []
        for pin, old, new in changes:
            auto.append(f"pin{pin}:change")
            if old != new:
                if new == "1" or (new == "Z" and old == "0"):
                    auto.append(f"pin{pin}:rise")
                if new == "0":
                    auto.append(f"pin{pin}:fall")
        events.append(Event(len(events), before.pc, mnem, time, tags + tuple(auto), changes))

    def _finish(self, pid, decisions, events, env, outcome, st, trace) -> Path:
        levels = tuple(_level(st.pin_out, st.pin_oe, p) for p in range(8))
        return Path(pid, list(decisions), list(events), list(env), outcome, st.time, levels,
                    executed=list(trace))


def _changes(out0: Bits, oe0: Bits, out1: Bits, oe1: Bits):
    changes = []
    for pin in range(8):
        a, b = _level(out0, oe0, pin), _level(out1, oe1, pin)
        if a != b or (b == "X"):
            changes.append((pin, a, b))
    return tuple(changes)


# ---------------------------------------------------------------------------
# Constraints
# ---------------------------------------------------------------------------


@dataclass
class Constraint:
    cid: str
    source: str
    targets: Tuple[str, ...]
    low: Optional[int]
    high: Optional[int]
    target: Optional[int]
    required: bool = False
    weight: float = 1.0


def _cycles(value_ns: float, clock_hz: float) -> float:
    return value_ns * 1e-9 * clock_hz


def load_constraints(spec: dict, clock_hz: Optional[float] = None) -> List[Constraint]:
    """Converts a JSON timing spec into cycle windows.

    Windows given in nanoseconds are converted *conservatively*: the cycle
    window [ceil(min*f), floor(max*f)] only contains integer cycle counts whose
    real duration lies inside the nanosecond window.
    """
    clock_hz = clock_hz or spec.get("clock_hz")
    result = []
    for index, item in enumerate(spec.get("constraints", [])):
        cid = item.get("id", f"c{index}")
        to = item["to"]
        targets = tuple(to) if isinstance(to, list) else (to,)
        low = high = target = None
        if any(k.endswith("_ns") for k in item):
            if not clock_hz:
                raise TemporalError(f"constraint {cid} uses nanoseconds but no clock_hz was given")
            if "min_ns" in item:
                low = math.ceil(_cycles(item["min_ns"], clock_hz) - 1e-9)
            if "max_ns" in item:
                high = math.floor(_cycles(item["max_ns"], clock_hz) + 1e-9)
            if "target_ns" in item:
                target = round(_cycles(item["target_ns"], clock_hz))
        low = item.get("min", low)
        high = item.get("max", high)
        target = item.get("target", target)
        if low is None and high is None:
            raise TemporalError(f"constraint {cid} has no window")
        result.append(Constraint(cid, item["from"], targets, low, high, target,
                                 bool(item.get("required", False)), float(item.get("weight", 1.0))))
    return result


@dataclass
class Instance:
    constraint: Constraint
    gap: Affine  # may contain p: and e: variables
    count: int
    witnesses: List[Tuple[int, int, int]]  # (path, from event index, to event index)


def instances(paths: Sequence[Path], constraints: Sequence[Constraint]):
    """Collects the gap expressions demanded by each constraint on each path."""
    collected: Dict[Tuple[str, Affine], Instance] = {}
    missing = []
    for c in constraints:
        seen_any = False
        for path in paths:
            evs = path.events
            for i, ev in enumerate(evs):
                if c.source not in ev.tags:
                    continue
                seen_any = True
                match = None
                for j in range(i + 1, len(evs)):
                    if any(t in evs[j].tags for t in c.targets):
                        match = j
                        break
                if match is None:
                    if c.required:
                        missing.append((c.cid, path.pid, i))
                    continue
                gap = evs[match].time - ev.time
                key = (c.cid, gap)
                inst = collected.get(key)
                if inst is None:
                    inst = collected[key] = Instance(c, gap, 0, [])
                inst.count += 1
                if len(inst.witnesses) < 4:
                    inst.witnesses.append((path.pid, i, match))
        if not seen_any and c.required:
            missing.append((c.cid, None, None))
    return list(collected.values()), missing


def env_bounds(paths: Sequence[Path]) -> Dict[str, Tuple[int, Optional[int]]]:
    bounds = {}
    for p in paths:
        for e in p.env:
            bounds[e.name] = (e.low, e.high)
    return bounds


def robust_range(gap: Affine, env: Dict[str, Tuple[int, Optional[int]]]):
    """Splits a gap into (parametric part min-over-env, max-over-env).

    Returns (low_expr, high_expr) where environment variables are replaced by
    the extreme that minimizes/maximizes the gap; ``None`` means unbounded.
    """
    low = Affine.constant(gap.const)
    high: Optional[Affine] = Affine.constant(gap.const)
    for name, coef in gap.terms:
        if name.startswith("e:"):
            lo, hi = env[name]
            if coef > 0:
                low = low + coef * lo
                high = None if (high is None or hi is None) else high + coef * hi
            else:
                high = None if high is None else high + coef * lo
                low = low + (coef * hi if hi is not None else -10**12)
        else:
            low = low + Affine.var(name, coef)
            if high is not None:
                high = high + Affine.var(name, coef)
    return low, high


# ---------------------------------------------------------------------------
# Integer solver: bounds propagation + branch and bound
# ---------------------------------------------------------------------------


@dataclass
class LinCon:
    """lower <= expr <= upper over parameters only (env already eliminated)."""

    name: str
    low_expr: Affine
    high_expr: Optional[Affine]
    low: Optional[int]
    high: Optional[int]
    target: Optional[int]
    weight: float


def linear_constraints(insts: Sequence[Instance], env) -> List[LinCon]:
    result = []
    for inst in insts:
        c = inst.constraint
        lo_e, hi_e = robust_range(inst.gap, env)
        if c.high is not None and hi_e is None:
            result.append(LinCon(c.cid, lo_e, None, c.low, c.high, c.target, c.weight))
            continue
        result.append(LinCon(c.cid, lo_e, hi_e, c.low, c.high, c.target, c.weight))
    return result


def _expr_bounds(expr: Affine, dom: Dict[str, Tuple[int, int]]):
    lo = hi = expr.const
    for name, coef in expr.terms:
        a, b = dom[name]
        if coef >= 0:
            lo += coef * a
            hi += coef * b
        else:
            lo += coef * b
            hi += coef * a
    return lo, hi


def _propagate(cons: Sequence[LinCon], dom: Dict[str, Tuple[int, int]]):
    dom = dict(dom)
    changed = True
    while changed:
        changed = False
        for c in cons:
            pairs = []
            if c.low is not None:
                pairs.append(("low", c.low_expr if c.high_expr is None else c.low_expr))
            if c.high is not None:
                if c.high_expr is None:
                    return None
                pairs.append(("high", c.high_expr))
            for kind, expr in pairs:
                lo, hi = _expr_bounds(expr, dom)
                if kind == "low" and hi < c.low:
                    return None
                if kind == "high" and lo > c.high:
                    return None
                for name, coef in expr.terms:
                    a, b = dom[name]
                    rest_lo = lo - (coef * a if coef >= 0 else coef * b)
                    rest_hi = hi - (coef * b if coef >= 0 else coef * a)
                    if kind == "high" and coef > 0:
                        nb = math.floor((c.high - rest_lo) / coef)
                        if nb < b:
                            b = nb
                    if kind == "low" and coef > 0:
                        na = math.ceil((c.low - rest_hi) / coef)
                        if na > a:
                            a = na
                    if kind == "high" and coef < 0:
                        na = math.ceil((c.high - rest_lo) / coef)
                        if na > a:
                            a = na
                    if kind == "low" and coef < 0:
                        nb = math.floor((c.low - rest_hi) / coef)
                        if nb < b:
                            b = nb
                    if a > b:
                        return None
                    if (a, b) != dom[name]:
                        dom[name] = (a, b)
                        changed = True
                        lo, hi = _expr_bounds(expr, dom)
    return dom


def _distance(t: int, lo: int, hi: int) -> int:
    return lo - t if t < lo else (t - hi if t > hi else 0)


def _error_lower_bound(cons: Sequence[LinCon], dom) -> float:
    """Admissible bound: error(c) = max(|lo-t|, |hi-t|) >= distance of t to
    the reachable interval of either end."""
    total = 0.0
    for c in cons:
        if c.target is None:
            continue
        a1, a2 = _expr_bounds(c.low_expr, dom)
        bound = _distance(c.target, a1, a2)
        if c.high_expr is not None:
            b1, b2 = _expr_bounds(c.high_expr, dom)
            bound = max(bound, _distance(c.target, b1, b2))
        total += c.weight * bound
    return total


def _error(cons: Sequence[LinCon], values) -> float:
    total = 0.0
    for c in cons:
        if c.target is None:
            continue
        lo = c.low_expr.evaluate(values)
        hi = c.high_expr.evaluate(values) if c.high_expr is not None else lo
        total += c.weight * max(abs(lo - c.target), abs(hi - c.target))
    return total


class _Budget(Exception):
    pass


@dataclass
class SolveResult:
    assignment: Optional[Dict[str, int]]
    error: Optional[float]
    complete: bool  # False: the node budget ran out before the search finished
    nodes: int


def solve_full(cons: Sequence[LinCon], domains: Dict[str, Tuple[int, int]], optimize=True,
               node_limit=200_000) -> SolveResult:
    """Anytime branch and bound.  ``complete`` tells whether the answer is a
    proof (infeasible / optimal) or the best found within the budget."""
    dom = _propagate(cons, domains)
    if dom is None:
        return SolveResult(None, None, True, 0)
    best = [None, math.inf]
    nodes = [0]

    def rec(dom):
        nodes[0] += 1
        if nodes[0] > node_limit:
            raise _Budget()
        if optimize and _error_lower_bound(cons, dom) >= best[1]:
            return
        free = [n for n, (a, b) in dom.items() if a != b]
        if not free:
            values = {n: a for n, (a, _) in dom.items()}
            err = _error(cons, values)
            if err < best[1]:
                best[0], best[1] = values, err
            return
        name = min(free, key=lambda n: dom[n][1] - dom[n][0])
        a, b = dom[name]
        # value ordering: midpoint outward is a good default for windows
        order = sorted(range(a, b + 1), key=lambda v: abs(v - (a + b) / 2))
        if optimize:
            # try values that the targets prefer first
            order = sorted(order, key=lambda v: _error_lower_bound(cons, {**dom, name: (v, v)}))
        for v in order:
            sub = _propagate(cons, {**dom, name: (v, v)})
            if sub is not None:
                rec(sub)
                if not optimize and best[0] is not None:
                    return

    try:
        rec(dom)
        complete = True
    except _Budget:
        complete = False
    if best[0] is None:
        return SolveResult(None, None, complete, nodes[0])
    return SolveResult(best[0], best[1], complete, nodes[0])


def solve(cons, domains, optimize=True, node_limit=200_000):
    """(assignment, error); (None, None) when proved infeasible.  Raises
    TemporalError if the budget ends before feasibility is decided."""
    result = solve_full(cons, domains, optimize=False, node_limit=node_limit)
    if result.assignment is None:
        if not result.complete:
            raise TemporalError("solver budget exhausted before feasibility was decided")
        return None, None
    if not optimize:
        return result.assignment, None
    opt = solve_full(cons, domains, optimize=True, node_limit=node_limit)
    if opt.assignment is None:  # budget ended before any leaf: keep the feasible one
        return result.assignment, _error(cons, result.assignment)
    return opt.assignment, opt.error


def solve_with_status(cons, domains, node_limit=200_000):
    feas = solve_full(cons, domains, optimize=False, node_limit=node_limit)
    if feas.assignment is None:
        return None, None, ("INFEASIBLE" if feas.complete else "UNDECIDED")
    opt = solve_full(cons, domains, optimize=True, node_limit=node_limit)
    if opt.assignment is None:
        return feas.assignment, _error(cons, feas.assignment), "FEASIBLE_SUBOPTIMAL"
    return opt.assignment, opt.error, ("FEASIBLE_OPTIMAL" if opt.complete else "FEASIBLE_SUBOPTIMAL")


def minimal_core(cons: Sequence[LinCon], domains) -> List[LinCon]:
    """Deletion filter: returns an irreducible infeasible subset."""
    core = list(cons)
    i = 0
    while i < len(core):
        trial = core[:i] + core[i + 1:]
        if solve(trial, domains, optimize=False)[0] is None:
            core = trial
        else:
            i += 1
    return core


# ---------------------------------------------------------------------------
# Top-level analysis / synthesis
# ---------------------------------------------------------------------------


def analyze_words(words, template=None, constraints=(), param_values=None, limits=None):
    explorer = Explorer(words, template, limits)
    paths = explorer.explore()
    insts, missing = instances(paths, constraints)
    env = env_bounds(paths)
    checks = []
    for inst in insts:
        gap = inst.gap.substitute({"p:" + k: v for k, v in (param_values or {}).items()})
        lo_e, hi_e = robust_range(gap, env)
        lo_v = lo_e.const if lo_e.is_constant() else None
        hi_v = (hi_e.const if hi_e is not None and hi_e.is_constant() else None)
        ok = True
        if inst.constraint.low is not None:
            ok &= lo_v is not None and lo_v >= inst.constraint.low
        if inst.constraint.high is not None:
            ok &= hi_v is not None and hi_v <= inst.constraint.high
        checks.append({
            "constraint": inst.constraint.cid,
            "gap": inst.gap.text(),
            "gap_range": [lo_v, hi_v if hi_e is not None else "unbounded"],
            "window": [inst.constraint.low, inst.constraint.high],
            "target": inst.constraint.target,
            "occurrences": inst.count,
            "witness": inst.witnesses[0],
            "passed": bool(ok),
        })
    return paths, checks, missing


def quantization_profile(paths: Sequence[Path]) -> Dict[str, int]:
    """Histogram of constant gaps between consecutive pin-changing events."""
    hist: Dict[str, int] = {}
    for p in paths:
        pin_events = [e for e in p.events if e.changes]
        for a, b in zip(pin_events, pin_events[1:]):
            g = b.time - a.time
            key = str(g.const) if g.is_constant() else g.text()
            hist[key] = hist.get(key, 0) + 1
    return hist


def synthesize(template_source: str, spec: dict, clock_hz: Optional[float] = None,
               limits: Optional[Limits] = None) -> dict:
    tpl = parse_template(template_source)
    constraints = load_constraints(spec, clock_hz)
    clock = clock_hz or spec.get("clock_hz")
    resource = {
        "program_words": tpl.length,
        "memory_words": PROGRAM_DEPTH,
        "passed": tpl.length <= PROGRAM_DEPTH,
    }
    if not resource["passed"]:
        return {
            "schema": "morph-temporal-certificate/1",
            "spec_name": spec.get("name", "unnamed"),
            "clock_hz": clock,
            "template_sha256": hashlib.sha256(template_source.encode()).hexdigest(),
            "template": template_source,
            "spec": spec,
            "resource": resource,
            "status": "INFEASIBLE",
            "reason": f"template needs {tpl.length} instruction words; MORPH V2 memory holds {PROGRAM_DEPTH}",
        }
    words0 = tpl.words()
    explorer = Explorer(words0, tpl, limits)
    paths = explorer.explore()
    insts, missing = instances(paths, constraints)
    env = env_bounds(paths)
    lincons = linear_constraints(insts, env)
    domains = {}
    for name in tpl.param_names:
        lo, hi = spec.get("params", {}).get(name, [0, WAIT_MAX])
        domains["p:" + name] = (int(lo), int(hi))
    base = {
        "schema": "morph-temporal-certificate/1",
        "spec_name": spec.get("name", "unnamed"),
        "clock_hz": clock,
        "template_sha256": hashlib.sha256(template_source.encode()).hexdigest(),
        "template": template_source,
        "spec": spec,
        "parameters": tpl.param_names,
        "domains": {k[2:]: list(v) for k, v in domains.items()},
        "resource": resource,
        "paths": len(paths),
        "path_outcomes": sorted({p.outcome for p in paths}),
        "missing_required": missing,
        "constraint_instances": len(insts),
    }
    if missing:
        base["status"] = "INFEASIBLE"
        base["reason"] = "required timing relation never occurs on some path"
        return base
    unbounded = [c for c in lincons if c.high is not None and c.high_expr is None]
    if unbounded:
        base["status"] = "INFEASIBLE"
        base["reason"] = "gap depends on an unbounded environment wait"
        base["core"] = [_lincon_json(c) for c in unbounded[:1]]
        return base
    assignment, err, solver_status = solve_with_status(lincons, domains)
    base["solver_status"] = solver_status
    if solver_status == "UNDECIDED":
        base["status"] = "UNDECIDED"
        base["reason"] = "solver budget exhausted before feasibility was decided"
        return base
    if assignment is None:
        core = minimal_core(lincons, domains)
        base["status"] = "INFEASIBLE"
        base["reason"] = "no integer WAIT assignment satisfies the timing windows"
        base["core"] = [_lincon_json(c) for c in core]
        base["core_explanation"] = [_explain(c, domains) for c in core]
        return base
    values = {k[2:]: v for k, v in assignment.items()}
    program = tpl.instantiate(values)
    words = assemble(program)
    _, checks, _ = analyze_words(words, tpl, constraints, values, limits)
    base.update({
        "status": "FEASIBLE" if resource["passed"] and all(c["passed"] for c in checks) else "INFEASIBLE",
        "assignment": values,
        "total_target_error_cycles": err,
        "program": program,
        "words_hex": [f"{w:04X}" for w in words],
        "program_sha256": hashlib.sha256(b"".join(w.to_bytes(2, "big") for w in words)).hexdigest(),
        "checks": checks,
        "max_abs_target_error_cycles": max(
            [abs(r) for c in checks if c["target"] is not None
             for r in (c["gap_range"][0] - c["target"], (c["gap_range"][1] if isinstance(c["gap_range"][1], int) else c["gap_range"][0]) - c["target"])],
            default=0),
    })
    if not resource["passed"]:
        base["reason"] = f"program needs {len(words)} words; memory holds {PROGRAM_DEPTH}"
    return base


def _lincon_json(c: LinCon):
    return {
        "constraint": c.name,
        "gap_min_expr": c.low_expr.to_json(),
        "gap_max_expr": c.high_expr.to_json() if c.high_expr is not None else None,
        "window": [c.low, c.high],
        "gap_min": c.low_expr.text(),
        "gap_max": c.high_expr.text() if c.high_expr is not None else "unbounded",
    }


def _explain(c: LinCon, domains) -> str:
    relevant = {n: domains[n] for n in c.low_expr.variables()}
    lo, hi = _expr_bounds(c.low_expr, {**domains})
    if c.high_expr is not None:
        hi = _expr_bounds(c.high_expr, domains)[1]
    return (f"{c.name}: gap ranges over [{lo}, {hi}] for parameter domains "
            f"{ {k[2:]: v for k, v in relevant.items()} } but the window is [{c.low}, {c.high}]")


# ---------------------------------------------------------------------------
# Independent certificate checking
# ---------------------------------------------------------------------------


def _brute_force_feasible(core: List[dict], domains: Dict[str, List[int]]) -> bool:
    names = sorted({n for c in core for n in c["gap_min_expr"]["terms"]}
                   | {n for c in core if c["gap_max_expr"] for n in c["gap_max_expr"]["terms"]})
    spaces = [range(domains[n[2:]][0], domains[n[2:]][1] + 1) for n in names]
    size = 1
    for s in spaces:
        size *= len(s)
    if size > 50_000_000:
        raise TemporalError("core too large for brute-force re-check")
    exprs = [(Affine.from_json(c["gap_min_expr"]),
              Affine.from_json(c["gap_max_expr"]) if c["gap_max_expr"] else None,
              c["window"]) for c in core]
    for combo in itertools.product(*spaces):
        values = dict(zip(names, combo))
        good = True
        for lo_e, hi_e, (lo, hi) in exprs:
            a = lo_e.evaluate(values)
            b = hi_e.evaluate(values) if hi_e is not None else None
            if lo is not None and a < lo:
                good = False
                break
            if hi is not None and (b is None or b > hi):
                good = False
                break
        if good:
            return True
    return False


def observe_events(words, tpl: Optional[Template], environment=None, max_cycles=400_000):
    """Runs the cycle-accurate reference model and reports observed events.

    ``environment`` is None (all inputs low), a list of per-cycle pin_in
    values, or a callable ``f(cycle, pin_out, pin_oe) -> pin_in`` that models
    a reactive peripheral (evaluated before each clock edge).

    Returns ``(events, exec_log)`` where each event is
    ``(cycle, address or None, tags, changes)`` timed exactly like the
    analyzer (EXEC cycle; EDGE tags at the stimulus cycle = next EXEC - 4) and
    ``exec_log`` lists ``(cycle, address)`` for every executed instruction.
    """
    from morph_isa_model_v2 import MorphISAModelV2

    tags_at = tpl.tags if tpl else {}
    model = MorphISAModelV2()
    model.load_program(list(words))

    def pin_value(cycle):
        if environment is None:
            return 0
        if callable(environment):
            return environment(cycle, model.pin_out, model.pin_oe) & 0xFF
        return environment[min(cycle, len(environment) - 1)] & 0xFF

    model.step(rst_n=False, pin_in=pin_value(0))
    events = []
    exec_log = []
    prev_out, prev_oe = model.pin_out, model.pin_oe
    last_bit = None
    pending_edge = None  # (tags) waiting for the next EXEC
    for cycle in range(1, max_cycles):
        exec_pc = model.pc if model.state == "EXEC" else None
        msb = (model.shift_reg >> 7) & 1
        op = (model.ir >> 12) & 0xF
        snap = model.step(pin_in=pin_value(cycle))
        tags = []
        if exec_pc is not None:
            exec_log.append((cycle, exec_pc))
            if pending_edge is not None:
                events.append((cycle - EDGE_INPUT_TO_EXEC_LATENCY, pending_edge[0], pending_edge[1], ()))
                pending_edge = None
            if op in (0xB, 0xC) and not snap.fault:
                last_bit = msb
            for name, qual in tags_at.get(exec_pc, []):
                tags.append(name)
                if qual == "msb":
                    tags.append(f"{name}.{msb}")
                elif qual == "last":
                    tags.append(f"{name}.{'x' if last_bit is None else last_bit}")
            if op == 0x4 and tags and not snap.fault:
                pending_edge = (exec_pc, tuple(tags))
                tags = []
        changes = []
        for p in range(8):
            a = "Z" if not (prev_oe >> p) & 1 else str((prev_out >> p) & 1)
            b = "Z" if not (snap.pin_oe >> p) & 1 else str((snap.pin_out >> p) & 1)
            if a != b:
                changes.append((p, a, b))
                tags.append(f"pin{p}:change")
                if b == "1" or (b == "Z" and a == "0"):
                    tags.append(f"pin{p}:rise")
                if b == "0":
                    tags.append(f"pin{p}:fall")
        if tags:
            events.append((cycle, exec_pc, tuple(tags), tuple(changes)))
        prev_out, prev_oe = snap.pin_out, snap.pin_oe
        if snap.state == "HALT":
            break
    return events, exec_log


def check_certificate(cert: dict, stimuli: Optional[List[List[int]]] = None) -> dict:
    """Independently re-checks a certificate.

    FEASIBLE: re-assembles the program, runs the cycle-accurate reference
    model (sim/morph_isa_model_v2.py) on each stimulus, measures every
    constrained gap directly from the simulated pin waveform and event
    addresses, and compares with the windows.  The solver and the symbolic
    explorer are not used.

    INFEASIBLE: re-checks by brute-force enumeration that the core has no
    integer solution over the parameter domains.
    """
    from morph_isa_model_v2 import MorphISAModelV2

    status = cert["status"]
    if status == "INFEASIBLE":
        if "core" not in cert:
            if cert.get("resource", {}).get("passed") is False:
                # Re-count instruction words with the assembler's own parser.
                from morph_assembler_v2 import parse_source, PROGRAM_DEPTH as DEPTH
                import morph_assembler_v2 as asm
                saved = asm.PROGRAM_DEPTH
                try:
                    asm.PROGRAM_DEPTH = 10**6
                    _, instr = parse_source(PARAM_RE.sub("0", cert["template"]))
                finally:
                    asm.PROGRAM_DEPTH = saved
                return {"verified": len(instr) > DEPTH, "method": "instruction count",
                        "words": len(instr)}
            return {"verified": bool(cert.get("missing_required")), "method": "structural"}
        feasible = _brute_force_feasible(cert["core"], cert["domains"])
        return {"verified": not feasible, "method": "brute-force enumeration of core"}

    words = assemble(cert["program"])
    if hashlib.sha256(b"".join(w.to_bytes(2, "big") for w in words)).hexdigest() != cert["program_sha256"]:
        return {"verified": False, "reason": "program hash mismatch"}
    tpl = parse_template(cert["template"])
    constraints = load_constraints(cert["spec"], cert["clock_hz"])
    stimuli = stimuli or [None]
    results = []
    for stim in stimuli:
        events, _ = observe_events(words, tpl, stim)
        events = [(t, pc, tags) for t, pc, tags, _ in events]
        measured = []
        for c in constraints:
            for i, (t, _, tags) in enumerate(events):
                if c.source not in tags:
                    continue
                for t2, _, tags2 in events[i + 1:]:
                    if any(x in tags2 for x in c.targets):
                        gap = t2 - t
                        ok = (c.low is None or gap >= c.low) and (c.high is None or gap <= c.high)
                        measured.append({"constraint": c.cid, "gap": gap, "passed": ok})
                        break
        results.append({"events": len(events), "measurements": len(measured),
                        "passed": all(m["passed"] for m in measured),
                        "gaps": sorted({(m["constraint"], m["gap"]) for m in measured})})
    return {"verified": all(r["passed"] for r in results), "method": "cycle-accurate reference model",
            "runs": results}


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _cmd_analyze(args):
    source = pathlib.Path(args.program).read_text()
    tpl = parse_template(source)
    values = json.loads(args.params) if args.params else {n: 0 for n in tpl.param_names}
    words = assemble(tpl.instantiate(values))
    constraints = []
    if args.spec:
        constraints = load_constraints(json.loads(pathlib.Path(args.spec).read_text()), args.clock_hz)
    paths, checks, missing = analyze_words(words, tpl, constraints, values)
    report = {
        "program": args.program,
        "words": len(words),
        "paths": [p.to_json() for p in paths],
        "quantization_profile": quantization_profile(paths),
        "checks": checks,
        "missing_required": missing,
        "status": "PASS" if all(c["passed"] for c in checks) and not missing else "FAIL",
    }
    text = json.dumps(report, indent=2)
    if args.output:
        pathlib.Path(args.output).write_text(text + "\n")
    print(f"paths={len(paths)} outcomes={sorted({p.outcome for p in paths})} "
          f"checks={sum(c['passed'] for c in checks)}/{len(checks)} status={report['status']}")
    return 0 if report["status"] == "PASS" else 1


def _cmd_synth(args):
    cert = synthesize(pathlib.Path(args.template).read_text(), json.loads(pathlib.Path(args.spec).read_text()),
                      args.clock_hz)
    pathlib.Path(args.certificate).write_text(json.dumps(cert, indent=2) + "\n")
    if cert["status"] == "FEASIBLE" and args.output:
        pathlib.Path(args.output).write_text(cert["program"])
    print(f"{cert['spec_name']}: {cert['status']}"
          + (f" assignment={cert['assignment']} words={len(cert['words_hex'])}" if cert["status"] == "FEASIBLE" else
             f" reason={cert.get('reason')}"))
    for line in cert.get("core_explanation", []):
        print("  core:", line)
    return 0 if cert["status"] == "FEASIBLE" else 3


def _cmd_check(args):
    cert = json.loads(pathlib.Path(args.certificate).read_text())
    result = check_certificate(cert)
    print(json.dumps({k: v for k, v in result.items() if k != "runs"}))
    return 0 if result["verified"] else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("analyze", help="enumerate paths and exact event times")
    a.add_argument("program")
    a.add_argument("--spec")
    a.add_argument("--params", help="JSON object of template parameter values")
    a.add_argument("--clock-hz", type=float)
    a.add_argument("-o", "--output")
    a.set_defaults(func=_cmd_analyze)
    s = sub.add_parser("synth", help="solve WAIT parameters for a timing spec")
    s.add_argument("template")
    s.add_argument("spec")
    s.add_argument("--clock-hz", type=float)
    s.add_argument("-o", "--output")
    s.add_argument("-c", "--certificate", required=True)
    s.set_defaults(func=_cmd_synth)
    c = sub.add_parser("check", help="independently re-check a certificate")
    c.add_argument("certificate")
    c.set_defaults(func=_cmd_check)
    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except (TemporalError, AssemblyError) as exc:
        print(f"TEMPORAL ERROR: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
