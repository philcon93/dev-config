import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { pinnedPnpm, shellPath } from "./src/workspace.mjs";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const CLI = join(PACKAGE_ROOT, "bin/guardrails.mjs");
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

/**
 * A repo pinned to pnpm 12.15.0, and a bin folder with a pnpm that answers
 * `installed` and an npm that logs its arguments and "installs" `afterInstall`.
 */
function createWorkspace({ installed, afterInstall = installed, packageManager = "pnpm@12.15.0" }) {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-workspace-"));
  tempDirs.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(dir, "version"), installed);
  writeFileSync(
    join(dir, "package.json"),
    `${JSON.stringify({ name: "fixture", packageManager })}\n`,
  );
  writeFileSync(join(bin, "pnpm"), `#!/bin/sh\ncat "${dir}/version"\n`);
  writeFileSync(
    join(bin, "npm"),
    `#!/bin/sh\necho "$@" >> "${dir}/npm.log"\nprintf %s "${afterInstall}" > "${dir}/version"\n`,
  );
  for (const name of ["pnpm", "npm"]) chmodSync(join(bin, name), 0o755);
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
  delete env.PLAYWRIGHT_CHROMIUM_PATH;
  // A consuming fixture has no installed Playwright; do not resolve the host toolchain.
  delete env.NODE_PATH;
  const run = (overrides = {}) =>
    spawnSync(process.execPath, [CLI, "workspace"], {
      cwd: dir,
      encoding: "utf8",
      env: { ...env, ...overrides },
    });
  const npmLog = () => {
    try {
      return readFileSync(join(dir, "npm.log"), "utf8").trim();
    } catch {
      return "";
    }
  };
  return { run, npmLog };
}

describe("workspace", () => {
  it("reads the pnpm version from packageManager, with or without a hash", () => {
    expect(pinnedPnpm("pnpm@12.15.0")).toBe("12.15.0");
    expect(pinnedPnpm("pnpm@12.15.0+sha512.abc")).toBe("12.15.0");
    expect(pinnedPnpm("yarn@4.0.0")).toBeNull();
    expect(pinnedPnpm(undefined)).toBeNull();
  });

  it("ignores the folders pnpm adds to PATH for scripts", () => {
    const path = [
      "/repo/node_modules/.bin",
      "/home/me/.local/share/pnpm/.tools/pnpm/12.15.0/bin",
      "/usr/bin",
    ].join(delimiter);
    expect(shellPath(path)).toBe("/usr/bin");
  });

  it("installs the pinned pnpm when the workspace has another version", () => {
    const { run, npmLog } = createWorkspace({ installed: "10.28.0", afterInstall: "12.15.0" });
    const result = run();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(npmLog()).toBe("install --global pnpm@12.15.0");
  });

  it("installs nothing when the pinned pnpm is already there", () => {
    const { run, npmLog } = createWorkspace({ installed: "12.15.0" });
    expect(run().status).toBe(0);
    expect(npmLog()).toBe("");
  });

  it("fails with the command to run when another pnpm still comes first", () => {
    const { run } = createWorkspace({ installed: "10.28.0" });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/npm install --global pnpm@12\.15\.0/);
  });

  it("honors an explicitly configured existing Chromium path", () => {
    const { run, npmLog } = createWorkspace({ installed: "12.15.0", packageManager: null });
    const result = run({ PLAYWRIGHT_CHROMIUM_PATH: process.execPath });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `Chromium: using PLAYWRIGHT_CHROMIUM_PATH (${process.execPath}).`,
    );
    expect(npmLog()).toBe("");
  });

  it("does nothing in a repo with no pnpm pin and no Playwright", () => {
    const { run, npmLog } = createWorkspace({ installed: "10.28.0", packageManager: null });
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/pins no pnpm version/);
    expect(result.stdout).toMatch(/doesn't install Playwright/);
    expect(npmLog()).toBe("");
  });
});
