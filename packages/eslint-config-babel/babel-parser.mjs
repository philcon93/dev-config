/**
 * Default parser options for the TypeScript 7 / Babel entry.
 * `@babel/eslint-parser` does not need the TypeScript compiler API.
 *
 * `.ts` files omit the React preset so angle-bracket assertions parse as
 * `TSTypeAssertion` instead of JSX.
 */
export const babelTypescriptParserOptions = {
  requireConfigFile: false,
  babelOptions: {
    presets: ["@babel/preset-typescript"],
  },
};

export const babelTsxParserOptions = {
  requireConfigFile: false,
  babelOptions: {
    presets: ["@babel/preset-typescript", "@babel/preset-react"],
  },
};

export const babelJsParserOptions = {
  requireConfigFile: false,
  babelOptions: {
    presets: ["@babel/preset-react"],
  },
};
