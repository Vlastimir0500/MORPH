"""Post-signoff protocols on the Tiny Tapeout top level (RTL or gate level).

Run with ``make COCOTB_TEST_MODULES=test_synthesized_protocols`` (RTL) or add
``GATES=yes`` with the signed-off netlist as gate_level_netlist.v.  Each test
loads a firmware image produced by the temporal synthesizer after the GDS
freeze, runs it cycle by cycle, requires the line waveform to equal the
reference model's waveform exactly, and decodes it with the independent
protocol decoders in models/protocol_decoders.py.
"""

import sys
from pathlib import Path

import cocotb
from cocotb.clock import Clock
from cocotb.triggers import ClockCycles, RisingEdge, Timer

ROOT = next(p for p in Path(__file__).resolve().parents if (p / "protocols").is_dir())
sys.path.insert(0, str(ROOT / "compiler"))
sys.path.insert(0, str(ROOT / "models"))

from protocol_decoders import (  # noqa: E402
    OneWireSlave,
    decode_dmx512,
    decode_manchester,
    decode_ws2812,
    run_reference_model,
)

PF = ROOT / "protocols" / "synthesized"
CLOCK_HZ = 50_000_000  # protocol time base; the simulator clock period is arbitrary


def words_of(name):
    return [int(w, 16) for w in (PF / f"{name}.hex").read_text().split()]


async def load_and_start(dut, words):
    dut.clk.value = 0
    dut.ena.value = 1
    dut.ui_in.value = 0
    dut.uio_in.value = 0
    dut.rst_n.value = 0
    cocotb.start_soon(Clock(dut.clk, 20, unit="ns").start())
    await ClockCycles(dut.clk, 3)
    await Timer(1, unit="ns")
    dut.rst_n.value = 1
    await Timer(1, unit="ns")
    padded = list(words) + [0] * (64 - len(words))
    for address, word in enumerate(padded):
        for high, value in ((False, word & 0xFF), (True, word >> 8)):
            dut.ui_in.value = 0x80 | (0x40 if high else 0) | address
            dut.uio_in.value = value
            await ClockCycles(dut.clk, 1)
            await Timer(1, unit="ns")
    dut.ui_in.value = 0
    dut.uio_in.value = 0
    dut.rst_n.value = 0
    await ClockCycles(dut.clk, 2)
    await Timer(1, unit="ns")
    dut.rst_n.value = 1
    await Timer(1, unit="ns")


async def run_line(dut, cycles, pin=0, slave=None):
    """Mirrors run_reference_model(): level before each clock edge."""
    levels = []
    for cycle in range(1, cycles + 1):
        oe = int(dut.uio_oe.value)
        out = int(dut.uio_out.value)
        drive = (oe >> pin) & 1
        master_low = bool(drive) and not ((out >> pin) & 1)
        if slave is not None:
            line = slave.line(cycle, master_low)
            dut.uio_in.value = line << pin
            levels.append(line)
        else:
            levels.append(((out >> pin) & 1) if drive else None)
        await RisingEdge(dut.clk)
        await Timer(1, unit="ns")
    return levels


async def check_against_model(dut, name, model_cycles, slave_factory=None):
    words = words_of(name)
    model_levels, snap = run_reference_model(
        words, model_cycles, slave=slave_factory() if slave_factory else None)
    await load_and_start(dut, words)
    slave = slave_factory() if slave_factory else None
    hw_levels = await run_line(dut, len(model_levels), slave=slave)
    mismatch = next((i for i, (a, b) in enumerate(zip(model_levels, hw_levels)) if a != b), None)
    assert mismatch is None, f"{name}: hardware differs from model at cycle {mismatch + 1}"
    dut._log.info(f"{name}: {len(hw_levels)} cycles identical to the reference model")
    return hw_levels, snap, slave


@cocotb.test()
async def test_synthesized_ws2812b(dut):
    levels, _, _ = await check_against_model(dut, "ws2812b_2led", 60_000)
    assert decode_ws2812(levels, CLOCK_HZ) == ([0x12, 0x34, 0x56, 0xA5, 0x0F, 0xF0], [])


@cocotb.test()
async def test_synthesized_dmx512(dut):
    levels, _, _ = await check_against_model(dut, "dmx512_5ch", 60_000)
    assert decode_dmx512(levels, CLOCK_HZ) == ([0x00, 0xFF, 0x80, 0x01, 0x7E, 0xC3], [])


@cocotb.test()
async def test_synthesized_manchester_exact(dut):
    levels, _, _ = await check_against_model(dut, "manchester_exact_1mbps", 4_000)
    assert decode_manchester(levels, CLOCK_HZ, 1e6, tolerance=0.0) == ([0xA5], [])


@cocotb.test()
async def test_synthesized_manchester_compact(dut):
    levels, _, _ = await check_against_model(dut, "manchester_compact_1mbps", 6_000)
    assert decode_manchester(levels, CLOCK_HZ, 1e6, tolerance=0.05) == ([0xA5, 0x3C, 0x0F, 0xF0], [])


@cocotb.test()
async def test_synthesized_onewire_read_rom(dut):
    _, snap, slave = await check_against_model(
        dut, "onewire_read_rom", 200_000, lambda: OneWireSlave(CLOCK_HZ, rom=(0x28,)))
    assert slave.violations == [] and slave.received == [0x33]
    assert slave.presence_pulses == 1
    # shift register is visible on uo_out in run mode
    assert int(dut.uo_out.value) == snap.shift_reg == 0x14
    assert (int(dut.uio_oe.value) >> 7) & 1 == 0
