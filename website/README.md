# @pinux/website

The pinux documentation site, for local use: Next.js 16 with [Fumadocs](https://fumadocs.dev). It is not published.

The pages are not here: they are the Markdown and MDX files in [`../docs`](../docs), so ADRs, evals and release notes are pages
without moving them. `../docs/meta.json` sets the three tabs (Docs, Reference, Project) and their sections.

```bash
pnpm docs:dev     # from the repo root: http://localhost:4310
pnpm docs:check   # static build + every internal link and anchor (CI runs it)
```

In Agent Kanban, the **Run** button starts it (`run-ak.json` at the repo root) and opens it in the integrated browser.
