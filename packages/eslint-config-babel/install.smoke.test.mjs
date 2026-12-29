/**
 * Opt-in TypeScript 7 consumer install smoke test.
 * Stays behind ESLINT_CONFIG_INSTALL_SMOKE=1 so default `pnpm test` stays offline.
 *
 * Set ESLINT_CONFIG_BABEL_INSTALL_SPECIFIER to a git subdirectory specifier to
 * install from a pushed branch. The default is the local package directory.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ENABLED = process.env.ESLINT_CONFIG_INSTALL_SMOKE === "1";
const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const PACKAGE_SPECIFIER =
  process.env.ESLINT_CONFIG_BABEL_INSTALL_SPECIFIER ?? `file:${PACKAGE_ROOT}`;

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

describe.skipIf(!ENABLED)("TypeScript 7 consumer install smoke", () => {
  it("installs with TypeScript 7 and reports no unmet typescript peers", () => {
    const dir = mkdtempSync(join(tmpdir(), "eslint-config-babel-install-"));
    tempDirs.push(dir);
    writeFileSync(
      join(dir, "package.json"),
      `${JSON.stringify(
        {
          name: "ts7-consumer",
          private: true,
          type: "module",
          packageManager: "pnpm@12.15.0",
          devDependencies: {
            "@babel/core": "^8.1.9",
            "@babel/eslint-parser": "^8.1.8",
            "@babel/preset-react": "^8.1.5",
            "@babel/preset-typescript": "^8.1.8",
            "@philcon93/eslint-config-babel": PACKAGE_SPECIFIER,
            eslint: "^9.38.0",
            typescript: "^7.1.2",
          },
        },
        null,
        2,
      )}\n`,
    );

    const install = run(dir, "pnpm", ["install"]);
    const output = `${install.stdout}\n${install.stderr}`;
    expect(install.status, output).toBe(0);
    expect(output).not.toMatch(/unmet peer/i);
    expect(output).not.toMatch(/Issues with peer dependencies found/i);

    const peers = run(dir, "pnpm", ["peers", "check"]);
    expect(peers.status, `${peers.stdout}\n${peers.stderr}`).toBe(0);

    const tsc = run(dir, "pnpm", ["exec", "tsc", "--version"]);
    expect(tsc.status, tsc.stderr).toBe(0);
    expect(tsc.stdout.trim()).toMatch(/^Version 7\./);
  }, 180000);
});
