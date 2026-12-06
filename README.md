# Pinux

> AI agents for your repository, built in the open. Start with **accounts that never stop you**: when one subscription runs out,
> the same conversation goes on in another one.

**Status: pre-1.0 (`0.x`).** The first release, `0.1.0`, is being prepared. Expect breaking changes until `1.0`. Node.js 22+.

## What is this?

A set of composable npm packages. The core, [`@pinux/harness`](./packages/harness), is a small framework (think Spring, for agents):
modules plug into it through **Ports** and **Plugs**. `0.1.0` ships the core plus the first module that uses it, **Accounts**, and
a CLI.

## Why?

If you pay for several Claude Code or Codex subscriptions, you know the cost of hitting a limit mid-task: stop, switch account, lose
the thread. pinux keeps the thread. It also shows how much of each account you have used, and does it as a reusable library, so
every agent product you build later does not solve accounts again.

## Quickstart (under 5 minutes)

You need Node.js 22+ and the `claude` (and/or `codex`) CLI **already signed in**.

```bash
npm install -g @pinux/cli
pinux accounts discover                              # account folders on this machine
pinux accounts add claude-code work --dir ~/.claude  # register one that is already signed in
pinux accounts                                       # state, usage of the 5 h and 7 d windows, activity
pinux chat --model haiku                             # talk to it
```

With a second account, the conversation continues there by itself when the first one reaches its limit:

```text
$ pinux accounts add claude-code personal --dir ~/.claude-personal
$ pinux chat
> Remember the word PINEAPPLE
ok
Switched account: claude-code-work → claude-code-personal. This reply may be slower and use more tokens.
> Which word?
PINEAPPLE
```

Since 0.2.0 the agent runs **inside a universe**: the folder you start in, with the network open only to its provider. The operating
system enforces it, and `pinux` says what it stops:

```text
universe: ~/proj (read-write) · 0 zones · network: provider only
blocked: read ~/.ssh/id_rsa
blocked: network example.com:443 — allow it with --allow-domain example.com
```

Open one more folder with `--zone ../shared:read`, or a host with `--allow-domain registry.npmjs.org`. Read the
[security model](https://joseaburt.github.io/pinux/universe/security-model) first: it says what this does **not** stop.

Prefer code? About 15 lines of TypeScript ([`examples/`](./examples), run in CI):

```ts
import { Harness } from "@pinux/harness";
import { accountsModule } from "@pinux/accounts";
import { agentsModule, AgentsPort } from "@pinux/agents";
import { claudeCode } from "@pinux/claude-code";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { universeSrt } from "@pinux/universe-srt";

const harness = await Harness.create({
  modules: [accountsModule(), universeModule(), agentsModule()],
  plugs: [claudeCode(), await nodeUniverse(), universeSrt()],
});
const session = await harness.get(AgentsPort).open({ provider: "claude-code", cwd: process.cwd(), model: "haiku" });
for await (const event of session.send("Reply with one word: hello")) {
  if (event.type === "text.delta") process.stdout.write(event.text);
}
await harness.stop();
```

## Packages

| Package | What it does |
| --- | --- |
| [`@pinux/harness`](./packages/harness) | The core: container, modules, Ports and Plugs, typed events, stable errors, safe state |
| [`@pinux/accounts`](./packages/accounts) | Register, order and pause accounts; usage windows and tokens per model; the pool that distributes work |
| [`@pinux/agents`](./packages/agents) | Sessions turn by turn with a CLI agent, on the account the pool picks, with the relay |
| [`@pinux/universe`](./packages/universe) | The universe of a session: folders, zones, allowed hosts, protected paths |
| [`@pinux/universe-srt`](./packages/universe-srt) | The Plug that makes the operating system enforce it, with Sandbox Runtime |
| [`@pinux/claude-code`](./packages/claude-code) | The Claude Code Plug |
| [`@pinux/codex`](./packages/codex) | The Codex Plug |
| [`@pinux/cli`](./packages/cli) | The `pinux` command |

Coming next: Memory (`0.3.0`), and more. See the
[roadmap](./specs/base-harness-nucleo-del-framework/README.md). `ui-library` is still a design brief.

## Docs

**[joseaburt.github.io/pinux](https://joseaburt.github.io/pinux)**: guides, reference of every package, architecture, decisions and evals.
The pages are in [`docs/`](./docs) and the site in [`website/`](./website) (Next.js + Fumadocs); preview it with `pnpm docs:dev`.

[Concepts](https://joseaburt.github.io/pinux/concepts) · [Security model](https://joseaburt.github.io/pinux/universe/security-model) · [Architecture](https://joseaburt.github.io/pinux/architecture) · [Writing a Plug](https://joseaburt.github.io/pinux/providers/writing-a-plug) ·
**[Responsible use](https://joseaburt.github.io/pinux/responsible-use)** (subscriptions are for your own accounts; products serving other people use API keys) ·
[CHANGELOG](./CHANGELOG.md)

## Principles

- **Hexagonal by design.** Ports and adapters, so every piece can be plugged in or out.
- **Tested, not trusted.** Unit, integration and e2e tests, contract suites per Port, evals for anything non-deterministic. Tests never call a real model.
- **Safe by default.** No credentials are read, stored or copied; a test plants fake ones and checks they never leak.
- **Incremental value.** [SemVer](https://semver.org/) releases; each one ships something usable.
- **Built in public.** Progress, decisions and mistakes are shared as they happen.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) first: workflow, commit convention and how to run the checks.

## License

[MIT](./LICENSE)
