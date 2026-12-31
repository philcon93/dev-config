/** Version all four workspace packages in lockstep, then synchronise the repository release. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const packages = ["eslint-config", "eslint-config-babel", "stylelint-config", "guardrails"];
const packagePaths = packages.map((name) => `packages/${name}/package.json`);
const packageNames = packages.map((name) => `@philcon93/${name}`);
const docs = ["README.md", "docs/adopting.md"];
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const bumpTypes = ["major", "minor", "patch"];

/** @typedef {{name: string, type: string, oldVersion?: string, newVersion?: string}} Release */
/** @typedef {{id: string, summary: string, releases: Release[]}} Note */
/** @typedef {{changesets: Note[], releases: Release[]}} Plan */

/** @param {string} path */
function json(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** @param {string[]} args */
function pnpm(args) {
  const result = spawnSync("pnpm", args, { stdio: "inherit" });
  if (result.status !== 0)
    throw new Error(`pnpm ${args[0]} failed; version changes were not committed.`);
}

/** @param {string} before @param {string} after */
function increases(before, after) {
  const oldParts = before.split(".").map(Number);
  const newParts = after.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const a = oldParts[i] ?? 0;
    const b = newParts[i] ?? 0;
    if (a !== b) return b > a;
  }
  return false;
}

/** @param {string} path */
function withoutVersion(path) {
  const { version: _version, ...rest } = json(path);
  return JSON.stringify(rest);
}

/** @param {string} version @param {Note[]} notes @param {string} previous */
function consolidatedChangelog(version, notes, previous) {
  if (
    !previous.startsWith("# dev-config\n") ||
    previous.split(/\r?\n/).some((line) => line === `## ${version}`)
  ) {
    throw new Error("Unexpected root changelog or duplicate release heading.");
  }
  const sections = [];
  for (const bump of bumpTypes) {
    const selected = notes.filter(
      (note) =>
        note.releases.length &&
        bumpTypes.find((level) => note.releases.some((release) => release.type === level)) === bump,
    );
    if (!selected.length) continue;
    const heading = bump.charAt(0).toUpperCase() + bump.slice(1);
    const items = selected.map((note) => {
      const names = [...new Set(note.releases.map((release) => release.name))].join(", ");
      const lines = note.summary.trim().split(/\r?\n/);
      return `- **${names}**: ${lines[0] ?? ""}${lines
        .slice(1)
        .map((line) => (line ? "\n  " + line : "\n"))
        .join("")}`;
    });
    sections.push(`### ${heading} Changes\n\n${items.join("\n\n")}`);
  }
  if (!sections.length) throw new Error("A version bump must include a real release note.");
  const history = previous.slice("# dev-config\n".length).trim();
  return `# dev-config\n\n## ${version}\n\n${sections.join("\n\n")}${history ? "\n\n" + history : ""}\n`;
}

/** @param {string} content @param {string} version @param {string} next */
function updatePins(content, version, next) {
  const pins = [...content.matchAll(/(?:#|@|`)v(\d+\.\d+\.\d+)/g)];
  if (!pins.length || pins.some((pin) => pin[1] !== version))
    throw new Error("Documentation pins were not in lockstep before versioning.");
  return content.replaceAll(
    new RegExp("v" + version.replaceAll(".", "\\.") + "(?![0-9.])", "g"),
    `v${next}`,
  );
}

function main() {
  const root = json("package.json");
  const before = root.version;
  if (root.name !== "dev-config" || typeof before !== "string" || !stable.test(before))
    throw new Error("Run in the dev-config root with a stable version.");
  const manifests = packagePaths.map(json);
  if (manifests.some((pkg, i) => pkg.name !== packageNames[i] || pkg.version !== before))
    throw new Error("Package versions are out of sync; resolve before generating a release.");
  const pending = readdirSync(".changeset", { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md")
    .map((entry) => entry.name.slice(0, -3))
    .sort();
  if (!pending.length) return;

  const scratch = mkdtempSync(join(tmpdir(), "dev-config-version-"));
  try {
    const output = join(scratch, "plan.json");
    pnpm(["exec", "changeset", "status", "--output", output]);
    const plan = /** @type {Plan} */ (json(output));
    if (
      !Array.isArray(plan.changesets) ||
      !Array.isArray(plan.releases) ||
      JSON.stringify(plan.changesets.map((note) => note.id).sort()) !== JSON.stringify(pending)
    )
      throw new Error("Changesets plan does not cover the pending notes.");
    if (
      plan.changesets.some(
        (note) =>
          !Array.isArray(note.releases) ||
          note.releases.some(
            (release) => !packageNames.includes(release.name) || !bumpTypes.includes(release.type),
          ) ||
          (note.releases.length && (typeof note.summary !== "string" || !note.summary.trim())),
      )
    )
      throw new Error("Release notes must describe supported packages and semantic bumps.");

    const realNotes = plan.changesets.filter((note) => note.releases.length);
    const versions = new Set(plan.releases.map((release) => release.newVersion));
    const next = plan.releases[0]?.newVersion;
    if (
      realNotes.length &&
      (!next ||
        !stable.test(next) ||
        !increases(before, next) ||
        versions.size !== 1 ||
        JSON.stringify(plan.releases.map((release) => release.name).sort()) !==
          JSON.stringify([...packageNames].sort()) ||
        plan.releases.some((release) => release.oldVersion !== before))
    )
      throw new Error("Changesets did not plan a single increasing version for all four packages.");
    if (!realNotes.length && plan.releases.length)
      throw new Error("An empty note cannot bump versions.");

    // Preflight the docs and consolidated notes before the CLI consumes input.
    const updatedDocs =
      realNotes.length && next
        ? docs.map((path) => updatePins(readFileSync(path, "utf8"), before, next))
        : [];
    const updatedLog =
      realNotes.length && next
        ? consolidatedChangelog(next, realNotes, readFileSync("CHANGELOG.md", "utf8"))
        : undefined;
    const metadata = packagePaths.map(withoutVersion);
    pnpm(["exec", "changeset", "version"]);
    if (
      pending.some((id) => existsSync(join(".changeset", `${id}.md`))) ||
      packagePaths.some(
        (path, index) =>
          json(path).version !== (realNotes.length ? next : before) ||
          withoutVersion(path) !== metadata[index],
      ) ||
      json("package.json").version !== before
    )
      throw new Error(
        "Changesets left an unexpected package or note state; review without committing.",
      );
    if (!realNotes.length || !next || updatedLog === undefined) return;

    root.version = next;
    writeFileSync("package.json", JSON.stringify(root, null, 2) + "\n");
    writeFileSync("CHANGELOG.md", updatedLog);
    docs.forEach((path, index) => {
      const updated = updatedDocs[index];
      if (updated === undefined) throw new Error("Missing documentation update.");
      writeFileSync(path, updated);
    });
    // This graph uses workspace:* links. Verify the frozen lockfile rather than
    // resolving unrelated dependencies during a version-only change.
    pnpm(["install", "--lockfile-only", "--frozen-lockfile", "--offline", "--ignore-scripts"]);
    const changelogs = packages.map((name) => `packages/${name}/CHANGELOG.md`).filter(existsSync);
    pnpm([
      "exec",
      "prettier",
      "--write",
      "package.json",
      "CHANGELOG.md",
      ...packagePaths,
      ...docs,
      ...changelogs,
    ]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

main();
