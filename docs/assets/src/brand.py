"""MORPH visual identity: palette, typography and small SVG/PIL helpers.

Obsidian and graphite grounds; electric cyan for signal and timing; metallic
silver for structure; violet for control and power.  Every figure is drawn
on its own dark panel so it reads the same in GitHub light and dark mode.
"""

from pathlib import Path
from xml.sax.saxutils import escape

ASSETS = Path(__file__).resolve().parents[1]
ROOT = ASSETS.parents[1]

OBSIDIAN = "#07090d"
PANEL = "#0b0f16"
GRAPHITE = "#151b25"
GRAPHITE_2 = "#1e2633"
RULE = "#2a3342"
STEEL = "#8a94a6"
SILVER = "#c9d1db"
WHITE = "#eef3f8"
CYAN = "#22d3ee"
CYAN_SOFT = "#67e8f9"
CYAN_DEEP = "#0e7490"
VIOLET = "#a78bfa"
VIOLET_DEEP = "#6d28d9"
AMBER = "#f5b545"   # used sparingly: warnings / infeasible-by-memory
RED = "#f0616d"     # infeasible / refuted

SANS = "Inter, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif"
MONO = "'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace"

FONT_FILES = {
    "sans": ["/usr/share/fonts/truetype/ubuntu/UbuntuSans[wdth,wght].ttf",
             "/usr/share/fonts/truetype/ubuntu/Ubuntu-R.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"],
    "sans_bold": ["/usr/share/fonts/truetype/ubuntu/Ubuntu-B.ttf",
                  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
    "sans_light": ["/usr/share/fonts/truetype/ubuntu/Ubuntu-L.ttf",
                   "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"],
    "mono": ["/usr/share/fonts/truetype/ubuntu/UbuntuMono-R.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"],
}


def font(kind, size):
    from PIL import ImageFont
    for path in FONT_FILES[kind]:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# ---------------------------------------------------------------- SVG helpers
class Svg:
    def __init__(self, w, h, title, desc=""):
        self.w, self.h = w, h
        self.parts = []
        self.defs = []
        self.title, self.desc = title, desc

    def add(self, s):
        self.parts.append(s)

    def text(self, x, y, s, size=14, fill=SILVER, weight=400, anchor="start", mono=False,
             spacing=0, opacity=1.0, extra=""):
        fam = MONO if mono else SANS
        self.add(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{fam}" font-size="{size}" '
                 f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}" '
                 f'letter-spacing="{spacing}" opacity="{opacity}" {extra}>{escape(str(s))}</text>')

    def rect(self, x, y, w, h, fill="none", stroke="none", sw=1, rx=0, opacity=1.0, extra=""):
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" '
                 f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}" opacity="{opacity}" {extra}/>')

    def line(self, x1, y1, x2, y2, stroke=RULE, sw=1, dash=None, opacity=1.0, extra=""):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" '
                 f'stroke-width="{sw}"{d} opacity="{opacity}" {extra}/>')

    def path(self, d, stroke=CYAN, sw=2, fill="none", opacity=1.0, extra=""):
        self.add(f'<path d="{d}" stroke="{stroke}" stroke-width="{sw}" fill="{fill}" '
                 f'opacity="{opacity}" stroke-linejoin="round" stroke-linecap="round" {extra}/>')

    def arrow(self, x1, y1, x2, y2, stroke=STEEL, sw=1.6, dash=None):
        self.line(x1, y1, x2, y2, stroke, sw, dash, extra='marker-end="url(#arrow)"')

    def frame(self, label=None, sub=None):
        """Dark rounded panel with optional section label."""
        self.rect(0.5, 0.5, self.w - 1, self.h - 1, fill=OBSIDIAN, stroke=RULE, rx=14)
        if label:
            self.text(28, 40, label.upper(), 12, CYAN, 600, spacing=2.2)
        if sub:
            self.text(28, 64, sub, 19, WHITE, 500)

    def render(self):
        defs = "".join(self.defs)
        marker = (f'<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" '
                  f'markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{STEEL}"/></marker>'
                  f'<marker id="arrowc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" '
                  f'markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{CYAN}"/></marker>')
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" '
                f'width="{self.w}" height="{self.h}" role="img" aria-labelledby="t d">'
                f'<title id="t">{escape(self.title)}</title><desc id="d">{escape(self.desc)}</desc>'
                f'<defs>{marker}{defs}</defs>' + "\n".join(self.parts) + "</svg>\n")

    def save(self, name):
        path = ASSETS / name
        path.write_text(self.render())
        return path
