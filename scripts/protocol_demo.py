"""Five-minute MORPH demonstration (software side, no hardware needed).

  python3 scripts/protocol_demo.py

1. Shows the frozen hardware identity (protected RTL hash, signed-off netlist).
2. Runs a protocol MORPH shipped with (UART TX) and audits its exact timing.
3. Takes a protocol it was never designed for (WS2812B), from datasheet
   windows to a certified firmware image, and decodes the waveform.
4. Repeats for 1-Wire against a reactive slave (bidirectional protocol).
5. Asks for something impossible and prints the machine-checkable reason.
"""

import hashlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "models"))

from assembler import assemble  # noqa: E402
from protocol_library import manchester, onewire, rev8, ws2812  # noqa: E402
from protocol_decoders import OneWireSlave, decode_ws2812, run_reference_model  # noqa: E402
from temporal_synthesis import Explorer, check_certificate, quantization_profile, synthesize  # noqa: E402

CLOCK = 50e6


def banner(text):
    print("\n" + "=" * 78 + f"\n{text}\n" + "=" * 78)


def main():
    banner("1. One fixed piece of hardware")
    rtl = (ROOT / "rtl/morph_temporal_engine.sv").read_bytes()
    print("protected engine RTL sha256 :", hashlib.sha256(rtl).hexdigest())
    print("signed-off netlist          : qualification/signed-off (sha256 b88fda85...cfeb)")
    print("nothing below changes the RTL; every protocol is a 64x16-bit firmware image")

    banner("2. A protocol MORPH shipped with: UART TX 0xA5")
    words = assemble((ROOT / "protocols/uart_tx_a5.morph").read_text())
    paths = Explorer(words).explore()
    print(f"{len(words)} words, {len(paths)} control path(s); gaps between pin events:",
          quantization_profile(paths))
    print("=> bit period is exactly 436 cycles: 114,679 baud at 50 MHz (-0.45% vs 115200)")

    banner("3. A protocol it was never designed for: WS2812B, from datasheet windows")
    payload = [0xFF, 0x00, 0x80]
    template, spec = ws2812(payload, CLOCK)
    for c in spec["constraints"][:4]:
        print(f"  spec {c['id']}: {c['min_ns']}..{c['max_ns']} ns (target {c['target_ns']})")
    cert = synthesize(template, spec, CLOCK)
    print("synthesizer:", cert["status"], "WAIT values", cert["assignment"],
          f"- {len(cert['words_hex'])} words, max deviation {cert['max_abs_target_error_cycles']} cycle(s)")
    print("independent certificate re-check:", check_certificate(cert)["verified"])
    levels, _ = run_reference_model(assemble(cert["program"]), 30_000)
    data, violations = decode_ws2812(levels, CLOCK)
    print("datasheet decoder sees:", [hex(b) for b in data], "violations:", violations or "none")

    banner("4. A bidirectional protocol: 1-Wire READ ROM against a reactive slave")
    template, spec = onewire(0x33, CLOCK)
    cert = synthesize(template, spec, CLOCK)
    print("synthesizer:", cert["status"], f"{len(cert['words_hex'])} words, {cert['paths']} paths "
          "(device present / absent)")
    slave = OneWireSlave(CLOCK, rom=(0x28,))
    _, snap = run_reference_model(assemble(cert["program"]), 200_000, slave=slave)
    print(f"slave received command {[hex(b) for b in slave.received]}, presence pulses {slave.presence_pulses}, "
          f"timing violations {slave.violations or 'none'}")
    print(f"MORPH shift register = 0x{snap.shift_reg:02X} -> reversed (LSB-first) = 0x{rev8(snap.shift_reg):02X}")

    banner("5. Asking for the impossible: 10 Mb/s Manchester at 50 MHz")
    template, spec = manchester([0xA5], 10e6, CLOCK, "exact")
    cert = synthesize(template, spec, CLOCK)
    print("synthesizer:", cert["status"], "-", cert.get("reason"))
    for line in cert.get("core_explanation", []):
        print("  proof core:", line)
    print("independent brute-force re-check of the core:", check_certificate(cert)["verified"])
    print("\nSame hardware throughout. Hardware evidence: scripts/run_protocol_hardware_tests.sh rtl|gl")


if __name__ == "__main__":
    main()
