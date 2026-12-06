---
title: "ADR 0003: Where the Universe boundary goes"
sidebarTitle: "0003 · Where the Universe boundary goes"
---

- Status: accepted (the sign-in limit below was accepted by the maintainer on 2026-11-28)
- Date: 2026-11-28
- Evidence: [measurements of 2026-11-28](/evals/universe-boundary-2026-11-28)

## Context

Universe (v0.2.0) must keep a CLI agent (`claude`, `codex`) inside its folders and its allowed domains, enforced by the
operating system. Two ways were possible:

1. **Configure each CLI's own sandbox** (Claude Code's Bash sandbox through `--settings`; Codex `sandbox_mode`).
2. **Wrap the whole CLI process** with [Sandbox Runtime](https://github.com/anthropic-experimental/sandbox-runtime) (`srt`), the
   library Claude Code builds its own sandbox on.

The plan expected both at once: `srt` outside and the CLI's sandbox inside as a second layer.

## What the measurements say

- **The CLI's own sandbox leaves holes.**
  - Claude Code's covers shell commands only. The built-in Read/Edit tools, hooks and MCP servers run outside it (documented, and shown by the Read tool test).
  - Codex `workspace-write` lets commands read the whole disk and write to `/tmp`: the canary leaked.
- **Wrapping the whole process works with both CLIs on macOS.**
  - Every attack failed, including Claude Code's built-in Read tool and the person's MCP servers.
  - Codex needs two fixes from outside: proxy URL on `127.0.0.1`, and `CODEX_CA_CERTIFICATE`.
  - Anthropic's own docs recommend this to put tools, hooks and MCP behind one boundary.
- **The two cannot be nested.**
  - On macOS, Seatbelt refuses a second profile (`sandbox_apply: Operation not permitted`).
  - On Linux, `srt` blocks nested user namespaces by default, and `srt` inside `srt` fails.
  - In both cases the inner commands fail closed, but they stop working.
- **Linux works but needs the host prepared.**
  - Ubuntu 24.04 must lift `kernel.apparmor_restrict_unprivileged_userns`; the bubblewrap AppArmor profile alone is not enough for `srt`.
  - Mandatory denies (`.git/hooks`, `.git/config`) cover only what exists at launch.
- **Overhead:** about 21 ms per spawn with the library, against 108–160 ms with the `srt` CLI.

## Decision

1. **The boundary is the whole CLI process,** wrapped with Sandbox Runtime used as a **library**:
   - `initialize` once per harness;
   - `wrapWithSandboxArgv` per turn, so the CLI is still spawned without a shell;
   - a per-turn `commandId`, so violations are attributed to the turn.

   Sandbox Runtime is pinned to an exact version and lives behind the `Confinement` Port.
2. **The CLI's own OS sandbox is off inside a universe,** because it cannot nest:
   - Claude Code: `--settings` with `sandbox.enabled: false`, so a person's user settings that turn it on do not break every command;
   - Codex: `-s danger-full-access`. Codex itself describes this mode as meant for "environments that are externally sandboxed".

   With `--dangerously-skip-universe` (no boundary), the v0.1 behaviour comes back: Codex gets its most restrictive equivalent sandbox.
3. **The second layer is the CLI's permission rules, where they exist.** *(Not added in 0.2.0: the whole-process boundary already blocks Claude Code's Read tool, so the rules would only change the text of the refusal.)*
   - Claude Code gets `permissions.deny` for `Read`, `Edit` and `Write` outside the universe and on protected paths. The model sees a clear refusal before the OS has to block it.
   - Codex has no in-process rules that work without its sandbox, so it has only the outer boundary. The docs say so.
4. **Each provider Plug declares what its CLI needs to start:**
   - Claude Code: write access to its account folder (`CLAUDE_CONFIG_DIR` or `~/.claude` plus `~/.claude.json`) and to a private `CLAUDE_CODE_TMPDIR`; domains `api.anthropic.com`, `claude.ai` and `platform.claude.com`.
   - Codex: write access to `CODEX_HOME`; domains `chatgpt.com` and `auth.openai.com`; the proxy on `127.0.0.1`; `CODEX_CA_CERTIFICATE` pointing at the system bundle.
5. **The provider's domains are always allowed** for a session of that provider. With no network, Claude Code retries forever.
6. **Protected paths copy Claude Code's list**, which is already reviewed by its maintainers:
   - in the project: `.git/hooks`, `.git/config`, the files that would turn the folder into a bare repository (`HEAD`, `objects`, `refs` at the top), `.vscode`, `.idea`, `.mcp.json`, the CLIs' own config folders (`.claude`, `.codex`, `.agents`) and `.pinux`;
   - in the home folder: shell startup files, `.gitconfig`, `.ssh`, `.aws`, `.gnupg`, `.kube`, `.config/gcloud`, `~/.pinux`;
   - other accounts' folders.
7. **Linux gap, mitigated:** after each turn the harness compares a fingerprint of the protected paths that did not exist at launch (`.git/hooks`, `.git/config`). A change emits `universe.violation` with `via: "post-turn-check"`.
8. **Detecting violations:**
   - network: the library's violation store, which records proxy denials reliably;
   - files: the error the tool returns (`Operation not permitted`/`EPERM` on macOS, `No such file or directory` for a hidden path on Linux);
   - the post-turn check (point 7).

   The macOS log store is not used for files: it missed the denial and carries unrelated noise.
9. **Fail closed with an actionable message:**
   - macOS needs nothing;
   - Linux needs `bubblewrap`, `socat` and `ripgrep`. On Ubuntu 24.04 or later it also needs the `sysctl` above, and the message says that it lifts the restriction for every program until reboot.

## Accepted limit: the agent can reach the sign-in of the account it runs on

The CLI process needs its credentials, so its children inherit the access:

- on macOS, every Claude Code account in the login Keychain (7 of 7 on the test machine) was reachable with `security`, and Claude Code's own sandbox does not stop it either;
- Codex's `auth.json` was readable;
- Seatbelt cannot close the Keychain without signing `claude` out, and blocking `/usr/bin/security` does not stop it.

The maintainer accepted this limit, to be documented in plain words, with these mitigations:

1. **The network only leads to the session's provider** (plus what the person opens). A stolen sign-in has nowhere to go.
2. **Other accounts' folders are protected** wherever the system allows it (files on Linux and for Codex; not the macOS Keychain).
3. **Claude Code gets permission rules** so its built-in tools do not read account folders.
4. **`pinux` warns when a broad domain is opened** (for example `github.com`), because a broad domain is a way out.
5. **Full isolation needs a container or a virtual machine.** It is outside 0.2.0 and the documentation says so.

## Consequences

- `@pinux/universe-srt` depends on `@anthropic-ai/sandbox-runtime` (exact version, Apache-2.0); its README states the beta status.
- CI needs a Linux job that lifts the userns restriction before the `Confinement` contract suite.
- Under Universe on macOS, tools that use Apple's TLS stack (`/usr/bin/curl`, Go CLIs such as `gh`) cannot verify TLS for allowed
  hosts. Universe will not open `trustd` (an exfiltration path). Documented as a limit, with the workaround of a tool that brings its own roots.
- The plan's U3 and A5, A6, A9 and A10 change accordingly.
