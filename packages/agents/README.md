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
some CLI text is) and pass `agentRuntimeContract` from `@pinux/testkit`. `spawnLines`, `findExecutable` and
`createFailureClassifier` are exported to help.

## License

MIT
