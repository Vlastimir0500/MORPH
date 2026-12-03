# MORPH atlas asset register

The atlas documents release `morph-x-m6-v0.7`, commit `f61366b14cb5677476c5b029c5d621502015c400`. Original site code, drawings and scripts accompany the MORPH project under its repository license. Third-party software, fonts, process data and source material retain their respective notices. [Release source](https://github.com/Vlastimir0500/MORPH/tree/f61366b14cb5677476c5b029c5d621502015c400) · [MORPH license](../LICENSE) · [Repository third-party notices](../THIRD_PARTY_NOTICES.md)

## Images and diagrams

| Asset | Origin and interpretation | Reproduction |
| --- | --- | --- |
| `public/media/package.webp` | Original Blender package illustration with authored ceramic, contacts, die pattern, inscription and studio lighting. Its pin count, proportions, routing motifs and package construction are artistic choices. | Run `scripts/media/render-package.py` with Blender and an absolute PNG output path, then encode that PNG as WebP with alpha. |
| `public/mark.svg` | Original geometric MORPH atlas mark. | The checked-in SVG is the editable master. |
| `src/cinema/Diagram.tsx` | Original SVG drafting engineer, teaching figures and animated signal paths. The SPI film diagram samples the archived trace fixture. The opening clock and circuit illustration explain sequencing conceptually. | Cue indices, chapter progress and the reduced-motion setting determine each drawing. |
| `src/physical/Scene.tsx`, `assembly.ts` | Original interactive scene. Logical module placement and exploded spacing are conceptual. Routed-layer images use the M6 physical artifact. | React Three Fiber renders the scene with Three.js materials and local textures. |
| `public/physical/layer-*.webp`, `routing.webp` | Layer masks and composite generated from the GDS hierarchy. Display colors aid inspection. | Use the GDS conversion command below. |
| `src/main.tsx` | Original instrument previews. The static timing preview is an illustration, and the physical-layout preview reuses the routed composite. | SVG paths and CSS are editable in the frontend. |

To rerender the conceptual cover from `website/`, supply an output path on the local machine. The generator uses the final command-line argument as the PNG filename.

```sh
blender --background --python scripts/media/render-package.py -- /tmp/morph-package.png
python -c "from PIL import Image; Image.open('/tmp/morph-package.png').save('public/media/package.webp', quality=92, method=6)"
```

## Narration

The opening uses the supplied three-part script. The eleven chapter scripts are original technical narration. All twelve tracks were synthesized offline with Piper using the `en_US-ljspeech-high` ONNX voice from `rhasspy/piper-voices` release `v1.0.0`. The voice repository declares MIT at collection level. The voice’s model card identifies the public-domain LJ Speech training dataset, drawn from LibriVox recordings. Piper’s runtime license is GPL-3.0-or-later. The static site ships the resulting audio and cue offsets. [Voice model card](https://huggingface.co/rhasspy/piper-voices/blob/v1.0.0/en/en_US/ljspeech/high/MODEL_CARD) · [Voice collection metadata](https://huggingface.co/rhasspy/piper-voices/blob/v1.0.0/README.md) · [LJ Speech dataset and attribution](https://keithito.com/LJ-Speech-Dataset/) · [Piper](https://github.com/OHF-Voice/piper1-gpl)

| Input | SHA-256 of the generation input |
| --- | --- |
| `en_US-ljspeech-high.onnx` | `5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a` |
| `en_US-ljspeech-high.onnx.json` | `7e1f4634af596d83cca997fb7a931ba80b70f8a316a2655ee69c55365e0ace14` |

To regenerate in a separate Python 3.11 virtual environment, download the two files to the same directory. Verify their SHA-256 values before synthesis. The following commands use a POSIX shell from `website/`.

```sh
python -m pip install piper-tts==1.8.0 imageio-ffmpeg==0.8.2 onnxruntime==1.32.0
voice_dir="$(mktemp -d)"
voice_base=https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/ljspeech/high
curl -fL "$voice_base/en_US-ljspeech-high.onnx" -o "$voice_dir/voice.onnx"
curl -fL "$voice_base/en_US-ljspeech-high.onnx.json" -o "$voice_dir/voice.onnx.json"
sha256sum "$voice_dir/voice.onnx" "$voice_dir/voice.onnx.json"
python scripts/media/narrate.py "$voice_dir/voice.onnx"
```

`src/cinema/script.json` contains the transcript. The generator appends a short silence after each cue, writes the chapter MP3s into `public/media/voice/`, and records the cue boundaries in `src/cinema/timings.json`. Keep the generated timings and audio together. Voice synthesis and encoder versions can affect a rerender. At runtime the player derives diagrams and captions from the active audio element’s playhead.

## Physical geometry

The extractor verifies the SHA-256 of the submission ZIP, the embedded commit, the PDK revision and the GDS. The archive was produced by engineering run `44436083832`, artifact `14493101485`. Its top cell is `tt_um_rattandeep_morph_v2`. The archive identifies LibreLane `3.1.0.dev4` and IHP `ihp-sg13cmos5l` revision `89d42ee6d2fd9b50b86a1aada6fee6673c3e6008`. [Engineering run](https://github.com/Vlastimir0500/MORPH/actions/runs/44436083832) · [Submission archive](https://github.com/Vlastimir0500/MORPH/actions/runs/44436083832/artifacts/14493101485) · [Pinned PDK source and notices](https://github.com/IHP-GmbH/IHP-Open-PDK/tree/89d42ee6d2fd9b50b86a1aada6fee6673c3e6008)

| Object | SHA-256 |
| --- | --- |
| Original CI ZIP | `1e2e67642460c50a6688197d00a3a26ddf518d4adf5e6c69e4e6ef8e967f0a70` |
| Original uncompressed GDS | `80b9ca6f67562a7149d9a62934955d684361ec486a490467eb855e8086d6f1b6` |

`public/physical/morph-m6.gds.gz` preserves the original GDS bytes on decompression. The browser representation exports Metal1–4 drawing geometry, Via1–3 drawing geometry, and the placement boundary. The manifest records layer/datatype pairs and per-layer polygon counts. Hierarchical vector coordinates use a one-nanometre integer grid. The density overlay counts selected standard-cell centres per bin, excluding fillers and decaps. Top-level reference counts include repeated instances and routing structures. Synthesis cell counts, density-bin counts and hierarchy counts have different denominators.

From `website/`, supply a downloaded copy of the original submission ZIP and the pinned KLayout layer-properties file. Original CI artifacts are subject to GitHub retention. The included compressed GDS supports independent layout inspection after an archive expires. [Pinned layer properties](https://github.com/IHP-GmbH/IHP-Open-PDK/blob/89d42ee6d2fd9b50b86a1aada6fee6673c3e6008/ihp-sg13cmos5l/libs.tech/klayout/tech/sg13cmos5l.lyp)

```sh
python -m pip install gdstk==1.0.2 Pillow==13.0.0 numpy==2.4.6
python scripts/physical/extract.py tt_submission.zip sg13cmos5l.lyp public/physical
```

## Protocol and verification data

The lab fixture is generated from Git objects at the M6 commit. It includes original firmware words, compressed recorded observations where available, hashes of the relevant source files and model comparisons. Historical TraceForge SPI/I²C recordings name their recording revision. Their trace identity and the M6 model identity are both preserved. The browser computes model state locally. Physical measurements on manufactured silicon fall outside these data.

```sh
python scripts/protocol/extract.py --check
node scripts/evidence/extract.mjs --check --git
python -B scripts/evidence/test_evidence.py
```

The release evidence extractor verifies the saved CI archives and derives results from their contents. Reproduction with `--git` requires a MORPH clone containing the M6 object. Formal status refers to the assertions and assumptions of the pinned harness. The engineering and formal jobs have separate run identities. [Extraction guide](scripts/evidence/README.md) · [Formal run](https://github.com/Vlastimir0500/MORPH/actions/runs/44436083777)

## Typography, icons and software

| Dependency | Purpose | Distribution notice |
| --- | --- | --- |
| Instrument Serif | Research headings and italic display text | SIL Open Font License 1.1, Instrument Serif Project Authors |
| Inter | Body copy and controls | SIL Open Font License 1.1, Inter Project Authors |
| IBM Plex Mono | Signals, coordinates, register state and source metadata | SIL Open Font License 1.1, IBM Corp. |
| Fontsource | Self-hosted Latin font subsets | Per-family notices in the corresponding `@fontsource/*/LICENSE` |
| React and React DOM | Page rendering and interactive state | MIT |
| Three.js and React Three Fiber | Interactive camera and material rendering | MIT |
| React Three Drei | Declared Three.js helper package | MIT |
| KaTeX | Mathematical typesetting | MIT package notice, Khan Academy and contributors |
| KaTeX mathematical fonts | Formula glyphs | SIL Open Font License 1.1, Design Science, Inc. and Khan Academy. Reserved family names are embedded in the font files. |
| Lucide React | Interface icons | ISC, including upstream Feather attribution |
| Vite and React plugin | Static production bundling | MIT |
| TypeScript and declaration packages | Strict type checking | TypeScript Apache-2.0, declaration packages MIT |
| Vitest | Unit and artifact tests | MIT |
| Playwright | Browser regression tests | Apache-2.0 |
| axe-core Playwright | Automated accessibility checks | MPL-2.0 |
| Lighthouse | Performance and accessibility audits | Apache-2.0 |

The lockfile records exact npm package versions and integrity hashes. Fontsource supplies the fonts at build time. All site typography and audio can be served from the same static origin. The reproducibility chapter includes the downloadable font notices, including names and copyright records extracted from the KaTeX TrueType files. [Font notices](src/reference/font-notices.txt) · [Dependency lockfile](package-lock.json) · [Instrument Serif](https://github.com/Instrument/instrument-serif) · [Inter](https://github.com/rsms/inter) · [IBM Plex](https://github.com/IBM/plex) · [Lucide license](https://lucide.dev/license)
