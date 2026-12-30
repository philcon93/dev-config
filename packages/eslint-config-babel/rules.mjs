/**
 * Shared lint bans for the Babel / TypeScript 7 package.
 * Angle-bracket assertions use `no-restricted-syntax` on `TSTypeAssertion`
 * because this package never loads `typescript-eslint`.
 */
const restrictedSyntaxSelectors = [
  {
    selector: "TSAsExpression[typeAnnotation.type='TSNeverKeyword']",
    message: "Do not use `as never` assertions.",
  },
  {
    selector: "TSTypeAssertion[typeAnnotation.type='TSNeverKeyword']",
    message: "Do not use `as never` assertions.",
  },
  {
    selector:
      "TSAsExpression[typeAnnotation.type='TSUnknownKeyword'][parent.type='TSAsExpression']",
    message: "Do not use `as unknown as` assertions.",
  },
  {
    selector:
      "TSTypeAssertion[typeAnnotation.type='TSUnknownKeyword'][parent.type='TSTypeAssertion']",
    message: "Do not use `as unknown as` assertions.",
  },
  {
    selector: "TSTypeAssertion",
    message: "Do not use angle-bracket type assertions. Use `as` syntax instead.",
  },
  {
    selector:
      "Property:matches([key.name='reuseExistingServer'], [key.value='reuseExistingServer'])[value.value!=false]",
    message:
      "Set `reuseExistingServer: false`. Reusing a server that is already running tests an old build.",
  },
];

/** @type {import("eslint").Linter.RuleEntry} */
export const restrictedSyntax = ["error", ...restrictedSyntaxSelectors];

/** @type {Record<string, import("eslint").Linter.RuleEntry>} */
export const guardrailRules = {
  "no-console": ["error", { allow: ["warn", "error"] }],
  "no-restricted-syntax": restrictedSyntax,
};

/** @type {Record<string, import("eslint").Linter.RuleEntry>} */
export const nodeGuardrailRules = {
  ...guardrailRules,
  "no-console": "off",
};
