/**
 * Shared Stylelint rules. Product-template shipped `no-duplicate-selectors`;
 * duplicate properties in a block are banned as well.
 *
 * @type {import("stylelint").Config}
 */
const config = {
  rules: {
    "no-duplicate-selectors": true,
    "declaration-block-no-duplicate-properties": true,
  },
};

export default config;
