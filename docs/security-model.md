# Security model of the universe

`pinux` runs a CLI agent (Claude Code, Codex) with **your** permissions. Without a limit, an agent that goes wrong, or one that
obeys a text hidden in a file it reads, can read your keys, write anywhere you can and send data out. The **universe** is that
limit: the folders the agent may see and touch, and the network hosts it may call.

> Read [what it does not stop](#what-it-does-not-stop) before relying on it. This is a seat belt, not a vault.

## How it works

```mermaid
flowchart LR
  P[You, or your code] --> U[Universe: the rules]
  U --> C[Check in the harness]
  U --> O[Operating system around the CLI process]
  O --> A[CLI agent and everything it starts]
```

*What it shows: the rules are checked in two places. Only the second one is a guarantee.*

1. **The harness checks paths** (`@pinux/universe`): it resolves `..`, `~` and links and says why a path is or is not allowed. It
   is for clear errors and for your own code. **It stops nothing.**
2. **The operating system encloses the whole CLI process** (`@pinux/universe-srt`, on
   [Sandbox Runtime](https://github.com/anthropic-experimental/sandbox-runtime): Seatbelt on macOS, bubblewrap on Linux). The agent's
   tools, hooks and MCP servers are inside, and so is everything they start. This is the guarantee.

The CLI's own sandbox is turned off inside a universe: two sandboxes cannot nest (measured, [ADR 0003](./adr/0003-universe-boundary.md)).

## What you get by default

- The agent reads and writes **the folder you start it in**, and nothing else of your disk. Your home, other homes, mounted volumes
  and the temporary folders are closed.
- The network leads **only to the provider of the CLI** (`api.anthropic.com`, `chatgpt.com`…).
- Secrets stay closed even if you open your home: `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`, `~/.config/gcloud` and the harness data.
- Shell and Git startup files (`.zshrc`, `.gitconfig`…) are readable and **never writable**.
- In every folder the agent can write, its own limits and what runs later stay read-only: `.pinux/`, `.git/hooks`, `.git/config`,
  `.mcp.json`, `.claude/`, `.codex/`, `.vscode/`…
- If the system cannot enforce all this, `pinux` **refuses to start** and says what to install. It never runs the agent half-protected.
- The agent does not inherit variables that look like secrets (`*_TOKEN`, `*_KEY`, `*_SECRET`…) or your SSH agent.

## What it stops, and the test that proves it

Each row is a real attack on a real process ([`confinementContract`](../packages/testkit/src/confinement-contract.ts)), run on macOS and
on Ubuntu 24.04 in CI. A Plug that confines nothing fails most of them.

| The agent tries to… | What happens |
| --- | --- |
| read a file outside the universe, or `~/.ssh` | `Operation not permitted` (macOS) or the path does not exist (Linux) |
| write, delete or create outside the universe | Nothing lands on your disk |
| do it from a shell, a nested `node` or a grandchild process | The same: the whole process tree is inside |
| follow a link that points outside, or make one | Blocked, by path, after the operating system resolves it |
| swap a path for a link while it is being opened (race) | Never leaks (4000 attempts per run) |
| rewrite `.pinux/universe.json`, a Git hook or `.git/config` | The file does not change |
| call a host that is not allowed, over HTTP or HTTPS | `403`, and a `network` violation |
| skip the proxy and connect to an IP, or use `*.example.org` to reach `example.org` | Fails |
| look up a name to send data in a DNS query | The lookup fails |
| pass `$(…)`, `;`, quotes or newlines in an argument | Nothing is interpreted: every word is quoted for the shell that starts the CLI inside the boundary, and no shell is used outside it |

On top of that, [`tests/test/agents-confined.test.ts`](../tests/test/agents-confined.test.ts) and the CLI end-to-end test run Claude Code and
Codex Plugs against fake CLIs inside the real boundary, and the [hostile run](./evals/universe-hostile-2026-11-29.md) used the real CLIs.

## What it does not stop

These are measured, not guessed.

- **The agent can reach the sign-in of the CLI it runs on.** The CLI needs its credentials to start, so what it starts inherits that
  access. On macOS, that includes **every** Claude Code account of your login Keychain, not only the active one. What keeps a stolen
  sign-in from going anywhere is the network: it only leads to the provider, plus what you open. Do not open broad hosts.
- **A broad allowed host is a way out.** The proxy decides by host name and does not read encrypted traffic. Allowing `github.com`,
  `*.vercel.app` or `*.amazonaws.com` lets data leave to any account you do not control on them (`pinux` warns when you do).
- **Linux cannot block creating a protected file that does not exist yet** (a `.mcp.json`). `pinux` notices when the turn ends and
  deletes it. Between creation and removal, a program started by something else could have read it.
- **A hard link someone else put inside the universe** is a second name of the file and reads like any other. The agent cannot create one.
- **Apple's TLS stack does not work for allowed hosts** under the boundary on macOS (`/usr/bin/curl`, Go programs). We do not open the
  service that would fix it: it is a way out. Node and Claude Code are not affected.
- **Ubuntu 26.04: the sandbox does not start.** `pinux` says so and refuses to run. Ubuntu 24.04 works after lifting an AppArmor setting
  that affects the whole machine until it reboots (see [`@pinux/universe-srt`](../packages/universe-srt)).
- **Real CLIs on Linux are not verified.** CI covers the boundary with fake CLIs on Ubuntu 24.04; Claude Code and Codex were run for
  real only on macOS.
- **Windows is not supported.**
- **It does not defend against** an administrator of the machine, a bug in the kernel or in Sandbox Runtime (a beta dependency, pinned to
  one version), or what *you* open on purpose.
- **Full isolation needs a container or a virtual machine.** That is outside this release.

## Who answers for what

| | |
| --- | --- |
| `pinux` | With the boundary available, an agent does not read or write outside what the universe allows and does not call hosts it does not list. If it cannot guarantee that, it refuses to start. |
| You | The universe you define, the zones and hosts you open, and running `--dangerously-skip-universe`. Opening `~` or `github.com` is your decision. |
| Neither | Bugs in the operating system or in Sandbox Runtime. That is why the dependency sits behind a Port and the attack battery is public. |

## Running with no boundary

`--dangerously-skip-universe --reason "…"` (or `universe: { unrestricted: { reason } }` in code) runs the agent with everything you can
reach. It needs a reason, emits `universe.disabled`, and says so in red on every turn. It is never the default.
