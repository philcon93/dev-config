import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = dirname(fileURLToPath(import.meta.url));
const cli = join(root, "bin/guardrails.mjs");
const helper = new URL("./src/changeset-release.mjs", import.meta.url).href;
const workflow = readFileSync(join(root, "../../.github/workflows/changesets.yml"), "utf8");
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop(), { recursive: true, force: true });
});

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-changeset-release-"));
  tempDirs.push(dir);
  const repo = join(dir, "repo");
  const bare = join(dir, "remote");
  const bin = join(dir, "bin");
  mkdirSync(repo);
  mkdirSync(bin);
  function run(command, args, options = {}) {
    return spawnSync(command, args, { cwd: repo, encoding: "utf8", ...options });
  }
  function git(...args) {
    const result = run("git", args);
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  }
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  git("init", "--bare", bare);
  git("remote", "add", "origin", bare);
  function write(path, text) {
    const file = join(repo, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  function version(value, extra = {}) {
    write(
      "apps/web/package.json",
      JSON.stringify({ name: "web", private: true, version: value, ...extra }, null, 2),
    );
  }
  function commit(message) {
    git("add", "-A");
    git("commit", "-qm", message);
    return git("rev-parse", "HEAD");
  }
  const changeset = ".changeset/feature.md";
  version("0.1.0");
  write(changeset, '---\n"web": minor\n---\n\nSeed real feature\n');
  const baseline = commit("bootstrap");
  function releaseCommit() {
    git("switch", "-qc", "changeset-release/main");
    version("0.2.0");
    write("apps/web/CHANGELOG.md", "# web\n\n## 0.2.0\n\n### Minor Changes\n\n- Add a feature.\n");
    rmSync(join(repo, changeset));
    commit("chore: version packages");
    git("switch", "-q", "main");
    git("merge", "--no-ff", "-m", "Merge version PR", "changeset-release/main");
    return git("rev-parse", "HEAD");
  }
  const ghLog = join(dir, "gh.log");
  const gh = join(bin, "gh");
  writeFileSync(
    gh,
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_GH_LOG"\nif [ "$1 $2" = "release create" ]; then cat >> "$TEST_GH_LOG"; fi\nexit "${TEST_GH_STATUS:-0}"\n',
  );
  chmodSync(gh, 0o755);
  function plan(
    paths = { versionFile: "apps/web/package.json", changelogFile: "apps/web/CHANGELOG.md" },
  ) {
    const script = `import {findChangesetRelease} from ${JSON.stringify(helper)}; console.log(JSON.stringify(findChangesetRelease(${JSON.stringify(paths)})))`;
    return run(process.execPath, ["--input-type=module", "-e", script]);
  }
  function publish(env = {}, paths = ["apps/web/package.json", "apps/web/CHANGELOG.md"]) {
    return run(
      process.execPath,
      [cli, "changeset-release", "--version-file", paths[0], "--changelog-file", paths[1]],
      {
        env: {
          ...process.env,
          GITHUB_ACTIONS: "true",
          GITHUB_REF: "refs/heads/main",
          GITHUB_EVENT_NAME: "push",
          GITHUB_SHA: git("rev-parse", "HEAD"),
          PATH: `${bin}${delimiter}${process.env.PATH}`,
          TEST_GH_LOG: ghLog,
          ...env,
        },
      },
    );
  }
  return {
    repo,
    git,
    write,
    version,
    commit,
    baseline,
    releaseCommit,
    plan,
    publish,
    log: () => (existsSync(ghLog) ? readFileSync(ghLog, "utf8") : ""),
  };
}

describe("GitHub-only Changesets release", () => {
  it("never tags the initial version or a manually entered changelog", () => {
    const f = fixture();
    expect(JSON.parse(f.plan().stdout)).toBeNull();
    f.write("apps/web/CHANGELOG.md", "# web\n\n## 0.1.0\n\n- Baseline\n");
    f.commit("docs: add history");
    expect(JSON.parse(f.plan().stdout)).toBeNull();
    expect(f.publish().status).toBe(0);
    expect(f.log()).toBe("");
  });

  it("finds a merged Changesets release on first-parent history, not a later dependency edit", () => {
    const f = fixture();
    const sha = f.releaseCommit();
    f.version("0.2.0", { description: "Later package metadata" });
    f.commit("chore: update package metadata");
    expect(JSON.parse(f.plan().stdout)).toEqual({
      tag: "v0.2.0",
      sha,
      notes: "### Minor Changes\n\n- Add a feature.",
    });
    expect(f.publish().status).toBe(0);
    expect(f.log()).toContain(
      `release create v0.2.0 --target ${sha} --title v0.2.0 --notes-file -`,
    );
    expect(f.log()).toContain("Add a feature.");
  });

  it("publishes the canonical repository root version and consolidated release note at the reviewed merge", () => {
    const f = fixture();
    f.write(
      "package.json",
      JSON.stringify({ name: "dev-config", private: true, version: "0.1.4" }),
    );
    f.write("CHANGELOG.md", "# dev-config\n");
    f.commit("fixture root release baseline");
    expect(
      JSON.parse(f.plan({ versionFile: "package.json", changelogFile: "CHANGELOG.md" }).stdout),
    ).toBeNull();
    f.git("switch", "-qc", "changeset-release/main");
    f.write(
      "package.json",
      JSON.stringify({ name: "dev-config", private: true, version: "0.1.5" }),
    );
    f.write(
      "CHANGELOG.md",
      "# dev-config\n\n## 0.1.5\n\n### Patch Changes\n\n- Update shared guardrails.\n",
    );
    rmSync(join(f.repo, ".changeset/feature.md"));
    f.commit("chore: version packages");
    f.git("switch", "-q", "main");
    f.git("merge", "--no-ff", "-m", "Merge version PR", "changeset-release/main");
    const sha = f.git("rev-parse", "HEAD");
    expect(
      JSON.parse(f.plan({ versionFile: "package.json", changelogFile: "CHANGELOG.md" }).stdout),
    ).toEqual({
      tag: "v0.1.5",
      sha,
      notes: "### Patch Changes\n\n- Update shared guardrails.",
    });
    expect(f.publish({}, ["package.json", "CHANGELOG.md"]).status).toBe(0);
    expect(f.log()).toContain(
      `release create v0.1.5 --target ${sha} --title v0.1.5 --notes-file -`,
    );
  });

  it("does not release an ordinary manual version bump with no consumed note", () => {
    const f = fixture();
    f.version("0.2.0");
    f.write("apps/web/CHANGELOG.md", "# web\n\n## 0.2.0\n\nManual note\n");
    f.commit("chore: bump version");
    expect(JSON.parse(f.plan().stdout)).toBeNull();
    expect(f.publish().status).toBe(0);
    expect(f.log()).toBe("");
  });

  it("does not create duplicate GitHub releases for the exact existing tag", () => {
    const f = fixture();
    const sha = f.releaseCommit();
    f.git("tag", "v0.2.0", sha);
    f.git("push", "origin", "refs/tags/v0.2.0");
    const result = f.publish();
    expect(result.status, result.stderr).toBe(0);
    expect(f.log()).toContain("release view v0.2.0 --json tagName");
    expect(f.log()).not.toContain("release create");
  });

  it("fails closed if a remote tag points at the wrong commit", () => {
    const f = fixture();
    f.releaseCommit();
    f.git("tag", "v0.2.0", f.baseline);
    f.git("push", "origin", "refs/tags/v0.2.0");
    expect(f.publish().status).not.toBe(0);
    expect(f.log()).toBe("");
  });

  it("rejects wrong CI ref, event and SHA, and unsafe file paths", () => {
    const f = fixture();
    f.releaseCommit();
    expect(f.publish({ GITHUB_REF: "refs/pull/1/merge" }).status).not.toBe(0);
    expect(f.publish({ GITHUB_EVENT_NAME: "pull_request" }).status).not.toBe(0);
    expect(f.publish({ GITHUB_SHA: f.baseline }).status).not.toBe(0);
    expect(
      f.plan({ versionFile: "../package.json", changelogFile: "CHANGELOG.md" }).status,
    ).not.toBe(0);
    expect(f.log()).toBe("");
  });

  it("fails closed if release creation or lookup fails", () => {
    const f = fixture();
    f.releaseCommit();
    expect(f.publish({ TEST_GH_STATUS: "1" }).status).not.toBe(0);
  });

  it("uses a version-only action after publication and preserves the approved author", () => {
    expect(workflow).toMatch(/contents: write\n\s+pull-requests: write/);
    expect(workflow).toMatch(/setupGitUser: false/);
    expect(workflow).toMatch(/commitMode: git-cli/);
    expect(workflow).toContain("13529653+philcon93@users.noreply.github.com");
    expect(workflow).toMatch(
      /^[ \t]*uses:[ \t]+changesets\/action@a45c4d594aa4e2c509dc14a9f2b3b67ba3780d0d(?:[ \t]+#.*)?[ \t]*$/m,
    );
    expect(workflow.match(/changesets\/action@/g)).toHaveLength(1);
    expect(workflow).not.toMatch(/\n\s+publish:/);
    expect(workflow).not.toMatch(/changeset publish|NPM_TOKEN|id-token: write/);
    expect(workflow.indexOf("Publish merged version")).toBeLessThan(
      workflow.indexOf("Create or update version PR"),
    );
  });
});
