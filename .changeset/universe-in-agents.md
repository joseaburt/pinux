---
"@pinux/agents": minor
"@pinux/claude-code": minor
"@pinux/codex": minor
"@pinux/cli": minor
"@pinux/universe": patch
"@pinux/universe-srt": patch
---

Every session runs inside its universe. By default that is the working folder, read and write, with only the provider's own domains; `OpenOptions.universe` changes it and it is remembered with the session. Each turn goes through the `Confinement` Port, the CLI's own sandbox is turned off inside it (two sandboxes cannot nest), the child gets an environment without secrets, and what the boundary stops arrives as `universe.violation` events and in `TurnResult.violations`. `AgentRuntime` has a new `boundary()` method. `pinux chat` gets `--universe`, `--zone`, `--allow-domain` and `--dangerously-skip-universe --reason`.

BREAKING CHANGE for 0.1 users: the Agents module needs `universeModule()`, `nodeUniverse()` and a Confinement Plug (`universeSrt()`), or sessions must open with `universe: { unrestricted: { reason } }`. A session that could write anywhere before is now confined to its working folder.
