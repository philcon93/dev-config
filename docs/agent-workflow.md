# Agent workflow

How to verify work in this repo.

## Required checks

From the repo root:

```bash
pnpm check
```

That runs lint, typecheck, unit tests and build through Turborepo. CI calls the reusable workflow in `.github/workflows/checks.yml`.

## Flaky suites

Re-run a failing or suspect suite with the repeat command instead of looping by hand:

```bash
pnpm exec guardrails repeat
pnpm exec guardrails repeat 10 test
```

Default is 5 repeats of `pnpm test`.
