import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Walk up from `start` looking for a git work tree, then fall back to cwd.
 *
 * @param {string} [start]
 * @returns {string}
 */
export function findRepoRoot(start = process.cwd()) {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: start,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    let dir = start;
    while (true) {
      if (existsSync(join(dir, "commit-authors.json")) || existsSync(join(dir, "package.json"))) {
        return dir;
      }
      const parent = dirname(dir);
      if (parent === dir) return start;
      dir = parent;
    }
  }
}

/**
 * @param {string} root
 * @param {string[]} candidates
 * @returns {string | null}
 */
export function findExisting(root, candidates) {
  for (const relative of candidates) {
    const path = join(root, relative);
    if (existsSync(path)) return path;
  }
  return null;
}
