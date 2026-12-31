# Agent workflow

How to verify work in any philcon93 repo. Repos link here instead of keeping a copy, so a change merged here reaches all of them. A repo keeps its own `docs/agent-workflow.md` only for what differs there, and that file wins where the two disagree.

If a `guardrails` command below is missing, the repo pins an older dev-config. Raise the pin in the pull request you are already making.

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

Run this before the first `pnpm check`. It installs the pnpm version the repo pins and finds a Chromium for Playwright. If it prints an `export PLAYWRIGHT_CHROMIUM_PATH=...` line, set that before running end-to-end tests or screenshots.

## What a Claude cloud session can't do

It can push branches and open pull requests. Claude's own proxy refuses tags, releases, branch deletes and repository settings. GitHub isn't refusing them, so no GitHub login or permission changes that: report it as Claude's limit. A dev-config release publishes itself when a version bump merges. The rest needs a session on Phil's own computer, started from their phone, so collect those steps into one.

## Required checks

From the repo root:

```bash
pnpm check
```

That runs lint, typecheck, unit tests, build and `format:check` (`prettier --check .`) where the repo has it. CI runs the same command through the shared checks workflow, once for each commit on a pull request and once on `main`. To run CI on a branch before its pull request exists, start the `CI` workflow by hand on that branch.

## Releases (where Changesets is enabled)

For a product change that deserves release notes, add a Changesets entry to the same feature PR. Choose patch, minor, or major deliberately and write an accurate user-facing summary. Internal-only documentation, refactoring and test changes do not need a release unless they change the product or a distributed package. Never run npm publication or store submission; GitHub-only release automation creates the version PR and tags its merged commit after checks. Phil merges the PR. Vercel still deploys normal main merges. See [the adoption guide](adopting.md#optional-changesets-releases-github-only).

## Screenshots

```bash
pnpm screenshots
```

Captures the routes in `screenshots.config.json` or `scripts/screenshots.config.json` at the configured viewports into the configured output directory (gitignored). Reuses a server already on the configured base URL, otherwise starts `startCommand` when the config provides one. The script has a hard timeout so it cannot hang.

When a state needs clicking through, commit a scenario under `scripts/scenarios/` and list it under `scenarios` in the config, so the next session reuses it. `pnpm screenshots <name>` captures one scenario. What a scenario receives is in the [dev-config README](https://github.com/philcon93/dev-config#screenshots).

Check both widths before considering UI work done.

## Test readiness

Wait for a component's ready signal (visible role, text, `data-ready`, network idle tied to that view) before asserting or sending the next event. Do not retry clicks or keypresses hoping the UI will catch up.

When a product uses a stand-in for a real service, run the same tests against both.

## Flaky suites

Re-run a failing or suspect suite with the repeat command instead of looping by hand:

```bash
pnpm exec guardrails repeat
pnpm exec guardrails repeat 10 test
```

Default is 5 repeats of `pnpm test`.
