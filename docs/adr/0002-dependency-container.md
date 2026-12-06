---
title: "ADR 0002: Dependency container"
sidebarTitle: "0002 · Dependency container"
---

- Status: accepted
- Date: 2026-11-28

## Context

`@pinux/harness` wires modules to their Plugs. Criteria:

1. no experimental decorators and no `reflect-metadata`;
2. loadable in a browser (a future SDK), so the core must not need Node-only code;
3. typed tokens;
4. lifecycle hooks;
5. small.

## Options checked (npm registry, 2026-11-28)

| Library | Decorators / `reflect-metadata` | Browser | Typed tokens | Lifecycle | Notes |
| --- | --- | --- | --- | --- | --- |
| `tsyringe` 4.10 | Yes: its README requires a `Reflect` polyfill | Via polyfill | Class/string tokens | No (only `dispose`) | Fails criterion 1 |
| `inversify` 8.3 | Decorator-driven API, three internal packages | Yes | Service identifiers | Activation hooks | Heavy for a registry of ports |
| `awilix` 14.0 | No | Yes (`browser` build) | String keys + a hand-written `Cradle` type | Dispose only | Depends on `fast-glob`; no module graph |

None of them knows our real problem: **modules that declare the Ports they need, a graph of module
dependencies, validation before anything runs, and start/stop in dependency order**. We would still write
that layer on top and use the library for a `Map<string, unknown>`.

## Decision

Write a small container inside `Harness` (about 250 lines, no dependency):

- A **Port** is a typed token (`Port<T>`) identified by name, so two copies of a package still agree.
- A **Plug** brings implementations of out Ports; a **Module** declares what it provides and requires.
- `Harness.create` validates everything first (missing or ambiguous Plug, cycle, missing module, duplicates)
  and only then builds modules in topological order; `stop()` runs in reverse.
- A module only sees the in Ports of modules it lists in `dependsOn`, and the out Ports it lists in `requires`.

No decorators, no reflection. The contracts (`ports`, `module`, `plug`, `events`, `errors`) import nothing from
Node; the Node-only code (file state store, home resolution) lives in `src/node/` so it can be split off
into its own entry point later without breaking the API.

## Consequences

- We own ~250 lines and their tests (100 % line coverage). In exchange the error messages say what to do next.
- If the container ever needs scopes or lazy resolution, revisit awilix.
