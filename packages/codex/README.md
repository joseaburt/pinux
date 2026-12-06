# @pinux/codex

The Codex Plug for [`@pinux/accounts`](../accounts): lets pinux manage your `codex` subscriptions.

```ts
import { Harness } from "@pinux/harness";
import { accountsModule } from "@pinux/accounts";
import { codex } from "@pinux/codex";

const harness = await Harness.create({ modules: [accountsModule()], plugs: [codex()] });
```

- **Signed in?** Known only because `auth.json` **exists**. The file is never opened (it holds the tokens), so
  there is no email to show: the identity is "Codex session detected".
- **Sign in:** `codex login` with `CODEX_HOME` pointing at the account folder.
- **Usage:** the last `rate_limits` event in the newest rollout of `<CODEX_HOME>/sessions/YYYY/MM/DD/`. The window of 300 minutes is the 5-hour one and the window of 10 080 minutes the 7-day one. Checked against codex `0.169.0-alpha.11.1`.
- **Activity:** sessions are the `rollout-*.jsonl` files.
- **Discovery:** `~/.codex*` folders that have a `sessions/` directory.

- **Agent runtime:** `codex exec --json` (and `codex exec resume <id>` after the first turn). The session id is the
  `thread_id` Codex reports. The sandbox is the most restrictive one that matches the permission mode (default
  read-only). A "model not supported for a ChatGPT account" message is a configuration error, not a signed-out
  account. Set `PINUX_CODEX_BIN` or pass `codex({ bin })` to choose the program.

- **Relay:** moves `sessions/YYYY/MM/DD/rollout-…-<id>.jsonl` between account folders, keeping name and date folder. A fork rewrites only the `id` fields of the first line. `auth.json` is never touched.

Requires the `codex` CLI.

## Responsible use

Subscriptions are for your own accounts, on your own machine. A product that serves other people uses API keys. See [Responsible use](https://joseaburt.github.io/pinux/responsible-use) for what the providers' terms say.

## License

MIT
