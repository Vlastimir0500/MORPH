"""Property-based validation of the MORPH Temporal Analyzer (MTA).

The analyzer (compiler/temporal_synthesis.py) is an instruction-level symbolic
interpreter with an affine cycle-cost model.  The reference model
(models/reference_model.py) is a cycle-level FSM that is itself differentially
tested against the protected RTL.  These tests require the two independent
implementations to agree exactly on random programs and random stimuli.
"""

import random
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "models"))

from assembler import assemble  # noqa: E402
from temporal_synthesis import (  # noqa: E402
    EDGE_INPUT_TO_EXEC_LATENCY,
    Explorer,
    TemporalError,
    analyze_words,
    check_certificate,
    load_constraints,
    observe_events,
    parse_template,
    quantization_profile,
    synthesize,
)


# ---------------------------------------------------------------------------
# Random program generator (valid and occasionally invalid encodings)
# ---------------------------------------------------------------------------


def random_program(rng, length):
    words = []
    for pc in range(length - 1):
        kind = rng.random()
        pin = rng.randrange(8)
        if kind < 0.16:
            words.append(0x1000 | (pin << 8) | rng.randrange(2))  # DRIVE
        elif kind < 0.24:
            words.append(0x7000 | (pin << 8))  # RELEASE
        elif kind < 0.40:
            words.append(0x3000 | rng.choice([0, 1, 2, 3, rng.randrange(40)]))  # WAIT
        elif kind < 0.47:
            words.append(0x2000 | (pin << 8))  # SAMPLE
        elif kind < 0.51:
            words.append(0x5000)  # SHIFT
        elif kind < 0.56:
            words.append(0xA000 | rng.randrange(256))  # LOAD_IMM
        elif kind < 0.63:
            words.append(0xC000 | (pin << 8))  # DRIVE_SHIFT
        elif kind < 0.68:
            words.append(0xB000 | (pin << 8))  # OD_SHIFT
        elif kind < 0.75 and pc + 2 < length:
            target = rng.randrange(pc + 1, length)  # forward BRANCH_SAMPLE
            words.append(0x8000 | (rng.randrange(2) << 7) | target)
        elif kind < 0.82 and pc > 0:
            # mostly legal backward LOOPs; sometimes target == pc or forward (faults)
            target = rng.randrange(0, pc) if rng.random() < 0.85 else rng.randrange(pc, length)
            words.append(0x9000 | (rng.randrange(1, 5) << 6) | target)  # LOOP
        elif kind < 0.88:
            timeout = rng.choice([rng.randrange(1, 12), rng.randrange(20, 128)])
            words.append(0x4000 | (pin << 8) | (timeout << 1) | rng.randrange(2))  # EDGE
        elif kind < 0.91 and pc + 2 < length:
            words.append(0x6000 | rng.randrange(pc + 1, length))  # forward BRANCH
        elif kind < 0.93:
            words.append(rng.choice([0x1010, 0x2001, 0x3100, 0xD000, 0xE123, 0xF000, 0x0001]))  # invalid
        else:
            words.append(0x3000 | rng.randrange(6))
    words.append(0x0000)
    return words


def random_stimulus(rng, cycles):
    value = rng.randrange(256)
    stim = []
    p = rng.choice([0.02, 0.1, 0.3])
    for _ in range(cycles):
        if rng.random() < p:
            value ^= 1 << rng.randrange(8)
        stim.append(value)
    return stim


# ---------------------------------------------------------------------------
# Matching an observed run to an analyzer path and comparing exactly
# ---------------------------------------------------------------------------


def matching_path(paths, exec_log):
    observed = [pc for _, pc in exec_log]
    for path in paths:
        if [pc for pc, _ in path.executed] == observed:
            return path
    return None


def resolve_environment(path, exec_log, words):
    """Derives each EDGE wait length k from the observed run."""
    env = {}
    for i, (pc, time) in enumerate(path.executed):
        if (words[pc] >> 12) == 0x4 and i + 1 < len(path.executed):
            nxt_time = path.executed[i + 1][1]
            names = [n for n in nxt_time.variables() if n.startswith("e:") and n not in env]
            assert len(names) == 1
            base = nxt_time.substitute(env)
            k = exec_log[i + 1][0] - (base.const)
            env[names[0]] = k
    return env


def guided_replay(words, events, exec_log):
    """Walks the observed execution through Explorer.successors (the
    analyzer's transition function) and checks every EXEC time and pin
    change.  Works for non-terminating programs, where whole-path matching
    is impossible because the explorer folds repeated abstract states."""
    from temporal_synthesis import State

    ex = Explorer(words)

    def walk(i, st, env, count, predicted, wildcard):
        if i == len(exec_log):
            return predicted, wildcard
        cycle, pc = exec_log[i]
        if st.pc != pc:
            return None
        t = st.time.substitute(env)
        if not t.is_constant() or t.const != cycle:
            return None
        nxt = exec_log[i + 1] if i + 1 < len(exec_log) else None
        for label, nst, info, newenv, terminal in ex.successors(st, count):
            env2 = dict(env)
            if newenv:
                if nxt is None or terminal:
                    continue
                var = newenv[0].name
                env2[var] = nxt[0] - (st.time.substitute(env).const + 2)
                if env2[var] < 1 or (newenv[0].high is not None and env2[var] > newenv[0].high):
                    continue
            if nxt is not None and (terminal or nst.pc != nxt[1]):
                continue
            if nxt is None and terminal is None and i + 1 < len(exec_log):
                continue
            p2, w2 = dict(predicted), set(wildcard)
            when = nst.time.substitute(env2).const if info[0].endswith("!TIMEOUT") else cycle
            for pin, old, new in info[1]:
                if new == "X" or old == "X":
                    w2.add((when, pin))
                elif old != new:
                    p2[(when, pin)] = new
            result = walk(i + 1, nst, env2, count + len(newenv), p2, w2)
            if result is not None:
                return result
        return None

    sys.setrecursionlimit(max(10_000, 4 * len(exec_log)))
    result = walk(0, State(), {}, 0, {}, set())
    assert result is not None, "observed execution is not a run of the analyzer semantics"
    predicted, wildcard = result
    observed = {}
    for cycle, _, _, changes in events:
        for pin, _, new in changes:
            observed[(cycle, pin)] = new
    for key, value in predicted.items():
        assert observed.get(key) == value, f"predicted change {key}->{value} not observed"
    for key in observed:
        assert key in predicted or key in wildcard, f"observed change {key} not predicted"


def compare_run(words, stim):
    events, exec_log = observe_events(words, None, stim)
    guided_replay(words, events, exec_log)
    paths = Explorer(words).explore()
    if any(p.outcome in ("PERIODIC", "STEP_LIMIT") for p in paths):
        return None  # cyclic program: covered by the guided replay above
    path = matching_path(paths, exec_log)
    assert path is not None, "observed control path missing from analyzer path set"
    env = resolve_environment(path, exec_log, words)
    # 1. every EXEC cycle agrees
    for (pc, t), (cycle, opc) in zip(path.executed, exec_log):
        assert pc == opc
        assert t.evaluate(env) == cycle, f"EXEC time mismatch at pc {pc}"
    # 2. every EDGE wait length is in its domain and obeys the input latency lemma
    for var in path.env:
        k = env.get(var.name)
        if k is None:
            continue
        assert k >= var.low and (var.high is None or k <= var.high)
    # 3. pin events agree (X in the analyzer is a wildcard for data-dependent levels)
    observed = {}
    for cycle, _, _, changes in events:
        for pin, _, new in changes:
            observed[(cycle, pin)] = new
    predicted, wildcard = {}, set()
    for ev in path.events:
        t = ev.time.evaluate(env)
        for pin, old, new in ev.changes:
            if new == "X" or old == "X":
                wildcard.add((t, pin))
            elif old != new:
                predicted[(t, pin)] = new
    for key, value in predicted.items():
        assert observed.get(key) == value, f"predicted change {key}->{value} not observed"
    for key in observed:
        assert key in predicted or key in wildcard, f"observed change {key} not predicted"
    return path


@pytest.mark.parametrize("seed", range(600))
def test_analyzer_matches_cycle_model_on_random_programs(seed):
    rng = random.Random(seed)
    words = random_program(rng, rng.randrange(3, 24))
    compare_run(words, random_stimulus(rng, 4000))


def loop_exit_program(rng):
    """Structured programs that leave an active LOOP by a branch and then
    execute another LOOP: distinguishes 'branch clears loop' semantics."""
    pin = rng.randrange(8)
    body = [f"top: DRIVE {pin}, {rng.randrange(2)}", f"SAMPLE {rng.randrange(8)}"]
    body.append(f"BRANCH_SAMPLE {rng.randrange(2)}, out")
    body.append(f"WAIT {rng.randrange(5)}")
    body.append(f"LOOP {rng.randrange(2, 6)}, top")
    body.append("HALT")
    body.append(f"out: RELEASE {pin}")
    body.append(f"again: WAIT {rng.randrange(4)}")
    body.append(f"LOOP {rng.randrange(2, 5)}, again")
    body.append(f"BRANCH {'top' if rng.random() < 0.3 else 'end'}")
    body.append("end: HALT")
    return assemble("\n".join(body) + "\n")


@pytest.mark.parametrize("seed", range(150))
def test_loop_exit_semantics_match_cycle_model(seed):
    rng = random.Random(10_000 + seed)
    words = loop_exit_program(rng)
    compare_run(words, random_stimulus(rng, 6000))


@pytest.mark.parametrize("seed", range(150))
def test_sampled_data_reaches_pins_exactly(seed):
    """SAMPLE/SHIFT data must travel through shift_reg to DRIVE_SHIFT and
    OD_SHIFT outputs; known and unknown bits must be tracked exactly."""
    rng = random.Random(30_000 + seed)
    lines = [f"LOAD_IMM 0x{rng.randrange(256):02X}"]
    for _ in range(rng.randrange(1, 9)):
        lines += [f"SAMPLE {rng.randrange(8)}", "SHIFT"]
        if rng.random() < 0.3:
            lines.append(f"BRANCH_SAMPLE {rng.randrange(2)}, next{len(lines)}")
            lines.append(f"next{len(lines) - 1}: WAIT {rng.randrange(3)}")
    for _ in range(rng.randrange(4, 12)):
        op = rng.choice(["DRIVE_SHIFT", "OD_SHIFT"])
        lines += [f"{op} {rng.randrange(8)}", f"WAIT {rng.randrange(4)}"]
    lines.append("HALT")
    words = assemble("\n".join(lines) + "\n")
    compare_run(words, random_stimulus(rng, 3000))


@pytest.mark.parametrize("seed", range(150))
def test_edge_rich_programs_match_cycle_model(seed):
    rng = random.Random(20_000 + seed)
    lines = []
    for _ in range(rng.randrange(2, 8)):
        pin = rng.randrange(8)
        lines.append(f"EDGE {pin}, {rng.choice(['RISE', 'FALL'])}, {rng.randrange(40, 128)}")
        lines.append(f"DRIVE {rng.randrange(8)}, {rng.randrange(2)}")
        lines.append(f"WAIT {rng.randrange(6)}")
    lines.append("HALT")
    words = assemble("\n".join(lines) + "\n")
    compare_run(words, random_stimulus(rng, 8000))


def test_edge_latency_lemma_exhaustive():
    """Instruction after EDGE executes exactly 4 cycles after the first stimulus
    cycle carrying the new level, for every arrival cycle inside the window."""
    words = assemble("WAIT 3\nEDGE 2, RISE\nDRIVE 0, 1\nHALT\n")
    edge_exec = 2 + 5  # WAIT 3 costs 5
    for arrival in range(edge_exec - 1, edge_exec + 40):
        stim = [0b100 if c >= arrival else 0 for c in range(arrival + 50)]
        _, log = observe_events(words, None, stim)
        drive_cycle = next(c for c, pc in log if pc == 2)
        assert drive_cycle == arrival + EDGE_INPUT_TO_EXEC_LATENCY
    # an edge arriving two or more cycles before EDGE executes is not seen
    stim = [0b100 if c >= edge_exec - 2 else 0 for c in range(200)]
    _, log = observe_events(words, None, stim)
    assert all(pc != 2 for _, pc in log)


def test_wait_cost_is_affine_for_every_immediate():
    for n in range(256):
        words = assemble(f"DRIVE 0, 1\nWAIT {n}\nDRIVE 0, 0\nHALT\n")
        events, _ = observe_events(words, None)
        times = [t for t, _, _, ch in events if ch]
        assert times[1] - times[0] == n + 4


def test_quantization_theorem_on_random_fault_free_paths():
    """Gaps between consecutive output events lie in {2} U [4, inf)."""
    rng = random.Random(7)
    seen = set()
    for _ in range(400):
        words = random_program(rng, rng.randrange(3, 20))
        for path in Explorer(words).explore():
            if path.outcome != "HALT":
                continue
            pins = [e for e in path.events if e.changes]
            for a, b in zip(pins, pins[1:]):
                gap = b.time - a.time
                low = gap.const + sum(c * (1 if n.startswith("e:") else 0) for n, c in gap.terms)
                if gap.is_constant():
                    seen.add(gap.const)
                assert low == 2 or low >= 4
    assert 2 in seen and 4 in seen and 3 not in seen and 1 not in seen


def test_existing_uart_tx_bit_period_is_exactly_436_cycles():
    words = assemble((ROOT / "protocols" / "uart_tx_a5.morph").read_text())
    paths = Explorer(words).explore()
    assert len(paths) == 1 and paths[0].outcome == "HALT"
    assert quantization_profile(paths) == {"436": 6, "872": 1}


def test_branching_programs_enumerate_all_outcomes():
    src = (ROOT / "protocols" / "i2c_write_a5_3c.morph").read_text()
    paths = Explorer(assemble(src)).explore()
    # ACK/NACK after each of three bytes: 3 NACK exits + 1 complete transfer
    assert len(paths) == 4
    assert {p.outcome for p in paths} == {"HALT"}


def test_periodic_program_is_detected_with_exact_period():
    words = assemble("top: DRIVE 0, 1\nWAIT 10\nDRIVE 0, 0\nWAIT 20\nBRANCH top\n")
    (path,) = Explorer(words).explore()
    assert path.outcome == "PERIODIC"
    assert path.period.const == 2 + 12 + 2 + 22 + 2


# ---------------------------------------------------------------------------
# Synthesis and certificates
# ---------------------------------------------------------------------------

PULSE_TEMPLATE = """
DRIVE 0, 1      ; @up
WAIT {high}
DRIVE 0, 0      ; @down
WAIT {low}
DRIVE 0, 1      ; @up2
HALT
"""


def test_synthesis_hits_exact_targets_and_certificate_rechecks():
    spec = {"name": "pulse", "constraints": [
        {"id": "high", "from": "up", "to": "down", "min": 90, "max": 110, "target": 100},
        {"id": "low", "from": "down", "to": "up2", "min": 40, "max": 60, "target": 50},
    ]}
    cert = synthesize(PULSE_TEMPLATE, spec)
    assert cert["status"] == "FEASIBLE"
    assert cert["assignment"] == {"high": 96, "low": 46}
    assert cert["total_target_error_cycles"] == 0
    assert check_certificate(cert)["verified"]


def test_gap_of_three_cycles_is_rejected_with_certificate():
    tpl = "DRIVE 0, 1 ; @a\nDRIVE 0, 0 ; @b\nHALT\n"
    cert = synthesize(tpl, {"name": "g3", "constraints": [{"from": "a", "to": "b", "min": 3, "max": 3}]})
    assert cert["status"] == "INFEASIBLE"
    assert check_certificate(cert)["verified"]
    tpl = "DRIVE 0, 1 ; @a\nWAIT {w}\nDRIVE 0, 0 ; @b\nHALT\n"
    cert = synthesize(tpl, {"name": "g3w", "constraints": [{"from": "a", "to": "b", "min": 3, "max": 3}]})
    assert cert["status"] == "INFEASIBLE"
    assert "[4, 259]" in cert["core_explanation"][0]
    assert check_certificate(cert)["verified"]


def test_joint_infeasibility_core_is_minimal():
    tpl = "DRIVE 0, 1 ; @a\nWAIT {x}\nDRIVE 0, 0 ; @b\nWAIT {x}\nDRIVE 0, 1 ; @c\nHALT\n"
    spec = {"name": "joint", "constraints": [
        {"id": "ab", "from": "a", "to": "b", "min": 50, "max": 50},
        {"id": "bc", "from": "b", "to": "c", "min": 60, "max": 60},
        {"id": "free", "from": "a", "to": "c", "min": 0, "max": 1000},
    ]}
    cert = synthesize(tpl, spec)
    assert cert["status"] == "INFEASIBLE"
    assert sorted(c["constraint"] for c in cert["core"]) == ["ab", "bc"]
    assert check_certificate(cert)["verified"]


def test_nanosecond_windows_are_converted_conservatively():
    (c,) = load_constraints({"constraints": [
        {"from": "a", "to": "b", "min_ns": 250, "max_ns": 550, "target_ns": 400}]}, 50e6)
    assert (c.low, c.high, c.target) == (13, 27, 20)


def test_template_rejects_parameters_outside_wait():
    with pytest.raises(TemporalError):
        parse_template("LOAD_IMM {x}\nHALT\n")


def test_edge_relative_constraints_use_stimulus_time():
    tpl = "EDGE 1, RISE, 20 ; @req\nWAIT {d}\nDRIVE 0, 1 ; @ack\nHALT\n"
    spec = {"name": "resp", "constraints": [{"from": "req", "to": "ack", "min": 30, "max": 30}]}
    cert = synthesize(tpl, spec)
    assert cert["status"] == "FEASIBLE"
    # stimulus -> next EXEC is 4, WAIT d costs d + 2, then DRIVE executes
    assert cert["assignment"] == {"d": 24}
    words = assemble(cert["program"])
    for arrival in (1, 5, 17):
        stim = [0b10 if c >= arrival else 0 for c in range(200)]
        events, _ = observe_events(words, parse_template(cert["template"]), stim)
        req = next(t for t, _, tags, _ in events if "req" in tags)
        ack = next(t for t, _, tags, _ in events if "ack" in tags)
        assert req == arrival and ack - req == 30


def test_cli_analyze_synth_check(tmp_path, capsys):
    """The command-line entry points run end to end (regression: the analyzer's
    control-path class once shadowed pathlib.Path inside the CLI handlers)."""
    import json as _json
    from pathlib import Path as _P

    import temporal_synthesis as mt

    root = _P(__file__).resolve().parents[1]
    cert_in = _json.loads((root / "protocols/synthesized/ws2812b_2led.certificate.json").read_text())
    spec = tmp_path / "spec.json"
    spec.write_text(_json.dumps(cert_in["spec"]))
    cert = tmp_path / "cert.json"
    prog = tmp_path / "prog.morph"
    assert mt.main(["synth", str(root / "protocols/synthesized/ws2812b_2led.tmorph"), str(spec),
                    "--clock-hz", "50e6", "-c", str(cert), "-o", str(prog)]) == 0
    out = _json.loads(cert.read_text())
    assert out["status"] == "FEASIBLE" and out["assignment"] == cert_in["assignment"]
    assert prog.read_text() == cert_in["program"]
    assert mt.main(["check", str(cert)]) == 0
    analysis = tmp_path / "uart.json"
    assert mt.main(["analyze", str(root / "protocols/uart_tx_a5.morph"), "--clock-hz", "50e6",
                    "-o", str(analysis)]) == 0
    assert analysis.read_text().strip()
