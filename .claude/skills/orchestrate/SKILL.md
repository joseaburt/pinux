---
name: orchestrate
description: Run the fases of a plan in parallel with the Agent Kanban orchestrator. Use when the user asks to run, launch or implement several fases at once ("in parallel", "with several agents", "all the independent fases"), or mentions the orchestrator, a run, one worktree per fase, or the Agents page. This skill only EXPLAINS how to do it from the app. There is no API for it and you cannot start a run yourself.
---

# Parallel runs with Agent Kanban

The app can implement **several fases of one plan at the same time**: one agent per fase, each in its own git worktree and branch (`ak/<plan>/<fase>`), started by a deterministic orchestrator that respects the dependencies and a cap of agents. Their branches are merged one at a time into an integration branch (`ak/<plan>/integracion`) after the repo's quality checks pass. When all the builders are merged, one more agent, the **verifier**, closes the run: it checks the whole integrated plan as a person would, fixes what fails and writes the manual test guide (`specs/<spec>/<plan>/QA.md`). The person who tests (QA) then tries the result from the plan's **Prueba manual** view, and **Dar por buena** delivers it.

**You cannot start, stop or inspect a run.** It is a button in the app and has no HTTP endpoint (an agent must not be able to launch agents). If the user asks you to "run these in parallel", do not try to emulate it with your own subagents or worktrees: help them prepare the plan, then tell them what to click.

If you ARE an agent launched by a run, this skill is not for you: follow `specs/AGENTS.md` > "Parallel runs".

**The agents of a run talk to each other in a shared room.** It is a log of what each one announces, reserves, decides and asks, plus facts the app publishes (who changed what, which merges it predicts will conflict). When the app predicts that two agents will collide, those two settle it between them: they warn each other, ask with a concrete proposal and note what they decide; with no agreement, or no answer in 10 minutes, whoever merges first wins and the other adapts. Nothing changes in what you do before the run: write the fases small and say what each one touches, so there is less to agree on. The room never changes the contract of an agent of a run (no `ak move`, `specs/` read-only, the final report).

## Preparing the plan (what you can do)

The orchestrator suggests the order from the text of the fase files, so write them for it:

1. Keep fases **small and independent**: one verifiable outcome each, finished and reviewed on its own.
2. Say what each fase touches. The proposal reads a task that creates a file by its path (`Create src/auth/login.ts`) as a file the fase owns, and two fases whose owned files overlap never run at the same time.
3. When a fase needs another one first, name that fase by its id in its tasks ("uses what `base-y-configuracion` creates"). The dependency is "merged first", not "finished first".
4. Settle the product decisions with the human before the run, in the plan README: the agents do not stop to ask, and only a real blocker (a product decision left open and expensive to undo, credentials only the human has, an irreversible action, something physical) makes one wait.
5. Say in each fase how it will be verified and what a person using the app will see: the agent verifies its own work against it.
6. Check the plan with `node specs/.bin/ak.mjs plan <spec> <plan>`: every fase to run must be `pending`.

## What to tell the human to do

1. Make sure the repo is a git repository on a branch (not a detached HEAD) with at least one commit, no merge or rebase in progress, and the `claude` CLI installed. Agents start from the **last commit**: commit or stash whatever they must see.
2. Open the plan's board and press **Ejecutar en paralelo**. Choose the fases, their dependencies and owned files ("Proponer orden con IA" drafts them from the fase files; review it), the number of agents at once (3 by default, 8 at most), the quality checks (detected from `package.json`; each applies only to the files it covers, so a branch that only changes documentation skips the code checks and says so), the budget, and a **setup command** such as `pnpm install --frozen-lockfile`: a worktree has no `node_modules` or `.env`, because git ignores them. Agents verify their work by running the app, so if it needs local ignored files (a `.env`), list them in `.worktreeinclude` at the repo root (`.gitignore` format; the dialog offers it when it finds `.env*` files, but it never creates it on its own because they may hold secrets). Only files git ignores are copied, before the setup command. Each agent also gets its own free port in `AGENT_KANBAN_APP_PORT` for its dev server, and `AGENT_KANBAN_ROOT` points to the main checkout.
3. Watch it in the **Agentes** page: a graph or a list of the agents with what each is doing. From there the human can pause, continue (with a message), stop, restart or take over any agent in a terminal, allow a tool it asked for, or continue with another account when one runs out of quota.
4. Agents verify their own fase (checks plus using the feature as a person would) and write a report with what they did, a plain summary for the user and what they verified. Their branches are merged on their own when the checks pass. A fase is done by its builders once they are merged; it moves to `revision` ("ready to try") only after the verifier delivers (step 5; if the run option is off, as soon as its builders are merged). Only a real blocker makes an agent wait; it shows up as a "Para ti" card with the question and a recommendation, and the human can answer it from there by talking to that agent. Nobody has to read code for the plan to move forward; whoever wants to can still open each agent's report and diff, or turn `autoMerge` off in the dialog to approve every integration from the monitor.
5. **The verifier closes the run** (a run option, on by default). It is a separate agent with its own context: it first writes the acceptance criteria from the spec and the plan and the guide from them, starts the app and follows that guide to the letter as a person would (a browser driver, the real app, real calls), fixing what fails with its own commits (through the same merge queue, a limited number of rounds). It does not run the full test suite: that happens after approval. The fases move to `revision` only when its guide is valid **and** the app has checked that the test version starts; if it does not start, it goes back to the verifier without bothering anyone.
6. **QA tries it from "Prueba manual"** in the plan. They do not need a branch, a folder or a command: **Probar** prepares the exact version to deliver in its own place outside the repo, starts it and opens it (and updates itself if an agent fixes something, so an old version is never tested). They follow the guide and mark each step **Funciona** or **No funciona** with a note and, if they want, a screenshot. A **No funciona** goes back on its own to the verifier (run still open) or becomes a correction fase in the plan that the human launches with one click (run already promoted); the step then asks to be tried again.
7. When every step works, **Dar por buena** (in plain words) promotes the integration as usual, moves the fases to `done` and switches the test version off. It does not wait for any suite: the full set of checks then runs in the background on what was promoted, and if something broke elsewhere an agent fixes it and its commits reach the branch on their own. **Promover…** in the monitor is still there for developers. The orchestrator writes a `BITACORA.md` entry. `done` is never automatic: only that button, or the human moving the fase, does it.

## Plans with feedback points

If the fases declare `## Puntos de feedback`, the run works differently: there is no verifier and no `QA.md`. Each agent stops at every point, the person reviews it from the app (the agent's chat on one side, its own app on the other) and approves, asks for changes or restarts from the last approved point; a fase is only integrated when all its points are approved. Everything in the plan is still the human's button; you only prepare the fases (every fase declares points, or none does) and tell them to run it.

## Rules that keep it honest

- A fase in a run is moved by the orchestrator, never by you. Do not `ak move` a fase an agent holds `in-progress`.
- Do not create `ak/*` branches or worktrees by hand, and never edit `.agent-kanban/` (run state, managed by the app). You may read `.agent-kanban/runs/<run>/run.json` and `agents/*/agent.json` to report what happened.
- A worktree is not a sandbox: it isolates branches and files, not the agent's process. Tell the human to review the diff, not to trust the isolation.
