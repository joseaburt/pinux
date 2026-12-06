# @pinux/accounts

The Accounts module for [`@pinux/harness`](../harness): register, enable, order and inspect the AI subscriptions
you own. Each account is a CLI config folder; the provider Plugs ([`@pinux/claude-code`](../claude-code),
[`@pinux/codex`](../codex)) know how to read each one.

> Personal use: subscriptions are for your own accounts, on your own machine. A product that serves other people
> should use API keys.

```bash
npm install @pinux/harness @pinux/accounts @pinux/claude-code @pinux/codex
```

```ts
import { Harness } from "@pinux/harness";
import { accountsModule, AccountsPort } from "@pinux/accounts";
import { claudeCode } from "@pinux/claude-code";

const harness = await Harness.create({ modules: [accountsModule()], plugs: [claudeCode()] });
const accounts = harness.get(AccountsPort);

// A folder where `claude` is already signed in…
await accounts.add({ provider: "claude-code", label: "work", configDir: "~/.claude-work" });
// …or a new one: the folder is created and the sign-in command comes back.
const { login } = await accounts.add({ provider: "claude-code", label: "side" });

await accounts.list();   // [{ id: "claude-code-work", order: 1, enabled: true, … }, …]
await accounts.health("claude-code-work"); // { loggedIn: true, identity: { email, plan }, problems: [] }
```

## What it does

| Method | Behavior |
| --- | --- |
| `add({ provider, label, configDir? })` | With a folder: validates it belongs to the provider. Without: creates `<home>/accounts/<id>` (`0700`) and returns the login command |
| `remove(id)` | Unregisters. **Never deletes the folder** |
| `list()` / `get(id)` | Accounts in preference order |
| `enable(id)` / `disable(id)` / `reorder(id, position)` | Change availability and order (1-based) |
| `health(id)` | Signed in?, identity, problems (`no-directory`, `no-login`, `not-writable`, `duplicate-identity`) |
| `loginCommand(id)` | Program, arguments and environment to sign in. Run it without a shell |
| `processEnv(id, base?)` | Clean environment for a child process of that account |
| `discover()` | Folders that look like accounts and are not registered |
| `usage(id)` | The 5-hour and 7-day windows as the CLI recorded them (`percent`, `resetsAt`, `expired`) and when (`fetchedAt`). If there is no reading: `{ status: "unavailable", reason }`. **Never estimated** |
| `activity(id)` | `{ sessions, lastActivityAt }` of the account's folder |
| `tokenUsage(id)` / `setTokenUsage(id, dict)` / `recordTokenUsage(id, model, delta)` | Tokens per model (`input`, `output`, `cacheRead`, `cacheWrite`). `set` overwrites (reset or import); `record` adds, safely across processes |

The default folders (`~/.claude`, `~/.codex`) are used only if you register them, and their environment never
carries `CLAUDE_CONFIG_DIR` / `CODEX_HOME` (setting it would move `.claude.json` and look signed out).

## Choosing an account: the pool

```ts
import { AccountPoolPort } from "@pinux/accounts";

const pool = harness.get(AccountPoolPort);
const lease = await pool.acquire({ provider: "claude-code" }); // { accountId, provider, env } or null
// run the CLI with lease.env … and tell the pool what happened:
await pool.reportLimit(lease.accountId, { kind: "limit", message: cliErrorText });
await pool.status(); // [{ id, state: "ready" | "warning" | "cooling" | "paused" | "disabled" | "logged-out", until?, cooldown?, … }]
await pool.pause("claude-code-work", new Date("2026-11-28T18:00")); // keep one for yourself
await pool.resume("claude-code-work"); // back now: { pause?, cooldown?, auth? } tells what was lifted
```

- **Round-robin, least recently used first.** `lastUsedAt` is written when an account is chosen, inside the state
  lock, so two simultaneous calls (even from two processes) get different accounts.
- **Above 75 % of a window goes to the end of the queue. It is never skipped for a percentage**, only after a real limit.
- **Cool-down until the reset time read from the CLI's message** (`detectQuota`, `parseResetTime`: formats seen in
  claude 2.1.318 and codex 0.166.0). Without a readable time: 30 min for a limit, 6 h for a billing problem,
  30 min for a signed-out account. The account comes back by itself. A `cooling` status says why in
  `cooldown: { kind: "limit" | "account", message? }` (`account` = unusable subscription, billing).
- **`resume` brings an account back now**: it lifts its pause, its cool-down and its signed-out hold (for example after
  paying an overdue bill). An account that is still unusable fails again and is set aside again.
- **Removing an account forgets its pool state and its tokens**, and a new account always starts clean, so a reused id
  never inherits a cool-down.
- `pin` always means that account (never replaced); `exclude` lists accounts to avoid.
- The strategy is a Port (`AccountSelectorPort`): add a Plug to replace the default.
- Events: `accounts.cooldown.started`, `accounts.cooldown.ended`, `accounts.paused`, `accounts.resumed`.

## Security

- No tokens are read, stored, copied or sent. Only the visible identity (email, organization, plan) is read.
- `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY` and `CODEX_API_KEY`
  are removed from every child environment, so a CLI never bills an API key by accident.
- A sentinel test plants fake credentials in every file and variable and checks they never appear in any output,
  event or state file.

## Writing a provider Plug

Implement `AccountProvider` and `UsageReader` and pass the contract suites from `@pinux/testkit` (`accountProviderContract`, `usageReaderContract`).
`isDirectory`, `pathExists`, `stripBillingEnv`, `normalizePath` and `slugify` are exported to help.

A window with `expired: true` has already reset: its `percent` is old and the real one is unknown.

Events: `accounts.added`, `accounts.removed`, `accounts.enabled`, `accounts.disabled`, `accounts.reordered`, `accounts.tokens.recorded`.
Errors: `AccountsError` with `ACCOUNT_NOT_FOUND`, `ACCOUNT_DUPLICATE`, `ACCOUNT_DIR_DUPLICATE`, `INVALID_LABEL`,
`INVALID_CONFIG_DIR`, `INVALID_POSITION`, `UNKNOWN_PROVIDER`, `DUPLICATE_PROVIDER`, `INVALID_TOKEN_USAGE`.

## More

[Concepts](https://joseaburt.github.io/pinux/concepts) · [Architecture](https://joseaburt.github.io/pinux/architecture) · [Writing a Plug](https://joseaburt.github.io/pinux/providers/writing-a-plug)

## License

MIT
