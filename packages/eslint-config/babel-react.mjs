import validateJsxNesting from "eslint-plugin-validate-jsx-nesting";
import { base } from "./babel-base.mjs";

/**
 * TypeScript + React guardrails for the Babel entry, including invalid DOM nesting.
 *
 * @type {import("eslint").Linter.Config[]}
 */
const react = [
  ...base,
  {
    files: ["**/*.{jsx,tsx}"],
    plugins: {
      "validate-jsx-nesting": validateJsxNesting,
    },
    rules: {
      "validate-jsx-nesting/no-invalid-jsx-nesting": "error",
    },
  },
];

export default react;
export { react };
