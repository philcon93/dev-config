import babelParser from "@babel/eslint-parser";
import { babelTsxParserOptions, babelTypescriptParserOptions } from "./babel-parser.mjs";
import { babelGuardrailRules } from "./rules.mjs";

/**
 * TypeScript guardrails that never import `typescript-eslint`.
 * Use this entry in TypeScript 7 repos with a plain `"typescript"` install.
 *
 * @type {import("eslint").Linter.Config[]}
 */
const base = [
  {
    files: ["**/*.{ts,mts,cts}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelTypescriptParserOptions,
    },
    rules: {
      ...babelGuardrailRules,
    },
  },
  {
    files: ["**/*.tsx"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelTsxParserOptions,
    },
    rules: {
      ...babelGuardrailRules,
    },
  },
];

export default base;
export { base };
