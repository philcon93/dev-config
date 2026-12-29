/**
 * Re-run a pnpm script until it fails or the repeat count is reached.
 * Usage: guardrails repeat [count] [pnpm-script] [-- extra args]
 * Default: 5 runs of `test`.
 */
import { spawnSync } from "node:child_process";

/**
 * @param {string[]} argv
 * @returns {number}
 */
export function runRepeat(argv) {
  const args = [...argv];
  let count = 5;
  let script = "test";
  const extra = [];

  if (args[0] && /^\d+$/.test(args[0])) count = Number(args.shift());
  if (args[0] && args[0] !== "--") script = /** @type {string} */ (args.shift());
  if (args[0] === "--") args.shift();
  extra.push(...args);

  if (!Number.isInteger(count) || count < 1) {
    process.stderr.write("Repeat count must be a positive integer.\n");
    return 1;
  }

  for (let i = 1; i <= count; i += 1) {
    process.stdout.write(`\n== repeat ${i}/${count}: pnpm ${script} ${extra.join(" ")} ==\n`);
    const result = spawnSync("pnpm", [script, ...extra], { stdio: "inherit", shell: false });
    if (result.status !== 0) {
      process.stderr.write(`Failed on repeat ${i}/${count}.\n`);
      return result.status ?? 1;
    }
  }

  process.stdout.write(`\nAll ${count} repeats of pnpm ${script} passed.\n`);
  return 0;
}
