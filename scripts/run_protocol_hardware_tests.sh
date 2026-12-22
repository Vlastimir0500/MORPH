#!/usr/bin/env bash
# Runs the post-signoff protocol suite on the Tiny Tapeout top level.
#   scripts/run_protocol_hardware_tests.sh rtl   -> RTL sources in tinytapeout/src
#   scripts/run_protocol_hardware_tests.sh gl    -> signed-off netlist of commit 1290ce4
# GL needs PDK_ROOT pointing at a tree with ihp-sg13cmos5l cell models and
# Icarus Verilog >= 13: the IHP flip-flop models read D/CLK/RESET_B through the
# delayed nets of $setuphold/$recrem, which Icarus 12 leaves undriven (every
# flop then reads X).  OSS CAD Suite ships a suitable Icarus.
set -euo pipefail
if [[ "${1:-rtl}" == gl ]]; then
    major="$(iverilog -V 2>&1 | sed -n 's/^Icarus Verilog version \([0-9]*\).*/\1/p' | head -1)"
    if [[ -z "$major" || "$major" -lt 13 ]]; then
        echo "gate-level run needs Icarus Verilog >= 13 (found: ${major:-unknown})" >&2
        exit 2
    fi
fi
cd "$(dirname "$0")/.."
MODE="${1:-rtl}"
FROZEN=qualification/frozen-1290ce4
NETLIST_SHA256=b88fda85dd34690658e718e4fe4e4aa321e4fa4b7dec83d19717b4363cd9cfeb
cd tinytapeout/test
if [[ "$MODE" == gl ]]; then
    : "${PDK_ROOT:?set PDK_ROOT to a tree containing ihp-sg13cmos5l}"
    gunzip -c "../../$FROZEN/tt_um_rattandeep_morph_v2.v.gz" > gate_level_netlist.v
    echo "${NETLIST_SHA256}  gate_level_netlist.v" | sha256sum -c -
    make clean >/dev/null
    make GATES=yes COCOTB_TEST_MODULES=test_synthesized_protocols
    rm -f gate_level_netlist.v
else
    make clean >/dev/null
    make COCOTB_TEST_MODULES=test_synthesized_protocols
fi
python3 - <<'PY'
import sys, xml.etree.ElementTree as ET
root = ET.parse("results.xml").getroot()
cases = list(root.iter("testcase"))
bad = sum(len(c.findall("failure")) + len(c.findall("error")) for c in cases)
print(f"PROTOCOL_SUMMARY tests={len(cases)} failures={bad}")
sys.exit(1 if bad or not cases else 0)
PY
