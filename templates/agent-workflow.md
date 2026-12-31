# Agent workflow

How to verify work in this repo.

## Git preflight

Before starting PR work, confirm the checkout and authenticated access after installing guardrails:

```bash
pnpm exec guardrails git-preflight --repo philcon93/<repo>
```

Use the task's intended repository. Configure the local Git identity as Phil with the approved noreply email. A failed preflight is a blocker to resolve or report immediately. Read-only or local-only work can proceed without push access if clearly labeled. Preflight probes permissions and dry-runs a push; it never changes remote refs and cannot guarantee a real push or PR will pass repository rules.

## Fresh cloud workspace

```bash
pnpm install
pnpm exec guardrails workspace
```

Run this before the first `pnpm check`. It installs the pnpm version this repo pins and finds a Chromium for Playwright. If it prints an `export PLAYWRIGHT_CHROMIUM_PATH=...` line, set that before running end-to-end tests or screenshots.

## Required checks

From the repo root:

```bash
pnpm check
```

That runs lint, typecheck, unit tests, build and `format:check` (`prettier --check .`). CI runs the same command through the shared checks workflow. Keep `format:check` in the root `check` script.

## Screenshots

```bash
pnpm screenshots
```

Captures the routes in `screenshots.config.json` or `scripts/screenshots.config.json` at the configured viewports into the configured output directory (gitignored). Reuses a server already on the configured base URL, otherwise starts `startCommand` when the config provides one. The script has a hard timeout so it cannot hang.

When a state needs clicking through, commit a scenario under `scripts/scenarios/` and list it in the config, so the next session reuses it. `pnpm screenshots <name>` captures one scenario.

Check both widths before considering UI work done.

## Test readiness

Wait for a component's ready signal (visible role, text, `data-ready`, network idle tied to that view) before asserting or sending the next event. Do not retry clicks or keypresses hoping the UI will catch up.

## Flaky suites

Re-run a failing or suspect suite with the repeat command instead of looping by hand:

```bash
pnpm test:repeat
pnpm test:repeat 10 test
```

Default is 5 repeats of `pnpm test`.
