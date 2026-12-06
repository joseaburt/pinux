# Project rules (mandatory for every agent, spec, plan and fase)

This repo builds a set of **AI-based software components for a repository** (npm packages; the core is `base-harness/`). It is **built in public** to attract a community, and its author presents as a **senior AI engineer with authority**. Everything we ship, commit or publish must hold up to expert scrutiny. We adopt our own philosophy and practices: we build the way we tell others to build.

## 1. Open source, Git and GitHub: professional, not optional

- **Conventional Commits**: `type(scope): subject` (`feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`). Imperative, ≤ 72 chars; the body says *why*. Breaking changes use `!` and a `BREAKING CHANGE:` footer.
- **Small, atomic commits**: one logical change each, compiling and passing its tests. No giant commits, no mixed concerns, no `wip` / `fix stuff` / `updates`, no generated files or secrets. Add files by path, never `git add -A`.
- **Branches and PRs, always**: never commit or push to `main`, not even docs. Every change (a fase, a fix, a docs tweak) lives on a short-lived branch `type/short-name` and lands through a pull request: what, why, how it was tested, linked issue, green CI. Merge with **rebase-merge** so the atomic commits and the linear history are preserved; the branch is deleted after merging. Open the PR as soon as the first commit is ready (draft if unfinished). Never force-push `main` or rewrite published history.
- **Standard open-source conventions**: do it the way mature OSS projects do (issues before big changes, labels, milestones per release, release notes on GitHub, semantic tags `vX.Y.Z`). When unsure, copy what well-run projects do.
- **Community-ready repo**: `LICENSE`, `README`, `CONTRIBUTING`, `CODE_OF_CONDUCT`, `SECURITY`, issue and PR templates, CI on every PR, `good first issue` labels.
- **Documentation**: short, task-oriented, intuitive. A README answers *what, why, quickstart in under 5 minutes*; every package has its own README and runnable examples. No walls of text. Docs that show code must be correct (examples compiled or tested).
- **Diagrams**: design and architecture diagrams are welcome, but must be intuitive and clean. **Always [Mermaid](https://mermaid.js.org/)** (in fenced `mermaid` blocks, so GitHub renders them), never images of diagrams. One idea per diagram: few nodes, short labels, a clear direction. If a diagram grows too big or mixes concerns (context, containers, flows, data), **split it** into several, each with a one-line caption saying what it shows. Add a diagram only when it explains more than the text would.
- **Testing**: unit, integration, e2e and coverage; a regression test for every bug fixed; **evals** for anything non-deterministic (see `base-harness/README.md`). CI blocks the merge if it fails. Nothing is "done" without evidence.
- **Design**: SOLID, hexagonal (ports and adapters), small and stable public APIs. No anti-patterns: god objects, circular dependencies, leaky abstractions, premature abstraction, copy-paste, hidden global state. Reuse before writing.

## 2. Versioning: every spec and plan must contemplate it

The human forgets this, so **you raise it**: if a spec or plan has no version, add it before going on.

- **SemVer**, `0.x` until the public API is stable. Value is delivered incrementally: each version ships something usable and demonstrable.
- A **spec README** has a `Target version` section (which version or versions it lands in).
- A **plan README** states the release it ships: version, what is in, what is out.
- The **last fase of a plan** closes the release: `CHANGELOG.md` (Keep a Changelog, from the Conventional Commits), version bump, tag, GitHub release notes, migration notes if anything breaks.

## 3. Build in public: every spec and plan plans for publication

We publish progress on social media as we go. Every spec and plan includes a `Build in public` section, and the last fase of a plan prepares the material:

- **The story** of the release: the problem, the decision taken, the trade-off, what we learned (including what failed).
- **The assets**: demo GIF or screenshot, architecture diagram, benchmark or eval result, link to the repo, release or doc.
- **The drafts**: a main post plus a short thread, saved in `specs/<spec>/docs/build-in-public-<version>.md`.
- **Voice of authority**: concrete and evidence-based. Real numbers (evals, cost, latency), honest trade-offs, the reasoning behind the architecture. No hype, no buzzwords, no overclaiming. Never publish what was not verified.
- **Safety**: redact accounts, tokens, emails, paths and private data in every screenshot, log and example. (The images in `base-harness/` show accounts: do not publish them as they are.)
- Agents prepare drafts; **the human publishes**. Agents never post.

## 4. Language

Code and technical docs (README, package docs, commits, comments, errors, tests): **English**. Specs, plans, chat and anything a non-technical person reads: **Spanish**. **Social posts and build-in-public drafts: Spanish** (the audience is Spanish-speaking); keep technical terms, code and package names in English.

## 5. Definition of done for any fase

Compiles, tests and evals pass, docs updated, atomic Conventional Commits, version and changelog impact noted, and the build-in-public material noted when the fase closes a release.

<!-- agent-kanban:start (lo gestiona Agent Kanban; edita fuera de este bloque) -->
## Specs, plans and fases (Agent Kanban)

This repo's specs live in `specs/` and are managed with **Agent Kanban**, a local app the human watches in real time.

**When the user asks for a spec, a plan, fases, or to implement one, read `specs/AGENTS.md` first and follow it.**
Do everything through `node specs/.bin/ak.mjs` (`help` lists the commands); do not edit `meta.json` files by hand.

- _"a spec for X"_ → discovery with the user, then `ak new spec`, write its `README.md`, and stop.
- _"which spec first"_ → specs have an order the human sets by dragging: `ak order` (#1 first). Suggest the earliest open one; reorder only if they agree.
- _"now the plan"_ → `ak new plan` + `ak new fase` for each step, write each fase file, and stop.
- _"implement the fase"_ → verify it yourself (the repo's checks, plus using the feature the way a person would, fixing what you find), commit, move it to `revision` ("ready to try"; nobody reviews code) and tell the human what to try. With critical agents (`ak ai agents`), also `ak ai agent-check <id> --fase …` for each one `ak ai agents-diff --fase …` lists (it only warns). _"Implement the plan"_ → every fase in order, without stopping between them. Never move a fase to `done`: the human does.
- _"the last fase of a plan"_ → you also close the plan: verify the whole set on the app as a person would, then write the manual test guide `specs/<spec>/<plan>/QA.md` in the exact format of `specs/AGENTS.md` > "Manual test guide (QA.md)" (user language, concrete steps with the exact result, no git, branches, file paths or commands; a web step names its page as `«/route»`; the technical start-up goes only in its `qa-launch` line), commit it and move the fase to `revision`. Never tell the human which branch to look at or which command to type: they try it from the plan's **Prueba manual** view with one button. A step they mark "No funciona" comes back to you as a correction (a message or a new fase): treat it like any fase. In a parallel run the verifier writes the guide, not you.
- _"the human has to do, test or decide something"_ → only a real blocker stops you: a product decision the spec leaves open and that is expensive to undo, credentials or accounts only they have, an irreversible or outside-the-machine action, something physical. Everything else you decide and note. Put the blocker in the fase file under a `## Human in the loop` heading (the last section), one `- [ ]` per blocker (the question, then nested bullets: why only they can decide it, what you will do when they answer, what you recommend), move the fase to `revision` and stop on it. The app shows it as a "Para ti" card; those items are theirs. Product decisions are settled when planning, not mid-implementation. `node specs/.bin/ak.mjs human` lists the fases still waiting on them.
- _"feedback points"_ → a fase with `## Puntos de feedback`: in a run, stop at each with `<feedback-request>`. See `specs/AGENTS.md` > "Feedback points".
- _"run these fases in parallel"_ → that is the human's button on the plan's board (the app only; there is no API): you cannot start a run. If you are an agent OF a run (your prompt says so): do only your fase, in your worktree, do not `ak move` it (the orchestrator does), do not edit `specs/`, verify your work yourself, and end with the `<agent-report>` block your prompt describes (a blocker goes in its `blockers`, not in `humanTasks`). Agents of a run share a **room** (what each one decides and changes): what affects you arrives in a `<sala>` block and, with Claude, you have the `room_*` tools; use it to announce what you will change and what you decide, never to skip these limits. `specs/AGENTS.md` has the details.
- _"who the product is for"_ → if the repo has a startup profile (`startup/`: its marketing plan, Company, brand), `node specs/.bin/ak.mjs startup` lists the state of each section and the absolute paths: read the files when you plan or build, so the work fits who the product is for and why. Only the human creates the profile.
- _"expenses or income from an image, a statement or the human's words"_ → `node specs/.bin/ak.mjs finance` first (types and movements already there: never register a charge twice), then ONE `ak finance add -` with a JSON array, one object per row (`ak finance` shows the shape). Dates as `YYYY-MM-DD`: the image often has no year, so use this year (a date in the future is last year's); amounts as numbers; `concept` and `vendor` as the merchant reads; `purchaseType` an existing type or a new one that fits (it is created); `card` (last 4 digits) only if you know it, else ask the human once. Identical rows on one date are separate charges. They are marked "IA" in the app so the human reviews them; you never edit or delete a movement, rename a type or touch the budget: that is theirs.
- _"add the database to the views"_ (or: show, connect, see the tables of a database) → `node specs/.bin/ak.mjs databases add <url> [--name "…"]` (`postgres://`, `mysql://` or `sqlite:///absolute/path.db`), if the human gives no URL and the repo keeps it in an environment variable, `ak databases add --env DATABASE_URL` takes it from `.env` without you handling the password. `ak databases` lists what is there (never the URLs): add only what is missing. The human then sees its tables and rows in the app's **Bases de datos** view, read-only; you cannot read rows through the app, remove a database or see its URL.
- _"the human opened a browser next to your chat"_ → with Claude you have the `mcp__browser__*` tools, and they can have SEVERAL tabs open: call `tabs` to list them and pass `tab` (its number) to any tool; without it you act on the one they are looking at. `node specs/.bin/ak.mjs browser` explains it.
- _"an idea comes up while you work"_ → note it with `node specs/.bin/ak.mjs new requirement "Title"` instead of losing it or building it unasked; converting, discarding or deleting ideas is the human's call.
- _"the tool itself fails"_ → **Report a bug of Agent Kanban itself** (`ak report-bug`): only when the failure is of the TOOL: `ak`, its API, the board, the generated templates or the app, never a bug in the code of this repo (that is `ak new issue`). Search first with `ak report-bug-issues`; if it is already there, add to it with `ak report-bug-comment <id> "Text"` instead of reporting it twice. Report with `ak report-bug "Title" --steps "…" --expected "…" --actual "…"`: steps to reproduce, expected and observed. Do not investigate it, do not fix it and never change its state: the human decides in the Agent Kanban repo. If the command says no repo is configured, tell the human; do not look for another way.
- _"you learned something reusable while working"_ → when you finish a fase or a task, if you learned something reusable and not obvious, propose it as a skill with `node specs/.bin/ak.mjs new skill <folder> --reason "why"` (the `crear-skill` skill says how; it goes to a review stack, never straight to `.claude/skills/`). At most one per fase; if in doubt, don't.
- _"you work for this human"_ → they keep global **developer guides** (how they prefer to work, and mistakes to avoid). When the app launches you it already gives you a summary of the ones that apply, with the path of each full guide: follow them and `Read` the full guide when the summary is not enough. Otherwise consult them yourself with `node specs/.bin/ak.mjs memory --tags a,b` (absolute paths, split into `avoids` and `developer-preferences`), only when you create a spec, turn an idea into a spec, prepare a plan, create a project, fix a reported bug or develop software. When you finish a fase, or when the human corrects you, criticizes a decision or prefers something other than what you did, ask whether there is a reusable, not one-off lesson; first check with `ak memory` that no equivalent guide exists, then propose it with `node specs/.bin/ak.mjs new memory <file.md> --reason "why" --context "when it applies"` (`--target <group/file>` with the whole modified file to improve one). One memory proposal per fase; if in doubt, don't. You never write to the guides: the human approves.
<!-- agent-kanban:end -->
