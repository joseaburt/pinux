---
description: Start a spec in Agent Kanban from an idea (discovery, then the spec)
argument-hint: <idea in a few words>
---

Start a new spec for: $ARGUMENTS

Follow the `sdd` skill, steps 1 and 2, using `node specs/.bin/ak.mjs`:

1. Read `specs/AGENTS.md` if you have not this session, and `ak specs` to see what already exists.
2. Consult the developer guides that apply (`ak memory --tags a,b`; if the app launched you, the summaries are already in your prompt) before creating the spec. Do discovery: ask the human what they want, why, and what is out of scope. Ask in short rounds, not all at once.
3. Create the spec with `ak new spec "<title>"`, log the conversation with `ak say`, and write the spec's `README.md`. The human can watch it as a summary video that the app makes when they ask; you never generate it.
4. Stop. Show the human the spec path and ask whether to plan it. Do not create plans yet.
