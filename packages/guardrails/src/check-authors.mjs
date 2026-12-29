/**
 * Reject commits whose author email is not in commit-authors.json.
 *
 * Usage:
 *   guardrails check-authors --pre-push
 *   guardrails check-authors --range A..B
 *   guardrails check-authors --commits SHA
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findRepoRoot } from "./repo.mjs";

const ZERO_SHA = /^0+$/;

/**
 * @param {string} root
 */
function loadAllowedEmails(root) {
  const configPath = join(root, "commit-authors.json");
  const raw = JSON.parse(readFileSync(configPath, "utf8"));
  const list = raw.allowedAuthorEmails;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`${configPath} must contain a non-empty allowedAuthorEmails array`);
  }
  return new Set(list.map((email) => String(email).trim().toLowerCase()));
}

/**
 * @param {string} root
 * @param {string[]} args
 * @param {import("node:child_process").ExecFileSyncOptions} [options]
 */
function git(root, args, options = {}) {
  const output = execFileSync("git", args, {
    encoding: "utf8",
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
  return String(output).trim();
}

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const args = {
    mode: /** @type {string | null} */ (null),
    range: /** @type {string | null} */ (null),
    commits: /** @type {string[]} */ ([]),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--pre-push") args.mode = "pre-push";
    else if (arg === "--range") {
      args.mode = "range";
      args.range = argv[++i] ?? null;
    } else if (arg === "--commits") {
      args.mode = "commits";
      while (argv[i + 1] && !String(argv[i + 1]).startsWith("--")) {
        args.commits.push(/** @type {string} */ (argv[++i]));
      }
    } else if (arg === "--help" || arg === "-h") args.mode = "help";
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

/**
 * @param {string} root
 * @param {string | null} range
 */
function commitsFromRange(root, range) {
  if (!range) throw new Error("--range requires a git revision range");
  const out = git(root, ["rev-list", "--reverse", "--no-merges", range]);
  return out ? out.split("\n").filter(Boolean) : [];
}

/**
 * @param {string} root
 * @param {string} stdin
 */
function commitsFromPrePush(root, stdin) {
  const shas = new Set();
  for (const line of stdin.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 4) continue;
    const localSha = parts[1];
    const remoteSha = parts[3];
    if (!localSha || ZERO_SHA.test(localSha)) continue;
    if (!remoteSha || ZERO_SHA.test(remoteSha)) {
      const out = git(root, ["rev-list", "--reverse", localSha, "--not", "--remotes"]);
      for (const sha of out ? out.split("\n").filter(Boolean) : []) shas.add(sha);
    } else {
      for (const sha of commitsFromRange(root, `${remoteSha}..${localSha}`)) shas.add(sha);
    }
  }
  return [...shas];
}

/**
 * @param {string} root
 * @param {string[]} shas
 * @param {Set<string>} allowed
 */
function inspectCommits(root, shas, allowed) {
  const blocked = [];
  for (const sha of shas) {
    const email = git(root, ["log", "-1", "--format=%ae", sha]).toLowerCase();
    const subject = git(root, ["log", "-1", "--format=%s", sha]);
    if (!allowed.has(email)) blocked.push({ sha, email, subject });
  }
  return blocked;
}

function printHelp() {
  process.stdout.write(`Check commit author emails against commit-authors.json

  --pre-push          Read git pre-push refs from stdin
  --range <rev-range> Check commits in a range (e.g. origin/main..HEAD)
  --commits <sha...>  Check specific commits
`);
}

/**
 * @param {string[]} argv
 * @param {{ cwd?: string, stdin?: string }} [options]
 * @returns {number}
 */
export function runCheckAuthors(argv, options = {}) {
  const args = parseArgs(argv);
  if (!args.mode || args.mode === "help") {
    printHelp();
    return args.mode === "help" ? 0 : 1;
  }

  const root = findRepoRoot(options.cwd ?? process.cwd());
  const allowed = loadAllowedEmails(root);
  let shas = [];
  if (args.mode === "pre-push") {
    shas = commitsFromPrePush(root, options.stdin ?? readFileSync(0, "utf8"));
  } else if (args.mode === "range") {
    shas = commitsFromRange(root, args.range);
  } else {
    shas = args.commits;
  }

  const blocked = inspectCommits(root, shas, allowed);
  if (blocked.length === 0) {
    process.stdout.write(
      `Commit author check passed (${shas.length} commit${shas.length === 1 ? "" : "s"}).\n`,
    );
    return 0;
  }

  process.stderr.write("Commit author check failed. These commits are not allowed:\n");
  for (const item of blocked) {
    process.stderr.write(`  ${item.sha.slice(0, 12)}  ${item.email}  ${item.subject}\n`);
  }
  process.stderr.write(
    `Allowed author emails: ${[...allowed].join(", ")}\n` +
      "Set git config user.email to an allowed address and recreate the commits.\n",
  );
  return 1;
}
