import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const CLI = join(PACKAGE_ROOT, "bin/guardrails.mjs");
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("repeat", () => {
  it("rejects a non-positive count", () => {
    const result = spawnSync(process.execPath, [CLI, "repeat", "0", "test"], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/positive integer/);
  });
});

describe("screenshots config", () => {
  it("fails when the consuming repo has no screenshots config", () => {
    const dir = mkdtempSync(join(tmpdir(), "guardrails-shots-"));
    tempDirs.push(dir);
    writeFileSync(join(dir, "package.json"), `${JSON.stringify({ name: "fixture" })}\n`);
    const result = spawnSync(process.execPath, [CLI, "screenshots"], {
      cwd: dir,
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/screenshots config/);
  });
});
