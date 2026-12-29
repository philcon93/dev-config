import { defineConfig, globalIgnores } from "eslint/config";
import { node } from "./node.mjs";

export default defineConfig([
  ...node,
  {
    files: ["**/*.mjs"],
    rules: {
      "no-console": "off",
    },
  },
  globalIgnores(["lint-fixtures/**", "node_modules/**"]),
]);
