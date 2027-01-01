/**
 * Capture configured routes and scenarios at desktop and mobile sizes.
 * Reads screenshots.config.json from the consuming repo root, or
 * scripts/screenshots.config.json. A scenario is a committed script that
 * clicks through to a state a plain route can't show, so it is written once
 * rather than by each session. Reuses a server on the configured base URL,
 * otherwise starts `startCommand` when the config provides one.
 * The deadline covers asynchronous scenario loading, server startup and capture.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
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
 * @typedef {object} ScenarioContext
 * @property {any} page A page in a fresh browser context.
 * @property {any} context That page's browser context.
 * @property {string} baseUrl
 * @property {{ name: string, width: number, height: number }} viewport
 * @property {(path: string) => string} url Full address for a path on the site.
 * @property {(path?: string) => Promise<any>} newVisitor Another person: a page in its own context, with its own storage.
 * @property {(name: string, page?: any) => Promise<void>} shot Save a picture of the page as it is now.
 */

/**
 * @typedef {{ name: string, run: (context: ScenarioContext) => Promise<void> }} Scenario
 */

/**
 * @param {string} root
 * @param {unknown} scenarios
 * @param {string[]} only
 * @returns {Promise<Scenario[]>}
 */
async function loadScenarios(root, scenarios, only) {
  if (scenarios !== undefined && !Array.isArray(scenarios)) {
    throw new Error("screenshots config: scenarios must be a list of script paths");
  }
  /** @type {string[]} */
  const files = scenarios ?? [];
  const named = files.map((file) => ({ file, name: basename(file, extname(file)) }));
  for (const name of only) {
    if (!named.some((scenario) => scenario.name === name)) {
      const known = named.map((scenario) => scenario.name).join(", ") || "none";
      throw new Error(`Unknown screenshots scenario: ${name}. Known scenarios: ${known}`);
    }
  }
  const wanted = only.length > 0 ? named.filter(({ name }) => only.includes(name)) : named;
  /** @type {Scenario[]} */
  const loaded = [];
  for (const { file, name } of wanted) {
    const module = await import(pathToFileURL(join(root, file)).href);
    if (typeof module.default !== "function") {
      throw new Error(`Screenshots scenario ${file} must export a default function`);
    }
    loaded.push({ name, run: module.default });
  }
  return loaded;
}

/**
 * @param {any} browser
 * @param {Scenario} scenario
 * @param {Record<string, any>} config
 * @param {any} viewport
 * @param {string} outDir
 */
async function runScenario(browser, scenario, config, viewport, outDir) {
  const size = { width: viewport.width, height: viewport.height };
  /** @param {string} path */
  const url = (path) => new URL(path, config.baseUrl).toString();
  /** @type {any[]} */
  const contexts = [];
  const openContext = async () => {
    const context = await browser.newContext({ viewport: size, baseURL: config.baseUrl });
    contexts.push(context);
    return context;
  };
  try {
    const context = await openContext();
    const page = await context.newPage();
    await scenario.run({
      page,
      context,
      baseUrl: config.baseUrl,
      viewport,
      url,
      newVisitor: async (path) => {
        const visitor = await (await openContext()).newPage();
        if (path) await visitor.goto(url(path));
        return visitor;
      },
      shot: async (name, target = page) => {
        const file = join(outDir, `${scenario.name}-${name}-${viewport.name}.png`);
        await target.screenshot({ path: file });
        process.stdout.write(`wrote ${file}\n`);
      },
    });
  } finally {
    for (const context of contexts) await context.close();
  }
}

/**
 * @param {string} root
 * @param {Record<string, any>} config
 * @param {Scenario[]} scenarios
 * @param {string[]} routes
 */
async function capture(root, config, scenarios, routes) {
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

  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  try {
    for (const viewport of config.viewports) {
      if (routes.length > 0) {
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
        });
        const page = await context.newPage();
        for (const route of routes) {
          const url = new URL(route, config.baseUrl).toString();
          await page.goto(url, { waitUntil: "networkidle", timeout: 15000 });
          const file = join(outDir, `${routeSlug(route)}-${viewport.name}.png`);
          await page.screenshot({ path: file, fullPage: true });
          process.stdout.write(`wrote ${file}\n`);
        }
        await context.close();
      }
      for (const scenario of scenarios) {
        await runScenario(browser, scenario, config, viewport, outDir);
      }
    }
  } finally {
    await browser.close();
  }
}

/**
 * Naming scenarios captures those alone; with no names it captures every
 * route and scenario.
 *
 * @param {{ cwd?: string, only?: string[] }} [options]
 * @returns {Promise<number>}
 */
export async function runScreenshots(options = {}) {
  const root = findRepoRoot(options.cwd ?? process.cwd());
  const config = loadConfig(root);
  if (!config.baseUrl || !Array.isArray(config.routes) || !Array.isArray(config.viewports)) {
    throw new Error("screenshots config must include baseUrl, routes and viewports");
  }
  const only = options.only ?? [];
  const routes = only.length > 0 ? [] : config.routes;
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
        const scenarios = await loadScenarios(root, config.scenarios, only);
        if (!(await isReachable(config.baseUrl))) {
          started = startApp(root, config.startCommand);
          await waitForServer(config.baseUrl, deadline);
        }
        await capture(root, config, scenarios, routes);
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
