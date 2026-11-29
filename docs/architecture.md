# Architecture

One idea per diagram.

## Where pinux sits

The harness is the core; products are built on it; providers plug in below.

```mermaid
flowchart LR
  P["Your product<br/>or the pinux CLI"] --> H["Harness + modules"]
  H --> V["Providers<br/>Claude Code · Codex"]
```

## A module is hexagonal

Entry points and providers are Plugs; the module only sees Ports.

```mermaid
flowchart LR
  subgraph in["In Plugs"]
    SDK["TypeScript API"]
    CLI["pinux CLI"]
  end
  in --> PI["In Port"] --> M["Module"] --> PO["Out Port"]
  PO --> out["Out Plugs<br/>Claude Code · Codex · files"]
```

## Which package may import which

`dependency-cruiser` rejects any other arrow (`pnpm arch:check`).

```mermaid
flowchart LR
  cli --> agents --> accounts --> harness
  cli --> accounts
  agents --> universe --> harness
  plugs["claude-code · codex"] --> agents
  plugs --> accounts
  srt["universe-srt"] --> universe
```

*What it shows: `universe` knows only the core. The Plug that encloses a process depends on it, never the other way round.*

## How the harness starts

The harness checks everything before anything runs, then starts in dependency order and stops in reverse.

```mermaid
flowchart TB
  C["Harness.create"] --> V{"Plugs, modules,<br/>cycles OK?"}
  V -- no --> E["Error with its code<br/>says what to add"]
  V -- yes --> S["setup in order"] --> R["start in order"] --> U["harness.get(Port)"]
  U --> X["stop in reverse order"]
```

## One turn, and the relay

A session stays on its account while it has quota. When the account cannot take the turn, the same conversation moves.

```mermaid
sequenceDiagram
  participant You
  participant Agents
  participant Pool
  participant A as Account A
  participant B as Account B
  You->>Agents: session.send(text)
  Agents->>A: run the CLI (resume the session)
  A-->>Agents: "usage limit reached"
  Agents->>Pool: reportLimit(A), acquire(not A)
  Pool-->>Agents: B
  Agents->>B: copy the session (verified, never overwrites)
  Agents->>B: run the CLI (resume), text or continuation
  B-->>You: the answer, with account.relayed
```

## A turn inside a universe

```mermaid
flowchart LR
  O[agents.open] --> R[Resolve the universe]
  R --> N[Ask the runtime what its CLI needs]
  N --> W[Confinement wraps the process]
  W --> S[spawn the CLI, no shell]
  S --> V[Violations: events and result]
```

*What it shows: the universe is resolved when the session opens (a bad file fails before the first message) and each turn is wrapped.
If a layer cannot be set up, nothing runs.*

## Moving a session never overwrites history

```mermaid
flowchart TB
  Q{"Is the session<br/>in the destination?"}
  Q -- no --> C["copy"]
  Q -- "it is a prefix of the source" --> A["advance"]
  Q -- "the source is a prefix of it,<br/>or identical" --> N["nothing to do"]
  Q -- "both advanced" --> F["fork: a new id,<br/>nothing is overwritten"]
```

Related decisions: [ADR 0001, build tooling](./adr/0001-build-tooling.md) · [ADR 0002, the container](./adr/0002-dependency-container.md).
