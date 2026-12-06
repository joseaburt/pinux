# @pinux/website

The pinux documentation site: [joseaburt.github.io/pinux](https://joseaburt.github.io/pinux). Next.js 16 with
[Fumadocs](https://fumadocs.dev), exported as a static site and published to GitHub Pages from `main`.

The pages are not here: they are the Markdown and MDX files in [`../docs`](../docs), so ADRs, evals and release notes are pages
without moving them. `../docs/meta.json` sets the three tabs (Docs, Reference, Project) and their sections.

```bash
pnpm docs:dev     # from the repo root: http://localhost:3000
pnpm docs:check   # static build + every internal link and anchor
```

`PAGES_BASE_PATH` (for example `/pinux`) builds it for a sub-path, as the deploy workflow does.
