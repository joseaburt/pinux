# @pinux/universe

The Universe module for [`@pinux/harness`](../harness): the folders, access levels and network domains an agent session may use.

> **This package is the first layer, not a sandbox.** It decides and explains: "is this path allowed, and why?", with clear
> errors before anything runs. It does not stop a process. The second layer, the operating system enforcing the same universe
> on a process and everything it starts, arrives in a later release behind the `Confinement` Port. Do not rely on `check` alone
> to contain an agent.

```bash
npm install @pinux/harness @pinux/universe
```

```ts
import { Harness } from "@pinux/harness";
import { nodeUniverse, universeModule, UniversesPort } from "@pinux/universe";

const harness = await Harness.create({
  modules: [universeModule()],
  plugs: [await nodeUniverse()],
});
const universes = harness.get(UniversesPort);

// With nothing else, the universe is the working folder, read and write, and no network.
const universe = await universes.resolve({
  cwd: process.cwd(),
  providerDomains: ["api.anthropic.com"],
});

await universes.check(universe, "src/index.ts", "write");
// { allowed: true, rule: "universe", reason: "the universe allows write", path: "/…/src/index.ts" }

await universes.check(universe, "../../etc/passwd", "read");
// { allowed: false, rule: "outside-universe", reason: "it is outside the universe (/…)", path: "/etc/passwd" }

await universes.check(universe, "~/.ssh/id_rsa", "read");
// { allowed: false, rule: "protected-path", reason: "protected: it holds credentials and secrets", … }
```

## Concepts

| Term                | Meaning                                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Universe**        | The folder an agent works in. Outside it, nothing exists for the agent. It can be `~` if you choose.                                                                                                                                                                                                    |
| **Zone**            | A folder with its own level: `none` (invisible), `read` or `read-write`. The most specific zone wins; the root counts as one.                                                                                                                                                                           |
| **Protected path**  | A path no zone can open: secrets (`~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`, `~/.config/gcloud`, `~/.pinux`), shell and Git startup files (readable, never writable) and, inside every writable folder, the project's own limits (`.pinux`, `.git/hooks`, `.git/config`), editor and CLI configuration. |
| **Allowed domains** | `example.com` or `*.example.com` (subdomains only). No IP addresses and no bare `*`.                                                                                                                                                                                                                    |

## The project file

`.pinux/universe.json` in the working folder (no search in parent folders):

```json
{
  "version": 1,
  "level": "read-write",
  "zones": [
    { "path": "docs", "level": "read" },
    { "path": "vendor", "level": "none" }
  ],
  "allowedDomains": ["registry.npmjs.org"]
}
```

- `level` is required when `zones` is not empty. Unknown fields are errors, so a typo cannot silently drop a rule.
- A project file can **narrow** the project folder and **add domains**. It cannot open a folder outside the project or a
  protected path: a cloned repository must not widen what your agent sees. Only an option or code can do that.
- The agent cannot edit this file: `.pinux/` is read-only inside every writable folder.

Precedence: options and code, then the project file, then the defaults.

## Running with no boundary

```ts
await universes.resolve({ cwd, unrestricted: { reason: "runs inside a disposable container" } });
```

It is explicit, needs a reason, and emits `universe.disabled`. It is never the default.

## Errors and events

Errors are `UniverseError` with a stable `code`:

| Code                      | When                                                                           |
| ------------------------- | ------------------------------------------------------------------------------ |
| `UNIVERSE_CONFIG_INVALID` | A file, option or domain cannot be used. `details` has the `file` and `field`. |
| `UNIVERSE_ESCAPE`         | `Universes.assert` found a path that is not allowed.                           |
| `CONFINEMENT_UNAVAILABLE` | This system cannot enforce a boundary (used by `Confinement` Plugs).           |

Events: `universe.resolved`, `universe.violation` (`Universes.report` emits it) and `universe.disabled`.

## What `check` does and does not do

- It resolves the **real** path first, so `..`, `~`, absolute paths and symbolic links cannot fool it. A link that points nowhere yet
  is followed to its target, because writing to it would create that file.
- It treats Unicode spellings of one name as one name, and ignores case where the file system does.
- It refuses to **write** a file that has more than one name (a hard link): it cannot tell where the write would land.
- It cannot prevent a race between the check and the use (a path swapped for a link in between). That is why the operating
  system, not this check, is the guarantee.

Windows is not supported.
