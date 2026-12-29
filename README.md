# dev-config

Shared lint configs, commit-author guardrails and reusable CI for philcon93 repos.

This is a pnpm + Turborepo workspace of packages only. Consumers install from GitHub with a pinned tag. Nothing is published to npm.

## Packages

| Package                       | Entry points                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `@philcon93/eslint-config`    | `.` / `./base`, `./react`, `./node`, `./babel` (`base`, `react`, `node`, `withParser`) |
| `@philcon93/stylelint-config` | `.` default Stylelint config                                                           |
| `@philcon93/guardrails`       | `guardrails` bin: `check-authors`, `install-hooks`, `repeat`, `screenshots`            |

`packages/tsconfig` is omitted. Product-template's `packages/config` tsconfigs assume React JSX, DOM libs, `noEmit`, and a `src/` library layout. Next.js apps, Vite apps and Node scripts each need different compiler options, so those files are not generic enough to share.

## Install

Use pnpm's git subdirectory syntax. Quote the specifier so the shell does not treat `&` as a background operator.

```json
{
  "devDependencies": {
    "@philcon93/eslint-config": "github:philcon93/dev-config#v0.1.0&path:packages/eslint-config",
    "@philcon93/stylelint-config": "github:philcon93/dev-config#v0.1.0&path:packages/stylelint-config",
    "@philcon93/guardrails": "github:philcon93/dev-config#v0.1.0&path:packages/guardrails",
    "eslint": "^9.38.0",
    "stylelint": "^18.3.0"
  },
  "scripts": {
    "lint": "eslint . && stylelint \"**/*.css\"",
    "check": "pnpm lint && pnpm typecheck && pnpm test && pnpm build",
    "prepare": "guardrails install-hooks",
    "screenshots": "guardrails screenshots",
    "test:repeat": "guardrails repeat"
  }
}
```

Until `v0.1.0` is tagged, pin a branch or commit instead of the tag.

Packages ship plain ESM. A git install does not need a build step.

## ESLint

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

TypeScript 5/6 repos keep the default entry points above. Those configs load `typescript-eslint`, which uses the JavaScript TypeScript compiler API.

TypeScript 7 repos should use the Babel entry. It skips `typescript-eslint`, defaults to `@babel/eslint-parser`, and enforces the same bans. Install TypeScript 7 as `"typescript": "^7.1.2"`.

```json
{
  "devDependencies": {
    "@babel/core": "^8.1.9",
    "@babel/eslint-parser": "^8.1.8",
    "@babel/preset-react": "^8.1.5",
    "@babel/preset-typescript": "^8.1.8",
    "@philcon93/eslint-config": "github:philcon93/dev-config#v0.1.1&path:packages/eslint-config",
    "eslint": "^9.38.0",
    "typescript": "^7.1.2"
  }
}
```

Until `v0.1.1` is tagged, pin `feat/ts7-eslint-entrypoint` or a commit instead of the tag.

```js
// eslint.config.mjs
import { defineConfig, globalIgnores } from "eslint/config";
import { node, react } from "@philcon93/eslint-config/babel";

export default defineConfig([
  ...react,
  {
    files: ["scripts/**/*.{js,mjs}"],
    ...node[0],
  },
  globalIgnores(["dist/**", "node_modules/**", "screenshots/**"]),
]);
```

`withParser` is also exported from `@philcon93/eslint-config/babel` if a repo needs to swap the parser. The default `.` / `./react` / `./node` exports keep loading `typescript-eslint` so existing TypeScript 5/6 consumers stay compatible.

`typescript-eslint` stays a regular dependency, so TypeScript 5/6 consumers keep working with the same install they already have. The package also depends on TypeScript `>=6.0.2 <6.1.0`. That nested compiler satisfies `typescript-eslint`'s peer range when a consumer's own `typescript` is 7, which keeps `pnpm install` free of unmet `typescript` peers. A TypeScript 7 repo's `tsc` still runs TypeScript 7. `optionalDependencies` still installs `typescript-eslint` and still reports those peer issues. An optional peer leaves TypeScript 5/6 consumers to add `typescript-eslint` themselves.

The configs ban leftover `console.log` (scripts may log), `as never`, `as unknown as`, angle-bracket assertions, and invalid JSX nesting.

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

## CI

```yaml
# .github/workflows/ci.yml
name: CI

on:
  pull_request:
  push:

jobs:
  checks:
    uses: philcon93/dev-config/.github/workflows/checks.yml@v0.1.0
    with:
      e2e-command: pnpm test:e2e
      playwright: true
```

The reusable workflow checks out with full history, installs pnpm and Node, runs a frozen install, checks PR commit authors, then runs `pnpm check`. Pass `screenshots: true` to capture screenshots after checks.

## Templates

Copy the files under [`templates/`](templates/README.md) for the pull request template and `docs/agent-workflow.md`.

## Local development

```bash
pnpm install
pnpm check
```
