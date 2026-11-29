# Writing a Plug

A Plug connects an implementation to a Port. Adding a provider means implementing a few Ports and passing the **contract suite**
of `@pinux/testkit`, the same one Claude Code and Codex pass. That is what makes providers interchangeable.

## The Ports a provider implements

| Port | Package | What it is for | Contract suite |
| --- | --- | --- | --- |
| `AccountProviderPort` | `@pinux/accounts` | Where an account lives, who is signed in, how to sign in, the clean environment, discovery | `accountProviderContract` |
| `UsageReaderPort` | `@pinux/accounts` | The quota windows and activity the CLI already stores | `usageReaderContract` |
| `AgentRuntimePort` | `@pinux/agents` | Run one turn with the CLI and classify its failures | `agentRuntimeContract` |
| `SessionMoverPort` | `@pinux/agents` | Carry a session between account folders (needed for the relay) | `sessionMoverContract` |

## A Plug

```ts
import { AccountProviderPort, UsageReaderPort } from "@pinux/accounts";
import { bind, definePlug } from "@pinux/harness";

export const myProvider = () =>
  definePlug({
    name: "my-provider",
    provides: [bind(AccountProviderPort, myAccountProvider), bind(UsageReaderPort, myUsageReader)],
  });
```

[`examples/03-custom-plug.ts`](../examples/03-custom-plug.ts) is a complete one, run in CI.

## Passing the contract

```ts
import { accountProviderContract } from "@pinux/testkit";

accountProviderContract("my-provider", async () => ({
  provider: myAccountProvider,
  loggedInDir, loggedOutDir, unrelatedDir, missingDir, // temporary folders with fake data
  discoverable: [loggedInDir, loggedOutDir],
  configEnvVar: "MY_CLI_HOME",
  sentinel: "SENTINEL-never-leaks", // planted in every credential file: it must never come out
}));
```

The runtime contract runs against a fake CLI (`FakeCli` in the testkit), so **no test ever calls a real model**.

## A Confinement Plug

A Plug of the `Confinement` Port makes the operating system enforce a universe on a process. It passes a battery of real attacks
(read and write outside, secrets, the project's own limits, links, a path swapped during the open, a shell and a grandchild, a
host that is not allowed, a direct connection that skips the proxy, a name lookup, odd arguments):

```ts
import { confinementContract } from "@pinux/testkit";

confinementContract("my-sandbox", async () => ({
  confinement: myConfinement,
  unavailable: myConfinementOnASystemThatCannotConfine, // it must refuse, never run the process free
}));
```

Three rules: `wrap` never returns a process that is not wrapped; `available()` starts a real empty process (a package check cannot see a
kernel that refuses the namespaces); and whatever the process stops reports as a violation. Judge writes by the disk, not by the
process's return code: on Linux a hidden folder is an empty layer, so a write into it "succeeds" and never reaches your disk.

## Rules every Plug follows

- **Never read, store or copy a credential.** Read only the visible identity. Detect a session by what exists, not by opening token files.
- **No shell.** Start programs with a list of arguments (`spawnLines` in `@pinux/agents`); the prompt goes through stdin.
- **Report, do not guess.** If a CLI left no usage, say why (`unavailable`), never an estimate.
- **Only recognized quota messages count as quota.** A process that dies for no reason is `unknown`.
- **Never overwrite a session's history.** Use `transferSession`: copy, advance, nothing to do, or fork.

## Events and errors

Add your own events by augmenting `EventMap` (see the [harness README](../packages/harness/README.md)); define your errors by extending
`PinuxError` with your own code union.
