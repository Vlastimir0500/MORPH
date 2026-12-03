"""Build the browser lab fixtures exclusively from the immutable M6 Git objects.

Run from any directory in a MORPH checkout with the pinned commit fetched.
Use --check to detect drift without modifying the generated fixture.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

PIN = "f61366b14cb5677476c5b029c5d621502015c400"
SITE = Path(__file__).resolve().parents[2]
REPO = SITE.parent
OUT = SITE / "src/protocol/fixtures.json"


def blob(path):
    return subprocess.check_output(["git", "show", f"{PIN}:{path}"], cwd=REPO)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def runs(rows):
    result = []
    for cycle, row in enumerate(rows, start=1):
        if not result or result[-1][1:] != row:
            result.append([cycle, *row])
    return result


def reference(words, inputs):
    from morph_isa_model_v2 import MorphISAModelV2, STATE_CODES
    model = MorphISAModelV2()
    model.load_program(words)
    model.step(rst_n=False)
    fields = []
    for value in inputs:
        s = model.step(pin_in=value)
        fields.append([STATE_CODES[s.state], s.pc, s.instruction, s.pin_out, s.pin_oe,
                       s.sample_reg, s.shift_reg, s.wait_count, int(s.timed_out), int(s.fault)])
    return fields


def fingerprint(fields):
    return digest(json.dumps(fields, separators=(",", ":")).encode())


def build():
    from morph_assembler_v2 import assemble
    from morph_x_multireplay import capture_to_multi_ir, compile_and_verify_multi
    specs = [
        ("spi", "SPI mode 0", "v2_spi_mode0_a5", "spi_mode0_a5"),
        ("ack", "I²C address · ACK", "v2_i2c_address_probe", "i2c_address_probe_ack"),
        ("nack", "I²C address · NACK", "v2_i2c_address_probe", "i2c_nack"),
        ("uart", "UART transmit", "v2_uart_tx_a5", None),
    ]
    programs = []
    for slug, label, stem, trace in specs:
        source_path = f"protocols/{stem}.morph"
        source = blob(source_path).decode()
        words = [int(x, 16) for x in blob(f"protocols/{stem}.hex").split()]
        assert assemble(source) == words
        rows, trace_path, trace_rtl = [], "", ""
        if trace:
            trace_path = f"traceforge/rtl_run/protocol_traces/{trace}_trace.json"
            record = json.loads(blob(trace_path))
            trace_rtl = record["rtl_sha256"]
            for cycle, sample in enumerate(record["samples"], start=1):
                assert cycle == sample["cycle"]
                pins = sample.get("uio_in", sample.get("uio_in_before_update", 0))
                rows.append([pins, sample["uio_out"], sample["uio_oe"],
                             sample.get("bus_sda", 0), sample.get("bus_scl", 0)])
            assert len(rows) == record["sample_count"]
            snapshots = reference(words, [s[0] for s in rows])
            assert all(s[3:5] == row[1:3] for s, row in zip(snapshots, rows))
        else:
            snapshots = reference(words, [0] * 5000)
            end = next(i for i, row in enumerate(snapshots) if row[0] == 4) + 1
            snapshots = snapshots[:end]
        programs.append(dict(id=slug, label=label, source=source, sourcePath=source_path,
                             words=words, samples=len(snapshots), runs=runs(rows),
                             tracePath=trace_path, traceRtl=trace_rtl,
                             modelDigest=fingerprint(snapshots)))
    frame_path = "examples/morph_x_multipin_capture.json"
    frame = json.loads(blob(frame_path))
    replay = compile_and_verify_multi(capture_to_multi_ir(frame, [0, 1]))
    # Independent oracle exercises fields outside those used by the trace fixtures.
    probes = [
        ([0xA0A5, 0xB200, 0xC100, 0x2300, 0x5000, 0x8087, 0x6008, 0x7700, 0], [8]*24),
        ([0x1001, 0x4107, 0x7100, 0], [0]*5+[2]*15),
        ([0x1001, 0x4105, 0], [0]*12),
        ([0x1001, 0x9000], [0]*10),
        ([0x1001, 0x90C0, 0], [0]*24),
        ([0x1001, 0xD000], [0]*10),
        ([0x4001, 0], [0]*16),
        ([0x6001, 0x9000], [0]*12),
    ]
    return dict(pin=PIN, rtlHash=digest(blob("rtl/morph_engine_v2.sv")), programs=programs,
                framePath=frame_path, frame=frame, replay=replay,
                probes=[dict(words=w, inputs=i, digest=fingerprint(reference(w,i))) for w,i in probes])


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        archive = subprocess.check_output(["git", "archive", PIN, "compiler", "sim/morph_isa_model_v2.py"], cwd=REPO)
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            for member in tar:
                if member.isfile():
                    dest = Path(tmp) / member.name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(tar.extractfile(member).read())
        sys.path[:0] = [str(Path(tmp) / "compiler"), str(Path(tmp) / "sim")]
        data = json.dumps(build(), ensure_ascii=False, separators=(",", ":")) + "\n"
    encoded = data.encode("utf-8")
    if args.check:
        if encoded != OUT.read_bytes().replace(b"\r\n", b"\n"):
            raise SystemExit("Protocol fixtures differ from the immutable release")
    else:
        OUT.write_bytes(encoded)
    print(f"Protocol fixtures verified against {PIN}")


if __name__ == "__main__":
    main()
