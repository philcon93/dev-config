import tseslint from "typescript-eslint";
import { nodeGuardrailRules } from "./rules.mjs";

/**
 * Node scripts: same assertion bans as the base config, `console` allowed.
 *
 * @type {import("eslint").Linter.Config[]}
 */
const node = [
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        sourceType: "module",
      },
    },
    plugins: {
      "@typescript-eslint": tseslint.plugin,
    },
    rules: {
      ...nodeGuardrailRules,
    },
  },
];

export default node;
export { node };
