import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import babelParser from "@babel/eslint-parser";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { node } from "./node.mjs";
import { withParser } from "./parser.mjs";
import { react } from "./react.mjs";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(PACKAGE_ROOT, "lint-fixtures");

/**
 * @param {import("eslint").Linter.Config[]} overrideConfig
 */
function createLinter(overrideConfig) {
  return new ESLint({
    cwd: PACKAGE_ROOT,
    overrideConfigFile: true,
    overrideConfig,
  });
}

const reactLinter = createLinter(react);
const nodeLinter = createLinter(node);
const babelLinter = createLinter(
  withParser(react, babelParser, {
    requireConfigFile: false,
    babelOptions: {
      presets: ["@babel/preset-typescript", "@babel/preset-react"],
    },
  }),
);

/**
 * @param {ESLint} eslint
 * @param {string} name
 */
async function lintFixture(eslint, name) {
  const code = readFileSync(join(FIXTURES, name), "utf8");
  const filePath = join(PACKAGE_ROOT, "src", name);
  const [result] = await eslint.lintText(code, { filePath });
  return result;
}

/**
 * @param {import("eslint").ESLint.LintResult} result
 */
function ruleIds(result) {
  return result.messages.map((message) => message.ruleId);
}

describe("ESLint guardrail fixtures", () => {
  it("flags `as never` with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "as-never.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as never"))).toBe(true);
  });

  it("keeps a normal assertion clean", async () => {
    const result = await lintFixture(reactLinter, "as-never.good.ts");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("flags `as unknown as` with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("keeps a String() conversion clean", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.good.ts");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("flags leftover console.log with no-console", async () => {
    const result = await lintFixture(reactLinter, "console-log.bad.ts");
    expect(ruleIds(result)).toContain("no-console");
  });

  it("allows console.error and console.warn", async () => {
    const result = await lintFixture(reactLinter, "console-log.good.ts");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("flags invalid DOM nesting with validate-jsx-nesting/no-invalid-jsx-nesting", async () => {
    const result = await lintFixture(reactLinter, "jsx-nesting.bad.tsx");
    expect(ruleIds(result)).toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
  });

  it("keeps valid JSX nesting clean", async () => {
    const result = await lintFixture(reactLinter, "jsx-nesting.good.tsx");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("flags angle-bracket assertions with consistent-type-assertions", async () => {
    const result = await lintFixture(reactLinter, "angle-bracket.bad.ts");
    expect(ruleIds(result)).toContain("@typescript-eslint/consistent-type-assertions");
  });
});

describe("node-scripts config", () => {
  it("allows console.log in scripts", async () => {
    const result = await lintFixture(nodeLinter, "console-log.script.mjs");
    expect(result.errorCount).toBe(0);
  });

  it("still bans `as never` in TypeScript scripts", async () => {
    const result = await lintFixture(nodeLinter, "as-never.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
  });
});

describe("parser override", () => {
  it("still flags `as never` when the Babel parser is swapped in", async () => {
    const result = await lintFixture(babelLinter, "as-never.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as never"))).toBe(true);
  });

  it("keeps a normal assertion clean under the Babel parser", async () => {
    const result = await lintFixture(babelLinter, "as-never.good.ts");
    expect(result.errorCount).toBe(0);
  });

  it("still flags invalid JSX nesting under the Babel parser", async () => {
    const result = await lintFixture(babelLinter, "jsx-nesting.bad.tsx");
    expect(ruleIds(result)).toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
  });
});
