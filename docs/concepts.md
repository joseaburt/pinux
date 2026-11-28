# Concepts

pinux is a set of npm packages for AI agents. The core, [`@pinux/harness`](../packages/harness), does nothing on its own:
everything useful is a **module** plugged into it. This page is the vocabulary and the six ideas behind it.

## The six principles

1. **Everything is a Plug.** The core only knows contracts (Ports). No provider, store or entry point is fixed in code.
2. **The Universe is the limit.** *(Planned for 0.2.0.)* An agent only sees the folder it is given.
3. **Evidence, not trust.** Nothing is done without a test; anything non-deterministic comes with an eval.
4. **You pay only for what you use.** Modules and their dependencies are optional: no Memory, no Memory code loaded.
5. **The person has the last word.** pinux suggests an account, a model, a change; you can decide otherwise.
6. **One programming model.** The TypeScript API, the CLI and (later) REST expose the same operations with the same names and errors.

## Glossary

| Term | What it is |
| --- | --- |
| `Harness` | The container. Validates modules and plugs, starts modules in dependency order, stops them in reverse. Like Spring's `ApplicationContext` |
| `Module` | A functionality with its Ports: Accounts, Agents… |
| `Port` | A typed contract. **In**: what a module offers (`Accounts`, `AccountPool`, `Agents`). **Out**: what it needs from outside (`AccountProvider`, `UsageReader`, `AgentRuntime`, `SessionMover`, `StateStore`) |
| `Plug` | An implementation of out Ports: Claude Code, Codex, the file store. A Plug can bring several Ports |
| `Account` | One subscription, kept in its own CLI config folder |
| `Session` / `Turn` | A conversation with an agent / one message and its answer |
| `Relay` | The same session continues on another account when its own cannot go on |
| `Pool` | Chooses which account to work with and keeps score of limits and pauses |

## What 0.1.0 ships

- `@pinux/harness`: container, module contract, Ports and Plugs, typed events, stable errors, a safe state store.
- `@pinux/accounts`: register, order and pause accounts; read quota windows and tokens per model; distribute work.
- `@pinux/agents`: sessions turn by turn with a CLI agent, on the account the pool picks, with the relay.
- `@pinux/claude-code` and `@pinux/codex`: the Plugs of each provider.
- `@pinux/cli`: the `pinux` command.

## What is not in 0.1.0

Universe (0.2.0), Memory (0.3.0), a model router, Plugs for API keys, REST/SDK for a frontend, Skills and MCP, and moving
a session from one provider to another. They are planned; see the [roadmap](../specs/base-harness-nucleo-del-framework/README.md).

Read next: [Architecture](./architecture.md) · [Writing a Plug](./writing-a-plug.md) · [Responsible use](./responsible-use.md)
