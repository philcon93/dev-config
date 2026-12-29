/**
 * Opt-in git-install smoke test from TEST_PLAN.md section 8.
 * Needs network access and a pushed branch or tag, so it stays behind
 * GUARDRAILS_GIT_INSTALL_SMOKE=1. Set GUARDRAILS_GIT_INSTALL_REF to the
 * branch, tag, or commit to install (defaults to feat/shared-guardrails).
 */
import { spawnSync, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const ENABLED = process.env.GUARDRAILS_GIT_INSTALL_SMOKE === "1";
const INSTALL_REF = process.env.GUARDRAILS_GIT_INSTALL_REF ?? "feat/shared-guardrails";
const ALLOWED_EMAIL = "13529653+philcon93@users.noreply.github.com";
const BLOCKED_EMAIL = "agent@example.com";

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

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

function run(cwd, command, args) {
  return spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: gitEnv(),
  });
}

describe.skipIf(!ENABLED)("git install smoke", () => {
  it("installs subdirectory packages from GitHub and runs the installed configs", () => {
    const dir = mkdtempSync(join(tmpdir(), "guardrails-git-install-"));
    tempDirs.push(dir);
    writeFileSync(
      join(dir, "package.json"),
      `${JSON.stringify({ name: "git-install-smoke", private: true, type: "module" }, null, 2)}\n`,
    );

    const eslintSpecifier = `github:philcon93/dev-config#${INSTALL_REF}&path:packages/eslint-config`;
    const guardrailsSpecifier = `github:philcon93/dev-config#${INSTALL_REF}&path:packages/guardrails`;
    const eslintInstall = run(dir, "pnpm", ["add", "-D", eslintSpecifier, "eslint"]);
    expect(eslintInstall.status, eslintInstall.stderr).toBe(0);
    const guardrailsInstall = run(dir, "pnpm", ["add", "-D", guardrailsSpecifier]);
    expect(guardrailsInstall.status, guardrailsInstall.stderr).toBe(0);

    const installedEslint = JSON.parse(
      readFileSync(join(dir, "node_modules/@philcon93/eslint-config/package.json"), "utf8"),
    );
    expect(installedEslint.name).toBe("@philcon93/eslint-config");
    expect(installedEslint.name).not.toBe("dev-config");

    const lockfile = readFileSync(join(dir, "pnpm-lock.yaml"), "utf8");
    expect(lockfile).toContain("path:packages/eslint-config");
    expect(lockfile).toContain("path:packages/guardrails");

    mkdirSync(join(dir, "src"));
    writeFileSync(
      join(dir, "eslint.config.mjs"),
      `import { react } from "@philcon93/eslint-config/react";\nexport default react;\n`,
    );
    writeFileSync(
      join(dir, "src/as-never.bad.ts"),
      `const input: unknown = "value";\nconst value = input as never;\nexport { value };\n`,
    );
    writeFileSync(
      join(dir, "src/as-never.good.ts"),
      `const input: unknown = "value";\nconst value = input as string;\nexport { value };\n`,
    );

    const badLint = run(dir, "pnpm", ["exec", "eslint", "src/as-never.bad.ts"]);
    expect(badLint.status).not.toBe(0);
    expect(`${badLint.stdout}\n${badLint.stderr}`).toMatch(/as never/);

    const goodLint = run(dir, "pnpm", ["exec", "eslint", "src/as-never.good.ts"]);
    expect(goodLint.status, goodLint.stderr).toBe(0);

    git(dir, ["init", "--initial-branch=main"]);
    git(dir, ["config", "user.name", "Guardrail Test"]);
    git(dir, ["config", "user.email", ALLOWED_EMAIL]);
    git(dir, ["config", "commit.gpgsign", "false"]);
    writeFileSync(
      join(dir, "commit-authors.json"),
      `${JSON.stringify({ allowedAuthorEmails: [ALLOWED_EMAIL] }, null, 2)}\n`,
    );

    writeFileSync(join(dir, "file.txt"), "allowed\n");
    git(dir, ["add", "file.txt"]);
    git(dir, ["commit", "-m", "allowed author"], {
      GIT_AUTHOR_NAME: "Author",
      GIT_AUTHOR_EMAIL: ALLOWED_EMAIL,
      GIT_COMMITTER_NAME: "Author",
      GIT_COMMITTER_EMAIL: ALLOWED_EMAIL,
    });
    const allowedSha = git(dir, ["rev-parse", "HEAD"]);
    const allowedCheck = run(dir, "pnpm", [
      "exec",
      "guardrails",
      "check-authors",
      "--commits",
      allowedSha,
    ]);
    expect(allowedCheck.status, allowedCheck.stderr).toBe(0);

    writeFileSync(join(dir, "file.txt"), "blocked\n");
    git(dir, ["add", "file.txt"]);
    git(dir, ["commit", "-m", "blocked author"], {
      GIT_AUTHOR_NAME: "Author",
      GIT_AUTHOR_EMAIL: BLOCKED_EMAIL,
      GIT_COMMITTER_NAME: "Author",
      GIT_COMMITTER_EMAIL: BLOCKED_EMAIL,
    });
    const blockedSha = git(dir, ["rev-parse", "HEAD"]);
    const blockedCheck = run(dir, "pnpm", [
      "exec",
      "guardrails",
      "check-authors",
      "--commits",
      blockedSha,
    ]);
    expect(blockedCheck.status).toBe(1);
  }, 180000);
});
