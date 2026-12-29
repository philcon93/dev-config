/**
 * Opt-in consumer install smoke tests from TEST_PLAN.md section 1b.
 * These create throwaway projects and talk to the npm registry, so they stay
 * behind ESLINT_CONFIG_INSTALL_SMOKE=1. Default `pnpm test` stays offline.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ENABLED = process.env.ESLINT_CONFIG_INSTALL_SMOKE === "1";
const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const PACKAGE_SPECIFIER = `file:${PACKAGE_ROOT}`;

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

function run(cwd, command, args) {
  return spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: process.env,
  });
}

/**
 * @param {Record<string, unknown>} manifest
 */
function createConsumer(manifest) {
  const dir = mkdtempSync(join(tmpdir(), "eslint-config-install-"));
  tempDirs.push(dir);
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

it.skip("BUG: TypeScript 7 consumer install reports unmet typescript peers", () => {
  // TEST_PLAN 1b expects a throwaway consumer with `"typescript": "^7.1.2"` to
  // install with no unmet `typescript` peers. pnpm currently warns that
  // `@typescript-eslint/*` found 7.1.2, outside `>=4.8.4 <6.1.0`. The nested
  // `typescript@>=6.0.2 <6.1.0` dependency does not satisfy those peer checks.
  // Reproduce with ESLINT_CONFIG_INSTALL_SMOKE=1. Implementation is unchanged.
});

describe.skipIf(!ENABLED)("consumer install smoke", () => {
  it("BUG: TypeScript 7 install currently reports unmet typescript peers", () => {
    // TEST_PLAN expects `pnpm install` to report no unmet `typescript` peers
    // when a throwaway consumer depends on `"typescript": "^7.1.2"`.
    // Observed: pnpm warns that @typescript-eslint/* found typescript 7.1.2,
    // which is outside `>=4.8.4 <6.1.0`. Nested typescript 6.0.x is installed
    // for this package, but it does not satisfy those peer checks.
    // Left enabled with the smoke flag so the mismatch stays visible.
    const dir = createConsumer({
      name: "ts7-consumer",
      private: true,
      type: "module",
      devDependencies: {
        "@philcon93/eslint-config": PACKAGE_SPECIFIER,
        typescript: "^7.1.2",
      },
    });

    const install = run(dir, "pnpm", ["install"]);
    const output = `${install.stdout}\n${install.stderr}`;
    expect(install.status, output).toBe(0);
    expect(output).not.toMatch(/unmet peer typescript/i);

    const tsc = run(dir, "pnpm", ["exec", "tsc", "--version"]);
    expect(tsc.status, tsc.stderr).toBe(0);
    expect(tsc.stdout.trim()).toMatch(/^Version 7\./);
  }, 180000);

  it("TypeScript 5 install still flags `as never` without an extra typescript-eslint dependency", () => {
    const dir = createConsumer({
      name: "ts5-consumer",
      private: true,
      type: "module",
      devDependencies: {
        "@philcon93/eslint-config": PACKAGE_SPECIFIER,
        eslint: "^9.38.0",
        typescript: "^5",
      },
    });

    const consumerManifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expect(consumerManifest.devDependencies["typescript-eslint"]).toBeUndefined();
    expect(consumerManifest.dependencies?.["typescript-eslint"]).toBeUndefined();

    const install = run(dir, "pnpm", ["install"]);
    expect(install.status, `${install.stdout}\n${install.stderr}`).toBe(0);

    mkdirSync(join(dir, "src"));
    writeFileSync(
      join(dir, "eslint.config.mjs"),
      `import { react } from "@philcon93/eslint-config/react";\nexport default react;\n`,
    );
    writeFileSync(
      join(dir, "src/as-never.bad.ts"),
      `const input: unknown = "value";\nconst value = input as never;\nexport { value };\n`,
    );

    const lint = run(dir, "pnpm", ["exec", "eslint", "src/as-never.bad.ts"]);
    expect(lint.status).not.toBe(0);
    expect(`${lint.stdout}\n${lint.stderr}`).toMatch(/as never/);
  }, 180000);
});
