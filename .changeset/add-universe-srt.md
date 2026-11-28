---
"@pinux/universe-srt": minor
"@pinux/universe": patch
---

New package `@pinux/universe-srt`: the `Confinement` Plug that makes the operating system enforce a universe on a process and everything it starts, with Sandbox Runtime pinned to an exact version. It closes the person's home, other homes, volumes and temporary folders unless the universe opens them, keeps protected paths and read-only zones closed for writing, and lets only the universe's domains out. If the system cannot enforce the boundary it throws `CONFINEMENT_UNAVAILABLE` and says what to install. `@pinux/universe`'s `Confinement.wrap` no longer takes a `commandId`: the Plug generates an unguessable one.
