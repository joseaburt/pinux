# @pinux/cli

The `pinux` command: manage your AI subscriptions (Claude Code, Codex), see how much of each is used, and chat with an agent
that **keeps the same conversation going on another account** when yours runs out.

```bash
npm install -g @pinux/cli
```

> For your own accounts, on your own machine. A product that serves other people should use API keys.

## Quickstart

```text
$ pinux accounts discover                       # what is on this machine
claude-code  ~/.claude-work  signed in
  pinux accounts add claude-code work --dir ~/.claude-work

$ pinux accounts add claude-code work --dir ~/.claude-work
$ pinux accounts add claude-code personal       # new folder, opens the CLI's own sign-in

$ pinux accounts
#  ACCOUNT               STATE  5H        7D      DATA    SESSIONS
1  claude-code-work      ready  29% 1h46  11% 5d  now     119 · 13h ago
2  claude-code-personal  ready  48% 1d    51% 1d  51m ago 308 · 3h ago

$ pinux chat --model haiku
> Remember the word PINEAPPLE
ok
Switched account: claude-code-work → claude-code-personal. This reply may be slower and use more tokens.
> Which word?
PINEAPPLE
Session: 9c2f…  (resume with: pinux chat --resume 9c2f…)
```

## Commands

| Command | What it does |
| --- | --- |
| `pinux accounts` · `accounts list [--show-email]` | State, 5 h and 7 d usage (and when each resets), age of the data, sessions. Emails are masked unless `--show-email` |
| `accounts add <claude-code\|codex> <label> [--dir <folder>]` | With `--dir`: registers a folder where the CLI is already signed in. Without: creates a folder and opens the CLI's sign-in |
| `accounts remove <id> [--yes]` | Unregisters it and forgets its cool-downs and tokens. **Its folder is never deleted** |
| `accounts enable\|disable <id>` · `order <id> <position>` | Availability and preference order |
| `accounts pause <id> [--until HH:MM]` · `resume <id>` | Keep an account for yourself; sessions on it move to another. `resume` brings an account back now, also after a limit or a billing problem (`cooling (billing)`), and says what it lifted |
| `accounts discover` | Account folders on this machine that are not registered, with the command to add each |
| `usage [<id>] [--tokens]` | Quota windows and, with `--tokens`, tokens per model |
| `chat [--provider] [--model] [--effort] [--account <id>] [--resume <sessionId>] [--cwd] [--permission-mode] [--universe <folder>] [--zone <path:level>…] [--allow-domain <domain>…]` | A conversation. Text streams as it is written, tools get one short line, a relay is announced. `/exit` leaves, Ctrl+C stops a reply. `--account` pins an account (it is never replaced) |
| `sessions` | Sessions pinux remembers |

Global: `--home <dir>` (default `$PINUX_HOME` or `~/.pinux`), `--json` (read commands), `--help`, `--version`.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Fine |
| `1` | Error (the message says what to do) |
| `2` | Wrong usage |
| `75` | No account can take it. The message says when the first one comes back and gives your text back |
| `78` | The universe cannot be used: a bad `.pinux/universe.json`, or a system that cannot enforce it. The message says which file and field, or what to install |

## Output

- Tables fit 80 columns. Ids you must copy are never cut.
- No colors when `NO_COLOR` is set or when output is not a terminal.
- `--json` is stable: keys are never renamed (new ones may be added). `pinux accounts --json` returns, per account:
  `order, id, provider, label, enabled, state, until, window, percent, loggedIn, problems, identity, usage, activity, configDir`.

## The universe

`pinux chat` runs the agent inside a **universe**: by default the folder you start it in, read and write, with the network open only to the provider of the CLI. The operating system enforces it on the whole process (see [`@pinux/universe-srt`](../universe-srt)), so the agent's tools, hooks and MCP servers are inside it too.

```text
$ pinux chat
universe: ~/proj (read-write) · 0 zones · network: provider only
> read my ssh key
blocked: read ~/.ssh/id_rsa
blocked: network example.com:443 — allow it with --allow-domain example.com
```

- `--zone <path>:<none|read|read-write>` opens one more folder (repeat it). `--allow-domain <domain>` opens a host, or `*.domain` for its subdomains.
- `.pinux/universe.json` in the folder does the same for a project. A file cannot open a folder outside its own project: only an option can.
- The start line says where each allowed domain comes from. It warns when the project file adds domains and when you allow a host where anyone can host content (`github.com`, `*.vercel.app`…): data can leave to any account on it.
- `blocked:` lines show what the boundary stopped. Reads the CLI makes of its own surroundings (the folders of your `PATH`, `.gitconfig`…) are left out, and reads are capped per turn. `removed:` means the system could not stop a protected file from being created, so `pinux` deleted it.
- `--dangerously-skip-universe --reason "…"` runs with **no boundary at all**, and says so in red on every turn.
- The CLI needs its own sign-in, so the agent can reach it. The network is what keeps it from going anywhere; read the [limits](../universe-srt#known-limits).

## Security

No token is read, stored or printed. Emails are masked by default. The sign-in is the CLI's own, run with your terminal.

## Responsible use

Subscriptions are for your own accounts, on your own machine. A product that serves other people uses API keys. See [Responsible use](https://joseaburt.github.io/pinux/responsible-use) for what the providers' terms say.

## License

MIT
