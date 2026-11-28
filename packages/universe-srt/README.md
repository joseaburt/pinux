# @pinux/universe-srt

The second layer of [`@pinux/universe`](../universe): the operating system enforces a universe on a process and everything it
starts. It is a `Confinement` Plug built on
[Sandbox Runtime](https://github.com/anthropic-experimental/sandbox-runtime) (Seatbelt on macOS, bubblewrap on Linux).

> **Beta dependency.** Sandbox Runtime is a research preview and its configuration may change. This package pins it to an exact
> version and keeps it behind the `Confinement` Port, so it can be replaced without touching the rest. It is not a defence
> against an administrator of the machine or a bug in the operating system kernel.

```ts
import { createSrtConfinement } from "@pinux/universe-srt";

const confinement = createSrtConfinement();

const status = await confinement.available();
if (!status.available) console.error(status.missing); // what to install, one line each

const confined = await confinement.wrap(
  { command: "my-cli", args: ["--flag"], cwd: universe.root, env: { PATH: process.env.PATH } },
  universe, // from `Universes.resolve`
  { needs: { read: ["/opt/my-cli"], write: ["/home/ana/.my-cli"] } },
);
// Start `confined.spec` with `spawn` (no shell). It cannot read, write or call more than the universe allows.
const violations = await confined.finish(); // what the boundary stopped
await confinement.dispose(); // when the harness stops
```

## What it enforces

| | Rule |
| --- | --- |
| **Write** | Only the universe's root (when `read-write`), its `read-write` zones and what the CLI says it `needs.write`. Protected paths and `read` or `none` zones stay closed even inside them. |
| **Read** | The person's home, other homes, mounted volumes and temporary folders are closed; the universe, its zones and `needs.read` are opened again. System folders stay readable, because a process cannot start without them. `none` zones and secrets inside the root stay closed. |
| **Network** | Closed, except the universe's domains. Traffic goes through a proxy on this machine that checks the **host name** of every connection; everything else (a direct connection to an IP address, a tool that ignores the proxy variables, a name lookup) cannot leave. An empty list means no network. |
| **Process tree** | The shell, a nested `node` and any grandchild are inside the boundary too. |
| **Command line** | Words are quoted for the shell Sandbox Runtime starts inside the boundary, so nothing in them can be read as syntax. The environment is the caller's: nothing is inherited from this process. |

If the system cannot enforce the boundary, `wrap` throws `CONFINEMENT_UNAVAILABLE` and never returns a process that is not wrapped.

## Requirements

- **macOS:** nothing to install.
- **Linux:** `bubblewrap`, `socat` and `ripgrep`. On Ubuntu 24.04 and later, user namespaces are restricted by AppArmor and the
  sandbox does not start until you lift it:

  ```bash
  sudo apt install bubblewrap socat ripgrep
  sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
  ```

  The second command lifts the restriction for **every** program on the machine until the next reboot. Loading the bubblewrap
  AppArmor profile alone is not enough for Sandbox Runtime (measured on GitHub's `ubuntu-24.04`).
- **Windows:** not supported.

## The network, in detail

- `example.org` allows that host on every port; `*.example.org` allows its subdomains but **not** `example.org` itself, and never
  a look-alike such as `badexample.org` or `example.org.evil.test`.
- A blocked HTTP request gets `403 Connection blocked by network allowlist`; a blocked HTTPS one fails to open its tunnel with
  `403`. Both are reported by `finish()` as `network` violations with `via: "proxy"`.
- The proxy decides by the host name the client asks for and does not read encrypted traffic. A broad domain such as
  `github.com` can therefore be a way out (domain fronting, or an account you control on that service). Allow only what a
  session needs.
- A process that does not use the proxy variables (plain `ssh`, most database drivers) cannot reach even an allowed host.

## Known limits

These are measured, not guessed: see [ADR 0003](../../docs/adr/0003-universe-boundary.md) and the
[measurements](../../docs/evals/universe-boundary-2026-11-28.md).

- **The CLI's own sign-in is within reach.** The process needs its credentials to start, so what it starts inherits that
  access. The network only leads where the universe allows, which is what keeps a stolen sign-in from going anywhere.
- **Hard links.** The boundary decides by path. A hard link that someone else put inside the universe is a second name of
  the file and reads like any other file. The process cannot create one to something it cannot read.
- **Two sandboxes do not nest.** The CLI's own sandbox does not start inside this one, so a Plug turns it off inside a universe.
- **Linux cannot block creating what does not exist yet.** A protected file that is missing (a `.mcp.json`, a `.claude`
  folder) can be created inside the project, because the system has nothing to deny. `finish()` looks again when the process ends
  and reports what appeared as a `post-turn-check` violation, so the caller can remove it. On macOS the system blocks it.
- **Ubuntu 26.04.** The sandbox does not start there, even with both AppArmor restrictions lifted. `available()` starts a real
  empty process once and says so, instead of failing every process later. Ubuntu 24.04 works.
- **macOS and Apple's TLS stack.** Tools that verify certificates through the system (`/usr/bin/curl`, Go programs such as `gh`)
  cannot verify TLS for an allowed host. Opening that path would be an exfiltration route, so it stays closed. Node and Claude
  Code bring their own roots and work.
- **Ports that ignore the proxy.** Plain `ssh` and most database drivers cannot reach an allowed host, because they do not use
  the proxy variables.

## Writing another Plug

Run `confinementContract` from `@pinux/testkit` against it. It is a battery of real attacks on real processes: reading and writing
outside, secrets, the project's own limits, links, a path swapped while it is opened, shells and grandchildren, a local server,
odd arguments and the environment. A Plug that confines nothing fails most of it.
