#!/usr/bin/env node
import { runChangesetRelease } from "../src/changeset-release.mjs";
import { runCheckAuthors } from "../src/check-authors.mjs";
import { runGitPreflight } from "../src/git-preflight.mjs";
import { runInstallHooks } from "../src/install-hooks.mjs";
import { runRepeat } from "../src/repeat.mjs";
import { runScreenshots } from "../src/screenshots.mjs";
import { runWorkspace } from "../src/workspace.mjs";

function printHelp() {
  process.stdout.write(`Shared guardrails CLI

  guardrails check-authors [--range A..B | --pre-push | --commits SHA...]
  guardrails changeset-release --version-file package.json --changelog-file CHANGELOG.md
  guardrails install-hooks
  guardrails git-preflight --repo philcon93/<repo>
  guardrails repeat [count] [pnpm-script] [-- extra args]
  guardrails screenshots [scenario...]
  guardrails workspace
`);
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];
  if (!command || command === "--help" || command === "-h") {
    printHelp();
    process.exit(command ? 0 : 1);
  }

  try {
    if (command === "changeset-release") {
      process.exit(runChangesetRelease(argv.slice(1)));
    }
    if (command === "check-authors") {
      process.exit(runCheckAuthors(argv.slice(1)));
    }
    if (command === "git-preflight") {
      process.exit(runGitPreflight(argv.slice(1)));
    }
    if (command === "install-hooks") {
      process.exit(runInstallHooks());
    }
    if (command === "repeat") {
      process.exit(runRepeat(argv.slice(1)));
    }
    if (command === "screenshots") {
      process.exit(await runScreenshots({ only: argv.slice(1) }));
    }
    if (command === "workspace") {
      process.exit(runWorkspace());
    }
    throw new Error(`Unknown command: ${command}`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  }
}

await main();
