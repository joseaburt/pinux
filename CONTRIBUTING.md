# Contributing

Thanks for helping. Small, focused contributions are the easiest to review and merge.

## Setup

Requirements: Node.js 22+ and [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm test
```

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
Use the imperative mood, at most 72 characters, and explain the *why* in the body. Breaking changes use `!` and a `BREAKING CHANGE:` footer.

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

## Language

Code, comments, commits and documentation are written in English.

## Conduct

By participating you agree to our [Code of Conduct](./CODE_OF_CONDUCT.md).
