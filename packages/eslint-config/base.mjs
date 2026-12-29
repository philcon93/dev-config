import tseslint from "typescript-eslint";
import { guardrailRules } from "./rules.mjs";

/**
 * TypeScript guardrails. Consumers spread this into their flat config and
 * may call `withParser` to swap the parser.
 *
 * @type {import("eslint").Linter.Config[]}
 */
const base = [
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        sourceType: "module",
      },
    },
    plugins: {
      "@typescript-eslint": tseslint.plugin,
    },
    rules: {
      ...guardrailRules,
    },
  },
];

export default base;
export { base };
