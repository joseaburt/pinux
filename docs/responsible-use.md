# Responsible use

pinux can run your **own** Claude Code and Codex subscriptions, several at once, and move a conversation from one to another when an
account reaches its limit. That is a personal tool. Read this before using it.

## The short version

- **Use it for your own accounts, on your own machine.**
- **A product that serves other people uses API keys.** Do not route other people's requests through subscription credentials.
- pinux never reads, stores, copies or sends credentials. Each account signs in with the CLI's own login.

## What the terms say (read on 2026-11-28)

From Anthropic's [Legal and compliance page for Claude Code](https://code.claude.com/docs/en/legal-and-compliance):

- Allowed: "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription."
- Not allowed: "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests
  through Free, Pro, Max, or Ultra plan credentials on behalf of their users." And: "developers may not collect, store, or intermediate
  Claude.ai credentials or session tokens."
- "Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK."
- "The Claude Code binary must not be modified." "Anthropic reserves the right to take measures to enforce these restrictions and may do
  so without prior notice."
- The page does not mention several accounts or rotating between them. Whether that is acceptable for you is **your** judgment of the
  plan you pay for.

See also [Use the Agent SDK with your Claude plan](https://support.claude.com/en/articles/15036540-use-the-agent-sdk-with-your-claude-plan):
with the plan's login, `claude -p` still counts against the subscription limits.

For **OpenAI Codex**, signing in with a ChatGPT account applies OpenAI's terms of use ([Codex help](https://help.openai.com/en/articles/11369540)).
No explicit rule about third-party tools using the plan programmatically was found. **This is not verified:** check OpenAI's current
terms before relying on the Codex Plug.

Terms change. These quotes are a snapshot, not legal advice.

## How pinux is designed to stay on the right side

- It launches the **official, unmodified binary** (`claude`, `codex`).
- **Each account signs in by itself**; pinux only copies conversation transcripts between your own folders, never credentials.
- API-billing variables (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`…) are removed from the child process, so a CLI never bills a key by accident.
- A test plants fake credentials everywhere and checks they never appear in any output, event or file pinux writes.

## Running an agent safely

Using your own subscriptions is one thing; letting an agent act on your machine is another. Since 0.2.0 an agent runs inside a
[universe](./security-model.md) by default. `--dangerously-skip-universe` removes it: use it only inside something already isolated
(a disposable container or virtual machine), and say why. On your own laptop it is almost never the right answer: open the one
folder the agent needs with `--zone` instead.

## What pinux does not do

It does not hide or add up the limits of an account, and it does not try to avoid detection. Moving to another account only happens
after a real limit (or when you pause one), and it is announced.
