/**
 * Get a fresh cloud workspace ready to run `pnpm check` and browser tests.
 * Safe to run more than once: it only installs what is missing.
 *
 * 1. pnpm. When the workspace's own pnpm differs from the repo's
 *    `packageManager` pin, pnpm downloads the pinned version and puts it first
 *    on PATH for scripts. In some workspaces that copy is left as a
 *    placeholder with no shebang, so anything that starts pnpm directly fails
 *    (Turborepo reports "Exec format error (os error 8)"). Installing the
 *    pinned version globally means no switch happens.
 * 2. Chromium. Where Playwright's own download is blocked, fall back to the
 *    build in the `@sparticuz/chromium` npm package.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { delimiter, join, sep } from "node:path";
import { findRepoRoot } from "./repo.mjs";

const CHROMIUM_PACKAGE = "@sparticuz/chromium@^158.0.0";

/**
 * @param {unknown} packageManager
 * @returns {string | null}
 */
export function pinnedPnpm(packageManager) {
  if (typeof packageManager !== "string") return null;
  return /^pnpm@(\d+\.\d+\.\d+[^+]*)/.exec(packageManager)?.[1] ?? null;
}

/**
 * PATH as a plain shell sees it, without what `pnpm exec` and scripts add.
 *
 * @param {string} path
 */
export function shellPath(path) {
  return path
    .split(delimiter)
    .filter((dir) => !dir.includes(join("node_modules", ".bin")))
    .filter((dir) => !dir.includes(`${sep}.tools${sep}`))
    .join(delimiter);
}

function shellEnv() {
  return { ...process.env, PATH: shellPath(process.env.PATH ?? "") };
}

/** The pnpm version a plain shell gets, asked outside any repo so it can't switch. */
function shellPnpmVersion() {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-pnpm-"));
  try {
    const result = spawnSync("pnpm", ["--version"], {
      cwd: dir,
      encoding: "utf8",
      env: shellEnv(),
    });
    return result.status === 0 ? result.stdout.trim() : null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * @param {string} root
 */
function setUpPnpm(root) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const wanted = pinnedPnpm(pkg.packageManager);
  if (!wanted) {
    process.stdout.write("pnpm: package.json pins no pnpm version, nothing to do.\n");
    return;
  }
  if (shellPnpmVersion() === wanted) {
    process.stdout.write(`pnpm: ${wanted} is ready.\n`);
    return;
  }
  process.stdout.write(`pnpm: installing the pinned ${wanted}.\n`);
  spawnSync("npm", ["install", "--global", `pnpm@${wanted}`], {
    cwd: homedir(),
    stdio: "inherit",
    env: shellEnv(),
  });
  const now = shellPnpmVersion();
  if (now !== wanted) {
    throw new Error(
      `pnpm on PATH is ${now ?? "missing"}, but this repo pins ${wanted}. Run: npm install --global pnpm@${wanted}`,
    );
  }
}

/**
 * @param {string} root
 * @returns {string | null | undefined} undefined when the repo has no Playwright
 */
function playwrightChromium(root) {
  const requireFromRoot = createRequire(join(root, "package.json"));
  for (const id of ["@playwright/test", "playwright"]) {
    try {
      const path = requireFromRoot(id).chromium.executablePath();
      return existsSync(path) ? path : null;
    } catch {
      // try the next package
    }
  }
  return undefined;
}

function installFallbackChromium() {
  const dir = join(homedir(), ".cache", "guardrails", "chromium");
  mkdirSync(dir, { recursive: true });
  const install = spawnSync("npm", ["install", "--prefix", dir, CHROMIUM_PACKAGE], {
    cwd: dir,
    stdio: ["ignore", "ignore", "inherit"],
    env: shellEnv(),
  });
  if (install.status !== 0) return null;
  const unpack = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'const { default: chromium } = await import("@sparticuz/chromium"); process.stdout.write(await chromium.executablePath());',
    ],
    { cwd: dir, encoding: "utf8" },
  );
  const path = unpack.stdout?.trim();
  return unpack.status === 0 && path && existsSync(path) ? path : null;
}

/**
 * @param {string} root
 */
function setUpChromium(root) {
  const configured = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  if (configured && existsSync(configured)) {
    process.stdout.write(`Chromium: using PLAYWRIGHT_CHROMIUM_PATH (${configured}).\n`);
    return;
  }
  let found = playwrightChromium(root);
  if (found === undefined) {
    process.stdout.write("Chromium: this repo doesn't install Playwright, nothing to do.\n");
    return;
  }
  if (!found) {
    spawnSync("pnpm", ["exec", "playwright", "install", "chromium"], {
      cwd: root,
      stdio: "ignore",
      env: shellEnv(),
    });
    found = playwrightChromium(root);
  }
  if (found) {
    process.stdout.write("Chromium: Playwright's own build is ready.\n");
    return;
  }
  const fallback = process.platform === "linux" ? installFallbackChromium() : null;
  if (!fallback) {
    throw new Error(
      "No Chromium for Playwright. Install one, then set PLAYWRIGHT_CHROMIUM_PATH to its path.",
    );
  }
  process.stdout.write(
    `Chromium: Playwright's download is blocked here, so use this build instead:\n\n  export PLAYWRIGHT_CHROMIUM_PATH=${fallback}\n\n`,
  );
}

/**
 * @param {{ cwd?: string }} [options]
 * @returns {number}
 */
export function runWorkspace(options = {}) {
  const root = findRepoRoot(options.cwd ?? process.cwd());
  setUpPnpm(root);
  setUpChromium(root);
  return 0;
}
