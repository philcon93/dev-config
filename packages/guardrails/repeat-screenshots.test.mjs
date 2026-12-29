import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

function createShotDir() {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-shots-"));
  tempDirs.push(dir);
  writeFileSync(join(dir, "package.json"), `${JSON.stringify({ name: "fixture" })}\n`);
  return dir;
}

function runScreenshots(dir) {
  return spawnSync(process.execPath, [CLI, "screenshots"], {
    cwd: dir,
    encoding: "utf8",
  });
}

describe("screenshots config", () => {
  it("fails when the consuming repo has no screenshots config", () => {
    const dir = createShotDir();
    const result = runScreenshots(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/screenshots config/);
  });

  it("fails when screenshots.config.json is missing baseUrl", () => {
    const dir = createShotDir();
    writeFileSync(
      join(dir, "screenshots.config.json"),
      `${JSON.stringify({ routes: ["/"], viewports: [{ name: "desktop", width: 1280, height: 720 }] })}\n`,
    );
    const result = runScreenshots(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/baseUrl, routes and viewports/);
  });

  it("fails when screenshots.config.json is missing routes", () => {
    const dir = createShotDir();
    writeFileSync(
      join(dir, "screenshots.config.json"),
      `${JSON.stringify({
        baseUrl: "http://127.0.0.1:9",
        viewports: [{ name: "desktop", width: 1280, height: 720 }],
      })}\n`,
    );
    const result = runScreenshots(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/baseUrl, routes and viewports/);
  });

  it("fails when screenshots.config.json is missing viewports", () => {
    const dir = createShotDir();
    writeFileSync(
      join(dir, "screenshots.config.json"),
      `${JSON.stringify({ baseUrl: "http://127.0.0.1:9", routes: ["/"] })}\n`,
    );
    const result = runScreenshots(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/baseUrl, routes and viewports/);
  });

  it("prefers root screenshots.config.json over scripts/screenshots.config.json", () => {
    const dir = createShotDir();
    mkdirSync(join(dir, "scripts"));
    writeFileSync(
      join(dir, "screenshots.config.json"),
      `${JSON.stringify({ routes: ["/"], viewports: [{ name: "desktop", width: 1280, height: 720 }] })}\n`,
    );
    writeFileSync(
      join(dir, "scripts/screenshots.config.json"),
      `${JSON.stringify({
        baseUrl: "http://127.0.0.1:9",
        routes: ["/"],
        viewports: [{ name: "desktop", width: 1280, height: 720 }],
        timeoutMs: 1000,
      })}\n`,
    );
    const result = runScreenshots(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/baseUrl, routes and viewports/);
    expect(result.stderr).not.toMatch(/did not become ready|not reachable|startCommand/);
  });
});
