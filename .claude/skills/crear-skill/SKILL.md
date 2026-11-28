---
name: crear-skill
description: Draft a new agent skill (or an improvement to an existing one) and send it to the Agent Kanban review stack with `ak new skill`. Use when the user asks to create, write, draft or propose a skill ("make a skill for X", "turn this into a skill", "crear una skill", "propón una skill"), when you want to improve a skill in `.claude/skills/`, or when you finished a fase or task and learned something reusable and non-obvious worth keeping. Never writes to `.claude/skills/` directly.
---

# Create a skill for this repo

A skill is a folder with a `SKILL.md` (YAML frontmatter + instructions) and optional `references/`, `scripts/` and
`assets/`. Agents load it on demand: at start they only see its `name` and `description`; the body is read when the
skill is used, and the extra files only when the body points to them. In this repo skills are **proposed, not
installed**: you draft one in a temporary folder and `ak new skill` sends it to a review stack; the human reads it in
the app's Skills page and approves, edits or rejects it. Only then does it land in `.claude/skills/`.

## Rules

- **Never write, edit or delete anything under `.claude/skills/` yourself**, and never copy a draft there. The only way
  in is `ak new skill` and the human's approval.
- **Draft outside `.claude/skills/`**: in a fresh temporary folder (`mktemp -d`), never inside the repo's skills folder
  (a file there is loaded by every agent at once, reviewed or not).
- **One skill per proposal, and only if it is worth it.** Reusable, not obvious to a capable agent, and true beyond the
  task at hand. If you doubt, do not propose. From a fase, at most one per fase.
- Approving, editing, rejecting and installing are the human's call. You cannot approve your own proposal.

## Steps

1. **Check what exists.** `node specs/.bin/ak.mjs skills` lists the skills of the repo and `ak skill <name>` shows one;
   `ak skill-proposals` lists the proposals already waiting. If one covers the topic, propose an **improvement** to it
   (`--target <name>`, same folder name) instead of a new skill. A proposal whose description looks like an existing
   skill or proposal is rejected on arrival.
2. **Gather the real material.** Write from what you did and verified (commands that worked, the pitfall you hit, the
   repo's conventions), not from what "sounds right". Point to the files that are the source of truth instead of
   copying them.
3. **Create the draft folder**, named exactly like the skill:

   ```bash
   draft="$(mktemp -d)/my-skill" && mkdir -p "$draft"
   ```

4. **Write `$draft/SKILL.md`** (format below). Long material (API tables, examples, schemas) goes in
   `$draft/references/<topic>.md`, linked from the body with one line saying when to read it.
5. **Re-read it as a newcomer**: would an agent that never saw this conversation know when to use it and what to do?
   Remove everything it already knows.
6. **Propose it**:

   ```bash
   node specs/.bin/ak.mjs new skill "$draft" --reason "what it saves and where it came from"
   # improving an existing skill:   --target <name>
   # from a fase (one per fase):    --spec <spec> --plan <plan> --fase <fase>
   ```

7. Tell the user it is **pending review** in the Skills page (the id is in the output; `ak skill-proposals <id>` shows
   its status, or why it was rejected). Do not retry a rejected proposal with a reworded description: read the reason.

## The `SKILL.md` format

```markdown
---
name: my-skill
description: What the skill does, and when to use it (the situations and the words a user would say).
---

# Title

Short instructions: the steps, the commands, the rules, and the pitfalls.
```

- `name`: lowercase letters, digits and hyphens (no leading, trailing or double hyphen), at most 64 characters, and
  **equal to the folder name**.
- `description`: at most 1024 characters, written in the third person. It is the only thing an agent sees when
  deciding to use the skill, so it says **what** it does **and when** to use it, with the keywords and phrases a user
  would actually write (including the user's language if it is not English). Agents tend to under-use skills: be
  concrete and a bit insistent ("Use whenever…"). Everything about "when" goes here, not in the body.
- Optional fields of the standard: `license`, `compatibility`, `metadata`, `allowed-tools`.

## Writing the body

- **Concise.** The agent is already capable: explain only what it would not know (this repo's conventions, the exact
  command, the trap). Each paragraph should earn its tokens.
- **Under 500 lines.** Approaching that, split: keep the overview and the steps in `SKILL.md`, move the rest to
  `references/` (one level deep: files linked from `SKILL.md`, not from each other).
- **Imperative, with the why.** "Run X before Y, because Z" generalizes better than a capitalized MUST.
- **Concrete.** Real commands, real paths, one short example of input and output. Name the edge cases you met.
- **Match the freedom to the risk**: exact steps for a fragile or destructive operation, general guidance where several
  approaches are fine.
- No dates, versions or "currently" that will rot; no secrets, tokens or personal data; no absolute paths of your
  machine.
- Scripts (`scripts/`) only when the code is deterministic and better run than rewritten; say in `SKILL.md` how to run
  them. The human reviews every file before approving.

## Limits of a proposal

At most 2 MB and 200 files, relative paths only, no symbolic links (they are skipped) and no `.git/`. `ak new skill`
checks this before sending and says what to shrink.
