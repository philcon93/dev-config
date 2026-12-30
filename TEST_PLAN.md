# Test plan: shared guardrails

Junior engineers should implement these tests on a branch from `feat/ts7-eslint-entrypoint`. Do not change guardrail behaviour unless a test shows it is wrong.

Existing package tests already cover the product-template fixtures and the ported author-check cases. The cases below are the extra edge coverage to add.

Keep lint fixtures out of the default `pnpm lint` run.

## 1. ESLint bans: fire and stay quiet

Lint each snippet with `@philcon93/eslint-config/react` unless the case says otherwise.

| Case                                        | Snippet                                | Expected                                                 |
| ------------------------------------------- | -------------------------------------- | -------------------------------------------------------- |
| `as never` fires                            | `const value = input as never`         | `no-restricted-syntax`, message includes `as never`      |
| `as never` angle brackets                   | `const value = <never>input`           | `no-restricted-syntax`                                   |
| Ordinary assertion stays clean              | `const value = input as string`        | 0 errors                                                 |
| `as const` stays clean                      | `const value = "x" as const`           | 0 errors                                                 |
| Nested `as never`                           | `foo(input as never)`                  | `no-restricted-syntax`                                   |
| `as unknown as` fires                       | `input as unknown as string`           | `no-restricted-syntax`, message includes `as unknown as` |
| `as unknown as` with extra spaces           | `input as unknown  as  string`         | still fires                                              |
| `as unknown as` with newlines around `as`   | `input as\\n  unknown as\\n  string`   | still fires                                              |
| `as unknown as` split after `unknown`       | `input as unknown\\n as string`        | parse error (ASI); lint still fails                      |
| Single `as unknown` stays clean             | `input as unknown`                     | 0 errors from the `as unknown as` selector               |
| Angle-bracket assertion                     | `<string>input` in a `.ts` file        | `@typescript-eslint/consistent-type-assertions`          |
| `console.log` fires                         | `console.log("debug")`                 | `no-console`                                             |
| `console.info` fires                        | `console.info("debug")`                | `no-console`                                             |
| `console.error` / `console.warn` stay clean | matching good fixture                  | 0 errors                                                 |
| Node config allows `console.log`            | `console-log.script.mjs` with `./node` | 0 errors                                                 |
| Node config still bans `as never`           | `as-never.bad.ts` with `./node`        | `no-restricted-syntax`                                   |
| Invalid nesting fires                       | `<div>` inside `<p>`                   | `validate-jsx-nesting/no-invalid-jsx-nesting`            |
| Valid nesting stays clean                   | matching good fixture                  | 0 errors                                                 |
| `<p>` inside `<p>`                          | nested paragraphs                      | jsx-nesting rule                                         |
| `reuseExistingServer` not `false` fires     | `reuseExistingServer: !process.env.CI` | `no-restricted-syntax`                                   |
| Base config does not enable jsx-nesting     | bad JSX fixture with `./base` only     | jsx-nesting rule is absent                               |

## 1b. Babel / TypeScript 7 package (`@philcon93/eslint-config-babel`)

Lint each snippet with the `react` export from `@philcon93/eslint-config-babel` unless the case says otherwise. This package must never import `typescript-eslint`.

| Case                                                    | Snippet                                                                                          | Expected                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `as never` fires                                        | `const value = input as never`                                                                   | `no-restricted-syntax`, message includes `as never`                                                                 |
| `as never` angle brackets                               | `const value = <never>input`                                                                     | `no-restricted-syntax`                                                                                              |
| Nested `as never`                                       | `foo(input as never)`                                                                            | `no-restricted-syntax`                                                                                              |
| Ordinary assertion stays clean                          | `const value = input as string`                                                                  | 0 errors                                                                                                            |
| `as const` stays clean                                  | `const value = "x" as const`                                                                     | 0 errors                                                                                                            |
| `as unknown as` fires                                   | `input as unknown as string`                                                                     | `no-restricted-syntax`, message includes `as unknown as`                                                            |
| `as unknown as` with extra spaces                       | `input as unknown  as  string`                                                                   | still fires                                                                                                         |
| `as unknown as` with newlines around `as`               | `input as\\n  unknown as\\n  string`                                                             | still fires                                                                                                         |
| Single `as unknown` stays clean                         | `input as unknown`                                                                               | 0 errors                                                                                                            |
| Angle-bracket assertion                                 | `<string>input` in a `.ts` file                                                                  | `no-restricted-syntax`, message includes `angle-bracket`; `@typescript-eslint/consistent-type-assertions` is absent |
| `console.log` fires                                     | `console.log("debug")`                                                                           | `no-console`                                                                                                        |
| `console.info` fires                                    | `console.info("debug")`                                                                          | `no-console`                                                                                                        |
| `console.error` / `console.warn` stay clean             | matching good fixture                                                                            | 0 errors                                                                                                            |
| Node config allows `console.log`                        | `console-log.script.mjs` with Babel `node`                                                       | 0 errors                                                                                                            |
| Node config still bans `as never`                       | `as-never.bad.ts` with Babel `node`                                                              | `no-restricted-syntax`                                                                                              |
| Invalid nesting fires                                   | `<div>` inside `<p>`                                                                             | `validate-jsx-nesting/no-invalid-jsx-nesting`                                                                       |
| Valid nesting stays clean                               | matching good fixture                                                                            | 0 errors                                                                                                            |
| `<p>` inside `<p>`                                      | nested paragraphs                                                                                | jsx-nesting rule                                                                                                    |
| Babel base does not enable jsx-nesting                  | bad JSX fixture with Babel `base` only                                                           | jsx-nesting rule is absent                                                                                          |
| Clean TSX passes                                        | valid component with `as string`                                                                 | 0 errors                                                                                                            |
| Loading the package does not import `typescript-eslint` | `await import("@philcon93/eslint-config-babel")` in a fresh Node process                         | no `typescript-eslint` or `@typescript-eslint/*` specifier is resolved                                              |
| Babel configs do not register `@typescript-eslint`      | inspect `base` / `react` / `node` from the Babel package                                         | plugin is absent                                                                                                    |
| Default `./react` stays backwards compatible            | `angle-bracket.bad.ts` with `@philcon93/eslint-config/react`                                     | still `@typescript-eslint/consistent-type-assertions`                                                               |
| Default configs still register `@typescript-eslint`     | inspect `.` / `./base` / `./react` / `./node`                                                    | plugin is present                                                                                                   |
| TypeScript 7 install is clean                           | throwaway consumer of `@philcon93/eslint-config-babel` with `"typescript": "^7.1.2"`             | `pnpm install` reports no unmet peers; `tsc --version` is 7.x                                                       |
| TypeScript 5 install still works                        | throwaway consumer of `@philcon93/eslint-config` with `"typescript": "^5"` and default `./react` | `as never` still fires; no extra `typescript-eslint` install is required                                            |

## 2. Parser override

Use `withParser(react, babelParser, { requireConfigFile: false, babelOptions: { presets: ["@babel/preset-typescript", "@babel/preset-react"] } })`.

- `as never` still fires.
- `as unknown as` still fires.
- A normal `as string` assertion stays clean.
- Invalid JSX nesting still fires.
- `withParser` leaves config objects that have no `languageOptions` unchanged (for example a `globalIgnores` entry).
- Calling `withParser` does not mutate the original config array.

## 3. Stylelint

- Duplicate selectors fire `no-duplicate-selectors`.
- The same selector in different files does not fire when each file is linted alone.
- Duplicate properties in one block fire `declaration-block-no-duplicate-properties`.
- The same property in different blocks stays clean.
- A single selector with distinct properties stays clean.

## 4. `guardrails check-authors`

Use a temporary git repo. Do not rewrite this project's history.

- Allowed author exits 0.
- Disallowed author exits 1 and names the short SHA and email.
- Email match is case-insensitive.
- Mixed range fails.
- `--range HEAD..HEAD` exits 0 and reports 0 commits.
- `--range` skips merge commits, including a merge commit whose author email is not allowed.
- Missing `commit-authors.json`, missing `allowedAuthorEmails`, and `allowedAuthorEmails: []` all exit 1.
- `--range` with no value exits non-zero.
- `--pre-push` on a new branch ignores commits already on a remote, including older emails on `main`.
- `--pre-push` fails when the new unique commit has a disallowed author.
- Branch delete (local SHA all zeros) exits 0 and checks nothing.
- `--commits` with no SHAs checks nothing and exits 0.
- Unknown flag exits 1.

## 5. `guardrails install-hooks`

- First run writes `.githooks/pre-push`, marks it executable, and sets `core.hooksPath` to `.githooks`.
- Second run succeeds and leaves the same `core.hooksPath` (idempotent).
- If `.githooks/pre-push` was edited, a second run restores the packaged hook contents.
- Running outside a git work tree exits 1.
- The installed hook calls `guardrails check-authors --pre-push` and matches the CLI pass/fail results.

## 6. Repeat and screenshots CLI

- `guardrails repeat 0 test` exits 1.
- `guardrails screenshots` exits 1 when neither `screenshots.config.json` nor `scripts/screenshots.config.json` exists.
- A config missing `baseUrl`, `routes` or `viewports` exits 1.
- Prefer root `screenshots.config.json` over `scripts/screenshots.config.json` when both exist.
- Each scenario runs at every viewport, and `newVisitor` gets its own browser context.
- `guardrails screenshots <name>` runs only that scenario; an unknown name exits 1 and lists the known ones.
- `PLAYWRIGHT_CHROMIUM_PATH` is passed to the browser launch.

## 6b. `guardrails workspace`

- Installs the pinned pnpm when the shell has another version, and nothing when it matches.
- Exits 1 with the command to run when another pnpm still comes first on PATH.
- Does nothing in a repo with no `packageManager` pin and no Playwright.

## 7. Reusable workflow inputs

These can be unit-tested by extracting the validation script, or checked with `act`. At minimum, document the expected results:

- Default inputs (`e2e-command` empty, `playwright` false, `screenshots` false) pass validation.
- `e2e-command` set and `playwright` false fails validation.
- `playwright` true with empty `e2e-command` and `screenshots` false fails validation.
- `playwright` true and `screenshots` true with empty `e2e-command` passes validation.
- Author check runs only on `pull_request`.
- Checkout uses `fetch-depth: 0`.

## 8. Git install smoke test

In a throwaway directory outside this repo:

```bash
pnpm add "github:philcon93/dev-config#<branch-or-tag>&path:packages/eslint-config"
pnpm add "github:philcon93/dev-config#<branch-or-tag>&path:packages/guardrails"
```

Then:

- `node_modules/@philcon93/eslint-config/package.json` has that package name, not the repo root name.
- ESLint using the installed react config flags `as never` and accepts `as string`.
- `pnpm exec guardrails check-authors --commits <allowed-sha>` exits 0.
- The same command with a disallowed author exits 1.

Quote the specifier. Confirm the lockfile records the subdirectory `path`.

## Out of scope

- Changing product-template or portal-shader
- Tagging `v0.1.0` or `v0.1.1`
- npm publish
