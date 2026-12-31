/** Check the local checkout and authentication before building a PR. No refs are changed. */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const OWNER = "philcon93";
const IDENTITY = "Phil <13529653+philcon93@users.noreply.github.com>";
const REPO = /^philcon93\/[a-zA-Z0-9_.-]+$/;

function printHelp() {
  process.stdout.write(`Check checkout and authenticated Git/PR access without changing remote refs.

  guardrails git-preflight --repo philcon93/<repo>

Configure the exact commit identity before running. Use the expected repository
from the task, rather than inferring it from the checkout.
`);
}

/** @param {string} url */
function githubRepo(url) {
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+)\/?$/.exec(
      url,
    );
  return match?.[1]?.replace(/\.git$/, "").toLowerCase() ?? null;
}

/**
 * Use bounded, noninteractive probes; never surface command stderr or auth URLs,
 * since credential helpers may include secrets in diagnostics.
 * @param {string} cwd
 * @param {string} command
 * @param {string[]} args
 * @param {number} [timeout]
 */
function probe(cwd, command, args, timeout = 20_000) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GIT_ASKPASS: "false",
      SSH_ASKPASS: "false",
      SSH_ASKPASS_REQUIRE: "never",
      GCM_INTERACTIVE: "Never",
      GH_PROMPT_DISABLED: "1",
      GIT_OPTIONAL_LOCKS: "0",
    },
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

/** @param {string} message */
function blocked(message) {
  process.stderr.write(`Git preflight blocked: ${message}\n`);
  return 1;
}

/**
 * @param {string[]} argv
 * @param {{ cwd?: string }} [options]
 */
export function runGitPreflight(argv, options = {}) {
  if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
    printHelp();
    return 0;
  }
  const expected = argv[1];
  if (argv.length !== 2 || argv[0] !== "--repo" || !expected || !REPO.test(expected)) {
    return blocked("Pass --repo philcon93/<repo> with the intended repository.");
  }
  const cwd = options.cwd ?? process.cwd();
  /** @param {string[]} args */
  const git = (args) => probe(cwd, "git", args);
  /** @param {string[]} args */
  const gh = (args) => probe(cwd, "gh", args);

  if (
    git(["rev-parse", "--is-inside-work-tree"]) !== "true" ||
    !git(["rev-parse", "--verify", "HEAD^{commit}"])
  ) {
    return blocked("Open a real Git checkout with an initial commit. Initialize new repos first.");
  }

  const author = git(["var", "GIT_AUTHOR_IDENT"]);
  const committer = git(["var", "GIT_COMMITTER_IDENT"]);
  if (
    ![author, committer].every((identity) => identity?.replace(/ \d+ [+-]\d{4}$/, "") === IDENTITY)
  ) {
    return blocked(
      `Set the repository-local author and committer to ${IDENTITY} with git config user.name and git config user.email; check GIT_AUTHOR_* and GIT_COMMITTER_* overrides.`,
    );
  }

  const fetchUrl = git(["remote", "get-url", "--all", "origin"]);
  const pushUrl = git(["remote", "get-url", "--push", "--all", "origin"]);
  if (
    githubRepo(fetchUrl ?? "") !== expected.toLowerCase() ||
    githubRepo(pushUrl ?? "") !== expected.toLowerCase()
  ) {
    return blocked(
      `Both origin fetch and push must identify ${expected} on github.com without embedded credentials. Verify the intended checkout and URLs.`,
    );
  }

  if (gh(["api", "--hostname", "github.com", "user", "--jq", ".login"]) !== OWNER) {
    return blocked(
      `GitHub CLI is missing, inaccessible, or not authenticated as ${OWNER}. Use an approved GitHub authentication flow in this workspace.`,
    );
  }

  if (
    gh(["api", "--hostname", "github.com", `repos/${expected}`, "--jq", ".permissions.push"]) !==
    "true"
  ) {
    return blocked(
      `GitHub did not report push permission for ${expected}. Verify the approved account and repository access.`,
    );
  }

  if (git(["ls-remote", "--heads", "origin"]) === null) {
    return blocked(
      "Git cannot reach origin noninteractively. Check network and Git credential configuration.",
    );
  }

  // A public repo can be read anonymously even when Git's credentials cannot
  // reach receive-pack. Dry-run a unique branch; do not invoke pre-push hooks.
  const target = `refs/heads/guardrails-preflight-${randomUUID()}`;
  if (
    git(["push", "--dry-run", "--no-verify", "--porcelain", "origin", `HEAD:${target}`]) === null
  ) {
    return blocked(
      "Git dry-run push failed. Verify the authorized Git transport credentials before implementation.",
    );
  }

  process.stdout.write(
    `Git preflight passed for ${expected}: checkout, identity, GitHub account, reported push permission and dry-run transport. No refs changed. Actual pushes and PRs remain subject to repository rules.\n`,
  );
  return 0;
}
