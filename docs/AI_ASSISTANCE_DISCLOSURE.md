# AI-assisted development disclosure

MORPH X used AI assistants for portions of code drafting, review, documentation, research organization and visualization. The repository's engineering evidence is provided as executable tests, reproducible artifacts and GitHub Actions results rather than relying on generated prose as proof.

The README hero is concept artwork; block/ISA diagrams and animated waveforms explain the architecture; KLayout images come from an inspected GDS view. See [visual asset provenance](../assets/readme/PROVENANCE.md).

AI assistance does not imply independent hardware validation. Formal checks prove only the explicitly specified safety properties; software model checks, RTL simulation, gate-level simulation, physical-design precheck and manufactured-silicon behavior are separate evidence categories.

## Final engineering campaign (December 2026)

The final campaign on branch `competition/morph-x-final` was carried out
with an AI coding agent: Anthropic Claude, used through Claude Code. The
maintainer set the goals, the constraints and the protected files. The agent
did the following, under those constraints:

* **Wrote** `compiler/morph_temporal.py`, `compiler/morph_postfreeze.py`,
  `sim/morph_protocol_decoders.py`, the new test files, `formal/temporal/*`,
  `scripts/run_postfreeze_hw.sh`, `scripts/morph_benchmarks.py`,
  `scripts/morph_figures.py`, `scripts/morph_demo.py`, the CI workflow
  additions, and the root-level reports (`MORPH_FINAL_AUDIT.md`,
  `COMPETITION_REQUIREMENTS.md`, `RESEARCH_NOVELTY.md`,
  `PRIOR_ART_COMPARISON.md`, `MATHEMATICAL_MODEL.md`,
  `ARCHITECTURE_SPECIFICATION.md`, `BENCHMARK_RESULTS.md`,
  `FORMAL_VERIFICATION_REPORT.md`, `PHYSICAL_QUALIFICATION.md`,
  `DEMONSTRATION_GUIDE.md`, `COMPETITION_SUBMISSION.md`,
  `FINAL_ENGINEERING_REPORT.md`).
* **Ran** every test, simulation, proof and benchmark quoted in those
  reports, locally. Numbers in the reports are copied from tool output, not
  estimated by the model. Wherever a number is a tool estimate rather than a
  measurement (power, Fmax), the reports say so.
* **Did not modify** the RTL, the Tiny Tapeout sources or configuration, or
  any protected file, and did not delete existing evidence.
* **Looked up** public facts for the prior-art comparison with web search.
  Those facts are marked "[published]" with their sources. The agent's own
  judgements are marked "[assessment]".

Safeguards against AI error that do not depend on trusting generated text:
every synthesized program is re-checked by re-execution on the independent
reference model. The formal proofs come with covers and with negative
controls that must fail. The analyzer was tested against seeded mutants of
itself, and the hardware results compare against the signed-off netlist,
which is identified by its hash.

The project maintainer should expand this statement if any tool or assistance details are omitted. Jane Street explicitly permits AI tools but requests disclosure in the write-up.
