# @pinux/claude-code

The Claude Code Plug for [`@pinux/accounts`](../accounts): lets pinux manage your `claude` subscriptions.

```ts
import { Harness } from "@pinux/harness";
import { accountsModule } from "@pinux/accounts";
import { claudeCode } from "@pinux/claude-code";

const harness = await Harness.create({ modules: [accountsModule()], plugs: [claudeCode()] });
```

- **Identity:** only `oauthAccount.emailAddress`, `organizationName` and `organizationType` from `.claude.json`
  (inside the folder, or `~/.claude.json` for the default `~/.claude`). Tokens are never read.
- **Sign in:** `claude auth login` with `CLAUDE_CONFIG_DIR` pointing at the account folder.
- **Usage:** the `cachedUsageUtilization` that Claude Code already writes in `.claude.json` (5-hour and 7-day windows). It refreshes only while that account works, and a reading that belongs to another account (the login changed) is discarded. No API is called.
- **Activity:** sessions are the `projects/*/*.jsonl` files.
- **Discovery:** `~/.claude*` folders that have a `projects/` directory (backups are skipped).

- **Agent runtime:** `claude -p --output-format stream-json --verbose --include-partial-messages`, with `--session-id`
  on the first turn and `--resume` after, and `--permission-prompts none` (nobody can answer a prompt in a headless
  turn). The prompt goes through stdin. `modelUsage` is the running total of the session, so the turn is the difference.
  Set `PINUX_CLAUDE_BIN` or pass `claudeCode({ bin })` to choose the program.

- **Relay:** moves `projects/<cwd-slug>/<id>.jsonl` and its helper folder between account folders. A fork rewrites only the exact `"sessionId"` field.

Requires the `claude` CLI.

## Responsible use

Subscriptions are for your own accounts, on your own machine. A product that serves other people uses API keys. See [Responsible use](https://joseaburt.github.io/pinux/responsible-use) for what the providers' terms say.

## License

MIT
