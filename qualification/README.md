# Signed-Off Netlist

`frozen-1290ce4/` holds the gate-level netlist produced by the signed-off layout run [44727701671](https://github.com/Vlastimir0500/MORPH/actions/runs/44727701671) at commit `1290ce4`.

| Item | SHA-256 |
|:--|:--|
| Netlist, uncompressed | `b88fda85dd34690658e718e4fe4e4aa321e4fa4b7dec83d19717b4363cd9cfeb` |

`bash scripts/run_protocol_hardware_tests.sh gl` verifies this hash and simulates the synthesized protocols on the netlist. The directory name and file contents are fixed, because the signoff evidence refers to them.
