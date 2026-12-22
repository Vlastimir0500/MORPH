"""Generates the proof copy of the protected engine for the temporal theorems.

The protected file is hashed first; the only change is one `include line
before the final `endmodule`, so the properties can name internal registers
without editing or re-implementing the production RTL.
"""

import hashlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROTECTED = ROOT / "rtl" / "morph_temporal_engine.sv"
EXPECTED_SHA256 = "a867c2b5865f126659ecd20854548e9b1029313295b11a7fa6c0d55176d68a2e"


def main(out_dir):
    source = PROTECTED.read_bytes()
    digest = hashlib.sha256(source).hexdigest()
    if digest != EXPECTED_SHA256:
        raise SystemExit(f"protected RTL hash mismatch: {digest}")
    text = source.decode("utf-8")
    head, sep, tail = text.rpartition("endmodule")
    if not sep:
        raise SystemExit("no endmodule found")
    proof = head + '`include "temporal_props.svh"\n' + sep + tail
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "morph_temporal_engine_proof.sv").write_text(proof, encoding="utf-8")
    print(f"protected RTL sha256 {digest} OK -> {out / 'morph_temporal_engine_proof.sv'}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT / "build" / "formal" / "temporal_src")
