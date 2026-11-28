---
"@pinux/universe": minor
---

New package `@pinux/universe`: the model of the boundary an agent session runs in. A `Universe` is a folder, zones with three access levels (`none`, `read`, `read-write`), a list of allowed domains and the protected paths no zone can open. `Universes.resolve` builds it from the working folder, `.pinux/universe.json` and options; `Universes.check` and `assert` decide on the real path, so `..`, `~` and links cannot fool them. Errors are typed (`UNIVERSE_CONFIG_INVALID`, `UNIVERSE_ESCAPE`, `CONFINEMENT_UNAVAILABLE`) and the module emits `universe.resolved`, `universe.violation` and `universe.disabled`. It also defines the `Confinement` Port; enforcing the boundary on a process comes in a later release.
