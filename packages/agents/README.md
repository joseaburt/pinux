# @pinux/agents

The Agents module for [`@pinux/harness`](../harness): open a session with a CLI agent (Claude Code or Codex), send it
turns and read the answer as typed events. Every session runs on an account the
[`@pinux/accounts`](../accounts) pool picks, and every turn's tokens are recorded on that account.

```bash
npm install @pinux/harness @pinux/accounts @pinux/agents @pinux/claude-code
```

```ts
import { Harness } from "@pinux/harness";
import { accountsModule } from "@pinux/accounts";
import { agentsModule, AgentsPort } from "@pinux/agents";
import { claudeCode } from "@pinux/claude-code";

const harness = await Harness.create({ modules: [accountsModule(), agentsModule()], plugs: [claudeCode()] });
const session = await harness.get(AgentsPort).open({ provider: "claude-code", model: "haiku", cwd: process.cwd() });

for await (const event of session.send("Reply with one word: hello")) {
  if (event.type === "text.delta") process.stdout.write(event.text);
}
const turn = session.send("What did I ask before?");
console.log((await turn.result).text); // it remembers: same session
```

## What you get

| | |
| --- | --- |
| `open({ provider, cwd, model?, effort?, permissionMode?, systemPrompt?, accountId? })` | A session. Without `accountId` the pool picks the account; with it, that account is used and never replaced |
| `session.send(text, { signal? })` | A `Turn`: iterate it for events, or `await turn.result`. Messages sent together run one after the other. `signal` kills the CLI and what it started |
| `session.ref` | `{ provider, accountId, sessionId, started }`, serializable. `agents.resume(ref)` picks the session up again (also after a restart) |
| `agents.list()` | Remembered sessions (id, account, folder, title), newest first |

Events: `turn.started`, `text.delta` (a fragment), `text.completed` (a whole block), `tool.started`, `tool.completed`,
`usage` (this turn's tokens for a model), `turn.completed`, `turn.failed`.

`turn.result` never rejects. A failed turn is `{ ok: false, failure: { kind, message, resetsAt? } }` with
`kind` = `quota-limit`, `quota-account`, `auth`, `transient`, `aborted` or `unknown`. **Only recognized quota messages
count as quota**: a process that dies for no reason is `unknown` and does not set the account aside.

## Relay: the session does not stop

When the account of a session reaches its limit, is paused, is cooling down or is signed out **before** the turn, the next turn
continues **the same conversation** on another account of the same provider:

```ts
for await (const e of session.send("Keep going with the report")) {
  if (e.type === "account.relayed") console.log(`Switched account: ${e.from} → ${e.to} (this turn may be slower and cost more)`);
}
```

1. The pool sets the account aside (`reportLimit`) and picks another one (`acquire`, excluding the ones already tried).
2. The session is copied to that account, **verified and without ever overwriting history**: copy, advance, nothing to
   do, or **fork** with a new id when both copies had advanced (`continuity: "forked"`). Only transcripts move, never credentials.
3. If the turn failed before saying anything, the **same text** is sent again. If it was cut halfway, a continuation message carries
   what was already said. **A tool that was started without a result is treated as possibly executed**, and the message asks
   the agent to check the state before repeating it; one that finished is never repeated.
4. Without another account (or when the account is pinned with `accountId`) the turn ends with
   `failure: { kind: "no-account-available", earliestResetAt, pendingPrompt }`: it says when the first account comes back and
   gives your text back.

A turn is relayed at most once per account of the provider. Only one process follows a session at a time (a lock in the
state store). Cost of a relay: see [`docs/evals/relay-cost-2026-11-28.md`](../../docs/evals/relay-cost-2026-11-28.md); quality of the
continuation: [`docs/evals/relay-continuation-2026-11-28.md`](../../docs/evals/relay-continuation-2026-11-28.md).

## How it behaves

- A session **stays on its account** while the account has quota. A limit sets that account aside in the pool
  (until the reset time read from the CLI's message).
- **Tokens:** Claude Code reports the running total of the session, so the turn is the difference; Codex reports each
  turn. Both are recorded with `accounts.recordTokenUsage`. Codex has no cost: it is never shown as 0.
- **No shell.** The CLI is started with a list of arguments, in your `cwd`, with the account's environment (API-billing
  variables removed). The prompt goes through stdin, never in the command line.
- **Permissions are the CLI's own.** `permissionMode` (`plan`, `acceptEdits`, `bypassPermissions`) is passed on as it is
  (Codex: read-only, workspace-write, full access). Without one, the CLI's default applies: for Codex, read-only.
- Events on the harness bus (`agents.session.opened`, `agents.turn.started|completed|failed`) never carry text.

## Writing a runtime Plug

Implement `AgentRuntime` (`runTurn` yields normalized events and ends with `done`; `classify` says what kind of failure
some CLI text is) and pass `agentRuntimeContract` from `@pinux/testkit`. To make relay possible for a provider, also implement
`SessionMover` (`has`, `move`) and pass `sessionMoverContract`; `transferSession` implements the copy/advance/fork rules. `spawnLines`, `findExecutable` and
`createFailureClassifier` are exported to help.

## More

[Concepts](https://joseaburt.github.io/pinux/concepts) · [Architecture](https://joseaburt.github.io/pinux/architecture) · [Writing a Plug](https://joseaburt.github.io/pinux/providers/writing-a-plug)

## License

MIT
