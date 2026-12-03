# MORPH Engineering Atlas

An interactive engineering reference and narrated walkthrough of MORPH X M6. The hardware evidence baseline is `morph-x-m6-v0.7`, commit `f61366b14cb5677476c5b029c5d621502015c400`. The website source lives in `website/`. The dedicated publishing branch is `docs/engineering-observatory`. Its independent history keeps the hardware submission branch, tags, firmware, and qualification workflows intact.

## Open the supplied build

The download includes a ready-to-serve copy in `website/dist/`. On Windows, double-click **Open MORPH.cmd**. On another platform with Python 3, run `python3 preview.py`. The launcher serves that directory at `/MORPH/` on a free loopback port and opens the browser. Press Ctrl+C in the launcher terminal to stop. No installation or internet connection is needed for the walkthrough, waveform lab, original GDS, or local evidence downloads. Source links point to GitHub.

## Develop

Use Node.js 22.23.1, npm and Python 3.11. Python's standard library handles the archived qualification reports. The ordinary frontend build works from the source archive offline after dependency installation.

```sh
cd website
npm ci
npm run dev
```

Open the local Vite address under `/MORPH/`. Edit the React/TypeScript files in `src/`. Hash routes support direct links on static hosting. Key routes include `#/cinema`, `#/docs/isa`, `#/architecture`, `#/isa`, `#/lab`, `#/replay`, `#/layout` and `#/docs/reproducibility`. Use the print control in the reference to print the full monograph. The cinematic mode opens silently. Audio follows the chapter playhead when the visitor enables narration.

## Test and build

```sh
npm test
python -B scripts/evidence/test_evidence.py
npm run build
npx playwright install chromium
npm run test:browser
npm run preview
```

The build runs a release-evidence consistency check and strict TypeScript checking before generating `dist/`. On Windows the browser suite can use installed Chrome. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to override its binary. Set `MORPH_TEST_ORIGIN` to reuse a running production preview, without a trailing slash or the project path. The normal test command starts and stops a test server.

## Verify the hardware inputs independently

In a Git checkout of the publishing branch, fetch the qualified release. These commands assume the working directory is `website/` and the upstream remote is named `origin`.

```sh
git fetch --no-tags origin refs/tags/morph-x-m6-v0.7:refs/tags/morph-x-m6-v0.7
git rev-parse 'morph-x-m6-v0.7^{commit}'
node scripts/evidence/extract.mjs --check --git
python -B scripts/protocol/extract.py --check
```

The expected commit is printed at the top of this document. The evidence extractor verifies the stored archival data and the source index. The protocol extractor regenerates fixtures from the tagged compiler/model and compares them to the checked-in fixtures. The browser tests compare model state to the pinned reference and output values and enables to historical RTL recordings. For the upstream hardware flow, open **Technical documentation → Reproducibility**. Use the toolchain and commands in that chapter on a separate M6 checkout.

The original release GDS is distributed as `public/physical/morph-m6.gds.gz`. Its decompressed SHA-256 is `80b9ca6f67562a7149d9a62934955d684361ec486a490467eb855e8086d6f1b6`. The layer converter, mask subset, vector format, narration credits and media regeneration details are documented in [the asset register](website/ASSETS.md). See also [the evidence archive guide](website/scripts/evidence/README.md).

## Publish to GitHub Pages

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** in `Vlastimir0500/MORPH`. If the repository restricts the `github-pages` environment to particular branches, allow `docs/engineering-observatory`. Keep applicable approval requirements in place.

Push the publishing branch to the repository. The dedicated workflow fetches and checks the hardware release, installs locked dependencies, compares fixtures, runs the production browser suite, uploads the static output, and deploys the artifact. Verify the final deployment job and open the reported page URL. The configured destination is [MORPH on GitHub Pages](https://vlastimir0500.github.io/MORPH/).

The accompanying Git bundle contains the publishable source branch and workflow. To publish it from an existing authenticated MORPH clone, replace the quoted bundle path below with the download location. These commands create a local branch and use a normal fast-forward push. Inspect any existing branch before updating it.

```sh
git fetch "/path/to/MORPH-website.bundle" refs/heads/docs/engineering-observatory:refs/heads/docs/engineering-observatory
git push origin docs/engineering-observatory
```

## Interpreting the evidence

The presentation distinguishes the conceptual package illustration, logical architecture, browser execution model, historical simulated traces, M6 formal properties and actual routed GDS. The narrated opening plays in 13 seconds with sound disabled. Enabling narration gives the scripted passages their recorded duration. The qualified source and exact-commit workflows support engineering claims. Fabricated-device measurements and independent blind-protocol results remain open.

[Qualified source](https://github.com/Vlastimir0500/MORPH/tree/f61366b14cb5677476c5b029c5d621502015c400) · [Engineering run](https://github.com/Vlastimir0500/MORPH/actions/runs/44436083832) · [Formal run](https://github.com/Vlastimir0500/MORPH/actions/runs/44436083777)
