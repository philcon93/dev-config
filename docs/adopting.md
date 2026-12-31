# Adopting these guardrails in a monorepo

Follow these steps in order. Pin every install to the same release tag. The current tag is `v0.1.3`. Quote git specifiers so the shell does not treat `&` as a background operator.

This repo is a pnpm + Turborepo workspace of packages only. Product monorepos keep their own apps and packages; they install these configs from GitHub.

## 1. Choose the ESLint package

| TypeScript | Package                          | Why                                                                |
| ---------- | -------------------------------- | ------------------------------------------------------------------ |
| 5 or 6     | `@philcon93/eslint-config`       | Loads `typescript-eslint`, which uses the JavaScript compiler API. |
| 7          | `@philcon93/eslint-config-babel` | Never depends on `typescript-eslint`. Defaults to Babel.           |

TypeScript 5/6 repos keep existing `.` / `./base` / `./react` / `./node` imports from `@philcon93/eslint-config`.

TypeScript 7 repos install `@philcon93/eslint-config-babel` and keep a plain `"typescript": "^7.1.2"` dependency. Do not install `@philcon93/eslint-config` in a TypeScript 7 repo.

## 2. Install packages at the monorepo root

Put shared tooling in the **root** `package.json`, not only in an app workspace. Root `pnpm check`, `pnpm screenshots` and `pnpm test:repeat` must resolve from the repo root.

TypeScript 5/6:

```json
{
  "devDependencies": {
    "@philcon93/eslint-config": "github:philcon93/dev-config#v0.1.3&path:packages/eslint-config",
    "@philcon93/stylelint-config": "github:philcon93/dev-config#v0.1.3&path:packages/stylelint-config",
    "@philcon93/guardrails": "github:philcon93/dev-config#v0.1.3&path:packages/guardrails",
    "eslint": "^9.38.0",
    "prettier": "^3",
    "stylelint": "^18.3.0"
  }
}
```

TypeScript 7 also needs the Babel parser packages:

```json
{
  "devDependencies": {
    "@babel/core": "^8.1.9",
    "@babel/eslint-parser": "^8.1.8",
    "@babel/preset-react": "^8.1.5",
    "@babel/preset-typescript": "^8.1.8",
    "@philcon93/eslint-config-babel": "github:philcon93/dev-config#v0.1.3&path:packages/eslint-config-babel",
    "@philcon93/guardrails": "github:philcon93/dev-config#v0.1.3&path:packages/guardrails",
    "@philcon93/stylelint-config": "github:philcon93/dev-config#v0.1.3&path:packages/stylelint-config",
    "eslint": "^9.38.0",
    "prettier": "^3",
    "stylelint": "^18.3.0",
    "typescript": "^7.1.2"
  }
}
```

```bash
pnpm install
```

Packages ship plain ESM. A git install does not need a build step.

## 3. Add ESLint and Stylelint configs

TypeScript 5/6 `eslint.config.mjs`:

```js
import { defineConfig, globalIgnores } from "eslint/config";
import { react } from "@philcon93/eslint-config/react";
import { node } from "@philcon93/eslint-config/node";

export default defineConfig([
  ...react,
  {
    files: ["scripts/**/*.{js,mjs}"],
    ...node[0],
  },
  globalIgnores(["dist/**", "node_modules/**", "screenshots/**"]),
]);
```

TypeScript 7 `eslint.config.mjs`:

```js
import { defineConfig, globalIgnores } from "eslint/config";
import { node, react } from "@philcon93/eslint-config-babel";

export default defineConfig([
  ...react,
  {
    files: ["scripts/**/*.{js,mjs}"],
    ...node[0],
  },
  globalIgnores(["dist/**", "node_modules/**", "screenshots/**"]),
]);
```

`stylelint.config.mjs`:

```js
import config from "@philcon93/stylelint-config";

export default config;
```

## 4. Add `commit-authors.json` and install `.githooks/pre-push`

Create `commit-authors.json` at the repo root:

```json
{
  "allowedAuthorEmails": ["13529653+philcon93@users.noreply.github.com"]
}
```

Add a root `prepare` script so installs write the hook:

```json
{
  "scripts": {
    "prepare": "guardrails install-hooks"
  }
}
```

`guardrails install-hooks` writes `.githooks/pre-push` and sets `core.hooksPath` to `.githooks`. The hook runs `guardrails check-authors --pre-push`. Commit `.githooks/pre-push` so later clones keep the same hook path after `prepare`.

## 5. Add root scripts, including `format:check`

Keep these scripts on the **root** `package.json`. `pnpm check` is the standard local and CI command. It must include `format:check` (`prettier --check .`) so formatting stays in the same gate as lint, types, tests and build.

```json
{
  "scripts": {
    "lint": "eslint . && stylelint \"**/*.css\"",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "check": "pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm format:check",
    "prepare": "guardrails install-hooks",
    "screenshots": "guardrails screenshots",
    "test:repeat": "guardrails repeat"
  }
}
```

Turborepo monorepos can keep `turbo run lint typecheck test build` inside `check`. Still append `pnpm format:check` at the root. Do not drop `format:check` when copying an older `check` script.

From the repo root:

```bash
pnpm check
pnpm screenshots
pnpm test:repeat
```

- `pnpm check` runs lint, typecheck, unit tests, build and `format:check`.
- `pnpm screenshots` captures the routes in `screenshots.config.json` or `scripts/screenshots.config.json`.
- `pnpm test:repeat` re-runs `pnpm test` (default 5 times) instead of looping by hand.

## 6. Put Playwright on the root if you capture screenshots

`guardrails screenshots` resolves `@playwright/test` or `playwright` from the **repo root** `package.json`. A Playwright dependency that exists only in `apps/web` is not enough.

```json
{
  "devDependencies": {
    "@playwright/test": "~1.64.1"
  }
}
```

Add `screenshots.config.json` at the root (or `scripts/screenshots.config.json`). The CLI prefers the root file when both exist.

Commit a script for each state that needs clicking through, and list it under `scenarios` in that config. See [Screenshots in the README](../README.md#screenshots) for what a scenario receives.

In `playwright.config.ts`, set `reuseExistingServer: false` (the ESLint config requires it), give the tests their own port, and read `PLAYWRIGHT_CHROMIUM_PATH` so they also run where Playwright's download is blocked:

```ts
const port = 3100;

export default defineConfig({
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: `pnpm build && pnpm start -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
});
```

## 7. Copy templates

Copy [`templates/pull_request_template.md`](../templates/pull_request_template.md) to `.github/pull_request_template.md`. That file is the canonical PR template. Edit the preview checklist so it matches the product's screens.

Do not copy the agent workflow. Link the shared one from `AGENTS.md`:

```markdown
How to verify work: read the [shared agent workflow](https://raw.githubusercontent.com/philcon93/dev-config/main/docs/agent-workflow.md) first.
```

Add a `docs/agent-workflow.md` only when something differs in that repo, and keep only the differences in it.

## 8. Call the reusable checks workflow

```yaml
# .github/workflows/ci.yml
name: CI

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  checks:
    uses: philcon93/dev-config/.github/workflows/checks.yml@v0.1.3
    with:
      e2e-command: pnpm test:e2e
      playwright: true
```

Keep `branches: [main]` on `push`. Without it, every commit on a pull request runs CI twice. `workflow_dispatch` lets a session run CI on a branch that has no pull request yet.

The reusable workflow checks out with full history, installs pnpm and Node, runs a frozen install, checks PR commit authors, then runs `pnpm check`. Because `pnpm check` includes `format:check`, CI fails when formatting drifts.

Pass `playwright: true` when you set `e2e-command` or `screenshots: true`. Pass `screenshots: true` to capture screenshots after checks. The workflow installs Chromium; the consumer still needs the root Playwright dependency from step 6.

## 9. Verify from the root

```bash
pnpm install
pnpm check
pnpm exec guardrails check-authors --range origin/main..HEAD
```

`pnpm check` must run `format:check`. If that script is missing, add it before opening a pull request.

## 10. Take a new release only when the repo needs it

Raise the pins in the next pull request that changes the repo anyway. Open one just for the version only when the release fixes something that is broken there. Most merges redeploy a live site, and a repo on an older tag keeps working.
