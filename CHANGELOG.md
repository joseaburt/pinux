# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A documentation site (`website/`, Next.js and Fumadocs, pages in `docs/`), published on GitHub Pages: quickstart, guides for accounts, sessions, the relay and the universe,
  a reference page per package and for the `pinux` command, and the architecture, ADRs and evals.

### Fixed

- `@pinux/accounts`: removing an account now forgets its cool-down, pause and tokens, and a new account always starts clean, so
  an account registered again with the same name no longer inherits a 6 h billing cool-down. `resume` brings an account back from a
  cool-down or a signed-out hold too (not only from a pause) and returns what it lifted; a `cooling` status says whether it was a
  usage limit or a billing problem.
- `@pinux/agents`: an account set aside for billing is reported as `billing` (not "cooling down after a limit"), and the turn's
  error quotes what the CLI said.
- `@pinux/cli`: `accounts resume` says what it lifted (or that nothing held the account); `accounts` shows `cooling (billing)`.

### Security

- `@pinux/accounts`: the CLI message a cool-down keeps is masked before it is stored in `state/accounts/pool.json`, and again
  when `status()` and `resume()` hand it out, so a token in what the CLI said no longer reaches the disk or the caller.

## [0.1.0] - 2026-11-28

First release. The core of the framework, the Accounts module, sessions with the relay, the two provider Plugs and the `pinux`
command. Each package has its own changelog; this one tells the story of the release.

### Added

- `@pinux/harness`: the container (`Harness`), modules, Ports (in and out) and Plugs, typed events, stable errors, secret masking and a
  file state store (atomic, locked across processes, `0700`/`0600`, never repaired when invalid).
- `@pinux/accounts`: register, remove, enable, disable, order and pause accounts; sign-in commands and clean environments; usage of
  the 5 h and 7 d windows and activity as each CLI recorded them (never estimated); tokens per model; the **account pool** (round-robin by
  least recently used, accounts above 75 % last, cool-downs read from the CLI's limit messages, replaceable selector).
- `@pinux/agents`: sessions turn by turn with a CLI agent, on the account the pool picks, with typed events, classified failures and
  tokens recorded per turn; the **relay**: when the account is at its limit or paused, the same session continues on another account
  of the same provider (verified copy, never overwrites history, forks when both copies advanced), without repeating a tool that may
  have run.
- `@pinux/claude-code` and `@pinux/codex`: the Plugs of each provider (account provider, usage reader, agent runtime, session mover).
- `@pinux/cli`: the `pinux` command (`accounts`, `usage`, `chat`, `sessions`), exit codes `0`/`1`/`2`/`75`, `--json`.
- Contract suites per Port in `@pinux/testkit` (private), fake `claude` and `codex` CLIs, a sentinel test that fake credentials never
  leak, and the `relay-continuation` eval.
- Documentation: concepts, architecture, writing a Plug, responsible use; runnable examples; TSDoc on every public declaration.

### Known limits

- macOS and Linux. Windows is not guaranteed.
- Subscriptions are for your own accounts, on your own machine; a product that serves other people uses API keys (see
  [Responsible use](https://joseaburt.github.io/pinux/responsible-use)).
- Codex was verified with fake CLIs and measured formats only: the installed `codex` did not answer on the machine used for the
  real checks. The Codex terms of use are not verified.
- A relay costs more tokens on the first turn on the new account (measured: about 2.5x the cache written by a normal turn).
- Moving a session from one provider to another is not supported.

### Added

- Project foundations: contribution rules, community files and CI.

[Unreleased]: https://github.com/joseaburt/pinux/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/joseaburt/pinux/releases/tag/v0.1.0
