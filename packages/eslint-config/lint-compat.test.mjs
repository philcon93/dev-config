import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import defaultExport, {
  base as defaultBase,
  node as defaultNode,
  react as defaultReact,
} from "./index.mjs";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(PACKAGE_ROOT, "lint-fixtures");

describe("existing typescript-eslint exports stay backwards compatible", () => {
  it("still flags angle-bracket assertions with consistent-type-assertions", async () => {
    const eslint = new ESLint({
      cwd: PACKAGE_ROOT,
      overrideConfigFile: true,
      overrideConfig: defaultReact,
    });
    const code = readFileSync(join(FIXTURES, "angle-bracket.bad.ts"), "utf8");
    const [result] = await eslint.lintText(code, {
      filePath: join(PACKAGE_ROOT, "src", "angle-bracket.bad.ts"),
    });
    expect(result.messages.map((message) => message.ruleId)).toContain(
      "@typescript-eslint/consistent-type-assertions",
    );
  });

  it("still registers the typescript-eslint plugin on the default configs", () => {
    expect(defaultExport[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
    expect(defaultBase[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
    expect(defaultReact[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
    expect(defaultNode[0]?.plugins?.["@typescript-eslint"]).toBeDefined();
  });
});
