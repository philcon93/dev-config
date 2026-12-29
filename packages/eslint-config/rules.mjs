/**
 * Shared lint bans.
 *
 * `as never` stays on `no-restricted-syntax` because
 * `@typescript-eslint/consistent-type-assertions` only standardises assertion
 * style (`as` vs angle brackets). It does not single out `never`.
 * Product-template allows ordinary assertions such as `as string`.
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
];

/** @type {import("eslint").Linter.RuleEntry} */
export const restrictedSyntax = ["error", ...restrictedSyntaxSelectors];

/**
 * Angle-bracket assertions (`<T>value`) without `@typescript-eslint`.
 * The Babel / TypeScript 7 entry uses this because it never loads
 * `typescript-eslint`.
 */
const angleBracketAssertionSelector = {
  selector: "TSTypeAssertion",
  message: "Do not use angle-bracket type assertions. Use `as` syntax instead.",
};

/** @type {import("eslint").Linter.RuleEntry} */
export const babelRestrictedSyntax = [
  "error",
  ...restrictedSyntaxSelectors,
  angleBracketAssertionSelector,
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

/** @type {Record<string, import("eslint").Linter.RuleEntry>} */
export const babelGuardrailRules = {
  "no-console": ["error", { allow: ["warn", "error"] }],
  "no-restricted-syntax": babelRestrictedSyntax,
};

/** @type {Record<string, import("eslint").Linter.RuleEntry>} */
export const babelNodeGuardrailRules = {
  ...babelGuardrailRules,
  "no-console": "off",
};
