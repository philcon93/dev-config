/**
 * Replace the parser on every config object that already sets languageOptions.
 * Use this in TypeScript 7 repos where typescript-eslint's parser cannot run
 * and ESLint must use `@babel/eslint-parser` instead.
 *
 * @param {import("eslint").Linter.Config[]} configs
 * @param {import("eslint").Linter.Parser} parser
 * @param {Record<string, unknown>} [parserOptions]
 * @returns {import("eslint").Linter.Config[]}
 */
export function withParser(configs, parser, parserOptions = {}) {
  return configs.map((config) => {
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      return config;
    }
    if (!config.languageOptions || typeof config.languageOptions !== "object") {
      return config;
    }
    const currentOptions =
      config.languageOptions.parserOptions &&
      typeof config.languageOptions.parserOptions === "object"
        ? config.languageOptions.parserOptions
        : {};
    return {
      ...config,
      languageOptions: {
        ...config.languageOptions,
        parser,
        parserOptions: {
          ...currentOptions,
          ...parserOptions,
        },
      },
    };
  });
}
