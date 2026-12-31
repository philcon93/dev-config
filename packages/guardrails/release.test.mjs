import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(join(root, path), "utf8");

describe("dev-config release workflow", () => {
  it("uses the existing GitHub-only release workflow after required main checks", () => {
    const workflow = read(".github/workflows/ci.yml");
    expect(workflow).toMatch(/checks:\n\s+uses: \.\/\.github\/workflows\/checks\.yml/);
    expect(workflow).toMatch(/release:\n\s+needs: checks/);
    expect(workflow).toContain("github.ref == 'refs/heads/main'");
    expect(workflow).toContain(
      "github.event_name == 'push' || github.event_name == 'workflow_dispatch'",
    );
    expect(workflow).toContain("uses: ./.github/workflows/changesets.yml");
    expect(workflow).toMatch(/contents: write\n\s+pull-requests: write/);
    expect(workflow).toContain("version-file: package.json");
    expect(workflow).toContain("changelog-file: CHANGELOG.md");
    expect(workflow).toContain("version-command: pnpm run version-packages");
    expect(workflow).not.toMatch(/gh release create|changeset publish|NPM_TOKEN|npm publish/);
    expect(workflow.match(/contents: write/g)).toHaveLength(1);
  });

  it("keeps all four workspace packages fixed, but the repository root out of the package graph", () => {
    const config = JSON.parse(read(".changeset/config.json"));
    expect(config.fixed).toEqual([
      [
        "@philcon93/eslint-config",
        "@philcon93/eslint-config-babel",
        "@philcon93/stylelint-config",
        "@philcon93/guardrails",
      ],
    ]);
    expect(config.linked).toEqual([]);
    expect(config.ignore).toEqual([]);
    expect(config.commit).toBe(false);
    expect(config.baseBranch).toBe("main");
    expect(config.privatePackages).toEqual({ version: true, tag: false });
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.private).toBe(true);
    expect(pkg.devDependencies["@changesets/cli"]).toBe("2.31.1");
    expect(pkg.scripts["version-packages"]).toBe("node scripts/version-packages.mjs");
    expect(pkg.scripts).not.toHaveProperty("publish");
  });
});
