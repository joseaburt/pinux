# @pinux/harness

Core of the pinux framework: a container that wires **modules** to **plugs** through typed **ports**,
with typed events, stable errors and a safe state store. It does nothing on its own; other packages
(`@pinux/accounts`, `@pinux/agents`…) are modules built on it.

```bash
npm install @pinux/harness
```

## Quickstart

```ts
import { Harness, bind, defineModule, definePlug, inPort, one, outPort } from "@pinux/harness";

interface Greeter { greet(name: string): string }
interface Voice { say(text: string): string }

const GreeterPort = inPort<Greeter>("hello.Greeter"); // what the module offers
const VoicePort = outPort<Voice>("hello.Voice");      // what the module needs

const HelloModule = defineModule({
  name: "hello",
  requires: [one(VoicePort)],
  provides: [GreeterPort],
  setup: (ctx) => ({
    provides: [bind(GreeterPort, { greet: (name) => ctx.plug(VoicePort).say(`Hello, ${name}!`) })],
  }),
});

const loud = definePlug({ name: "loud", provides: [bind(VoicePort, { say: (t) => t.toUpperCase() })] });

const harness = await Harness.create({ modules: [HelloModule], plugs: [loud] });
console.log(harness.get(GreeterPort).greet("Ada")); // HELLO, ADA!
await harness.stop();
```

This file is [`examples/00-hello-module.ts`](../../examples/00-hello-module.ts), run in CI.
Forget the plug and `Harness.create` fails before anything starts:

```
Module "hello" needs a plug for port "hello.Voice". Add one to Harness.create({ plugs: [...] }).
```

## Glossary

| Name | What it is |
| --- | --- |
| `Harness` | The container. `Harness.create({ modules, plugs, home? })` validates, builds and starts; `get(port)` returns an implementation; `stop()` shuts down in reverse order |
| `Module` | A functionality with its ports (`defineModule`). Declares `provides`, `requires`, `dependsOn`, and a `setup` that may return `start` / `stop` |
| `Port` | A typed contract identified by name. `inPort` = what a module offers; `outPort` = what it needs from outside |
| `Plug` | An implementation of out ports (`definePlug`): a provider, a store… |
| `Requirement` | How many plugs a module needs for an out port: `one`, `many` or `optional` |
| `EventBus` | `harness.events`: `on`, `off`, `onAny("accounts.*")`, `stream()`, `emit`. Payload strings are masked for secrets |
| `EventMap` | Interface of event names to payloads. Add yours by augmenting it (below) |
| `StateStore` | Port for persisted state (`read`, `write`, `update`). Default Plug: JSON files in the harness home |
| `HarnessError` | Every error, with a stable `code` (`MISSING_PLUG`, `MODULE_CYCLE`, `INVALID_STATE`…) |

## Typed events

```ts
declare module "@pinux/harness" {
  interface EventMap {
    "accounts.cooldown.started": { account: string; until: string };
  }
}

harness.events.on("accounts.cooldown.started", ({ account, until }) => { /* typed */ });
```

## State on disk

The harness keeps its data in `PINUX_HOME`, or `~/.pinux` (the `home` option wins over both).

- Folders are `0700`, files `0600`; writes are atomic and guarded by a lock across processes.
- Every file is `{ "version": n, "data": … }`. A file that does not match its schema throws `INVALID_STATE`
  with its path and is **never repaired or overwritten**.
- The harness never reads or stores credentials.

## Error codes

`DUPLICATE_MODULE` · `DUPLICATE_PLUG` · `DUPLICATE_PORT` · `MISSING_MODULE` · `MODULE_CYCLE` · `MISSING_PLUG` ·
`AMBIGUOUS_PLUG` · `INVALID_MODULE` · `UNKNOWN_PORT` · `MODULE_START_FAILED` · `MODULE_STOP_FAILED` ·
`HARNESS_STOPPED` · `INVALID_STATE` · `STATE_LOCKED` · `INVALID_KEY`

Why the container is hand-written: [ADR 0002](../../docs/adr/0002-dependency-container.md).

## More

[Concepts](https://joseaburt.github.io/pinux/concepts) · [Architecture](https://joseaburt.github.io/pinux/architecture) · [Writing a Plug](https://joseaburt.github.io/pinux/providers/writing-a-plug)

## License

MIT
