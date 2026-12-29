#!/usr/bin/env node
/**
 * Enable this repo's git hooks after install.
 * Skip when the checkout is a git dependency inside another project's node_modules.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

if (ROOT.split(/[/\\]/).includes("node_modules")) {
  process.exit(0);
}
if (!existsSync(join(ROOT, "packages", "guardrails", "bin", "guardrails.mjs"))) {
  process.exit(0);
}

try {
  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
    cwd: ROOT,
    stdio: "ignore",
  });
} catch {
  process.exit(0);
}

execFileSync(
  process.execPath,
  [join(ROOT, "packages/guardrails/bin/guardrails.mjs"), "install-hooks"],
  {
    cwd: ROOT,
    stdio: "inherit",
  },
);
