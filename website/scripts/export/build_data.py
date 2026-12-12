"""Export the website's data from a MORPH source checkout.

Every number the website shows comes from this script, which reads only files
of the pinned competition commit (protocol images, certificates, the benchmark
CSV, the physical extraction, the formal property files) and runs the
repository's own reference model and replay compiler.

    python3 scripts/export/build_data.py --repo /path/to/MORPH            # write src/data/
    python3 scripts/export/build_data.py --repo /path/to/MORPH --check    # fail on drift

The checkout must be at the commit in PIN (verified with git).
"""

import argparse
import csv
import hashlib
import io
import json
import re
import subprocess
import sys
from pathlib import Path

PIN = "958614b4b82224006e5bf298905db2f79060d195"  # competition/morph-x-final; update together with the data
SITE = Path(__file__).resolve().parents[2]
OUT = SITE / "src" / "data"
CLOCK = 50_000_000
PROTECTED = {
    "rtl/morph_engine_v2.sv": "ebaad3f79ba71e2f958133a92d7d24a269396c161d89b4f51fda201d0895de98",
    "protocols/v2_uart_rx_a6.hex": "5a61cb59f5ccfabe6c10e92fc70b94a8bf3da34a136b76e1cc6e07adecb2ac5a",
}

POSTFREEZE = [
    # id, label, short label, hardware-test cycle budget, uses 1-Wire slave
    ("ws2812b_2led", "WS2812B · 2 LEDs", "WS2812B", 60_000, False),
    ("dmx512_5ch", "DMX512 · start code + 5 slots", "DMX512", 60_000, False),
    ("onewire_read_rom", "1-Wire · READ ROM", "1-Wire", 200_000, True),
    ("manchester_exact_1mbps", "Manchester 1 Mb/s · exact", "Manchester A", 4_000, False),
    ("manchester_compact_1mbps", "Manchester 1 Mb/s · compact", "Manchester B", 6_000, False),
]
SHIPPED = [
    ("uart_tx_a5", "UART TX · 0xA5", "UART TX", "protocols/v2_uart_tx_a5"),
    ("spi_mode0_a5", "SPI mode 0 · 0xA5", "SPI", "protocols/v2_spi_mode0_a5"),
]


def sha(data):
    return hashlib.sha256(data if isinstance(data, bytes) else data.encode()).hexdigest()


def rle(seq):
    """[[start, value], ...] for a per-cycle sequence."""
    out = []
    for i, v in enumerate(seq):
        if not out or out[-1][1] != v:
            out.append([i, v])
    return out


class Exporter:
    def __init__(self, repo: Path):
        self.repo = repo
        sys.path[:0] = [str(repo / "sim"), str(repo / "compiler")]
        from morph_isa_model_v2 import MorphISAModelV2, STATE_CODES
        import morph_protocol_decoders as dec
        import morph_temporal as mt
        self.Model, self.CODES, self.dec, self.mt = MorphISAModelV2, STATE_CODES, dec, mt

    def text(self, rel):
        return (self.repo / rel).read_text(encoding="utf-8")

    # ------------------------------------------------------------------ runs
    def run(self, words, budget, slave=None, tail=40):
        """Mirror run_reference_model(): the input of each cycle is computed
        from the outputs before the clock edge.  Returns per-cycle inputs, the
        reference fingerprint of all architectural fields, output events, the
        number of cycles the hardware tests compared, and the snapshot."""
        m = self.Model()
        m.load_program(list(words))
        m.step(rst_n=False, pin_in=0)
        inputs, fields, events, slave_low = [], [], [], []
        prev = (0, 0)
        halted_at = None
        snap = None
        for cycle in range(1, budget):
            master_low = bool(m.pin_oe & 1) and not (m.pin_out & 1)
            if slave is not None:
                line = slave.line(cycle, master_low)
                pin_in = line
                slave_low.append(int(line == 0 and not master_low))
            else:
                pin_in = 0
            inputs.append(pin_in)
            snap = m.step(pin_in=pin_in)
            row = [self.CODES[snap.state], snap.pc, snap.instruction, snap.pin_out, snap.pin_oe,
                   snap.sample_reg, snap.shift_reg, snap.wait_count, int(snap.timed_out), int(snap.fault)]
            fields.append(row)
            if (snap.pin_oe, snap.pin_out) != prev:
                events.append([len(fields) - 1, snap.pin_oe, snap.pin_out])
                prev = (snap.pin_oe, snap.pin_out)
            if snap.state == "HALT" and halted_at is None:
                halted_at = cycle
            if halted_at is not None and cycle - halted_at >= tail:
                break
        return dict(inputs=inputs, fields=fields, events=events, halted_at=halted_at,
                    slave_low=slave_low, snap=snap)

    def hw_cycles(self, words, budget, slave=None):
        levels, _ = self.dec.run_reference_model(words, budget, slave=slave)
        return len(levels)

    # ------------------------------------------------------------- programs
    def param_slots(self, template, assignment):
        """Word indices whose WAIT immediate is each parameter (by perturbation)."""
        tpl = self.mt.parse_template(template)
        base = self.mt.assemble(tpl.instantiate(assignment))
        slots = {}
        for p in tpl.param_names:
            alt = dict(assignment)
            alt[p] = assignment[p] + 1 if assignment[p] < 255 else assignment[p] - 1
            words = self.mt.assemble(tpl.instantiate(alt))
            slots[p] = [i for i, (a, b) in enumerate(zip(base, words)) if a != b]
            for i in slots[p]:
                assert base[i] >> 12 == 3 and base[i] & 0xFF == assignment[p], (p, i)
        return slots

    def measurements(self, words, cert, onewire):
        """Every gap the certificate checker measures on the reference model, as
        [constraint index, step m, step n]: the gap is X_n - X_m (L1).  Steps do
        not depend on the WAIT values, so the pairs also hold for other parameters."""
        mt = self.mt
        env = None
        if onewire:
            slave = self.dec.OneWireSlave(CLOCK, rom=(0x28,))
            env = lambda cycle, out, oe: slave.line(cycle, bool(oe & 1) and not (out & 1))
        events, log = mt.observe_events(words, mt.parse_template(cert["template"]), env)
        step = {cycle: m for m, (cycle, _) in enumerate(log)}
        constraints = mt.load_constraints(cert["spec"], cert["clock_hz"])
        allowed = {}
        for c in cert["checks"]:
            allowed.setdefault(c["constraint"], []).append(c["gap_range"])
        rows = []
        for i, c in enumerate(constraints):
            for k, (t, _, tags, _c) in enumerate(events):
                if c.source not in tags:
                    continue
                for t2, _, tags2, _c2 in events[k + 1:]:
                    if any(x in tags2 for x in c.targets):
                        assert any(lo <= t2 - t <= hi for lo, hi in allowed[c.cid]), (c.cid, t2 - t)
                        rows.append([i, step[t], step[t2]])
                        break
        rows.sort(key=lambda r: (r[1], r[2], r[0]))
        return {"constraints": [{"id": c.cid, "low": c.low, "high": c.high, "target": c.target} for c in constraints],
                "gaps": rows}

    def program(self, pid, label, short, words, source, extra):
        slave = None
        if extra.get("onewire"):
            slave = self.dec.OneWireSlave(CLOCK, rom=(0x28,))
        budget = extra.get("budget", 400_000)
        r = self.run(words, budget, slave=slave)
        fingerprint = sha(json.dumps(r["fields"], separators=(",", ":")))
        hw = None
        if "hw_budget" in extra:
            hw_slave = self.dec.OneWireSlave(CLOCK, rom=(0x28,)) if extra.get("onewire") else None
            hw = self.hw_cycles(words, extra["hw_budget"], hw_slave)
        prog = {
            "id": pid, "label": label, "short": short, "kind": extra["kind"],
            "source": source, "sourcePath": extra["path"],
            "words": words, "wordsSha256": sha("".join(f"{w:04X}\n" for w in words)),
            "inputs": rle(r["inputs"]),
            "cycles": len(r["fields"]), "haltedAt": r["halted_at"],
            "reference": {"fingerprint": fingerprint, "events": r["events"],
                          "final": r["fields"][-1]},
            "hwComparedCycles": hw,
            "pins": sorted({p for _, oe, _ in r["events"] for p in range(8) if (oe >> p) & 1}),
        }
        if slave is not None:
            prog["slaveLow"] = rle(r["slave_low"])
            prog["slave"] = {"received": list(slave.received), "violations": list(slave.violations),
                             "presencePulses": slave.presence_pulses, "rom": [0x28]}
            prog["finalShift"] = r["snap"].shift_reg
        return prog, r

    def postfreeze(self, pid, label, short, hw_budget, onewire):
        base = f"protocols/postfreeze/{pid}"
        cert = json.loads(self.text(base + ".certificate.json"))
        words = [int(w, 16) for w in self.text(base + ".hex").split()]
        assert [f"{w:04X}" for w in words] == cert["words_hex"], pid
        assert self.mt.check_certificate(cert)["verified"], pid
        template = self.text(base + ".tmorph")
        prog, r = self.program(pid, label, short, words, self.text(base + ".morph"),
                               dict(kind="postfreeze", path=base + ".morph", onewire=onewire,
                                    budget=hw_budget + 1, hw_budget=hw_budget))
        prog.update({
            "template": template, "templatePath": base + ".tmorph",
            "certificate": {
                "path": base + ".certificate.json",
                "status": cert["status"], "solver": cert["solver_status"],
                "assignment": cert["assignment"], "domains": cert["domains"],
                "parameters": cert["parameters"], "paths": cert["paths"],
                "programSha256": cert["program_sha256"], "templateSha256": cert["template_sha256"],
                "maxError": cert["max_abs_target_error_cycles"],
                "totalError": cert["total_target_error_cycles"],
                "source": cert["spec"].get("source", ""),
                "constraints": cert["spec"]["constraints"],
                "checks": [{k: c[k] for k in ("constraint", "gap", "gap_range", "window", "target",
                                                "occurrences", "passed")} for c in cert["checks"]],
            },
            "slots": self.param_slots(template, cert["assignment"]),
            "measure": self.measurements(words, cert, onewire),
            "decoded": self.decoded(pid, r),
        })
        return prog

    def decoded(self, pid, r):
        d = self.dec
        levels, _ = d.run_reference_model(
            [int(w, 16) for w in self.text(f"protocols/postfreeze/{pid}.hex").split()],
            200_000 if pid.startswith("onewire") else 60_000,
            slave=d.OneWireSlave(CLOCK, rom=(0x28,)) if pid.startswith("onewire") else None)
        if pid.startswith("ws2812"):
            vals, viol = d.decode_ws2812(levels, CLOCK)
            return {"bytes": vals, "violations": viol, "meaning": "GRB colour bytes for two LEDs"}
        if pid.startswith("dmx"):
            vals, viol = d.decode_dmx512(levels, CLOCK)
            return {"bytes": vals, "violations": viol, "meaning": "start code followed by five slots"}
        if pid.startswith("manchester"):
            tol = 0.0 if "exact" in pid else 0.05
            vals, viol = d.decode_manchester(levels, CLOCK, 1e6, tolerance=tol)
            return {"bytes": vals, "violations": viol, "meaning": f"IEEE 802.3 convention, tolerance {tol:g}"}
        return {"bytes": [0x33], "violations": [], "meaning": "command byte received by the slave model"}

    def shipped(self, pid, label, short, base):
        words = [int(w, 16) for w in self.text(base + ".hex").split()]
        prog, _ = self.program(pid, label, short, words, self.text(base + ".morph"),
                               dict(kind="shipped", path=base + ".morph"))
        return prog

    def random_programs(self, count=160, length=24, cycles=600):
        """Random valid-or-invalid images with random inputs, for the
        TypeScript engine test: fingerprint of every architectural field."""
        import random
        rng = random.Random(20261211)
        rows = []
        for _ in range(count):
            words = []
            for _ in range(length):
                op = rng.choice([1, 1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 13])
                pin = rng.randrange(8 if rng.random() < 0.95 else 16)
                if op == 1:
                    w = (op << 12) | (pin << 8) | rng.randrange(2)
                elif op in (2, 7, 11, 12):
                    w = (op << 12) | (pin << 8)
                elif op == 3:
                    w = (op << 12) | rng.choice([0, 1, 2, 3, 5, 17])
                elif op == 4:
                    w = (op << 12) | (pin << 8) | (rng.randrange(0, 12) << 1) | rng.randrange(2)
                elif op in (6,):
                    w = (op << 12) | rng.randrange(length)
                elif op == 8:
                    w = (op << 12) | (rng.randrange(2) << 7) | rng.randrange(length)
                elif op == 9:
                    w = (op << 12) | (rng.randrange(0, 5) << 6) | rng.randrange(length)
                elif op == 10:
                    w = (op << 12) | rng.randrange(256)
                else:
                    w = op << 12
                if rng.random() < 0.03:
                    w ^= 1 << rng.randrange(12)
                words.append(w & 0xFFFF)
            inputs = [rng.randrange(256) if rng.random() < 0.08 else None for _ in range(cycles)]
            level, seq = 0, []
            for v in inputs:
                level = level if v is None else v
                seq.append(level)
            m = self.Model()
            m.load_program(words)
            m.step(rst_n=False, pin_in=0)
            fields = []
            for v in seq:
                s = m.step(pin_in=v)
                fields.append([self.CODES[s.state], s.pc, s.instruction, s.pin_out, s.pin_oe,
                               s.sample_reg, s.shift_reg, s.wait_count, int(s.timed_out), int(s.fault)])
            rows.append({"words": words, "inputs": rle(seq),
                         "fingerprint": sha(json.dumps(fields, separators=(",", ":")))})
        return rows

    # --------------------------------------------------------------- replay
    def replay(self):
        import morph_x_replay as rp
        frame = json.loads(self.text("examples/morph_x_replay_capture.json"))
        ir = rp.capture_to_ir(frame, 0)
        result = rp.compile_and_verify(ir)
        words = [int(w, 16) for w in result["hex"].split()]
        prog, _ = self.program("replay", "Replay · uio[0]", "Replay", words, result["assembly"],
                               dict(kind="replay", path="examples/morph_x_replay_capture.json"))
        return {"capture": frame, "ir": ir, "assembly": result["assembly"], "words": words,
                "verification": result["report"]["verification"],
                "limits": result["report"]["limits"], "program": prog}

    # ------------------------------------------------------------ benchmark
    def bench(self):
        rows = list(csv.DictReader(io.StringIO(self.text("benchmark_results.csv"))))
        num = lambda v: (None if v in ("", None) else (float(v) if re.search(r"[.eE]", v) else int(v)))
        frontier = [{"subject": r["subject"], "clock": num(r["clock_mhz"]), "result": r["result"],
                     "words": num(r["program_words"]), "error": num(r["max_target_error_cycles"]),
                     "errorNs": num(r["max_target_error_ns"]), "rechecked": r["certificate_rechecked"] == "True",
                     "core": r["core"]}
                    for r in rows if r["benchmark"] == "feasibility_frontier"]
        audit = [{"subject": r["subject"], "result": r["result"], "words": num(r["program_words"]),
                  "paths": num(r["paths"]), "outcomes": r["outcomes"],
                  "gaps": r["pin_event_gaps_cycles"], "minGap": num(r["min_gap_cycles"])}
                 for r in rows if r["benchmark"] == "firmware_audit"]
        other = [{k: v for k, v in r.items() if v != ""} for r in rows
                 if r["benchmark"] not in ("feasibility_frontier", "firmware_audit")]
        return {"source": "benchmark_results.csv", "sha256": sha((self.repo / "benchmark_results.csv").read_bytes()),
                "frontier": frontier, "audit": audit, "other": other}

    # --------------------------------------------------------------- formal
    def formal(self):
        props = self.text("formal/temporal/temporal_props.svh")
        asserts = [{"name": n, "expr": " ".join(e.split())}
                   for n, e in re.findall(r"\b([TL][0-9]?_?[A-Za-z0-9_]*):\s*assert\s*\((.*?)\);", props, re.S)]
        covers = [{"name": n, "expr": " ".join(e.split())}
                  for n, e in re.findall(r"\b(C_[A-Za-z0-9_]+):\s*cover\s*\((.*?)\);", props, re.S)]
        controls_src = self.text("formal/temporal/negative_controls.py")
        controls = re.findall(r'^\s*\("([a-z0-9_]+)",', controls_src, re.M)
        sby = self.text("formal/temporal/temporal.sby")
        return {"assertions": asserts, "covers": covers, "controls": controls,
                "theorems": len([a for a in asserts if a["name"][0] == "T"]),
                "lemmas": len([a for a in asserts if a["name"][0] == "L"]),
                "sby": sby, "propsPath": "formal/temporal/temporal_props.svh"}

    # ------------------------------------------------------------- physical
    def physical(self):
        p = json.loads(self.text("docs/assets/data/physical.json"))
        funcs = ["program_memory", "capture_buffer", "sequencer", "timing_engine", "datapath",
                 "input_synchronizer", "capture_control", "gpio_output"]
        blocks = {}
        for x, y, w, h, kind in p["cells"]:
            if kind in funcs:
                b = blocks.setdefault(kind, {"n": 0, "sx": 0.0, "sy": 0.0, "pts": []})
                b["n"] += 1
                b["sx"] += x + w / 2
                b["sy"] += y + h / 2
                b["pts"].append([round(x + w / 2, 1), round(y + h / 2, 1)])
        block_out = {k: {"count": v["n"], "centroid": [round(v["sx"] / v["n"], 1), round(v["sy"] / v["n"], 1)],
                         "points": v["pts"]} for k, v in blocks.items()}
        cells = [[round(x, 2), round(y, 2), round(w, 2), k] for x, y, w, h, k in p["cells"]]
        kinds = sorted({c[3] for c in cells})
        return {"source": p["source"], "die": p["die_um"], "cellCounts": p["cell_counts"],
                "flipflops": p["flipflops_by_function"], "wire": p["wirelength_um_by_layer"],
                "clockTree": p["clock_tree"], "pins": p["pins"], "blocks": block_out,
                "kinds": kinds, "cells": [[c[0], c[1], c[2], kinds.index(c[3])] for c in cells],
                "clockEdges": [[round(a, 1), round(b, 1), round(c, 1), round(d, 1)] for a, b, c, d, *_ in p["clock_edges"]]}

    # ----------------------------------------------------------------- meta
    def meta(self):
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=self.repo, text=True).strip()
        hashes = {k: sha((self.repo / k).read_bytes()) for k in PROTECTED}
        assert hashes == PROTECTED, hashes
        phys = json.loads(self.text("docs/assets/data/physical.json"))
        return {"commit": commit, "branch": "competition/morph-x-final", "protected": hashes,
                "clockHz": CLOCK, "flipflops": phys["flipflops_by_function"]}


def build(repo):
    ex = Exporter(repo)
    meta = ex.meta()
    progs = [ex.postfreeze(*row) for row in POSTFREEZE] + [ex.shipped(*row) for row in SHIPPED]
    replay = ex.replay()
    return {
        "meta.json": meta,
        "programs.json": {"programs": progs},
        "replay.json": replay,
        "bench.json": ex.bench(),
        "formal.json": ex.formal(),
        "physical.json": ex.physical(),
        "random-programs.json": {"programs": ex.random_programs()},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True, type=Path)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=a.repo, text=True).strip()
    if not head.startswith(PIN):
        sys.exit(f"checkout is at {head}, expected {PIN}")
    files = build(a.repo.resolve())
    OUT.mkdir(parents=True, exist_ok=True)
    drift = []
    for name, data in files.items():
        text = json.dumps(data, separators=(",", ":"), sort_keys=True) + "\n"
        path = OUT / name
        if a.check:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                drift.append(name)
        else:
            path.write_text(text, encoding="utf-8")
            print(f"{name:24s} {len(text) / 1024:8.1f} KiB")
    if drift:
        sys.exit("data drift: " + ", ".join(drift))
    if a.check:
        print("website data matches", head)


if __name__ == "__main__":
    main()
