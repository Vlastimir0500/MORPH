# MORPH website

Source of [vlastimir0500.github.io/MORPH](https://vlastimir0500.github.io/MORPH/): an interactive explanation of MORPH, a 64-word temporal protocol engine for Tiny Tapeout on IHP SG13CMOS5L. MORPH has not been fabricated; the site shows simulation, formal proof and signoff-tool results.

This branch holds only the website. Its history is independent of the hardware branches, and it changes no RTL, firmware or physical file.

## What is real on the page

One simulation drives every view: the 3D die, the timeline, the state machine, the listing, the windows of the timing certificates and the layout explorer all read the same program, trace and cycle (`website/src/sim/`).

| Shown | Source |
| --- | --- |
| Execution | TypeScript port of the engine, compared with the Python reference model in every architectural field of every cycle (`engine.test.ts`) |
| Programs, certificates, benchmarks, formal results | Exported by `scripts/export/build_data.py` from competition commit `958614b4b82224006e5bf298905db2f79060d195` |
| Die, layers, clock tree, flip-flop positions | GDS and DEF of signoff run 44727701671, commit `1290ce4` |
| Comparison of the two layout builds | `src/data/qualification.json`, from the artifacts of runs 44727701671 and 48825818455 |
| Colours, light, height of a lit bit, spacing of the lifted layers, moving data paths | Illustration |

## Develop

Node.js 22.23 and Python 3.11.

```sh
cd website
npm ci
npm run dev
```

To check or rebuild the dataset, put the pinned commit next to `website/`:

```sh
git worktree add --detach .morph-src 958614b4b82224006e5bf298905db2f79060d195   # from the repository root
cd website
npm run data:check     # fails if any number differs from the pinned commit
npm run data           # rewrites src/data after PIN in build_data.py has changed
```

## Test and build

```sh
npm test                          # engine against the reference model, clock, data
npm run build                     # type check and static output in dist/
npx playwright install chromium
npm run test:browser              # the built site in a real browser
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` selects another browser binary. `MORPH_TEST_ORIGIN=https://vlastimir0500.github.io npm run test:browser` runs the same suite against the published site.

After a build, `python3 preview.py` (or **Open MORPH.cmd** on Windows) serves `website/dist` on a local port.

## Publish

A push to `docs/engineering-observatory` runs `.github/workflows/morph-atlas-pages.yml`: it checks out the pinned engineering commit, regenerates the dataset and compares it, runs both test suites, scans the output for personal data and deploys to GitHub Pages. Nothing is published if a step fails.

## Previous version

The M6 engineering atlas that this site replaced is commit `f964df8`, tag `website-m6-atlas-f964df8`, including its evidence archive. To publish it again, revert to that tree on the publishing branch.

Assets and licences: [website/ASSETS.md](website/ASSETS.md).
