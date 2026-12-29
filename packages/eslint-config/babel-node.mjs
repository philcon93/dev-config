import babelParser from "@babel/eslint-parser";
import {
  babelJsParserOptions,
  babelTsxParserOptions,
  babelTypescriptParserOptions,
} from "./babel-parser.mjs";
import { babelNodeGuardrailRules } from "./rules.mjs";

/**
 * Node scripts for the Babel entry: same assertion bans as Babel base,
 * `console` allowed.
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
      ...babelNodeGuardrailRules,
    },
  },
  {
    files: ["**/*.{ts,mts,cts}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelTypescriptParserOptions,
    },
    rules: {
      ...babelNodeGuardrailRules,
    },
  },
  {
    files: ["**/*.tsx"],
    languageOptions: {
      parser: babelParser,
      parserOptions: babelTsxParserOptions,
    },
    rules: {
      ...babelNodeGuardrailRules,
    },
  },
];

export default node;
export { node };
