import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const WORKFLOW_PATH = join(PACKAGE_ROOT, "../../.github/workflows/checks.yml");
const WORKFLOW = readFileSync(WORKFLOW_PATH, "utf8");

/**
 * Pull the reusable workflow's input-validation shell script out of checks.yml.
 */
function extractValidationScript() {
  const start = WORKFLOW.indexOf("name: Validate workflow inputs");
  if (start < 0) {
    throw new Error("checks.yml is missing the Validate workflow inputs step");
  }
  const runMarker = "run: |";
  const runIdx = WORKFLOW.indexOf(runMarker, start);
  if (runIdx < 0) {
    throw new Error("Validate workflow inputs step has no run script");
  }
  const lines = WORKFLOW.slice(runIdx + runMarker.length).split("\n");
  const scriptLines = [];
  for (const line of lines) {
    if (line.startsWith("          ")) {
      scriptLines.push(line.slice(10));
      continue;
    }
    if (line.trim() === "") {
      scriptLines.push("");
      continue;
    }
    break;
  }
  return scriptLines.join("\n");
}

/**
 * @param {{ e2e?: string, playwright?: string, screenshots?: string }} inputs
 */
function validateInputs({ e2e = "", playwright = "false", screenshots = "false" } = {}) {
  return spawnSync("bash", ["-c", extractValidationScript()], {
    encoding: "utf8",
    env: {
      ...process.env,
      E2E_COMMAND: e2e,
      PLAYWRIGHT: playwright,
      SCREENSHOTS: screenshots,
    },
  });
}

describe("reusable workflow inputs", () => {
  it("passes validation for the default inputs", () => {
    const result = validateInputs();
    expect(result.status).toBe(0);
  });

  it("fails validation when e2e-command is set and playwright is false", () => {
    const result = validateInputs({ e2e: "pnpm test:e2e", playwright: "false" });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/playwright: true/);
  });

  it("fails validation when playwright is true with empty e2e-command and screenshots false", () => {
    const result = validateInputs({ playwright: "true", screenshots: "false" });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/neither e2e-command nor screenshots/);
  });

  it("fails validation when screenshots are requested without Playwright", () => {
    const result = validateInputs({ playwright: "false", screenshots: "true" });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/screenshots is true; pass playwright: true/);
  });

  it("passes validation when playwright and screenshots are true with empty e2e-command", () => {
    const result = validateInputs({ playwright: "true", screenshots: "true" });
    expect(result.status).toBe(0);
  });

  it("runs the author check only on pull_request", () => {
    expect(WORKFLOW).toMatch(
      /name: Check commit authors\n\s+if: github\.event_name == 'pull_request'/,
    );
  });

  it("checks out with fetch-depth 0", () => {
    expect(WORKFLOW).toMatch(/uses: actions\/checkout@v4\n\s+with:\n\s+fetch-depth: 0/);
  });

  it("runs pnpm check, which consumers use as the format:check gate", () => {
    expect(WORKFLOW).toMatch(/run: pnpm check/);
    expect(WORKFLOW).toMatch(/format:check/);
  });
});
