import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import babelParser from "@babel/eslint-parser";
import { ESLint } from "eslint";
import { globalIgnores } from "eslint/config";
import { describe, expect, it } from "vitest";
import { base } from "./base.mjs";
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
const baseLinter = createLinter(base);
const babelParserOptions = {
  requireConfigFile: false,
  babelOptions: {
    presets: ["@babel/preset-typescript", "@babel/preset-react"],
  },
};
const babelLinter = createLinter(withParser(react, babelParser, babelParserOptions));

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
  it("flags a test server that may be reused", async () => {
    for (const name of ["reuse-server.bad.ts", "reuse-server.true.bad.ts"]) {
      const result = await lintFixture(reactLinter, name);
      expect(ruleIds(result), name).toContain("no-restricted-syntax");
      expect(result.messages[0]?.message, name).toContain("reuseExistingServer: false");
    }
  });

  it("allows `reuseExistingServer: false`", async () => {
    const result = await lintFixture(reactLinter, "reuse-server.good.ts");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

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

  it("flags angle-bracket `as never` with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "as-never.angle.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as never"))).toBe(true);
  });

  it("keeps `as const` clean", async () => {
    const result = await lintFixture(reactLinter, "as-const.good.ts");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("flags nested `as never` with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "as-never.nested.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as never"))).toBe(true);
  });

  it("flags `as unknown as` even with extra spaces", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.whitespace.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("flags `as unknown as` even with extra newlines", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.newlines.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("still fails lint for `as unknown as` split so ASI breaks the assertion", async () => {
    // TEST_PLAN snippet: `input as unknown\n as string`.
    // A newline after `unknown` triggers ASI, so this is a parse error rather
    // than a no-restricted-syntax match. Lint still fails, so the evasion does not work.
    const result = await lintFixture(reactLinter, "as-unknown-as.asi.bad.ts");
    expect(result.errorCount).toBeGreaterThan(0);
    expect(result.messages.some((message) => message.fatal)).toBe(true);
  });

  it("keeps a single `as unknown` clean of the `as unknown as` selector", async () => {
    const result = await lintFixture(reactLinter, "as-unknown.good.ts");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(
      false,
    );
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("flags leftover console.info with no-console", async () => {
    const result = await lintFixture(reactLinter, "console-info.bad.ts");
    expect(ruleIds(result)).toContain("no-console");
  });

  it("flags nested paragraphs with validate-jsx-nesting/no-invalid-jsx-nesting", async () => {
    const result = await lintFixture(reactLinter, "jsx-nesting.nested-p.bad.tsx");
    expect(ruleIds(result)).toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
  });

  it("does not enable jsx-nesting on the base config", async () => {
    const result = await lintFixture(baseLinter, "jsx-nesting.bad.tsx");
    expect(ruleIds(result)).not.toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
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

  it("still flags `as unknown as` when the Babel parser is swapped in", async () => {
    const result = await lintFixture(babelLinter, "as-unknown-as.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("leaves config objects without languageOptions unchanged", () => {
    const ignoreEntry = globalIgnores(["dist/**"]);
    const configs = [...react, ignoreEntry];
    const overridden = withParser(configs, babelParser, babelParserOptions);
    expect(overridden.at(-1)).toBe(ignoreEntry);
    expect(overridden.at(-1)?.languageOptions).toBeUndefined();
  });

  it("does not mutate the original config array", () => {
    const originalParser = react[0]?.languageOptions?.parser;
    const originalParserOptions = react[0]?.languageOptions?.parserOptions;
    const snapshot = react.map((config) => config);
    const overridden = withParser(react, babelParser, babelParserOptions);

    expect(overridden).not.toBe(react);
    expect(react).toEqual(snapshot);
    expect(react[0]?.languageOptions?.parser).toBe(originalParser);
    expect(react[0]?.languageOptions?.parserOptions).toBe(originalParserOptions);
    expect(overridden[0]?.languageOptions?.parser).toBe(babelParser);
  });
});
