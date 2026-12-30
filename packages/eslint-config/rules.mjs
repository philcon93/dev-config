/**
 * Shared lint bans.
 *
 * `as never` stays on `no-restricted-syntax` because
 * `@typescript-eslint/consistent-type-assertions` only standardises assertion
 * style (`as` vs angle brackets). It does not single out `never`.
 * Product-template allows ordinary assertions such as `as string`.
 */
/** @type {import("eslint").Linter.RuleEntry} */
export const restrictedSyntax = [
  "error",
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
    selector:
      "Property:matches([key.name='reuseExistingServer'], [key.value='reuseExistingServer'])[value.value!=false]",
    message:
      "Set `reuseExistingServer: false`. Reusing a server that is already running tests an old build.",
  },
];

/** @type {Record<string, import("eslint").Linter.RuleEntry>} */
export const guardrailRules = {
  "no-console": ["error", { allow: ["warn", "error"] }],
  "no-restricted-syntax": restrictedSyntax,
  "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "as" }],
};

/** @type {Record<string, import("eslint").Linter.RuleEntry>} */
export const nodeGuardrailRules = {
  ...guardrailRules,
  "no-console": "off",
};
