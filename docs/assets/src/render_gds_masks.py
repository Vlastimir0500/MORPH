# KLayout batch script: renders one binary mask per GDS layer of the signed-off
# layout, for the whole die and for a detail window.  Run with
#
#   klayout -zz -rd gds=PATH.gds -rd out=build/assets/gds -r docs/assets/src/render_gds_masks.py
#
# The masks are composited by compose_layout.py and used as textures by
# render_3d.py.  No geometry is altered; colours are applied later.
import json
import os

import pya

gds = gds  # noqa: F821  (provided with -rd)
out = out  # noqa: F821
os.makedirs(out, exist_ok=True)

LAYERS = {
    "nwell": "31/0", "activ": "1/0", "gatpoly": "5/0", "cont": "6/0",
    "metal1": "8/0", "via1": "19/0", "metal2": "10/0", "via2": "29/0",
    "metal3": "30/0", "via3": "49/0", "metal4": "50/0", "boundary": "189/0",
}
VIEWS = {
    # name: (box in um or None for full die, width px, height px)
    "die": (None, 3200, 1319),
    # placed logic occupies x 3..544 um, y 193..703 um (from physical.json)
    "logic": ((0.0, 180.0, 560.0, 710.64), 2240, 2122),
    # sequencer / instruction-register neighbourhood
    "detail": ((100.0, 590.0, 160.0, 620.0), 2400, 1200),
}

view = pya.LayoutView()
view.load_layout(gds, True)
view.max_hier()
view.set_config("background-color", "#000000")
view.set_config("grid-visible", "false")
view.set_config("text-visible", "false")
cv = view.cellview(0)
top = cv.layout().top_cell()
die = top.dbbox()

existing = {}
it = view.begin_layers()
while not it.at_end():
    lp = it.current()
    existing[lp.source.split("@")[0].strip()] = it.dup()
    it.next()

for name, src in LAYERS.items():
    if src not in existing:
        view.insert_layer(view.end_layers(), pya.LayerPropertiesNode())
        node = pya.LayerPropertiesNode()
        node.source = src
        view.insert_layer(view.end_layers(), node)

meta = {"die_um": [die.width(), die.height()], "views": {}}
for vname, (box, w, h) in VIEWS.items():
    target = die if box is None else pya.DBox(*box)
    meta["views"][vname] = {"box_um": [target.left, target.bottom, target.right, target.top], "px": [w, h]}
    for name, src in LAYERS.items():
        it = view.begin_layers()
        while not it.at_end():
            lp = it.current().dup()
            on = lp.source.split("@")[0].strip() == src
            lp.visible = on
            lp.fill_color = 0xFFFFFF
            lp.frame_color = 0xFFFFFF
            lp.dither_pattern = 0
            lp.width = 1
            view.set_layer_properties(it, lp)
            it.next()
        view.save_image_with_options(os.path.join(out, f"{vname}_{name}.png"), w, h, 0, 1, 0, target, True)
    print("rendered", vname)

with open(os.path.join(out, "masks.json"), "w") as fh:
    json.dump(meta, fh, indent=1)
