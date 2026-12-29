/**
 * Point core.hooksPath at .githooks and write a pre-push hook that runs
 * `guardrails check-authors --pre-push`. Safe to run more than once.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findRepoRoot } from "./repo.mjs";

const HOOK_SOURCE = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks", "pre-push");

/**
 * @param {{ cwd?: string }} [options]
 * @returns {number}
 */
export function runInstallHooks(options = {}) {
  const root = findRepoRoot(options.cwd ?? process.cwd());
  try {
    execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: root,
      stdio: "ignore",
    });
  } catch {
    process.stderr.write("install-hooks must run inside a git work tree.\n");
    return 1;
  }

  const hooksDir = join(root, ".githooks");
  const hookPath = join(hooksDir, "pre-push");
  const source = readFileSync(HOOK_SOURCE, "utf8");
  mkdirSync(hooksDir, { recursive: true });
  writeFileSync(hookPath, source);
  chmodSync(hookPath, 0o755);
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: root });
  process.stdout.write("Git hooks installed at .githooks (core.hooksPath).\n");
  return 0;
}
