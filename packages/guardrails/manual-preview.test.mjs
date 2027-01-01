import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const file = "../../.github/workflows/manual-preview.yml";
const workflow = readFileSync(new URL(file, import.meta.url), "utf8");
const script = workflow.split("script: |\n")[1];
const line = "- [ ] Deploy latest commit to Vercel Preview";
const checked = line.replace("[ ]", "[x]");
const prefix = "heads/pv-20-";
const preview = "1234567890";
const target = "https://vercel.com/team/project/build";

// Run the actual github-script body with only mocked services.
async function simulate(options = {}) {
  const calls = [];
  const action = options.action ?? "edited";
  const event = {
    head: { sha: "approved", repo: { id: options.fork ? 2 : 1 } },
    base: { ref: "main" },
    state: action === "closed" ? "closed" : "open",
    body: action === "opened" ? "Summary" : checked,
  };
  const context = {
    repo: { owner: "owner", repo: "project" },
    payload: {
      repository: { id: 1 },
      action,
      number: 20,
      changes: { body: { from: options.before ?? line } },
      pull_request: event,
    },
  };
  const current = options.stale
    ? { ...event, head: { ...event.head, sha: "new" } }
    : event;
  const status = {
    context: "Vercel",
    state: options.failure ? "failure" : "success",
    description: options.failure ? "rate limited" : "ready",
    target_url: target,
  };
  const git = {
    getCommit: () => ({ data: { tree: { sha: "original" } } }),
    createTree: ({ tree }) => {
      calls.push(tree[0].path);
      return { data: { sha: "marked" } };
    },
    createCommit: ({ tree, parents }) => {
      calls.push([tree, parents[0]]);
      return { data: { sha: tree === "original" ? preview : "marker" } };
    },
    createRef: ({ ref }) => calls.push(ref),
    deleteRef: ({ ref }) => calls.push(ref),
  };
  const pulls = {
    get: () => ({ data: current }),
    update: ({ body }) => calls.push(body),
  };
  const issues = {
    createComment: ({ body }) => {
      calls.push(body);
      return { data: { id: 7 } };
    },
    updateComment: ({ comment_id, body }) => calls.push([comment_id, body]),
  };
  const repos = {
    getCombinedStatusForRef: () => ({ data: { statuses: [status] } }),
  };
  const github = {
    rest: { git, pulls, issues, repos },
    paginate: () =>
      action === "closed"
        ? ["1234567", "other"].map((id) => ({
            ref: "refs/" + prefix + id,
            object: { sha: preview },
          }))
        : [],
  };
  await runInNewContext(`(async () => {\n${script}\n})()`, {
    github,
    context,
    process: { env: { PREVIEW_ROOT: options.root ?? "." } },
    core: { notice() {}, setFailed: () => calls.push("stale") },
    fetch: async () => ({ status: options.http ?? 200 }),
    AbortSignal,
  });
  return calls;
}

describe("manual preview", () => {
  it("restricts deployment to owner edits without checking out PR code", () => {
    expect(workflow).toContain("workflow_call:");
    expect(workflow).toContain(
      "github.event.sender.id == github.event.repository.owner.id",
    );
    expect(workflow).not.toContain("actions/checkout");
    expect(workflow).not.toContain("secrets.");
  });

  it("adds the checkbox without deploying on open", async () => {
    expect(await simulate({ action: "opened" })).toEqual([
      line + "\n\nSummary",
    ]);
  });

  it("rejects stale approvals, forks, repeat ticks and unsafe paths", async () => {
    expect(await simulate({ stale: true })).toEqual([line, "stale"]);
    expect(await simulate({ fork: true })).toEqual([]);
    expect(await simulate({ before: checked })).toEqual([]);
    await expect(simulate({ root: "../web" })).rejects.toThrow(
      "Invalid project-root",
    );
  });

  it("publishes the approved tree and updates one comment", async () => {
    const calls = await simulate({ root: "apps/web" });
    expect(calls.slice(0, 5)).toEqual([
      line,
      "apps/web/.preview-request",
      ["marked", "approved"],
      ["original", "marker"],
      "refs/heads/pv-20-1234567",
    ]);
    expect(calls[5]).toContain("Preview requested");
    expect(calls[6][0]).toBe(7);
    expect(calls[6][1]).toContain(
      "https://project-git-pv-20-1234567-team.vercel.app",
    );
  });

  it("reports rate limits and missing aliases", async () => {
    const failed = await simulate({ failure: true });
    expect(failed[1]).toBe(".preview-request");
    expect(failed[6][1]).toContain("rate limit");
    const fallback = await simulate({ http: 404 });
    expect(fallback[6][1]).toContain(target);
    expect(fallback[6][1]).not.toContain("Open preview");
  });

  it("deletes only the matching short ref", async () => {
    expect(await simulate({ action: "closed" })).toEqual([prefix + "1234567"]);
  });
});
