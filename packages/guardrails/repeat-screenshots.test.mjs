import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

function runScreenshots(dir, args = [], env = {}) {
  return spawnSync(process.execPath, [CLI, "screenshots", ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...env },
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

/**
 * A stand-in for Playwright that writes what it was asked to do to calls.log,
 * so these tests need no browser.
 */
const FAKE_PLAYWRIGHT = `
const { appendFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const log = (line) => appendFileSync(join(__dirname, "calls.log"), line + "\\n");
let contexts = 0;
exports.chromium = {
  launch: async (options) => {
    log("launch " + (options.executablePath ?? "default"));
    return {
      close: async () => {},
      newContext: async () => {
        const id = ++contexts;
        return {
          close: async () => log("close " + id),
          newPage: async () => ({
            goto: async (url) => log("goto " + id + " " + new URL(url).pathname),
            screenshot: async ({ path }) => writeFileSync(path, String(id)),
          }),
        };
      },
    };
  },
};
`;

const SERVER = `require("node:http").createServer((_, res) => res.end("ok")).listen(Number(process.argv[2]), "127.0.0.1");`;

const FRIENDS_SCENARIO = `export default async ({ page, newVisitor, shot, url }) => {
  await page.goto(url("/room"));
  const friend = await newVisitor("/room");
  await shot("mine");
  await shot("theirs", friend);
};
`;

describe("screenshots scenarios", () => {
  let port = 41870;

  function createScenarioDir(config = {}) {
    const dir = createShotDir();
    port += 1;
    writeFileSync(join(dir, "fake-playwright.cjs"), FAKE_PLAYWRIGHT);
    writeFileSync(join(dir, "server.cjs"), SERVER);
    writeFileSync(join(dir, "friends.mjs"), FRIENDS_SCENARIO);
    writeFileSync(join(dir, "empty.mjs"), "export const nothing = true;\n");
    writeFileSync(
      join(dir, "screenshots.config.json"),
      `${JSON.stringify({
        baseUrl: `http://127.0.0.1:${port}`,
        timeoutMs: 15000,
        startCommand: [process.execPath, "server.cjs", String(port)],
        playwrightPackage: "./fake-playwright.cjs",
        routes: ["/"],
        scenarios: ["friends.mjs"],
        viewports: [
          { name: "desktop", width: 1280, height: 720 },
          { name: "mobile", width: 390, height: 844 },
        ],
        ...config,
      })}\n`,
    );
    return dir;
  }

  const calls = (dir) => readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n");

  it("runs each scenario at every viewport, after the routes", () => {
    const dir = createScenarioDir();
    const result = runScreenshots(dir);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    for (const viewport of ["desktop", "mobile"]) {
      for (const shot of ["home", "friends-mine", "friends-theirs"]) {
        expect(result.stdout).toContain(`${shot}-${viewport}.png`);
      }
    }
  });

  it("gives another visitor their own browser context, and closes every context", () => {
    const dir = createScenarioDir();
    expect(runScreenshots(dir, ["friends"]).status).toBe(0);
    const mine = readFileSync(join(dir, "screenshots/friends-mine-desktop.png"), "utf8");
    const theirs = readFileSync(join(dir, "screenshots/friends-theirs-desktop.png"), "utf8");
    expect(mine).not.toBe(theirs);
    expect(calls(dir).filter((line) => line.startsWith("close"))).toHaveLength(4);
  });

  it("captures only the named scenario, without the routes", () => {
    const dir = createScenarioDir();
    const result = runScreenshots(dir, ["friends"]);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("home-desktop.png");
  });

  it("launches the browser at PLAYWRIGHT_CHROMIUM_PATH when it is set", () => {
    const dir = createScenarioDir();
    const result = runScreenshots(dir, [], { PLAYWRIGHT_CHROMIUM_PATH: "/opt/my-chromium" });
    expect(result.status).toBe(0);
    expect(calls(dir)[0]).toBe("launch /opt/my-chromium");
  });

  it("names the known scenarios when asked for one that doesn't exist", () => {
    const result = runScreenshots(createScenarioDir(), ["nope"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Unknown screenshots scenario: nope\. Known scenarios: friends/);
  });

  it("enforces its deadline when a scenario import never resolves", () => {
    const dir = createScenarioDir({ scenarios: ["hung.mjs"], timeoutMs: 200 });
    writeFileSync(
      join(dir, "hung.mjs"),
      "setInterval(() => {}, 1000);\nawait new Promise(() => {});\nexport default async () => {};\n",
    );
    // An independent child-process timeout prevents the regression itself hanging CI.
    const result = spawnSync(process.execPath, [CLI, "screenshots"], {
      cwd: dir,
      encoding: "utf8",
      timeout: 3000,
      killSignal: "SIGKILL",
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/screenshots timed out after 200ms/);
  }, 10_000);

  it("fails when a scenario has no default export", () => {
    const result = runScreenshots(createScenarioDir({ scenarios: ["empty.mjs"] }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/must export a default function/);
  });
});
