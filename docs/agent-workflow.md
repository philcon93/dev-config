# Agent workflow

How to verify work in this repo.

## Git preflight

Before starting PR work, confirm the checkout and authenticated access after installing guardrails:

```bash
pnpm exec guardrails git-preflight --repo philcon93/<repo>
```

Use the task's intended repository. Configure the local Git identity as Phil with the approved noreply email. A failed preflight is a blocker to resolve or report immediately. Read-only or local-only work can proceed without push access if clearly labeled. Preflight probes permissions and dry-runs a push; it never changes remote refs and cannot guarantee a real push or PR will pass repository rules.

## Required checks

From the repo root:

```bash
pnpm check
```

That runs lint, typecheck, unit tests and build through Turborepo, then `format:check` (`prettier --check .`). CI calls the reusable workflow in `.github/workflows/checks.yml`, which runs the same `pnpm check`.

## Flaky suites

Re-run a failing or suspect suite with the repeat command instead of looping by hand:

```bash
pnpm exec guardrails repeat
pnpm exec guardrails repeat 10 test
```

Default is 5 repeats of `pnpm test`.
