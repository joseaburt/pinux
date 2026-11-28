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

Requires the `claude` CLI. The agent runtime (sessions) arrives in a later phase of v0.1.0.

## License

MIT
