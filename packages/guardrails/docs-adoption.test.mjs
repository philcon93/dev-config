import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * @param {string} relativePath
 */
function readRepoFile(relativePath) {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

describe("adoption docs and standard check", () => {
  it("keeps one canonical pull request template", () => {
    const canonical = readRepoFile("templates/pull_request_template.md");
    const github = readRepoFile(".github/pull_request_template.md");
    expect(github).toBe(canonical);
    expect(canonical).toMatch(/format:check/);
  });

  it("documents monorepo adoption, including format:check", () => {
    const adopting = readRepoFile("docs/adopting.md");
    expect(adopting).toMatch(/@philcon93\/eslint-config-babel/);
    expect(adopting).toMatch(/@philcon93\/stylelint-config/);
    expect(adopting).toMatch(/commit-authors\.json/);
    expect(adopting).toMatch(/\.githooks\/pre-push/);
    expect(adopting).toMatch(/repo root/);
    expect(adopting).toMatch(/pnpm screenshots/);
    expect(adopting).toMatch(/pnpm test:repeat/);
    expect(adopting).toMatch(/checks\.yml/);
    expect(adopting).toMatch(/format:check/);
    expect(adopting).toMatch(/prettier --check \./);
  });

  it("links the README to the adoption guide and pins the current tag", () => {
    const readme = readRepoFile("README.md");
    expect(readme).toMatch(/docs\/adopting\.md/);
    expect(readme).toMatch(/format:check/);
    expect(readme).not.toMatch(/#v0\.1\.0&path:/);
    expect(readme).not.toMatch(/checks\.yml@v0\.1\.0/);
    expect(readme).toMatch(/#v0\.1\.1&path:packages\/eslint-config/);
  });

  it("runs format:check from the root check script", () => {
    const pkg = JSON.parse(readRepoFile("package.json"));
    expect(pkg.scripts["format:check"]).toBe("prettier --check .");
    expect(pkg.scripts.check).toMatch(/format:check/);
  });

  it("runs pnpm check in the reusable workflow", () => {
    const workflow = readRepoFile(".github/workflows/checks.yml");
    expect(workflow).toMatch(/run: pnpm check/);
    expect(workflow).toMatch(/format:check/);
  });
});
