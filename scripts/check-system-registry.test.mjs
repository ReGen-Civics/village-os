/**
 * The system registry's self-test, where the guard self-test runner (scripts/run-self-tests.mjs) finds it.
 *
 * The model is TypeScript (scripts/registry/model.ts), so this file hands it to tsx and passes on its exit code. The
 * checks themselves are in scripts/registry/selftest.ts: each rule of the registry's check, broken on a fixture and
 * watched to fail for the reason it claims.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const r = spawnSync(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts", "registry", "selftest.ts")], { cwd: ROOT, encoding: "utf8" });
process.stdout.write(r.stdout ?? "");
process.stderr.write(r.stderr ?? "");
if (r.status !== 0) {
  console.error(`\nThe system registry's self-test failed (exit ${r.status}).`);
  process.exit(1);
}
