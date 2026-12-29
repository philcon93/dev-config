import { spawnSync, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runInstallHooks } from "./src/install-hooks.mjs";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const CLI = join(PACKAGE_ROOT, "bin/guardrails.mjs");
const PACKAGED_HOOK = join(PACKAGE_ROOT, "hooks/pre-push");
const ALLOWED_EMAIL = "13529653+philcon93@users.noreply.github.com";
const BLOCKED_EMAIL = "agent@example.com";
const OLDER_MAIN_EMAIL = "philip.connah93@gmail.com";
const ZERO_SHA = "0".repeat(40);

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

function track(dir) {
  tempDirs.push(dir);
  return dir;
}

function gitEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_COMMON_DIR;
  return env;
}

function git(cwd, args, extraEnv = {}) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: gitEnv(extraEnv),
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function createTempRepo({ authors } = {}) {
  const dir = track(mkdtempSync(join(tmpdir(), "guardrails-authors-")));
  mkdirSync(join(dir, "scripts"));
  if (authors === undefined) {
    writeFileSync(
      join(dir, "commit-authors.json"),
      `${JSON.stringify({ allowedAuthorEmails: [ALLOWED_EMAIL] }, null, 2)}\n`,
    );
  } else if (authors !== null) {
    writeFileSync(join(dir, "commit-authors.json"), `${JSON.stringify(authors, null, 2)}\n`);
  }
  git(dir, ["init", "--initial-branch=main"]);
  git(dir, ["config", "user.name", "Guardrail Test"]);
  git(dir, ["config", "user.email", ALLOWED_EMAIL]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  return dir;
}

function commit(dir, email, message) {
  writeFileSync(join(dir, "file.txt"), `${message}\n`);
  git(dir, ["add", "file.txt"]);
  git(dir, ["commit", "-m", message], {
    GIT_AUTHOR_NAME: "Author",
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: "Author",
    GIT_COMMITTER_EMAIL: email,
  });
  return git(dir, ["rev-parse", "HEAD"]);
}

function addBareRemote(dir) {
  const bare = track(mkdtempSync(join(tmpdir(), "guardrails-remote-")));
  git(bare, ["init", "--bare", "--initial-branch=main"]);
  git(dir, ["remote", "add", "origin", bare]);
  git(dir, ["push", "-u", "origin", "main"]);
  return bare;
}

function runCli(dir, args, stdin = "") {
  return spawnSync(process.execPath, [CLI, "check-authors", ...args], {
    cwd: dir,
    encoding: "utf8",
    input: stdin,
    env: gitEnv(),
  });
}

function runInstallHooksCli(dir) {
  return spawnSync(process.execPath, [CLI, "install-hooks"], {
    cwd: dir,
    encoding: "utf8",
    env: gitEnv(),
  });
}

function runHook(dir, stdin = "") {
  return spawnSync(join(dir, ".githooks/pre-push"), ["origin", dir], {
    cwd: dir,
    encoding: "utf8",
    input: stdin,
    env: gitEnv({ PATH: `${join(PACKAGE_ROOT, "../../node_modules/.bin")}:${process.env.PATH}` }),
  });
}

function prePushStdin(localRef, localSha, remoteRef, remoteSha) {
  return `${localRef} ${localSha} ${remoteRef} ${remoteSha}\n`;
}

describe("check-authors CLI", () => {
  it("allows a commit authored with the permitted email", () => {
    const dir = createTempRepo();
    const sha = commit(dir, ALLOWED_EMAIL, "allowed author");
    const result = runCli(dir, ["--commits", sha]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/passed \(1 commit\)/);
  });

  it("blocks a commit whose author email is not allowed", () => {
    const dir = createTempRepo();
    const sha = commit(dir, BLOCKED_EMAIL, "blocked author");
    const result = runCli(dir, ["--commits", sha]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(sha.slice(0, 12));
    expect(result.stderr).toContain(BLOCKED_EMAIL);
  });

  it("fails a mixed range that contains an allowed commit and a blocked commit", () => {
    const dir = createTempRepo();
    const base = commit(dir, ALLOWED_EMAIL, "base");
    commit(dir, ALLOWED_EMAIL, "allowed");
    commit(dir, BLOCKED_EMAIL, "blocked");
    const result = runCli(dir, ["--range", `${base}..HEAD`]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(BLOCKED_EMAIL);
  });

  it("passes an empty range and reports 0 commits", () => {
    const dir = createTempRepo();
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runCli(dir, ["--range", "HEAD..HEAD"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/0 commits/);
  });

  it("fails when allowedAuthorEmails is missing", () => {
    const dir = createTempRepo({ authors: {} });
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runCli(dir, ["--range", "HEAD"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/allowedAuthorEmails/);
  });

  it("fails when allowedAuthorEmails is an empty list", () => {
    const dir = createTempRepo({ authors: { allowedAuthorEmails: [] } });
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runCli(dir, ["--range", "HEAD"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/allowedAuthorEmails/);
  });

  it("fails when commit-authors.json is missing", () => {
    const dir = createTempRepo({ authors: null });
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runCli(dir, ["--range", "HEAD"]);
    expect(result.status).toBe(1);
  });

  it("matches allowed author emails case-insensitively", () => {
    const dir = createTempRepo({
      authors: { allowedAuthorEmails: [ALLOWED_EMAIL.toUpperCase()] },
    });
    const sha = commit(dir, ALLOWED_EMAIL, "mixed-case allow list");
    const mixedCaseCommit = commit(dir, ALLOWED_EMAIL.toUpperCase(), "mixed-case author");
    const allowedResult = runCli(dir, ["--commits", sha]);
    const mixedResult = runCli(dir, ["--commits", mixedCaseCommit]);
    expect(allowedResult.status).toBe(0);
    expect(mixedResult.status).toBe(0);
  });

  it("checks nothing and exits 0 when --commits has no SHAs", () => {
    const dir = createTempRepo();
    commit(dir, BLOCKED_EMAIL, "blocked history");
    const result = runCli(dir, ["--commits"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/0 commits/);
  });

  it("exits 1 for an unknown flag", () => {
    const dir = createTempRepo();
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runCli(dir, ["--not-a-real-flag"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Unknown argument/);
  });

  it("skips merge commits in a range", () => {
    const dir = createTempRepo();
    const base = commit(dir, ALLOWED_EMAIL, "base");
    git(dir, ["checkout", "-b", "topic"]);
    commit(dir, ALLOWED_EMAIL, "topic");
    git(dir, ["checkout", "main"]);
    git(dir, ["merge", "--no-ff", "topic", "-m", "merge topic"], {
      GIT_AUTHOR_NAME: "Merger",
      GIT_AUTHOR_EMAIL: BLOCKED_EMAIL,
      GIT_COMMITTER_NAME: "Merger",
      GIT_COMMITTER_EMAIL: BLOCKED_EMAIL,
    });
    const result = runCli(dir, ["--range", `${base}..HEAD`]);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain(BLOCKED_EMAIL);
  });
});

describe("pre-push author check", () => {
  function setupNewBranchWithOlderMainAuthors() {
    const dir = createTempRepo();
    commit(dir, OLDER_MAIN_EMAIL, "older commit on main");
    addBareRemote(dir);
    git(dir, ["checkout", "-b", "topic"]);
    return dir;
  }

  it("passes a new branch whose unique commits use an allowed author", () => {
    const dir = setupNewBranchWithOlderMainAuthors();
    const sha = commit(dir, ALLOWED_EMAIL, "allowed topic commit");
    const stdin = prePushStdin("refs/heads/topic", sha, "refs/heads/topic", ZERO_SHA);
    const result = runCli(dir, ["--pre-push"], stdin);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/passed \(1 commit\)/);
  });

  it("ignores older main commits with other author emails on a new branch", () => {
    const dir = setupNewBranchWithOlderMainAuthors();
    const sha = commit(dir, ALLOWED_EMAIL, "allowed topic commit");
    const stdin = prePushStdin("refs/heads/topic", sha, "refs/heads/topic", ZERO_SHA);
    const result = runCli(dir, ["--pre-push"], stdin);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain(OLDER_MAIN_EMAIL);
  });

  it("fails a new branch whose new commit has a disallowed author", () => {
    const dir = setupNewBranchWithOlderMainAuthors();
    const sha = commit(dir, BLOCKED_EMAIL, "blocked topic commit");
    const stdin = prePushStdin("refs/heads/topic", sha, "refs/heads/topic", ZERO_SHA);
    const result = runCli(dir, ["--pre-push"], stdin);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(sha.slice(0, 12));
    expect(result.stderr).toContain(BLOCKED_EMAIL);
  });

  it("passes a branch delete and checks nothing", () => {
    const dir = createTempRepo();
    commit(dir, BLOCKED_EMAIL, "blocked history");
    const stdin = prePushStdin("refs/heads/topic", ZERO_SHA, "refs/heads/topic", "abc123");
    const result = runCli(dir, ["--pre-push"], stdin);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/0 commits/);
  });
});

describe("install-hooks and pre-push hook", () => {
  function setupNewBranchWithOlderMainAuthors() {
    const dir = createTempRepo();
    commit(dir, OLDER_MAIN_EMAIL, "older commit on main");
    addBareRemote(dir);
    git(dir, ["checkout", "-b", "topic"]);
    expect(runInstallHooks({ cwd: dir })).toBe(0);
    return dir;
  }

  it("writes an executable pre-push hook and sets core.hooksPath on first run", () => {
    const dir = createTempRepo();
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runInstallHooksCli(dir);
    expect(result.status).toBe(0);
    const hookPath = join(dir, ".githooks/pre-push");
    expect(readFileSync(hookPath, "utf8")).toBe(readFileSync(PACKAGED_HOOK, "utf8"));
    expect(statSync(hookPath).mode & 0o111).not.toBe(0);
    expect(git(dir, ["config", "--get", "core.hooksPath"])).toBe(".githooks");
  });

  it("is idempotent and keeps core.hooksPath at .githooks", () => {
    const dir = createTempRepo();
    commit(dir, ALLOWED_EMAIL, "allowed");
    expect(runInstallHooks({ cwd: dir })).toBe(0);
    expect(runInstallHooks({ cwd: dir })).toBe(0);
    expect(git(dir, ["config", "--get", "core.hooksPath"])).toBe(".githooks");
  });

  it("restores the packaged hook contents after a local edit", () => {
    const dir = createTempRepo();
    commit(dir, ALLOWED_EMAIL, "allowed");
    expect(runInstallHooksCli(dir).status).toBe(0);
    const hookPath = join(dir, ".githooks/pre-push");
    writeFileSync(hookPath, "#!/bin/sh\necho edited\n");
    expect(runInstallHooksCli(dir).status).toBe(0);
    expect(readFileSync(hookPath, "utf8")).toBe(readFileSync(PACKAGED_HOOK, "utf8"));
    expect(statSync(hookPath).mode & 0o111).not.toBe(0);
  });

  it("exits 1 when run outside a git work tree", () => {
    const dir = track(mkdtempSync(join(tmpdir(), "guardrails-no-git-")));
    writeFileSync(join(dir, "package.json"), `${JSON.stringify({ name: "no-git" })}\n`);
    const result = runInstallHooksCli(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/git work tree/);
  });

  it("passes a new branch whose unique commits use an allowed author", () => {
    const dir = setupNewBranchWithOlderMainAuthors();
    const sha = commit(dir, ALLOWED_EMAIL, "allowed topic commit");
    const stdin = prePushStdin("refs/heads/topic", sha, "refs/heads/topic", ZERO_SHA);
    const result = runHook(dir, stdin);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/passed \(1 commit\)/);
  });

  it("fails a new branch whose new commit has a disallowed author", () => {
    const dir = setupNewBranchWithOlderMainAuthors();
    const sha = commit(dir, BLOCKED_EMAIL, "blocked topic commit");
    const stdin = prePushStdin("refs/heads/topic", sha, "refs/heads/topic", ZERO_SHA);
    const result = runHook(dir, stdin);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(BLOCKED_EMAIL);
  });

  it("passes a branch delete and checks nothing", () => {
    const dir = createTempRepo();
    commit(dir, BLOCKED_EMAIL, "blocked history");
    expect(runInstallHooks({ cwd: dir })).toBe(0);
    const stdin = prePushStdin("refs/heads/topic", ZERO_SHA, "refs/heads/topic", "abc123");
    const result = runHook(dir, stdin);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/0 commits/);
  });
});

describe("CI author-check invocation", () => {
  function setupPrBranch() {
    const dir = createTempRepo();
    commit(dir, OLDER_MAIN_EMAIL, "older commit on main");
    git(dir, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
    git(dir, ["checkout", "-b", "pr"]);
    return dir;
  }

  it("inspects only commits after the merge-base with the simulated base", () => {
    const dir = setupPrBranch();
    const allowedSha = commit(dir, ALLOWED_EMAIL, "pr allowed");
    git(dir, ["checkout", "main"]);
    const laterMainSha = commit(dir, BLOCKED_EMAIL, "later blocked commit on main");
    git(dir, ["update-ref", "refs/remotes/origin/main", laterMainSha]);
    git(dir, ["checkout", "pr"]);

    const result = runCli(dir, ["--range", "origin/main..HEAD"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/passed \(1 commit\)/);
    expect(result.stderr).not.toContain(laterMainSha.slice(0, 12));
    expect(git(dir, ["rev-parse", "HEAD"])).toBe(allowedSha);
  });

  it("passes a PR branch whose new commits are allowed even if main has older emails", () => {
    const dir = setupPrBranch();
    commit(dir, ALLOWED_EMAIL, "pr allowed");
    const result = runCli(dir, ["--range", "origin/main..HEAD"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/passed \(1 commit\)/);
  });

  it("fails a PR branch that adds a commit with a disallowed author", () => {
    const dir = setupPrBranch();
    const sha = commit(dir, BLOCKED_EMAIL, "pr blocked");
    const result = runCli(dir, ["--range", "origin/main..HEAD"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(sha.slice(0, 12));
    expect(result.stderr).toContain(BLOCKED_EMAIL);
  });

  it("exits non-zero when --range is missing a value", () => {
    const dir = createTempRepo();
    commit(dir, ALLOWED_EMAIL, "allowed");
    const result = runCli(dir, ["--range"]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/--range requires a git revision range/);
  });
});
