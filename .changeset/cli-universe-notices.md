---
"@pinux/cli": minor
"@pinux/agents": minor
"@pinux/universe": patch
---

`pinux chat` shows the universe it runs in. At the start of a session: one line with the folder, its level, the zones and the allowed network, a note when `.pinux/universe.json` adds domains, and a warning for hosts where anyone can host content. During the chat: `blocked:` lines for what the boundary stopped (with the option that would allow a host), `removed:` for what Linux could not stop from being created, and a red warning on every turn when it runs with no boundary. Exit code `78` for a universe that cannot be used. Agents resolves the universe when a session opens, so a bad file fails before the first message, and sends a `universe.ready` event. A bad domain in the project file now names the file.
