/**
 * Which checkout, on which machine, wrote a build receipt.
 *
 * scripts/build-server.mjs and scripts/build-client-manifest.mjs stamp this
 * into dist/.build-inputs*.json as `builtOn`, and server/db/distFreshness.ts
 * lets an mtime vouch for an input only when the receipt's `builtOn` is what
 * this function returns in the checkout reading it. Anywhere else, every input
 * is hashed. One function for both sides, so they cannot drift apart.
 *
 * WHY THE DIRECTORY, AND NOT JUST THE HOSTNAME AND PATH. ci.yml builds once and
 * hands dist/ to the other jobs. On the first run of that (46202598838, 28 Nov
 * 2026) the verify job's runner reported the SAME hostname and the same
 * workspace path as the build job's runner, which was another machine: GitHub
 * reuses hostnames across its fresh VMs. So `dir` names the checkout directory
 * itself, by its inode and the nanosecond it was created. Another machine's
 * directory, or this path deleted and cloned again, has another one.
 *
 * Nothing here is secret, and dist/ is never served whole (only dist/public).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** @param {string} root the checkout's root directory */
export function checkoutIdentity(root) {
  const abs = path.resolve(root);
  let dir = "unknown";
  try {
    const st = fs.statSync(abs, { bigint: true });
    dir = `${st.ino}:${st.birthtimeNs}`;
  } catch {
    /* an unreadable root matches nothing, so every input gets hashed */
  }
  return { host: os.hostname(), root: abs, dir };
}

/**
 * Was `on` written in this checkout on this machine? A receipt from before the
 * `dir` field, or one that cannot say, counts as written elsewhere: the slow
 * answer is the safe one.
 */
export function writtenHere(on, root) {
  if (!on || typeof on.host !== "string" || typeof on.root !== "string" || typeof on.dir !== "string") return false;
  const here = checkoutIdentity(root);
  if (here.dir === "unknown" || on.dir !== here.dir || on.host !== here.host) return false;
  const a = path.resolve(on.root);
  const b = here.root;
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
