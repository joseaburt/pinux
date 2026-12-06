# Contributing

Thanks for helping. Small, focused contributions are the easiest to review and merge.

## Setup

Requirements: Node.js 22+ and [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm build        # tsc -b: packages resolve each other through dist/
pnpm test         # vitest with coverage; each package has its own threshold
```

Before opening a pull request, the same checks CI runs (Ubuntu and macOS):

| Command                             | What it checks                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm build`                        | Compiles every package (`tsc -b`)                                                      |
| `pnpm lint`                         | ESLint (type-aware, strict)                                                            |
| `pnpm format` / `pnpm format:check` | Prettier: fix / verify                                                                 |
| `pnpm typecheck`                    | Types of sources and tests                                                             |
| `pnpm arch:check`                   | Architecture rules (`dependency-cruiser`): no cycles, allowed imports between packages |
| `pnpm test`                         | Unit and integration tests; fails below 90 % lines / 85 % branches per package         |

The build tool is explained in [ADR 0001](./docs/adr/0001-build-tooling.md).

## Workflow

1. Open or pick an issue (look for `good first issue`).
2. Branch from `main`: `type/short-name`, e.g. `feat/account-rotation`.
3. Make small, atomic commits: one logical change each, compiling and passing its tests.
4. Open a pull request using the template (draft if unfinished). Keep it small and link the issue.
5. Once CI is green, the PR is merged with **rebase-merge**, so your atomic commits land as they are. The branch is deleted afterwards.

Nobody pushes to `main` directly, maintainers included. It needs a green CI and keeps a linear history.

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`.
Use the imperative mood, at most 72 characters, and explain the _why_ in the body. Breaking changes use `!` and a `BREAKING CHANGE:` footer.

```
feat(accounts): rotate to the next account when the limit is reached
```

Commit messages are checked automatically.

## Tests

- Every change ships with tests; every bug fix ships with a regression test.
- Behaviour that is not deterministic is covered by evals, not by trusting the output.

## Releases and changelog

Versioning follows [SemVer](https://semver.org/). A change that affects users needs a changeset:

```bash
pnpm changeset
```

## Documentation and diagrams

Keep docs short and task-oriented. Diagrams are written in [Mermaid](https://mermaid.js.org/) (fenced `mermaid` blocks), one idea per diagram. If one grows too big, split it into several with a one-line caption each.

The documentation site has its pages in [`docs/`](./docs) and its app in [`website/`](./website) (Next.js with [Fumadocs](https://fumadocs.dev)). It runs locally; it is not published.

- `pnpm docs:dev` serves it at `http://localhost:4310` (in Agent Kanban, the **Run** button does it); `pnpm docs:check` builds it and checks every link and anchor, as CI does.
- A new page is an `.mdx` file with a `title` and a `description`, listed in the `meta.json` of its folder (`docs/meta.json` sets the tabs and sections). Links are root-relative and without extension (`/agents/relay`).
- Components: `Callout`, `Cards`/`Card`, `Steps`/`Step`, `Tabs`/`Tab`, and `mermaid` code blocks for diagrams.
- To show a whole example, use a code block titled with its path (` ```ts title="examples/01-list-accounts.ts" `): a test fails if it differs from the file.
- ADRs, evals and release notes stay Markdown files in `docs/adr`, `docs/evals` and `docs/releases`, and appear on the site too.

## Language

Code, comments, commits and documentation are written in English.

## Conduct

By participating you agree to our [Code of Conduct](./CODE_OF_CONDUCT.md).
