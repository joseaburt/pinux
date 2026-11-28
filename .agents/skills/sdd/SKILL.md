---
name: sdd
description: Spec-driven development with Agent Kanban. Use whenever the user asks for a spec, a plan or fases ("write a spec for…", "now the plan", "break it into fases", "implement the next fase"), mentions the board, Agent Kanban or `specs/`, or when `specs/AGENTS.md` exists and the work is about planning or building a feature.
---

# SDD with Agent Kanban

Agent Kanban is a local app that shows this repo's `spec → plan → fase` as a board, live. **You** manage it
through its API; the human watches in real time and tries the result. Everything goes through one CLI:

```
node specs/.bin/ak.mjs help
```

The full rules are in `specs/AGENTS.md` — read it first if you have not this session. If the CLI says the
app is not running, tell the human to open Agent Kanban; do not work around it by editing `meta.json` files.

## What to do for each request

**"Write / make a spec for X"** (or the user just describes a feature idea)

1. Discovery, in short rounds: what do they want, why, constraints, what is out of scope. Ask; do not guess.
2. `ak new spec "Title"`; log the exchange with `ak say <spec> user|agent "..."`.
3. Write the spec's `README.md` (goal, constraints, decisions taken, out of scope). Put source material in `docs/`. The human may watch it as a summary video that the app makes when they ask; you never generate it (it takes minutes of Claude and of their machine).
4. **Stop.** Show the spec path and ask whether to plan it. Do not create plans or code.

**"Now the plan" / "plan it"**

1. `ak spec <spec>`; read its `README.md` and `docs/`, and the notes the human wrote while watching its summary video (`ak spec-video <spec>` gives the path of `video-notes.json`): they say what matters to them. If there is no spec yet, do the spec first.
2. **Settle the product decisions with the human now.** Whatever would change what the user sees or does and the spec leaves open: ask in short rounds, with options and your recommendation, and write the answers into the plan. An agent implementing a fase will not stop to ask; this is the moment to negotiate.
3. `ak new plan <spec> "Title"` and write the plan's `README.md` (approach, order, decisions taken, risks).
4. `ak new fase <spec> <plan> "Title"` for each step, small enough to finish and try in one sitting. Write each
   `fases/<fase>.md`: an objective, **how it will be verified** (which checks, and how someone would use the feature to see it work), **what a person using the app will see** when it is done, then its tasks as `- [ ]` lines (one verifiable outcome each).
5. **Stop** and show the plan (`ak plan <spec> <plan>`). Do not start any fase.

**"Implement / start / continue the fase"**

1. `ak plan <spec> <plan>`; take the first `pending` fase (continue an `in-progress` one instead of starting another).
2. `ak move … in-progress` (one per agent: working alone, never more than one per plan; inside a parallel run the orchestrator moves it and you must not, see `specs/AGENTS.md`). Do the work; after each finished task `ak task … <index> true`.
   If the plan changes, edit the fase file; add tasks as new `- [ ]` lines at the end so indexes stay stable.
3. **Verify it yourself.** Run the project's checks that apply to what you changed (write the tests the repo lacks), then use the feature the way a person would: a browser driver such as Playwright for a web UI, real calls for an API, the CLI with real input, the app itself otherwise. Fix what you find and check again. Look at how it looks, not only that it does not fail. **If the fase has an interface and its main flow takes 3 to 8 screens** (not each loose screen), also record it as a guided demo: write its e2e with `startDemo(...).frame(...)` from `e2e/harness/demo.ts` (same screenshots the e2e already compares, plus a phrase and a mark on what to press), so "Prueba manual" can play it before the person tries the real version. It is a convention, never a blocker; `ak demos` lists the existing ones.
4. Commit (one commit per change), then `ak move … revision`: "ready to try". **Do not ask for a code review** and do not stop at this point: tell the human what changed for the user and how to try it, in plain language, and carry on.
5. **"Implement the plan"** means every `pending` fase in order, one after the other, without waiting between them. You stop early only for a real blocker (below).
6. **The last fase of a plan closes the plan** (nothing else `pending` or `in-progress`, and you are not an agent of a parallel run: there the verifier does it). Before moving it to `revision`: commit everything (the test version is built from the last commit), verify the **whole set** together with the app running as a person would, write `specs/<spec>/<plan>/QA.md` and follow your own guide to the letter (a step that cannot be followed is a bug in the guide or in the app). Read `specs/AGENTS.md` > "Manual test guide (QA.md)" for the exact format: `# Guía de prueba — <app>`, an optional `<!-- qa-launch: {...} -->` line (the only technical part: how to start the app), `## Cómo abrirla`, `## Datos de ejemplo`, `## Pasos` (each with `<!-- qa-step:<id> -->`, `### title`, `**Haz**`, `**Debería pasar**` and optionally `**Demo:** <id>` right under the title, linking a demo from `ak demos` that shows that step's flow (never an invented id; it does not replace `**Haz**`), and `**Evidencia:**`) and `## Decisiones`. Write it for someone who does not program: no git, branches, folders, paths, `localhost` or commands (unless the app IS a terminal); in a web app every step names the page it happens on as a route in angle quotes (`«/tareas»`, `«/»` for the home page) with how to reach it from the menu, because the person cannot guess routes, concrete data to type and the exact result to see, never "debería funcionar" or "etc.". Screenshots, if cheap, go to `.agent-kanban/qa/<spec>/<plan>/evidence/`. **Never tell the human "test it on branch X" or give them a command**: they open **Prueba manual** in the plan, press **Probar** and follow the guide.
7. A step the human marks **No funciona** comes back to you as a correction: a message in the same conversation, or a new fase in the plan. Treat it like any other fase: fix it, verify it as a person would, commit; if the fix changes what a step does, update that step in `QA.md` keeping its `id`, and the app asks them to try it again.
8. Once the human accepted a fase (they move it to `done`), add its entry to the plan's `BITACORA.md` (what you did, what you found, what is left) if it is not there yet.

**"An idea comes up while you work"** (or the user dictates one in passing)

`ak new requirement "Title" ["description"]` notes it in the repo's idea inbox (`ak requirements` lists them, `ak requirement <id>`
prints the paths; the description is the `README.md` it returns, which you may write). Do not build it, and never convert, discard or
delete an idea: the human turns it into a spec from the app.

**Report a bug of Agent Kanban itself** (`ak report-bug`): only when the failure is of the TOOL: `ak`, its API, the board, the generated templates or the app, never a bug in the code of this repo (that is `ak new issue`). Search first with `ak report-bug-issues`; if it is already there, add to it with `ak report-bug-comment <id> "Text"` instead of reporting it twice. Report with `ak report-bug "Title" --steps "…" --expected "…" --actual "…"`: steps to reproduce, expected and observed. Do not investigate it, do not fix it and never change its state: the human decides in the Agent Kanban repo. If the command says no repo is configured, tell the human; do not look for another way.

**"You learned something reusable"** (at the end of a fase or a task)

If you learned something reusable and not obvious that a future agent would need (a command that works, a trap you hit, a
convention of this repo), propose it as a skill: `ak new skill <folder> --reason "why"` (from a fase add `--spec`, `--plan`,
`--fase`; the `crear-skill` skill says how to write it). It waits in a review stack for the human; never write to
`.claude/skills/` yourself. At most one per fase; if in doubt, don't.

**"You work for this human"** (every request above)

They keep global developer guides: how they prefer to work and mistakes to avoid. If the app launched you it already put the summaries that apply in your prompt: follow them and `Read` the full guide when needed. Otherwise consult them yourself with `ak memory --tags a,b` (or `--group g`: absolute paths split into `avoids` and `developer-preferences`) when you create a spec, turn an idea into a spec, prepare a plan, create a project, fix a reported bug or develop software. When you finish a fase, or when the human corrects you, criticizes a decision or prefers something other than what you did, ask whether the lesson is reusable (not a one-off incident); check with `ak memory` that no equivalent guide exists and propose it with `ak new memory <file.md> --reason "why" --context "when it applies"` (`--target <group/file>` with the whole modified file to improve one; from a fase add `--spec`, `--plan`, `--fase`). One memory proposal per fase; if in doubt, don't. You never write to the guides: the human approves.

## Feedback points

When the plan declares them (a `## Puntos de feedback` section in each fase file, see `specs/AGENTS.md` > "Feedback points (early feedback)"), the human looks at your work at each point instead of at the end. **Planning:** every fase declares points or none does; an interface fase starts with `{"id":"esqueleto","kind":"web"}` (the least that already shows and can be clicked, reachable in about 10 minutes), a fase with no screen uses `evidencia` points; no checkboxes in that section. **In a run:** at each point commit, verify with Playwright on the app that already runs on `AGENT_KANBAN_APP_PORT`, end your answer with ONE `<feedback-request>` block (never together with `<agent-report>`) and stop until the person approves, asks for changes (fix on top and ask again) or restarts you from the last approved point. Never skip a declared point or approve yourself. Alone in a chat, show the point there and ask before going on.

The section of a fase looks like this (one single-line marker per point, then its title and three lines):

```markdown
## Puntos de feedback

<!-- feedback-point: {"id":"esqueleto","kind":"web"} -->

### Esqueleto navegable

- Verás: la lista de tareas vacía, sin estilos finales.
- Páginas: «/tareas», «/tareas/1»
- Pregunta: ¿la estructura y el recorrido son los que querías?
```

## Human in the loop

Only a real blocker puts something here: a **product** decision that the spec leaves open and that is expensive to undo, **credentials** or accounts only the human has, an **irreversible** action or one with effects outside the machine (deploy, pay, send emails), something **physically** impossible for you (a device). It is NOT a blocker: a technical choice, which cases to test, a failing test, wording, a cheap product choice (pick the safest value, go on, write "decided X because Y"); verifying is your job.

A blocker goes in the fase file, in a section titled exactly `## Human in the loop` (keep it the LAST section, so your new tasks never land in it): one `- [ ]` per blocker, with the question as one sentence and nested bullets for "Por qué hace falta", "Cuando respondas" and "Recomiendo". Move the fase to `revision` and stop on it. The app shows it to the human in a "Para ti" card; they can answer there or write to the agent, and those checkboxes are theirs: not your tasks, not in the progress, never ticked by you. When they answer, carry on and move the fase back to `in-progress`. `ak human` lists the fases that still wait on one. Nothing blocking? Leave the section out.

## Rules that keep the board honest

- Never move a fase to `done` yourself: that column means "the human accepted it" (in the plan's **Prueba manual** view they press **Dar por buena**). `revision` is their turn (try it, or answer a blocker), never a code review.
- Running fases in parallel is the human's button in the app, not something you can start (no API). If you ARE an agent of a run, `specs/AGENTS.md` > "Parallel runs" rules: do not move your fase, do not edit `specs/`, verify your work, end with the `<agent-report>` block (blockers go in its `blockers`). Agents of a run share a **room** (what each one decides and changes): what affects you arrives in a `<sala>` block and, with Claude, you have the `room_*` tools; use it to announce what you will change and what you decide, never to skip these limits.
- Never write a `meta.json`, `conversation.jsonl` or `.events.jsonl` by hand; never create `fases/*.md` by hand
  (use `ak new fase`). Everything else in `specs/` is yours to write.
- Titles are for humans: write them with capitals and accents (`"Base y configuración"`, not `base-y-configuracion`). The id is derived from the title automatically.
- The API gives paths, not contents: read the files (`ak path <spec> <plan> <fase>` prints one).
- A file listed as broken is the human's call: report it, do not repair it.
- `specs/` is not committed by the app. Commit it together with the feature it describes.
