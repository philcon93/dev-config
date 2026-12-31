import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "bin/guardrails.mjs");
const tempDirs = [];
const realGit = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
const email = "13529653+philcon93@users.noreply.github.com";

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop(), { recursive: true, force: true });
});

function fixture({
  remote = "https://github.com/philcon93/demo.git",
  account = "philcon93",
  permission = "true",
  author = "Phil",
  authorEmail = email,
  fetchStatus = 0,
  pushStatus = 0,
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-git-preflight-"));
  tempDirs.push(dir);
  const bin = join(dir, "bin");
  const repo = join(dir, "repo");
  mkdirSync(bin);
  mkdirSync(repo);
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_AUTHOR_NAME: author,
    GIT_AUTHOR_EMAIL: authorEmail,
    GIT_COMMITTER_NAME: author,
    GIT_COMMITTER_EMAIL: authorEmail,
  };
  function git(args) {
    const result = spawnSync(realGit, args, { cwd: repo, env, encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr);
  }
  git(["init"]);
  git(["commit", "--allow-empty", "-m", "Initial commit"]);
  git(["remote", "add", "origin", remote]);

  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
echo "$@" >> "${dir}/probes.log"
case "$*" in
  *"user --jq .login") echo "${account}" ;;
  *"repos/philcon93/demo --jq .permissions.push") echo "${permission}" ;;
  *) exit 1 ;;
esac
`,
  );
  writeFileSync(
    join(bin, "git"),
    `#!/bin/sh
case "$1" in
  ls-remote)
    echo "$@" >> "${dir}/probes.log"
    exit ${fetchStatus}
    ;;
  push)
    echo "$@" >> "${dir}/probes.log"
    [ "$2" = "--dry-run" ] && [ "$3" = "--no-verify" ] || exit 1
    if [ "${pushStatus}" != "0" ]; then echo "private-token" >&2; fi
    exit ${pushStatus}
    ;;
esac
exec "${realGit}" "$@"
`,
  );
  for (const name of ["git", "gh"]) chmodSync(join(bin, name), 0o755);
  return {
    git,
    run(args = ["git-preflight", "--repo", "philcon93/demo"], cwd = repo, overrides = {}) {
      return spawnSync(process.execPath, [CLI, ...args], {
        cwd,
        encoding: "utf8",
        env: { ...env, ...overrides, PATH: `${bin}${delimiter}${process.env.PATH}` },
      });
    },
    dir,
    probes() {
      try {
        return readFileSync(join(dir, "probes.log"), "utf8");
      } catch {
        return "";
      }
    },
  };
}

describe("git-preflight CLI", () => {
  it("checks a real checkout and effective identity, then only probes remote permissions and dry-run transport", () => {
    const { run, probes } = fixture();
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Actual pushes and PRs remain subject to repository rules");
    expect(probes()).toMatch(/user --jq \.login/);
    expect(probes()).toMatch(/repos\/philcon93\/demo --jq \.permissions\.push/);
    expect(probes()).toMatch(/ls-remote --heads origin/);
    expect(probes()).toMatch(
      /push --dry-run --no-verify --porcelain origin HEAD:refs\/heads\/guardrails-preflight-[0-9a-f-]+/,
    );
  });

  it("accepts an SSH GitHub origin", () => {
    expect(fixture({ remote: "git@github.com:philcon93/demo.git" }).run().status).toBe(0);
  });

  it("requires an explicit expected repository", () => {
    const { run, probes } = fixture();
    expect(run(["git-preflight"]).stderr).toContain("intended repository");
    expect(probes()).toBe("");
  });

  it("rejects a directory without a committed checkout", () => {
    const { run, dir, probes } = fixture();
    expect(run(undefined, dir).stderr).toContain("initial commit");
    expect(probes()).toBe("");
  });

  it("rejects the wrong author and ignores no effective committer overrides", () => {
    const { run, probes } = fixture();
    expect(run(undefined, undefined, { GIT_AUTHOR_NAME: "Bot" }).stderr).toContain("GIT_AUTHOR_*");
    expect(
      run(undefined, undefined, { GIT_COMMITTER_EMAIL: "wrong@example.com" }).stderr,
    ).toContain("GIT_COMMITTER_*");
    expect(probes()).toBe("");
  });

  it("rejects a mismatched origin or alternate push URL before network calls", () => {
    const { run, probes, git } = fixture();
    git(["remote", "set-url", "--push", "origin", "https://github.com/philcon93/other.git"]);
    expect(run().stderr).toContain("Both origin fetch and push");
    expect(probes()).toBe("");
    expect(fixture({ remote: "https://github.com/other/demo.git" }).run().stderr).toContain(
      "Both origin",
    );
  });

  it("rejects credentials embedded in origin without echoing them", () => {
    const result = fixture({ remote: "https://private-token@github.com/philcon93/demo.git" }).run();
    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain("private-token");
  });

  it("rejects a wrong GitHub account or missing push permission", () => {
    const wrong = fixture({ account: "another" });
    expect(wrong.run().stderr).toContain("not authenticated");
    expect(wrong.probes()).not.toContain("ls-remote");
    const denied = fixture({ permission: "false" });
    expect(denied.run().stderr).toContain("did not report push permission");
    expect(denied.probes()).not.toContain("ls-remote");
  });

  it("distinguishes unreachable fetch from failed push transport and never leaks command stderr", () => {
    const fetch = fixture({ fetchStatus: 1 });
    expect(fetch.run().stderr).toContain("cannot reach origin");
    expect(fetch.probes()).not.toContain("push --dry-run");
    const push = fixture({ pushStatus: 1 });
    const result = push.run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("dry-run push failed");
    expect(result.stderr).not.toContain("private-token");
  });
});
