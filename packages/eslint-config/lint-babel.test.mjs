import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import defaultExport, {
  base as defaultBase,
  node as defaultNode,
  react as defaultReact,
} from "./index.mjs";
import { base, node, react, withParser } from "./babel.mjs";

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

/**
 * Collect local `.mjs` files reachable from an entry without executing them.
 *
 * @param {string} entryFile
 */
function localImportGraph(entryFile) {
  const seen = new Set();
  const stack = [entryFile];
  while (stack.length > 0) {
    const file = stack.pop();
    if (!file || seen.has(file)) {
      continue;
    }
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
      stack.push(join(dirname(file), match[1]));
    }
  }
  return seen;
}

describe("Babel / TypeScript 7 entry", () => {
  it("flags `as never` with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "as-never.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as never"))).toBe(true);
  });

  it("flags nested `as never`", async () => {
    const result = await lintFixture(reactLinter, "as-never.nested.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
  });

  it("flags angle-bracket `as never`", async () => {
    const result = await lintFixture(reactLinter, "as-never.angle.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
  });

  it("keeps a normal assertion clean", async () => {
    const result = await lintFixture(reactLinter, "as-never.good.ts");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("keeps `as const` clean", async () => {
    const result = await lintFixture(reactLinter, "as-const.good.ts");
    expect(result.errorCount).toBe(0);
  });

  it("flags `as unknown as` with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("flags `as unknown as` with extra spaces", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.whitespace.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("flags `as unknown as` with newlines around `as`", async () => {
    const result = await lintFixture(reactLinter, "as-unknown-as.newlines.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(result.messages.some((message) => message.message.includes("as unknown as"))).toBe(true);
  });

  it("keeps a single `as unknown` clean", async () => {
    const result = await lintFixture(reactLinter, "as-unknown.good.ts");
    expect(result.errorCount).toBe(0);
  });

  it("flags angle-bracket assertions with no-restricted-syntax", async () => {
    const result = await lintFixture(reactLinter, "angle-bracket.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
    expect(ruleIds(result)).not.toContain("@typescript-eslint/consistent-type-assertions");
    expect(
      result.messages.some((message) => message.message.includes("angle-bracket type assertions")),
    ).toBe(true);
  });

  it("flags leftover console.log with no-console", async () => {
    const result = await lintFixture(reactLinter, "console-log.bad.ts");
    expect(ruleIds(result)).toContain("no-console");
  });

  it("flags leftover console.info with no-console", async () => {
    const result = await lintFixture(reactLinter, "console-info.bad.ts");
    expect(ruleIds(result)).toContain("no-console");
  });

  it("allows console.error and console.warn", async () => {
    const result = await lintFixture(reactLinter, "console-log.good.ts");
    expect(result.errorCount).toBe(0);
  });

  it("flags invalid DOM nesting", async () => {
    const result = await lintFixture(reactLinter, "jsx-nesting.bad.tsx");
    expect(ruleIds(result)).toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
  });

  it("flags nested paragraphs", async () => {
    const result = await lintFixture(reactLinter, "jsx-nesting.nested-p.bad.tsx");
    expect(ruleIds(result)).toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
  });

  it("keeps valid JSX nesting clean", async () => {
    const result = await lintFixture(reactLinter, "jsx-nesting.good.tsx");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("keeps a clean TSX component with `as string` free of errors", async () => {
    const result = await lintFixture(reactLinter, "clean-tsx.good.tsx");
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
  });

  it("does not enable jsx-nesting on the Babel base config", async () => {
    const result = await lintFixture(baseLinter, "jsx-nesting.bad.tsx");
    expect(ruleIds(result)).not.toContain("validate-jsx-nesting/no-invalid-jsx-nesting");
  });

  it("allows console.log in Babel node scripts", async () => {
    const result = await lintFixture(nodeLinter, "console-log.script.mjs");
    expect(result.errorCount).toBe(0);
  });

  it("still bans `as never` in Babel node TypeScript scripts", async () => {
    const result = await lintFixture(nodeLinter, "as-never.bad.ts");
    expect(ruleIds(result)).toContain("no-restricted-syntax");
  });

  it("does not register the typescript-eslint plugin", () => {
    for (const config of [...base, ...react, ...node]) {
      expect(config.plugins?.["@typescript-eslint"]).toBeUndefined();
    }
  });

  it("never imports typescript-eslint from the Babel entry graph", () => {
    const files = localImportGraph(join(PACKAGE_ROOT, "babel.mjs"));
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(
        /(?:from|import)\s+["'](?:typescript-eslint|@typescript-eslint\/[^"']+)["']/,
      );
    }
  });

  it("loads in a fresh Node process without importing typescript-eslint", () => {
    const fileEntry = pathToFileURL(join(PACKAGE_ROOT, "babel.mjs")).href;
    const loader = `
      export async function resolve(specifier, context, next) {
        if (specifier === "typescript-eslint" || specifier.startsWith("typescript-eslint/") || specifier.startsWith("@typescript-eslint/")) {
          throw new Error("Babel entry imported " + specifier);
        }
        return next(specifier, context);
      }
    `;
    const loaderUrl = `data:text/javascript,${encodeURIComponent(loader)}`;
    for (const specifier of ["@philcon93/eslint-config/babel", fileEntry]) {
      const script = `
        import { register } from "node:module";
        register(${JSON.stringify(loaderUrl)});
        await import(${JSON.stringify(specifier)});
      `;
      const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: PACKAGE_ROOT,
        encoding: "utf8",
      });
      expect(result.status, `${specifier}\n${result.stderr}`).toBe(0);
    }
  });

  it("keeps withParser available on the Babel entry", () => {
    expect(typeof withParser).toBe("function");
  });
});

describe("existing typescript-eslint exports stay backwards compatible", () => {
  it("still flags angle-bracket assertions with consistent-type-assertions", async () => {
    const linter = createLinter(defaultReact);
    const result = await lintFixture(linter, "angle-bracket.bad.ts");
    expect(ruleIds(result)).toContain("@typescript-eslint/consistent-type-assertions");
  });

  it("still registers the typescript-eslint plugin on the default configs", () => {
    expect(defaultExport[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
    expect(defaultBase[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
    expect(defaultReact[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
    expect(defaultNode[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
  });
});
