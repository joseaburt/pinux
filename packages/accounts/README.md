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

## License

MIT
