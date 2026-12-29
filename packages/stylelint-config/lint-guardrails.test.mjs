import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import stylelint from "stylelint";
import { describe, expect, it } from "vitest";
import config from "./index.mjs";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(PACKAGE_ROOT, "lint-fixtures");

/**
 * @param {string} name
 */
async function lintCssFixture(name) {
  const code = readFileSync(join(FIXTURES, name), "utf8");
  return stylelint.lint({
    code,
    codeFilename: join(PACKAGE_ROOT, "src", name),
    config,
  });
}

describe("Stylelint guardrail fixtures", () => {
  it("flags duplicate selectors with no-duplicate-selectors", async () => {
    const result = await lintCssFixture("duplicate-selectors.bad.css");
    const warnings = result.results[0]?.warnings ?? [];
    expect(warnings.map((warning) => warning.rule)).toContain("no-duplicate-selectors");
  });

  it("keeps a single selector clean", async () => {
    const result = await lintCssFixture("duplicate-selectors.good.css");
    expect(result.errored).toBe(false);
    expect(result.results[0]?.warnings ?? []).toEqual([]);
  });

  it("flags duplicate properties with declaration-block-no-duplicate-properties", async () => {
    const result = await lintCssFixture("duplicate-properties.bad.css");
    const warnings = result.results[0]?.warnings ?? [];
    expect(warnings.map((warning) => warning.rule)).toContain(
      "declaration-block-no-duplicate-properties",
    );
  });

  it("keeps distinct properties clean", async () => {
    const result = await lintCssFixture("duplicate-properties.good.css");
    expect(result.errored).toBe(false);
    expect(result.results[0]?.warnings ?? []).toEqual([]);
  });
});
