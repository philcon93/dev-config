# Agent instructions

This repo publishes shared guardrails for philcon93 projects. It is a pnpm + Turborepo workspace of packages only: no apps.

## Layout

| Path                           | What it is                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `packages/eslint-config`       | `@philcon93/eslint-config` flat ESLint configs for TypeScript 5/6                |
| `packages/eslint-config-babel` | `@philcon93/eslint-config-babel` Babel configs for TypeScript 7                  |
| `packages/stylelint-config`    | `@philcon93/stylelint-config` Stylelint rules                                    |
| `packages/guardrails`          | `@philcon93/guardrails` CLI: author check, hooks, repeat, screenshots, workspace |
| `.github/workflows/checks.yml` | Reusable CI workflow consumers call                                              |
| `templates/`                   | PR template and agent-workflow docs for consumers to copy                        |

## Commands (run from the repo root)

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check`
- `pnpm check` runs lint, typecheck, unit tests, build and `format:check` (`prettier --check .`)
- Agent verification: [docs/agent-workflow.md](docs/agent-workflow.md)
- Consumer adoption: [docs/adopting.md](docs/adopting.md)

## Definition of done

Lint, typecheck, unit tests, build and `format:check` all pass. New behaviour has tests. The PR description explains what changed and how a consumer installs the packages.

## Distribution

Do not publish to npm. Consumers install from GitHub with a pinned tag and the `path:` subdirectory parameter. Keep packages as plain ESM `.mjs` so a git install needs no build step.

## Never

- Commit secrets.
- Force-push, change branch protection, or tag a release unless asked.
- Add paid services or dependencies with restrictive licences without asking.
