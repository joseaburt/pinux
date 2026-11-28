---
"@pinux/accounts": patch
"@pinux/agents": patch
"@pinux/cli": patch
---

Recover an account that was set aside. `remove` forgets the account's cool-down, pause and tokens, and `add` always starts clean, so a reused id never inherits a cool-down. `AccountPool.resume` lifts the pause, the cool-down and the signed-out hold and returns what it lifted (`ResumeResult`); a `cooling` status carries `cooldown: { kind, message? }`. The relay reports a billing cool-down as `billing` and quotes the CLI's message. `pinux accounts resume` says what it lifted and `pinux accounts` shows `cooling (billing)`.
