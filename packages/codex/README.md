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
- **Discovery:** `~/.codex*` folders that have a `sessions/` directory.

Requires the `codex` CLI. The agent runtime (sessions) arrives in a later phase of v0.1.0.

## License

MIT
