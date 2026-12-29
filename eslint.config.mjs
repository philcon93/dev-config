import { defineConfig, globalIgnores } from "eslint/config";
import { node } from "./packages/eslint-config/node.mjs";

export default defineConfig([
  ...node,
  globalIgnores(["**/node_modules/**", "**/lint-fixtures/**", "screenshots/**", ".turbo/**"]),
]);
