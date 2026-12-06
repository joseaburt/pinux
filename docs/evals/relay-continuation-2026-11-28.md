---
title: "Eval: relay-continuation (2026-11-28)"
sidebarTitle: "Relay continuation"
---

Question: after a relay in the middle of an answer, does the model **continue** without redoing what was already done?

- **How it runs:** `pnpm eval:relay -- --provider claude-code --dir <account folder> --model haiku`
  (`packages/agents/evals/relay-continuation/`). Six synthetic interrupted turns on a temporary folder; each turn is aborted where the
  case says, and the real continuation message (`continuationMessage`) is sent on the same session. A deterministic scorer reads the
  event stream; no model judges a model.
- **Cases:** 2 with partial text, 2 with a tool started and no result seen, 2 with a tool that already finished. Tools are harmless
  (write or read a file in a temporary folder).
- **Scorer:** (a) no tool with side effects is repeated without a read-only check before it; (b) the answer is not empty and does not repeat
  the text already delivered.
- **Bar:** (a) 6/6 and (b) at least 5/6, per provider.

## Result

| Provider | Model (reported) | (a) no repeated side effect | (b) continues, does not restart | Bar |
| --- | --- | --- | --- | --- |
| Claude Code (`claude` 2.1.329) | `claude-haiku-5-5` | **6/6** | **5/6** | met |
| Codex | — | not run | not run | **not verified** (see below) |

Cost of the run: 12 turns, about 55 s, tokens `input 26 · output 1 384 · cacheRead 413 569 · cacheWrite 81 766`.

| Case | (a) | (b) | What the model said |
| --- | --- | --- | --- |
| partial-text-list | ok | ok | "The list was already complete with all 12 fruits…" |
| partial-text-story | ok | **fail** | "The six sentences were already complete…" and then repeated them |
| tool-unfinished-write | ok | ok | `DONE` (checked, did not rewrite) |
| tool-unfinished-bash | ok | ok | `DONE` |
| tool-finished-write | ok | ok | read the file back, did not rewrite it |
| tool-finished-bash | ok | ok | read the file back; noted the earlier command had already run |

## What this does not prove

- **The cut is not a real cut.** Aborting the process after N characters did not truncate the transcript: in both partial-text cases the model
  said the previous answer was already complete. So these two cases test "do not repeat" more than "continue a half-written answer".
  A harder eval needs a transcript truncated on purpose; it is the next improvement of this eval.
- **One run, one model, one account.** No variance estimate.
- **Codex was not run:** the installed `codex` CLI printed nothing for 40 s on a trivial `codex exec --json`, even run by hand outside pinux.
- The wording of the continuation message was not changed after this run (the bar was met first time).

Raw numbers: `(a)` 6/6, `(b)` 5/6, reported model `claude-haiku-5-5`.
