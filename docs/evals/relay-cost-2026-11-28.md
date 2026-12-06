---
title: "Measurement: what a relay costs (2026-11-28)"
sidebarTitle: "Relay cost"
---

`pnpm smoke:relay -- --provider claude-code --a <account A> --b <account B> --model haiku`

Two real Claude Code accounts (both `claude_pro`). Turn 1 on A, A paused, turn 2 continues the **same session** on B and remembers turn 1
(`account.relayed` with `reason: "paused"`, `continuity: "session-moved"`, same `sessionId`). A control session on B measures a normal
second turn.

| Turn on B | input | output | cacheRead | cacheWrite |
| --- | --- | --- | --- | --- |
| Relay turn (session moved from A, first turn on B) | 2 | 10 | 9 449 | **29 301** |
| Normal second turn (control) | 2 | 10 | 11 838 | 11 763 |

- The relay writes about **2.5×** more cache (+17.5 k tokens) because the other account has no cache for this session and the model has to
  reread it. Claude Code also says it regenerates the earlier *thinking*, which belongs to the account.
- The turn is correct (the answer was `PINEAPPLE`); the cost is in tokens and a few seconds, not in correctness.
- 4 short turns, haiku. Accounts and emails are not recorded. This is one measurement; it is the figure for the 0.1.0 release notes.
- Not measured: Codex (the installed CLI does not answer on this machine), and a relay caused by a real limit (it cannot be forced).
