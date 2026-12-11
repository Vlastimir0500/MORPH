"""Post-freeze protocols: synthesized firmware decoded by independent decoders.

Pipeline under test, entirely in software on the frozen ISA:
  protocol spec (ns windows) -> parametric template -> temporal synthesizer
  -> certificate (re-checked) -> cycle-accurate model run -> spec decoder.
The same firmware images are run on the RTL and on the signed-off gate-level
netlist by tinytapeout-template-v2/test/test_postfreeze.py.
"""

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "sim"))

from morph_assembler_v2 import assemble  # noqa: E402
from morph_postfreeze import DEMO, build, dmx512, manchester, onewire, rev8, ws2812  # noqa: E402
from morph_protocol_decoders import (  # noqa: E402
    OneWireSlave,
    decode_dmx512,
    decode_manchester,
    decode_ws2812,
    run_reference_model,
)
from morph_temporal import check_certificate, synthesize  # noqa: E402

CLOCK = 50_000_000
PF = ROOT / "protocols" / "postfreeze"


@pytest.mark.parametrize("name", sorted(DEMO))
def test_certificate_is_feasible_and_independently_rechecked(name):
    cert = build(name, CLOCK)
    assert cert["status"] == "FEASIBLE", cert.get("reason")
    assert check_certificate(cert)["verified"]


@pytest.mark.parametrize("name", sorted(DEMO))
def test_committed_images_are_reproducible(name):
    cert = build(name, CLOCK)
    committed = (PF / f"{name}.hex").read_text().split()
    assert committed == cert["words_hex"]
    saved = json.loads((PF / f"{name}.certificate.json").read_text())
    assert saved["program_sha256"] == cert["program_sha256"]


def _words(name):
    return [int(w, 16) for w in (PF / f"{name}.hex").read_text().split()]


def test_ws2812_two_leds_decode_from_datasheet_rules():
    levels, _ = run_reference_model(_words("ws2812b_2led"), 60_000)
    data, violations = decode_ws2812(levels, CLOCK)
    assert violations == []
    assert data == [0x12, 0x34, 0x56, 0xA5, 0x0F, 0xF0]


def test_dmx512_universe_decodes_with_e111_receiver():
    levels, _ = run_reference_model(_words("dmx512_5ch"), 60_000)
    slots, violations = decode_dmx512(levels, CLOCK)
    assert violations == []
    assert slots == [0x00, 0xFF, 0x80, 0x01, 0x7E, 0xC3]


@pytest.mark.parametrize("name,data", [
    ("manchester_exact_1mbps", [0xA5]),
    ("manchester_compact_1mbps", [0xA5, 0x3C, 0x0F, 0xF0]),
])
def test_manchester_decodes_with_clock_recovery(name, data):
    levels, _ = run_reference_model(_words(name), 20_000)
    decoded, violations = decode_manchester(levels, CLOCK, 1e6, tolerance=0.05)
    assert violations == []
    assert decoded == data


def test_manchester_exact_has_zero_edge_error_and_compact_does_not():
    exact, _ = run_reference_model(_words("manchester_exact_1mbps"), 20_000)
    compact, _ = run_reference_model(_words("manchester_compact_1mbps"), 20_000)
    assert decode_manchester(exact, CLOCK, 1e6, tolerance=0.0)[1] == []
    assert decode_manchester(compact, CLOCK, 1e6, tolerance=0.0)[1] != []


def test_onewire_read_rom_against_reactive_slave():
    slave = OneWireSlave(CLOCK, rom=(0x28,))
    levels, snap = run_reference_model(_words("onewire_read_rom"), 200_000, slave=slave)
    assert slave.violations == []
    assert slave.presence_pulses == 1
    assert slave.received == [0x33]
    assert slave.sent_bits == [(0x28 >> i) & 1 for i in range(8)]
    assert snap.state == "HALT" and not snap.fault
    assert snap.shift_reg == rev8(0x28)  # LSB-first arrival, host reverses
    assert not (snap.pin_oe >> 7) & 1  # no 'device absent' alarm


def test_onewire_reports_absent_device():
    slave = OneWireSlave(CLOCK, present=False)
    _, snap = run_reference_model(_words("onewire_read_rom"), 100_000, slave=slave)
    assert slave.received == []
    assert (snap.pin_oe >> 7) & 1 and (snap.pin_out >> 7) & 1


def test_payloads_change_without_rtl_change():
    """Arbitrary payloads re-synthesize and decode: the hardware is fixed."""
    for payload in ([0x00, 0x00, 0x00], [0xFF, 0x80, 0x01], [0x5A, 0xC3, 0x99]):
        template, spec = ws2812(payload, CLOCK)
        cert = synthesize(template, spec, CLOCK)
        levels, _ = run_reference_model(assemble(cert["program"]), 40_000)
        assert decode_ws2812(levels, CLOCK) == (payload, [])


@pytest.mark.parametrize("clock,expected", [
    (5e6, "INFEASIBLE"), (10e6, "INFEASIBLE"), (25e6, "FEASIBLE"), (50e6, "FEASIBLE"), (100e6, "FEASIBLE"),
])
def test_ws2812_feasibility_depends_on_clock_and_infeasible_is_certified(clock, expected):
    template, spec = ws2812([0xA5, 0x5A], clock)
    cert = synthesize(template, spec, clock)
    assert cert["status"] == expected
    assert check_certificate(cert)["verified"]


def test_ten_mbit_manchester_is_rejected_at_50mhz_with_certificate():
    template, spec = manchester([0xA5], 10e6, CLOCK, "exact")
    cert = synthesize(template, spec, CLOCK)
    assert cert["status"] == "INFEASIBLE"
    assert check_certificate(cert)["verified"]


def test_simultaneous_two_pin_transition_is_rejected():
    """USB-style differential pairs need both lines to change together.
    MORPH V2 changes at most one pin per instruction (theorem T2)."""
    tpl = "DRIVE 0, 1 ; @dp\nWAIT {w}\nDRIVE 1, 0 ; @dm\nHALT\n"
    cert = synthesize(tpl, {"name": "diff", "constraints": [{"from": "dp", "to": "dm", "min": 0, "max": 1}]})
    assert cert["status"] == "INFEASIBLE"
    assert check_certificate(cert)["verified"]
