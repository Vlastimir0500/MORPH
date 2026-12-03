"""Capture identifiers, checksums and excerpts of the source used by the reference."""
import hashlib
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHA = "f61366b14cb5677476c5b029c5d621502015c400"
FILES = {
    "isa":"docs/isa_v2.md", "engine":"rtl/morph_engine_v2.sv",
    "top":"tinytapeout-template-v2/src/project.v", "capture":"tinytapeout-template-v2/src/morph_x_trace_capture.sv",
    "trace":"docs/MORPH_X_CAPTURE_V01.md", "ir":"docs/MORPH_X_TEMPORAL_IR_V1.md",
    "multi":"docs/MORPH_X_MULTIPIN_V05.md", "selftest":"docs/MORPH_X_M5_PROTOCOL_LAB_V06.md",
    "limits":"docs/MORPH_X_M6_LIMITATIONS.md", "plan":"docs/MORPH_X_MASTER_SPEC.md",
    "assembler":"compiler/morph_assembler_v2.py", "compiler":"compiler/morph_x_multireplay.py",
    "contracts":"docs/temporal_contract_v2.md", "contract":"protocols/v2_edge_timed_release.contract.json",
    "rx":"protocols/v2_uart_rx_a6.morph", "spi":"protocols/v2_spi_mode0_a5.morph",
    "i2c":"protocols/v2_i2c_address_probe.morph", "model":"sim/morph_isa_model_v2.py",
    "differential":"sim/test_morph_rtl_diff_v2.py", "replaytest":"sim/test_morph_x_multireplay_rtl.py",
    "cocotb":"tinytapeout-template-v2/test/test.py", "checks":"scripts/check_physical_signoff.py",
    "gating":"formal/qualification/morph_formal_gating.sv", "fault":"formal/qualification/morph_formal_fault.sv",
    "gatingsby":"formal/qualification/gating.sby", "faultsby":"formal/qualification/fault.sby",
    "historical":"formal/invalid_opcode_persistence_20261028/run_morph_invalid_opcode_persistence/FAIL",
    "counterexample":"formal/invalid_opcode_persistence_20261028/run_morph_invalid_opcode_persistence/engine_0/trace.yw",
    "guarded":"formal/invalid_opcode_persistence_resetguard_20261028/run_morph_invalid_opcode_persistence/PASS",
    "config":"tinytapeout-template-v2/src/config.json", "info":"tinytapeout-template-v2/info.yaml",
    "sdc":"tinytapeout-template-v2/src/morph_signoff.sdc", "flow":".github/workflows/morph-engineering.yml",
    "formal":".github/workflows/morph-formal-qualification.yml", "checklist":"docs/MORPH_X_M6_RELEASE_CHECKLIST.md",
    "release":"scripts/morph_x_m6_release.py", "qualification":"scripts/run_full_qualification.py",
    "deps":"tinytapeout-template-v2/test/requirements.txt", "benchmark":"examples/morph_x_pulse_link_challenge.json",
    "oracle":"compiler/morph_x_protocol_zero.py", "tx":"protocols/v2_uart_tx_a5.morph"
}
def capture():
    records = {}
    for name, path in FILES.items():
        raw = subprocess.check_output(["git","cat-file","blob",f"{SHA}:{path}"],cwd=HERE)
        records[name] = {"path":path, "sha256":hashlib.sha256(raw).hexdigest()}
        if name == "isa":
            records[name]["rows"] = [[c.strip().replace(chr(96), "") for c in line.strip("|").split("|")] for line in raw.decode().splitlines() if line.startswith("| "+chr(96)+"0x")]
        if name in ("config","deps","info"):
            data = raw.decode()
            if name == "config":
                records[name]["clockNs"] = json.loads(data)["CLOCK_PERIOD"]
            if name == "deps":
                records[name]["requirements"] = data.splitlines()
            if name == "info":
                records[name]["tiles"] = next(l.split("#")[0].split(":",1)[1].strip().strip('"') for l in data.splitlines() if l.strip().startswith("tiles:"))
    return records
if __name__ == "__main__":
    (HERE/"archive/sources.json").write_text(json.dumps(capture(), indent=2)+"\n", encoding="utf8")
