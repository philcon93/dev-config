# dev-config

Shared lint configs, commit-author guardrails and reusable CI for philcon93 repos.

This is a pnpm + Turborepo workspace of packages only. Consumers install from GitHub with a pinned tag. Nothing is published to npm.

Adopting these packages in a product monorepo: follow the ordered checklist in [docs/adopting.md](docs/adopting.md).

## Packages

| Package                          | Entry points                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `@philcon93/eslint-config`       | `.` / `./base`, `./react`, `./node`, plus `withParser` from the root export                               |
| `@philcon93/eslint-config-babel` | `.` / `./base`, `./react`, `./node`, plus `withParser` from the root export                               |
| `@philcon93/stylelint-config`    | `.` default Stylelint config                                                                              |
| `@philcon93/guardrails`          | `guardrails` bin: `check-authors`, `git-preflight`, `install-hooks`, `repeat`, `screenshots`, `workspace` |

`packages/tsconfig` is omitted. Product-template's `packages/config` tsconfigs assume React JSX, DOM libs, `noEmit`, and a `src/` library layout. Next.js apps, Vite apps and Node scripts each need different compiler options, so those files are not generic enough to share.

## Install

Use pnpm's git subdirectory syntax. Quote the specifier so the shell does not treat `&` as a background operator. Pin `v0.1.5`.

Install shared tooling on the **monorepo root** `package.json`. Screenshots resolve Playwright from that root file.

```json
{
  "devDependencies": {
    "@philcon93/eslint-config": "github:philcon93/dev-config#v0.1.5&path:packages/eslint-config",
    "@philcon93/stylelint-config": "github:philcon93/dev-config#v0.1.5&path:packages/stylelint-config",
    "@philcon93/guardrails": "github:philcon93/dev-config#v0.1.5&path:packages/guardrails",
    "eslint": "^9.38.0",
    "prettier": "^3",
    "stylelint": "^18.3.0"
  },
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

`pnpm check` is the standard gate. Keep `format:check` (`prettier --check .`) in that script so adopting repos do not drop formatting checks.

Packages ship plain ESM. A git install does not need a build step.

## ESLint

TypeScript 5/6 repos install `@philcon93/eslint-config`. TypeScript 7 repos install `@philcon93/eslint-config-babel`. The adoption guide lists both install paths.

```js
// eslint.config.mjs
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

TypeScript 5/6 repos keep `@philcon93/eslint-config`. Those configs load `typescript-eslint`, which uses the JavaScript TypeScript compiler API. Existing `./react` and `./node` imports stay the same.

TypeScript 7 repos should install `@philcon93/eslint-config-babel`. That package never depends on `typescript-eslint`, defaults to `@babel/eslint-parser`, and enforces the same bans. Keep a plain `"typescript": "^7.1.2"` dependency.

```json
{
  "devDependencies": {
    "@babel/core": "^8.1.9",
    "@babel/eslint-parser": "^8.1.8",
    "@babel/preset-react": "^8.1.5",
    "@babel/preset-typescript": "^8.1.8",
    "@philcon93/eslint-config-babel": "github:philcon93/dev-config#v0.1.5&path:packages/eslint-config-babel",
    "eslint": "^9.38.0",
    "typescript": "^7.1.2"
  }
}
```

```js
// eslint.config.mjs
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

`withParser` is also exported from `@philcon93/eslint-config-babel` if a repo needs to swap the parser.

The configs ban leftover `console.log` (scripts may log), `as never`, `as unknown as`, angle-bracket assertions, and invalid JSX nesting.

They also ban `reuseExistingServer` in a Playwright config unless it is `false`. Reusing a server that is already running tests whatever that server was built from, which may be an old build. Give end-to-end tests their own port so they don't clash with `pnpm dev`.

## Stylelint

```js
// stylelint.config.mjs
import config from "@philcon93/stylelint-config";

export default config;
```

## Commit authors and hooks

Add `commit-authors.json` at the repo root:

```json
{
  "allowedAuthorEmails": ["13529653+philcon93@users.noreply.github.com"]
}
```

`prepare` should run `guardrails install-hooks`. That writes `.githooks/pre-push` and sets `core.hooksPath`.

```bash
pnpm exec guardrails check-authors --range origin/main..HEAD
```

## Git preflight

Before starting PR work, run the preflight with the intended repository:

```bash
pnpm exec guardrails git-preflight --repo philcon93/<repo>
```

It probes the checkout, commit identity, GitHub permissions and Git transport without changing remote refs. See [agent workflow](docs/agent-workflow.md) for details.

## Screenshots

`pnpm screenshots` runs `guardrails screenshots`. That CLI loads `@playwright/test` or `playwright` from the repo root. Add the Playwright package to the root `devDependencies` even when an app workspace already depends on it.

For a state that a plain route can't show, commit a scenario instead of writing a throwaway script. List the files under `scenarios` in the screenshots config:

```json
{
  "scenarios": ["scripts/scenarios/friends.mjs"]
}
```

```js
// scripts/scenarios/friends.mjs
export default async ({ page, newVisitor, shot, url }) => {
  await page.goto(url("/room/demo"));
  const friend = await newVisitor("/room/demo");
  await friend.getByText("2 online").waitFor();
  await shot("mine");
  await shot("theirs", friend);
};
```

Each scenario runs once per viewport in a fresh browser context. `newVisitor` opens a page with its own storage, as another person would have. `pnpm screenshots friends` captures just that scenario.

## Cloud workspaces

```bash
pnpm install
pnpm exec guardrails workspace
```

Run this once in a fresh cloud workspace. It installs the pnpm version that `packageManager` pins, because letting an older pnpm switch versions by itself can break `pnpm check` with "Exec format error". It also finds a Chromium for Playwright, and prints the `PLAYWRIGHT_CHROMIUM_PATH` to use when Playwright's own download is blocked. `guardrails screenshots` reads that variable; pass it to `launchOptions.executablePath` in `playwright.config.ts` for end-to-end tests.

## CI

```yaml
# .github/workflows/ci.yml
name: CI

on:
  pull_request:
  push:

jobs:
  checks:
    uses: philcon93/dev-config/.github/workflows/checks.yml@v0.1.5
    with:
      e2e-command: pnpm test:e2e
      playwright: true
```

The reusable workflow checks out with full history, installs pnpm and Node, runs a frozen install, checks PR commit authors, then runs `pnpm check`. `pnpm check` includes `format:check`. Pass `playwright: true` with `screenshots: true` to capture screenshots after checks.

## Templates

Copy the files under [`templates/`](templates/README.md) for the pull request template. Link to the shared [agent workflow](docs/agent-workflow.md) rather than copying it. The canonical pull request template is [`templates/pull_request_template.md`](templates/pull_request_template.md); this repo's `.github/pull_request_template.md` is the same file.

## Local development

```bash
pnpm install
pnpm check
```

`pnpm check` runs lint, typecheck, unit tests, build and `format:check` (`prettier --check .`).

## Changesets release workflow

The reusable [Changesets workflow](.github/workflows/changesets.yml) manages GitHub-only tags and releases, not npm publication or Vercel deployments. Add a [Changeset](.changeset/README.md) for release-worthy dev-config work. The generated version PR synchronises the fixed package versions and documentation pins; Phil merges it. Consumers may adopt the workflow as described in the [adoption guide](docs/adopting.md#optional-changesets-releases-github-only).

## Manual Vercel previews

Use the [manual preview workflow](docs/manual-preview.md) for owner-requested builds with a link on the PR.
