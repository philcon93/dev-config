import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const script = join(root, "scripts/version-packages.mjs");
const names = ["eslint-config", "eslint-config-babel", "stylelint-config", "guardrails"];
const tempDirs = [];
afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop(), { recursive: true, force: true });
});

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "dev-config-version-test-"));
  tempDirs.push(dir);
  function write(path, content) {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  function read(path) {
    return readFileSync(join(dir, path), "utf8");
  }
  function run(command, args) {
    return spawnSync(command, args, { cwd: dir, encoding: "utf8", timeout: 30_000 });
  }
  function git(...args) {
    const result = run("git", args);
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  }
  function manifest(path, name, version = "0.1.4", extra = {}) {
    write(path, JSON.stringify({ name, version, ...extra }, null, 2) + "\n");
  }
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  write(".gitignore", "node_modules\n");
  write("pnpm-workspace.yaml", "packages:\n  - packages/*\n");
  write(".changeset/config.json", readFileSync(join(root, ".changeset/config.json"), "utf8"));
  write(".changeset/README.md", "# Changesets\n");
  write(
    "README.md",
    "Pin `v0.1.4`. Install `github:philcon93/dev-config#v0.1.4&path:packages/guardrails`.\n",
  );
  write("docs/adopting.md", "Uses `philcon93/dev-config/.github/workflows/checks.yml@v0.1.4`.\n");
  write("CHANGELOG.md", "# dev-config\n\n## 0.1.4\n\n- Existing reviewed release.\n");
  manifest("package.json", "dev-config", "0.1.4", { private: true });
  names.forEach((name) => manifest(`packages/${name}/package.json`, `@philcon93/${name}`));
  const lock = run("pnpm", ["install", "--lockfile-only", "--offline", "--ignore-scripts"]);
  expect(lock.status, lock.stdout + lock.stderr).toBe(0);
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir");
  git("add", "-A");
  git("commit", "-qm", "fixture baseline");
  function note(id, affected, summary) {
    const lines = Object.entries(affected).map(([name, bump]) => `"@philcon93/${name}": ${bump}`);
    write(`.changeset/${id}.md`, `---\n${lines.join("\n")}\n---\n\n${summary}\n`);
    git("add", "-A");
    git("commit", "-qm", "fixture changeset");
  }
  function version() {
    return run(process.execPath, [script]);
  }
  function versions() {
    return ["package.json", ...names.map((name) => `packages/${name}/package.json`)].map(
      (path) => JSON.parse(read(path)).version,
    );
  }
  return {
    dir,
    write,
    read,
    run,
    git,
    manifest,
    note,
    version,
    versions,
    exists: (path) => existsSync(join(dir, path)),
  };
}

describe("lockstep release version command", () => {
  it("uses the real pinned CLI and highest semantic bump, consumes each note once and updates all release pins", () => {
    const f = fixture();
    f.note("guardrails-fix", { guardrails: "patch" }, "Improve the preflight.");
    f.note(
      "lint-feature",
      { "eslint-config": "minor", "eslint-config-babel": "minor" },
      "New lint rule.\n\nAdditional details.",
    );
    const lockfile = f.read("pnpm-lock.yaml");
    const result = f.version();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(f.versions()).toEqual(Array(5).fill("0.2.0"));
    expect(f.read("pnpm-lock.yaml")).toBe(lockfile);
    expect(f.read("README.md")).toContain("#v0.2.0&path:");
    expect(f.read("docs/adopting.md")).toContain("checks.yml@v0.2.0");
    expect(f.read("README.md")).not.toContain("v0.1.4");
    expect(f.read("docs/adopting.md")).not.toContain("v0.1.4");
    expect(f.exists(".changeset/guardrails-fix.md")).toBe(false);
    expect(f.exists(".changeset/lint-feature.md")).toBe(false);
    expect(f.exists(".changeset/README.md")).toBe(true);
    const changelog = f.read("CHANGELOG.md");
    expect(changelog).toContain("## 0.2.0");
    expect(changelog).toContain("## 0.1.4");
    expect(changelog.indexOf("## 0.2.0")).toBeLessThan(changelog.indexOf("## 0.1.4"));
    expect(changelog).toContain("### Minor Changes");
    expect(changelog).toContain("### Patch Changes");
    expect(changelog.match(/New lint rule\./g)).toHaveLength(1);
    expect(changelog.match(/Improve the preflight\./g)).toHaveLength(1);
    expect(changelog).toContain("Additional details");
    expect(f.version().status).toBe(0);
    expect(f.read("CHANGELOG.md")).toBe(changelog);
    expect(f.git("tag")).toBe("");
  }, 45_000);

  it("bumps a single patch note across all five manifests", () => {
    const f = fixture();
    f.note("single-package", { "stylelint-config": "patch" }, "Fixed a CSS rule.");
    const result = f.version();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(f.versions()).toEqual(Array(5).fill("0.1.5"));
    expect(f.read("CHANGELOG.md")).toContain("Fixed a CSS rule.");
  }, 45_000);

  it("consumes an empty changeset without creating a release version or changelog entry", () => {
    const f = fixture();
    const changelog = f.read("CHANGELOG.md");
    f.note("no-release", {}, "Documentation only.");
    const result = f.version();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(f.versions()).toEqual(Array(5).fill("0.1.4"));
    expect(f.read("CHANGELOG.md")).toBe(changelog);
    expect(f.exists(".changeset/no-release.md")).toBe(false);
  }, 45_000);

  it("fails before consuming notes if package versions or documentation pins drift", () => {
    const f = fixture();
    f.note("pending", { guardrails: "patch" }, "Fix.");
    f.manifest("packages/guardrails/package.json", "@philcon93/guardrails", "0.1.3");
    const failed = f.version();
    expect(failed.status).not.toBe(0);
    expect(failed.stderr).toContain("out of sync");
    expect(f.exists(".changeset/pending.md")).toBe(true);

    f.manifest("packages/guardrails/package.json", "@philcon93/guardrails");
    f.write("README.md", "Pin `v0.1.3`.\n");
    const badDocs = f.version();
    expect(badDocs.status).not.toBe(0);
    expect(badDocs.stderr).toContain("Documentation pins");
    expect(f.exists(".changeset/pending.md")).toBe(true);
    expect(f.versions()).toEqual(Array(5).fill("0.1.4"));
  }, 45_000);
});
