#!/usr/bin/env bash
# Temporal theorems T1-T5 on the protected production engine.
#   kind   unbounded proof by k-induction (smtbmc/bitwuzla), all assertions
#   cover  reachability witnesses: the theorems are not vacuous
#   negative controls: seven false neighbours of the theorems must be refuted
# Set MORPH_TEMPORAL_PDR=1 to also attempt the ABC PDR engine (slow; it did
# not finish locally, see FORMAL_VERIFICATION_REPORT.md).
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v yosys >/dev/null
command -v sby >/dev/null
python3 formal/temporal/make_proof_copy.py build/formal/temporal_src

tasks=(temporal_kind temporal_cover)
printf 'Temporal proof (k-induction): T1 cost, T2 quantization, T3 reset, T4 edge latency, T5 progress\n'
sby -f -d build/formal/temporal_kind formal/temporal/temporal.sby kind
printf 'Temporal covers (smtbmc): gaps 2/4/5 reachable, gap 3 reachable only with a fault\n'
sby -f -d build/formal/temporal_cover formal/temporal/temporal.sby cover
if [[ "${MORPH_TEMPORAL_PDR:-0}" == 1 ]]; then
    sby -f -d build/formal/temporal_prove formal/temporal/temporal.sby prove
    tasks+=(temporal_prove)
fi
for task in "${tasks[@]}"; do
    status="$(awk 'NR==1 {print $1}' "build/formal/$task/status")"
    if [[ "$status" != PASS ]]; then
        printf '%s status: %s\n' "$task" "$status" >&2
        exit 1
    fi
    printf '%s: %s\n' "$task" "$status"
done
python3 formal/temporal/negative_controls.py
