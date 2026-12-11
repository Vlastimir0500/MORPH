#!/usr/bin/env bash
# Rebuild the README figures in docs/assets/.
#
#   pip install -r docs/assets/requirements.txt
#   bash docs/assets/src/make_assets.sh
#
# Stage 2 needs only Python and files that are in the repository
# (benchmark_results.csv, protocols/, examples/, docs/assets/data/physical.json).
#
# Stage 1 re-derives the layout data from the signed-off implementation. It needs
# KLayout, the IHP SG13CMOS5L standard-cell LEF and the two artifacts of CI run
# 44727701671 ("tt_submission" with the GDS and "GDS_logs" with the final DEF),
# for example from `gh run download 44727701671 -n tt_submission -n GDS_logs`.
# Point SIGNOFF_DIR at the download and STDCELL_LEF at the LEF to enable it:
#
#   SIGNOFF_DIR=~/signoff STDCELL_LEF=$PDK_ROOT/ihp-sg13cmos5l/libs.ref/sg13cmos5l_stdcell/lef/sg13cmos5l_stdcell.lef \
#     bash docs/assets/src/make_assets.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SRC/../../.." && pwd)"
cd "$ROOT"

if [[ -n "${SIGNOFF_DIR:-}" ]]; then
  GDS="$SIGNOFF_DIR/tt_submission/tt_um_rattandeep_morph_v2.gds"
  [[ -f "$GDS" ]] || GDS="$SIGNOFF_DIR/tt_submission/tt_submission/tt_um_rattandeep_morph_v2.gds"
  DEF="$SIGNOFF_DIR/GDS_logs/runs/wokwi/final/def/tt_um_rattandeep_morph_v2.def"
  echo "a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd  $GDS" | sha256sum -c -
  python3 "$SRC/extract_physical.py" --def "$DEF" --lef "${STDCELL_LEF:?set STDCELL_LEF}"
  QT_QPA_PLATFORM=offscreen klayout -zz -rd gds="$GDS" -rd out=build/assets/gds -r "$SRC/render_gds_masks.py"
  python3 "$SRC/compose_layout.py"
  python3 "$SRC/render_physical.py"
  python3 "$SRC/render_3d.py"
else
  echo "stage 1 skipped (SIGNOFF_DIR not set): layout renders kept as committed"
fi

(cd "$SRC" && python3 diagrams.py && python3 charts.py && python3 waveforms.py)
