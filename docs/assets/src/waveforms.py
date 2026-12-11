"""Protocol waveforms and the protocol-switching animation, from reference-model runs.

Every trace here is produced by running a shipped program image (protocols/*.hex)
on sim/morph_isa_model_v2.py, the cycle-accurate model that the RTL and the
signed-off netlist were shown to match cycle for cycle.  For 1-Wire the line is
open-drain and the reactive slave model from sim/morph_protocol_decoders.py
answers on the same wire.  Timing labels are measured from the trace.

    python3 docs/assets/src/waveforms.py
"""

import sys

from PIL import Image, ImageDraw

from brand import (AMBER, ASSETS, CYAN, CYAN_DEEP, GRAPHITE, OBSIDIAN, PANEL, ROOT, RULE, SILVER, STEEL,
                   VIOLET, WHITE, Svg, font, hex_rgb)

sys.path[:0] = [str(ROOT / "sim"), str(ROOT / "compiler")]

from morph_isa_model_v2 import MorphISAModelV2  # noqa: E402
from morph_protocol_decoders import OneWireSlave  # noqa: E402

CLOCK = 50_000_000


def words_of(rel):
    return [int(w, 16) for w in (ROOT / rel).read_text().split()]


def run_pins(words, limit=400_000, tail=40):
    """Per-cycle (oe, out) bytes after each clock edge, until HALT + tail."""
    m = MorphISAModelV2()
    m.load_program(words)
    m.step(rst_n=False)
    trace, halted = [], None
    for c in range(limit):
        snap = m.step(pin_in=0xFF)
        trace.append((snap.pin_oe, snap.pin_out))
        if snap.state == "HALT":
            halted = c if halted is None else halted
            if c - halted >= tail:
                break
    return trace


def run_onewire(words, limit=200_000):
    """Open-drain line with the reactive slave; returns (line levels, slave-low mask)."""
    m = MorphISAModelV2()
    m.load_program(words)
    m.step(rst_n=False)
    slave = OneWireSlave(CLOCK, rom=(0x28,))
    line, by_slave, halted = [], [], None
    for c in range(1, limit):
        master_low = bool(m.pin_oe & 1) and not (m.pin_out & 1)
        lvl = slave.line(c, master_low)
        line.append(lvl)
        by_slave.append(lvl == 0 and not master_low)
        snap = m.step(pin_in=lvl)
        if snap.state == "HALT":
            halted = c if halted is None else halted
            if c - halted > 2000:
                break
    return line, by_slave, slave


def level(trace, pin):
    out = []
    for oe, v in trace:
        out.append(((v >> pin) & 1) if (oe >> pin) & 1 else None)
    return out


def runs(seq):
    """[(start, end, value)] with end exclusive."""
    res, start = [], 0
    for i in range(1, len(seq) + 1):
        if i == len(seq) or seq[i] != seq[start]:
            res.append((start, i, seq[start]))
            start = i
    return res


def edges(seq):
    return [i for i in range(1, len(seq)) if seq[i] != seq[i - 1]]


# ---------------------------------------------------------------------- SVG
def draw_signal(s, x, y, w, seq, a, b, label, col=CYAN, h=26, mark=None):
    """Draw seq[a:b] into width w.  None = released (drawn dashed at mid level)."""
    assert 0 <= a < b <= len(seq), (label, a, b, len(seq))
    span = b - a
    s.text(x - 14, y + h / 2 + 5, label, 12, STEEL, anchor="end", mono=True)
    d, rel = [], []
    prev = None
    for st, en, v in runs(seq[a:b]):
        x1, x2 = x + st / span * w, x + en / span * w
        if v is None:
            rel.append(f"M{x1:.1f},{y + h / 2:.1f} H{x2:.1f}")
            prev = None
            continue
        yy = y if v else y + h
        if prev is None:
            d.append(f"M{x1:.1f},{yy:.1f}")
        else:
            d.append(f"V{yy:.1f}")
        d.append(f"H{x2:.1f}")
        prev = v
    if d:
        s.path(" ".join(d), stroke=col, sw=2)
    if rel:
        s.path(" ".join(rel), stroke=STEEL, sw=1.5, extra='stroke-dasharray="4 4"')
    if mark:
        for st, en in mark:
            x1, x2 = x + (st - a) / span * w, x + (en - a) / span * w
            s.path(f"M{x1:.1f},{y + h:.1f} H{x2:.1f}", stroke=VIOLET, sw=4)


def dim(s, x1, x2, y, text, col=AMBER):
    s.line(x1, y, x2, y, stroke=col, sw=1, extra='marker-start="url(#arrow)" marker-end="url(#arrow)"')
    s.text((x1 + x2) / 2, y - 6, text, 11.5, col, anchor="middle")


def half_bit_dim(em):
    """The shortest spacing between data edges is one half-bit (equal adjacent
    half-bits merge into one level, so longer spacings are two half-bits)."""
    data = list(zip(em[1:], em[2:]))
    hb = min(b - a for a, b in data)
    a, b = next((a, b) for a, b in reversed(data) if b - a == hb)
    return a, b, f"half-bit {hb} cycles = {hb * 20} ns"


def protocol_waveforms():
    panels = []
    # UART TX 0xA5
    uart = level(run_pins(words_of("protocols/v2_uart_tx_a5.hex")), 0)
    e = edges(uart)
    panels.append(("UART TX 0xA5 · pin 0", "v2_uart_tx_a5.hex · 31 words", [("TX", uart)], e[0] - 200, e[-1] + 600,
                   [(e[1], e[2], f"bit {e[2] - e[1]} cycles = {(e[2] - e[1]) * 20 / 1000:.2f} µs "
                                 f"→ {CLOCK / (e[2] - e[1]):,.0f} baud")]))
    # SPI mode 0
    spi = run_pins(words_of("protocols/v2_spi_mode0_a5.hex"))
    cs, mosi, sck = level(spi, 0), level(spi, 1), level(spi, 2)
    es = edges(sck)
    first = min(edges(cs) + es)
    panels.append(("SPI mode 0, 0xA5 · pins 0–2", "v2_spi_mode0_a5.hex · 44 words",
                   [("CS", cs), ("MOSI", mosi), ("SCK", sck)], max(first - 30, 0), len(spi) - 20,
                   [(es[0], es[2], f"SCK period {es[2] - es[0]} cycles = {(es[2] - es[0]) * 20} ns")]))
    # WS2812B
    ws = level(run_pins(words_of("protocols/postfreeze/ws2812b_2led.hex")), 0)
    rises = [i for i in edges(ws) if ws[i] == 1]
    falls = [i for i in edges(ws) if ws[i] == 0 and i > rises[0]]
    a = rises[0] - 40
    b = rises[0] + 8 * (rises[1] - rises[0]) + 40
    hi_times = [f - r for r, f in zip(rises, falls)][:8]
    panels.append(("WS2812B, first byte 0x12 · pin 0", "postfreeze/ws2812b_2led.hex · 52 words",
                   [("DIN", ws)], a, b,
                   [(rises[0], falls[0], f"T0H {hi_times[0]} cyc = {hi_times[0] * 20} ns"),
                    (rises[3], falls[3], f"T1H {hi_times[3]} cyc = {hi_times[3] * 20} ns")]))
    # DMX512
    dmx = level(run_pins(words_of("protocols/postfreeze/dmx512_5ch.hex")), 0)
    ed = edges(dmx)
    brk = next(i for i in ed if dmx[i] == 0)
    mab_start = next(i for i in ed if i > brk)
    mab_end = next(i for i in ed if i > mab_start)
    panels.append(("DMX512 break, MAB, start code, slots 1–2 · pin 0 (logic level)", "postfreeze/dmx512_5ch.hex · 64 words",
                   [("TX", dmx)], brk - 600, mab_end + 3 * 2200 + 300,
                   [(brk, mab_start, f"break {(mab_start - brk) * 20 / 1000:.1f} µs"),
                    (mab_start, mab_end, f"MAB {(mab_end - mab_start) * 20 / 1000:.0f} µs")]))
    # 1-Wire
    ow_line, ow_slave, slave = run_onewire(words_of("protocols/postfreeze/onewire_read_rom.hex"))
    e1 = edges(ow_line)
    first_low = e1[0]
    slave_runs = [(st, en) for st, en, v in runs(ow_slave) if v]
    panels.append(("1-Wire RESET, presence, READ ROM (0x33), ROM byte · open-drain line with slave model",
                   "postfreeze/onewire_read_rom.hex · 55 words", [("DQ", ow_line)], first_low - 2000,
                   e1[-1] + 2000, [(first_low, e1[1], f"reset {(e1[1] - first_low) * 20 / 1000:.0f} µs")],
                   slave_runs))
    # Manchester
    man = level(run_pins(words_of("protocols/postfreeze/manchester_exact_1mbps.hex")), 0)
    em = edges(man)
    panels.append(("Manchester 1 Mb/s, 0xA5 (exact variant) · pin 0", "postfreeze/manchester_exact_1mbps.hex · 38 words",
                   [("OUT", man)], em[0] - 100, em[-1] + 100,
                   [half_bit_dim(em)]))

    row_h = {1: 92, 3: 168}
    H = 100 + sum(row_h.get(len(p[2]), 92) + 34 for p in panels) + 40
    s = Svg(1200, H, "MORPH protocol waveforms from reference-model runs",
            "UART, SPI, WS2812B, DMX512, 1-Wire and Manchester waveforms produced by running the shipped program "
            "images on the cycle-accurate reference model, with measured timing annotations.")
    s.frame("Protocol waveforms", "Six protocols, one frozen engine: traces from running the shipped images")
    y = 96
    x0, w = 120, 1040
    for title, src, sigs, a, b, dims, *extra in panels:
        hh = row_h.get(len(sigs), 92)
        s.rect(28, y, 1144, hh + 22, fill=GRAPHITE, stroke=RULE, rx=8)
        s.text(44, y + 22, title, 13.5, WHITE, 600)
        s.text(1158, y + 22, src, 11.5, STEEL, anchor="end", mono=True)
        a, b = max(a, 0), min(b, min(len(sq) for _, sq in sigs))
        span = b - a
        for k, (nm, seq) in enumerate(sigs):
            draw_signal(s, x0, y + 44 + k * 44, w, seq, a, b, nm,
                        mark=extra[0] if extra else None)
        for st, en, text in dims:
            x1, x2 = x0 + (st - a) / span * w, x0 + (en - a) / span * w
            dim(s, x1, x2, y + 40 + len(sigs) * 44 + 4, text)
        s.text(1158, y + hh + 14, f"window {span:,} cycles = {span * 20 / 1000:,.1f} µs", 11, STEEL, anchor="end")
        y += hh + 34
    s.text(28, H - 22, "Dashed: pin released (output disabled). Violet: line held low by the 1-Wire slave model "
           "(presence pulse and 0 bits of ROM byte 0x28). 1 cycle = 20 ns at 50 MHz.", 12, STEEL)
    print("1-wire slave received", [hex(v) for v in slave.received], "violations", slave.violations)
    return s.save("protocol-waveforms.svg")


# ---------------------------------------------------------------------- GIF
def protocol_switching_gif():
    progs = [
        ("UART TX", "protocols/v2_uart_tx_a5.hex", [0]),
        ("SPI mode 0", "protocols/v2_spi_mode0_a5.hex", [0, 1, 2]),
        ("WS2812B", "protocols/postfreeze/ws2812b_2led.hex", [0]),
        ("DMX512", "protocols/postfreeze/dmx512_5ch.hex", [0]),
        ("Manchester 1 Mb/s", "protocols/postfreeze/manchester_exact_1mbps.hex", [0]),
    ]
    W, H = 960, 420
    bg = hex_rgb(OBSIDIAN)
    frames, durations = [], []
    f_title = font("sans_bold", 22)
    f_small = font("sans", 15)
    f_mono = font("mono", 15)
    for name, rel, pins in progs:
        words = words_of(rel)
        tr = run_pins(words)
        sigs = [level(tr, p) for p in pins]
        allE = sorted({e for sg in sigs for e in edges(sg)})
        a, b = max(allE[0] - 40, 0), allE[-1] + 60
        if name == "WS2812B":     # skip the 290 us reset low; show the first two bytes
            first_rise = next(i for i in allE if sigs[0][i] == 1)
            a, b = first_rise - 40, first_rise + 16 * 62 + 80
        if name == "DMX512":      # break, MAB, start code and two slots
            brk = next(i for i in allE if sigs[0][i] == 0)
            a, b = max(brk - 300, 0), brk + 5182 + 800 + 3 * 2200
        b = min(b, len(sigs[0]))
        for step in range(1, 7):
            img = Image.new("RGB", (W, H), bg)
            d = ImageDraw.Draw(img)
            d.rounded_rectangle([1, 1, W - 2, H - 2], radius=12, outline=hex_rgb(RULE), fill=bg)
            d.text((28, 22), "SAME SIGNED-OFF NETLIST · NEW PROGRAM IMAGE", font=font("sans_bold", 13),
                   fill=hex_rgb(CYAN))
            d.text((28, 44), name, font=f_title, fill=hex_rgb(WHITE))
            d.text((28, 76), f"{rel.split('/')[-1]} · {len(words)} of 64 words · reference model run",
                   font=f_small, fill=hex_rgb(STEEL))
            # program memory map 8 x 8
            for k in range(64):
                cx, cy = 28 + (k % 16) * 15, 110 + (k // 16) * 15
                fill = hex_rgb(CYAN_DEEP) if k < len(words) else hex_rgb(GRAPHITE)
                d.rectangle([cx, cy, cx + 12, cy + 12], fill=fill)
            d.text((280, 112), "program memory, 64 × 16 bit", font=f_small, fill=hex_rgb(STEEL))
            d.text((280, 134), " ".join(f"{w:04X}" for w in words[:6]) + " …", font=f_mono, fill=hex_rgb(SILVER))
            # waveform panel
            px, py, pw = 120, 200, 800
            reveal = a + (b - a) * step // 6
            for k, sg in enumerate(sigs):
                yy = py + k * 64
                d.text((28, yy + 6), f"uio[{pins[k]}]", font=f_mono, fill=hex_rgb(STEEL))
                pts, prev = [], None
                for st, en, v in runs(sg[a:reveal]):
                    x1 = px + st / (b - a) * pw
                    x2 = px + en / (b - a) * pw
                    if v is None:
                        d.line([(x1, yy + 14), (x2, yy + 14)], fill=hex_rgb(STEEL), width=1)
                        if pts:
                            d.line(pts, fill=hex_rgb(CYAN), width=2)
                        pts, prev = [], None
                        continue
                    y_ = yy if v else yy + 28
                    if prev is not None:
                        pts.append((x1, y_))
                    else:
                        pts.append((x1, y_))
                    pts.append((x2, y_))
                    prev = v
                if len(pts) > 1:
                    d.line(pts, fill=hex_rgb(CYAN), width=2)
            span_us = (b - a) * 20 / 1000
            d.text((px, H - 40), f"window {span_us:,.1f} µs at 50 MHz", font=f_small, fill=hex_rgb(STEEL))
            d.text((W - 28, H - 40), "no hardware change between protocols", font=f_small,
                   fill=hex_rgb(AMBER), anchor="ra")
            frames.append(img)
            durations.append(130 if step < 6 else 1800)
    pal = frames[0].quantize(colors=48, method=Image.Quantize.MEDIANCUT)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    out = ASSETS / "protocol-switching.gif"
    q[0].save(out, save_all=True, append_images=q[1:], duration=durations, loop=0, optimize=True, disposal=1)
    return out


def main():
    for fn in (protocol_waveforms, protocol_switching_gif):
        p = fn()
        print(f"{p.name:30s} {p.stat().st_size / 1024:6.1f} KiB")


if __name__ == "__main__":
    main()
