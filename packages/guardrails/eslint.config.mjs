import { defineConfig, globalIgnores } from "eslint/config";
import { node } from "../eslint-config/node.mjs";

export default defineConfig([...node, globalIgnores(["node_modules/**"])]);
