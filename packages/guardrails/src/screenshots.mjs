/**
 * Capture configured routes at desktop and mobile sizes.
 * Reads screenshots.config.json from the consuming repo root, or
 * scripts/screenshots.config.json. Reuses a server on the configured base URL,
 * otherwise starts `startCommand` when the config provides one.
 * Always exits within the configured timeout.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { findExisting, findRepoRoot } from "./repo.mjs";

/**
 * @param {string} root
 */
function loadConfig(root) {
  const configPath = findExisting(root, [
    "screenshots.config.json",
    "scripts/screenshots.config.json",
  ]);
  if (!configPath) {
    throw new Error(
      "No screenshots config found. Add screenshots.config.json or scripts/screenshots.config.json.",
    );
  }
  return JSON.parse(readFileSync(configPath, "utf8"));
}

/**
 * @param {Promise<unknown>} promise
 * @param {number} ms
 * @param {string} label
 */
function withTimeout(promise, ms, label) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {string} url
 */
async function isReachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000), redirect: "manual" });
    return response.status > 0;
  } catch {
    return false;
  }
}

/**
 * @param {string} url
 * @param {number} deadline
 */
async function waitForServer(url, deadline) {
  while (Date.now() < deadline) {
    if (await isReachable(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server at ${url} did not become ready`);
}

/**
 * @param {string} root
 * @param {string[] | undefined} startCommand
 */
function startApp(root, startCommand) {
  if (!startCommand || startCommand.length === 0) {
    throw new Error(
      "Server is not reachable and screenshots config has no startCommand. Start the app, or set startCommand.",
    );
  }
  const command = startCommand[0];
  if (!command) {
    throw new Error("startCommand must start with an executable name");
  }
  const args = startCommand.slice(1);
  const child = spawn(command, args, {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    env: { ...process.env },
  });
  child.stdout?.on("data", () => {});
  child.stderr?.on("data", () => {});
  return child;
}

/**
 * @param {import("node:child_process").ChildProcess | null} child
 */
function stopApp(child) {
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      // already exited
    }
  }
}

/**
 * @param {string} route
 */
function routeSlug(route) {
  if (route === "/") return "home";
  return route.replace(/^\//, "").replace(/[^\w.-]+/g, "-") || "home";
}

/**
 * @param {string} root
 * @param {Record<string, any>} config
 */
async function capture(root, config) {
  const requireFromRoot = createRequire(join(root, "package.json"));
  const playwrightId = config.playwrightPackage ?? "@playwright/test";
  let chromium;
  try {
    ({ chromium } = requireFromRoot(playwrightId));
  } catch {
    ({ chromium } = requireFromRoot("playwright"));
  }
  const outDir = join(root, config.outDir ?? "screenshots");
  mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch();
  try {
    for (const viewport of config.viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
      });
      const page = await context.newPage();
      for (const route of config.routes) {
        const url = new URL(route, config.baseUrl).toString();
        await page.goto(url, { waitUntil: "networkidle", timeout: 15000 });
        const file = join(outDir, `${routeSlug(route)}-${viewport.name}.png`);
        await page.screenshot({ path: file, fullPage: true });
        process.stdout.write(`wrote ${file}\n`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

/**
 * @param {{ cwd?: string }} [options]
 * @returns {Promise<number>}
 */
export async function runScreenshots(options = {}) {
  const root = findRepoRoot(options.cwd ?? process.cwd());
  const config = loadConfig(root);
  if (!config.baseUrl || !Array.isArray(config.routes) || !Array.isArray(config.viewports)) {
    throw new Error("screenshots config must include baseUrl, routes and viewports");
  }
  const timeoutMs = Number(config.timeoutMs) || 90000;
  const deadline = Date.now() + timeoutMs;
  /** @type {import("node:child_process").ChildProcess | null} */
  let started = null;

  const hardExit = setTimeout(() => {
    process.stderr.write(`screenshots timed out after ${timeoutMs}ms\n`);
    stopApp(started);
    process.exit(1);
  }, timeoutMs);
  try {
    await withTimeout(
      (async () => {
        if (!(await isReachable(config.baseUrl))) {
          started = startApp(root, config.startCommand);
          await waitForServer(config.baseUrl, deadline);
        }
        await capture(root, config);
      })(),
      timeoutMs,
      "screenshots",
    );
    return 0;
  } finally {
    clearTimeout(hardExit);
    stopApp(started);
  }
}
