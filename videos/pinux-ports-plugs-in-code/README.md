# Every pinux concept with code (video)

A ~3 min explainer of every concept on the Concepts page (Port, Plug, module, Harness, Account, pool, Session and Turn, relay, Universe, Zone, Confinement), each with an analogy and real code, narrated in Spanish.
Built with [HyperFrames](https://hyperframes.heygen.com) following the `faceless-explainer` workflow that LangChain's
[design-agent](https://github.com/langchain-ai/design-agent) vendors. Everything runs locally: no API key, no hosted service.

| File | What it is |
| --- | --- |
| `BRIEF.md` | The ask: message, audience, language, length |
| `STORYBOARD.md` | The plan: one frame per beat, with its time-coded shot sequence |
| `SCRIPT.md` | The narration, line by line |
| `frame.md` | The look: same look as `../pinux-concepts-explained` (colors, Space Grotesk + Inter + IBM Plex Mono) |
| `compositions/frames/*.html` | One HyperFrames composition per frame |
| `index.html` | The assembled film (frames, voice, transitions) |

## Rebuild

You need Node.js 22+, FFmpeg, and Python 3.12 with `kokoro-onnx` and `soundfile` for the local voice. The workflow scripts
live in the design-agent repository (`skills/faceless-explainer/scripts`).

```bash
git clone --depth 1 https://github.com/langchain-ai/design-agent.git /tmp/design-agent
S=/tmp/design-agent/skills/faceless-explainer/scripts
python3 -m venv ~/.cache/hyperframes-kokoro-venv && ~/.cache/hyperframes-kokoro-venv/bin/pip install kokoro-onnx soundfile
export HYPERFRAMES_PYTHON=~/.cache/hyperframes-kokoro-venv/bin/python
npx hyperframes telemetry disable

# 1. Voice (Kokoro ef_dora, Spanish) and word timings, from SCRIPT.md
node $S/audio.mjs --script ./SCRIPT.md --storyboard ./STORYBOARD.md --hyperframes . --out ./audio_meta.json --voice ef_dora
# 2. Assemble and add the transitions
node $S/assemble-index.mjs --storyboard ./STORYBOARD.md --hyperframes .
node $S/transitions.mjs inject --storyboard ./STORYBOARD.md --hyperframes .
# 3. Check, look, render
npx hyperframes check
npx hyperframes snapshot --at 4,11,19,27,35,44,52,60,74,81,93,106,117,133,145,170
npx hyperframes render --quality high --output renders/pinux-ports-plugs-en-codigo.mp4
```

Two manual touches after step 2, because the assembler writes them from its defaults:

- `index.html` loads GSAP from a CDN: point it to the local `assets/vendor/gsap.min.js`.
- The root background is the lightest palette color: set it to `#17171D`.

`audio.mjs` in design-agent does not pass the language to the transcription; this video was made with one added line
(`if (flag(argv, "lang", null)) request.lang = flag(argv, "lang", null);`) and `--lang es`. Without it the voice is the
same, only the word timings come from an English transcription.

Generated files (`assets/voice/`, `audio_meta.json`, `renders/`) are not committed.

## Licenses

Fonts in `assets/fonts/` are under the SIL Open Font License (files next to them). GSAP (`assets/vendor/gsap.min.js`) is
under its own standard license.
