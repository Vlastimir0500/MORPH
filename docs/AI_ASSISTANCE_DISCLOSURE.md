# AI-assisted development disclosure

MORPH X used AI assistants for portions of code drafting, review, documentation, research organization and visualization. The repository's engineering evidence is provided as executable tests, reproducible artifacts and GitHub Actions results rather than relying on generated prose as proof.

The current README figures are generated from the signed-off GDS and DEF, the benchmark CSV, the synthesis certificates and reference-model runs, or are labelled schematic; see [README figure provenance](assets/PROVENANCE.md). The earlier README hero (`assets/readme/hero.jpg`) was AI-assisted concept artwork; it is no longer used by the README and is kept with its own [provenance notes](../assets/readme/PROVENANCE.md).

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

## README redesign (December 2026)

The README and the figures in `docs/assets/` were also produced with Claude
Code under the maintainer's direction. The agent wrote the generator scripts
in `docs/assets/src/` and the README text. No image generator was used. Layout
figures are rendered from the signed-off GDS and DEF, and charts and waveforms
are computed from repository artifacts by those scripts. Every number in the
README was checked against the reports and tool outputs it cites.

## Research manuscript

`docs/research/MORPH_X_Research_Paper.pdf` carries an embedded C2PA Content
Credential recording that the PDF was created with OpenAI ChatGPT
(`gpt-6-thinking`) on 2026-11-19. The manuscript's own declarations section
also states that AI assistance was used in its preparation.

## Privacy pass (December 2026)

Also with Claude Code, under the maintainer's direction, the project's public
identity was changed to the pseudonym Vlastimir. Personal home-directory paths
in archived reports and simulation builds were replaced by `$MORPH_ROOT` and
`$OSS_CAD_SUITE`; no result, count or timing in those files changed. Caption
text naming the top-cell identifier was repainted in three figures (see the
provenance notes). In the research PDF only the page-1 byline and the Author
metadata were changed. Its Content Credential is kept, but the credential's
hash binding refers to the original file. That signed original is blob
`f2ab0b5` (commit `08284e8`) in this repository's history. No RTL, netlist,
GDS, Tiny Tapeout configuration or top-module name was changed.

The project maintainer should expand this statement if any tool or assistance details are omitted. Jane Street explicitly permits AI tools but requests disclosure in the write-up.
