# Pinux

> AI-powered software components for your repository, built in the open.

**Status: pre-alpha (`0.x`).** The foundations are in place; the first packages are being specified. Expect breaking changes until `1.0`.

## What is this?

A set of composable npm packages that bring AI agents into a code repository. The core is a **harness**: a small, framework-style foundation (think Spring, but for agents) that everything else plugs into through ports and adapters.

| Component | What it will do | Status |
| --- | --- | --- |
| `base-harness` | Agent framework core: accounts rotation, memory, skills, MCP, sandboxes | Design brief |
| `ui-library` | UI components for agent-driven apps | Design brief |

## Principles

- **Hexagonal by design.** Ports and adapters, so every piece can be plugged in or out.
- **Tested, not trusted.** Unit, integration and e2e tests, plus evals for anything non-deterministic.
- **Incremental value.** [SemVer](https://semver.org/) releases; each one ships something usable. See the [CHANGELOG](./CHANGELOG.md).
- **Built in public.** Progress, decisions and mistakes are shared as they happen.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first: it covers the workflow, commit convention and how to run the checks.

## License

[MIT](./LICENSE)
