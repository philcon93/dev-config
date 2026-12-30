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

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const WORKFLOW = readFileSync(join(PACKAGE_ROOT, "../../.github/workflows/ci.yml"), "utf8");
const RELEASE_JOB = WORKFLOW.slice(WORKFLOW.indexOf("\n  release:"));
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

/** The release step's shell script, as GitHub Actions would run it. */
function releaseScript() {
  const marker = "run: |\n";
  const lines = RELEASE_JOB.slice(RELEASE_JOB.indexOf(marker) + marker.length).split("\n");
  return lines.map((line) => line.slice(10)).join("\n");
}

/**
 * Run the release step for version 1.2.3 with a git and gh that only record
 * what they were asked to do.
 *
 * @param {{ remoteTags?: string, gitStatus?: number }} options
 */
function release({ remoteTags = "", gitStatus = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-release-"));
  tempDirs.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(dir, "package.json"), `${JSON.stringify({ version: "1.2.3" })}\n`);
  writeFileSync(
    join(bin, "git"),
    `#!/bin/sh\necho "$@" > "${dir}/git.log"\nprintf %s "${remoteTags}"\nexit ${gitStatus}\n`,
  );
  writeFileSync(join(bin, "gh"), `#!/bin/sh\necho "$@" > "${dir}/gh.log"\n`);
  for (const name of ["git", "gh"]) chmodSync(join(bin, name), 0o755);
  const result = spawnSync("bash", ["-c", releaseScript()], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, GITHUB_SHA: "abc123", PATH: `${bin}${delimiter}${process.env.PATH}` },
  });
  const log = (name) =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim() : null;
  return { result, git: log("git.log"), gh: log("gh.log") };
}

describe("release on merge", () => {
  it("publishes a new version at the merged commit", () => {
    const { result, git, gh } = release();
    expect(result.status, result.stderr).toBe(0);
    expect(git).toBe("ls-remote --tags origin refs/tags/v1.2.3");
    expect(gh).toBe("release create v1.2.3 --target abc123 --title v1.2.3 --generate-notes");
  });

  it("does nothing when the version is already published", () => {
    const { result, gh } = release({ remoteTags: "abc123\trefs/tags/v1.2.3" });
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/already published/);
    expect(gh).toBeNull();
  });

  it("publishes nothing when it can't read the existing tags", () => {
    const { result, gh } = release({ gitStatus: 128 });
    expect(result.status).not.toBe(0);
    expect(gh).toBeNull();
  });

  it("runs only on main, after the checks, and is the only job that can write", () => {
    expect(RELEASE_JOB).toMatch(/needs: checks/);
    expect(RELEASE_JOB).toMatch(
      /if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/,
    );
    expect(RELEASE_JOB).toMatch(/permissions:\n\s+contents: write\n\s+steps:/);
    expect(WORKFLOW.match(/permissions:/g)).toHaveLength(1);
  });
});
