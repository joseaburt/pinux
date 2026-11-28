---
description: Create a plan with its fases for a spec in Agent Kanban
argument-hint: <spec> [what this plan covers]
---

Plan the spec: $ARGUMENTS

Follow the `sdd` skill ("Now the plan"), using `node specs/.bin/ak.mjs`:

1. `ak spec <spec>` and read its `README.md` and `docs/`, and the human's notes on its summary video (`ak spec-video <spec>`). If the spec does not exist, say so and stop.
2. Consult the developer guides that apply (`ak memory --tags a,b`; if the app launched you, the summaries are already in your prompt) before planning. Settle with the human the product decisions the spec leaves open (anything that changes what the user sees or does): ask in short rounds, with options and your recommendation. Implementing agents will not stop to ask, so this is the moment.
3. Create the plan with `ak new plan <spec> "<title>"` and write its `README.md`, including the decisions taken.
4. Break the work into small fases with `ak new fase <spec> <plan> "<title>"`. Write each fase file: an objective, how it will be
   verified (which checks, and how someone would use the feature to see it work), what a person using the app will see when it is done, then its tasks as `- [ ]` lines. For a fase with an interface whose main flow takes 3 to 8 screens, include the task "e2e with `startDemo(...).frame(...)` (`e2e/harness/demo.ts`) for the main flow" next to the tests: it becomes a guided demo that "Prueba manual" plays (convention, never a blocker).
   If the plan uses feedback points, every fase gets a `## Puntos de feedback` section (format in `specs/AGENTS.md` > "Feedback points (early feedback)": one single-line `<!-- feedback-point: {...} -->` per point, no checkboxes; an interface fase starts with `esqueleto`, sized to fit in about 10 minutes); either all fases have it or none.
5. Show the human the plan with `ak plan <spec> <plan>` and wait. Do not start any fase.
