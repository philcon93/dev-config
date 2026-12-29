/**
 * Opt-in consumer install smoke tests from TEST_PLAN.md section 1b.
 * These create throwaway projects and talk to the npm registry, so they stay
 * behind ESLINT_CONFIG_INSTALL_SMOKE=1. Default `pnpm test` stays offline.
 *
 * Set ESLINT_CONFIG_INSTALL_SPECIFIER to a git subdirectory specifier to
 * install from a pushed branch. The default is the local package directory.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ENABLED = process.env.ESLINT_CONFIG_INSTALL_SMOKE === "1";
const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const PACKAGE_SPECIFIER = process.env.ESLINT_CONFIG_INSTALL_SPECIFIER ?? `file:${PACKAGE_ROOT}`;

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

describe.skipIf(!ENABLED)("consumer install smoke", () => {
  it("TypeScript 5 install still flags `as never` without an extra typescript-eslint dependency", () => {
    const dir = createConsumer({
      name: "ts5-consumer",
      private: true,
      type: "module",
      packageManager: "pnpm@12.15.0",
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
    const output = `${install.stdout}\n${install.stderr}`;
    expect(install.status, output).toBe(0);
    expect(output).not.toMatch(/unmet peer/i);
    expect(output).not.toMatch(/Issues with peer dependencies found/i);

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
