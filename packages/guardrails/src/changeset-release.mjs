import { spawnSync } from "node:child_process";
import { posix } from "node:path";

const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SHA = /^[0-9a-f]{40}$/;

/** @param {string} path @param {string} name */
function checkedPath(path, name) {
  if (
    !path ||
    path.includes("\\") ||
    path.includes(":") ||
    path.startsWith("-") ||
    posix.isAbsolute(path) ||
    path.split("/").some((part) => part === "." || part === ".." || !part) ||
    posix.basename(path) !== name
  ) {
    throw new Error(`Expected a repo-relative ${name} path.`);
  }
  return path;
}

/** @param {string[]} args @param {string | undefined} input */
function git(args, input = undefined) {
  const result = spawnSync("git", args, { encoding: "utf8", input, maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Git inspection failed: ${args[0]}`);
  return result.stdout.trimEnd();
}

/** @param {string} commit @param {string} path */
function fileAt(commit, path) {
  // The path is validated and the revision is a verified object SHA.
  const found = spawnSync("git", ["cat-file", "-e", `${commit}:${path}`], { encoding: "utf8" });
  if (found.status !== 0) return undefined;
  return git(["show", `${commit}:${path}`]);
}

/** @param {string} version @param {string} previous */
function increases(version, previous) {
  const next = version.split(".").map(Number);
  const prior = previous.split(".").map(Number);
  for (let index = 0; index < 3; index++) {
    const a = next[index] ?? 0;
    const b = prior[index] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

/** @param {string | undefined} json */
function versionOf(json) {
  if (json === undefined) return undefined;
  const parsed = JSON.parse(json);
  return typeof parsed.version === "string" ? parsed.version : undefined;
}

/** @param {string | undefined} changelog @param {string} version */
function notesFor(changelog, version) {
  if (!changelog) return undefined;
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${version}`);
  if (start === -1) return undefined;
  const next = lines.findIndex((line, i) => i > start && /^##\s/.test(line));
  return (
    lines
      .slice(start + 1, next === -1 ? undefined : next)
      .join("\n")
      .trim() || undefined
  );
}

/**
 * Find the actual first-parent commit that introduced the current version.
 * An existing version with no Changesets-generated release entry is not a release.
 * @param {{versionFile: string, changelogFile: string}} paths
 */
export function findChangesetRelease({ versionFile, changelogFile }) {
  const versionPath = checkedPath(versionFile, "package.json");
  const changelogPath = checkedPath(changelogFile, "CHANGELOG.md");
  const head = git(["rev-parse", "HEAD"]);
  if (!SHA.test(head)) throw new Error("Invalid checked-out commit.");
  const version = versionOf(fileAt(head, versionPath));
  if (!version || !STABLE_VERSION.test(version)) {
    throw new Error("Canonical package.json must have a stable major.minor.patch version.");
  }
  const tag = `v${version}`;
  if (!notesFor(fileAt(head, changelogPath), version)) return null;
  const history = git(["log", "--first-parent", "--format=%H", "HEAD", "--", versionPath])
    .split("\n")
    .filter(Boolean);
  for (const commit of history) {
    if (!SHA.test(commit)) throw new Error("Invalid first-parent history.");
    if (versionOf(fileAt(commit, versionPath)) !== version) continue;
    const ancestry = git(["rev-list", "--parents", "-n", "1", commit]).split(" ");
    const parent = ancestry[1];
    if (!parent || !SHA.test(parent)) return null; // bootstrap, not a release
    const previous = versionOf(fileAt(parent, versionPath));
    if (previous === version) continue; // dependency-only package.json edit after release
    if (!previous || !STABLE_VERSION.test(previous) || !increases(version, previous)) return null;
    const notes = notesFor(fileAt(commit, changelogPath), version);
    if (!notes || notesFor(fileAt(parent, changelogPath), version)) return null;
    // A Changesets version PR consumes one or more note files. A manual version
    // edit or a bootstrap changelog cannot silently create a release.
    const deleted = git([
      "diff",
      "--name-only",
      "--diff-filter=D",
      parent,
      commit,
      "--",
      ".changeset",
    ]).split("\n");
    if (
      !deleted.some(
        (path) => /^\.changeset\/[^/]+\.md$/.test(path) && path !== ".changeset/README.md",
      )
    )
      return null;
    return { tag, sha: commit, notes };
  }
  return null;
}

/**
 * Publish exactly the reviewed version commit, not a later deployment commit.
 * Only intended for the shared, main-branch CI workflow after required checks.
 * @param {string[]} argv
 */
export function runChangesetRelease(argv) {
  if (
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.GITHUB_REF !== "refs/heads/main" ||
    !["push", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME ?? "") ||
    !SHA.test(process.env.GITHUB_SHA ?? "") ||
    git(["rev-parse", "HEAD"]) !== process.env.GITHUB_SHA
  ) {
    throw new Error("Release publication is restricted to a checked-out main CI commit.");
  }
  if (
    argv.length !== 4 ||
    argv[0] !== "--version-file" ||
    !argv[1] ||
    argv[2] !== "--changelog-file" ||
    !argv[3]
  ) {
    throw new Error(
      "Usage: guardrails changeset-release --version-file package.json --changelog-file CHANGELOG.md",
    );
  }
  const candidate = findChangesetRelease({ versionFile: argv[1], changelogFile: argv[3] });
  if (!candidate) {
    console.log("No merged Changesets version release to publish.");
    return 0;
  }
  const { tag, sha, notes } = candidate;
  const ref = `refs/tags/${tag}`;
  const remote = git(["ls-remote", "--tags", "origin", ref, `${ref}^{}`]);
  if (remote) {
    const rows = remote.split("\n").map((line) => line.split(/\s+/));
    const actual =
      rows.find((row) => row[1] === `${ref}^{}`)?.[0] ?? rows.find((row) => row[1] === ref)?.[0];
    if (actual !== sha)
      throw new Error(`${tag} exists at a different commit; no release was changed.`);
    const existing = spawnSync("gh", ["release", "view", tag, "--json", "tagName"], {
      encoding: "utf8",
    });
    if (existing.status !== 0) {
      throw new Error(
        `${tag} exists at the expected commit but the GitHub release could not be verified. Review it before retrying.`,
      );
    }
    console.log(`${tag} already published.`);
    return 0;
  }
  const result = spawnSync(
    "gh",
    ["release", "create", tag, "--target", sha, "--title", tag, "--notes-file", "-"],
    { input: notes + "\n", encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`Failed to create GitHub release ${tag}.`);
  console.log(`Published ${tag} at ${sha}.`);
  return 0;
}
