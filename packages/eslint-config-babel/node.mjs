import babelParser from "@babel/eslint-parser";
import {
  babelJsParserOptions,
  babelTsxParserOptions,
  babelTypescriptParserOptions,
} from "./babel-parser.mjs";
import { nodeGuardrailRules } from "./rules.mjs";

/**
 * Node scripts: same assertion bans as the base config, `console` allowed.
 *
 * @type {import("eslint").Linter.Config[]}
 */
const node = [
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelJsParserOptions,
    },
    rules: {
      ...nodeGuardrailRules,
    },
  },
  {
    files: ["**/*.{ts,mts,cts}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelTypescriptParserOptions,
    },
    rules: {
      ...nodeGuardrailRules,
    },
  },
  {
    files: ["**/*.tsx"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelTsxParserOptions,
    },
    rules: {
      ...nodeGuardrailRules,
    },
  },
];

export default node;
export { node };
