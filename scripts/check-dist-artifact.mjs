/**
 * ci.yml BUILDS ONCE PER RUN, and this is how every job that uses that build
 * knows it is testing the build of THIS commit (the lead, 28 Nov 2026: "Yes
 * build once in CI").
 *
 * Until then each run built the app eight times: once in verify, once in each
 * of the six test shards and once in browser-smoke. Now the `build` job runs
 * `pnpm build`, writes the receipt below, and uploads `dist/` as an artifact;
 * every other job downloads it and runs this check before anything reads it.
 *
 *   node scripts/check-dist-artifact.mjs --write
 *       In the build job, straight after `pnpm build`. Writes
 *       dist/.build-artifact.json: the commit, the run and job that built it,
 *       and a digest over every other file under dist/.
 *
 *   node --import tsx scripts/check-dist-artifact.mjs --expect-sha <sha>
 *       In every job that downloads the build. `--import tsx` because the
 *       freshness verdict lives in server/db/distFreshness.ts, the same
 *       function vitest's globalSetup calls, and this file does not copy it.
 *
 * WHAT THE CHECK REFUSES, each by name, all reported together:
 *
 *   1. no dist/index.js, or no dist/.build-artifact.json: the artifact never
 *      arrived, or this dist was not made by the build job.
 *   2. another commit. The receipt's sha and the checkout's sha must both be
 *      --expect-sha, which is GITHUB_SHA, and dist/.build-inputs.json's short
 *      sha (stamped by scripts/build-server.mjs) must be its prefix. A shard
 *      never tests a dist from another sha.
 *   3. another run, when GITHUB_RUN_ID is set: the build of this run only.
 *   4. other bytes. The digest over every file under dist/ but the receipt
 *      itself, and the file count, must equal what the build job recorded.
 *      That also catches a file the upload dropped, such as the hidden
 *      .build-inputs receipts, which upload-artifact leaves out unless told.
 *   5. a bundle that is not the code in this tree, by distFreshnessReport().
 *      The receipts were written on the build job's runner, so every input
 *      is HASHED here rather than passed on an mtime (see that file's
 *      header): a genuinely stale dist is refused even when every mtime on
 *      this disk says "untouched". The count of hashed inputs is printed.
 *   6. ALLOW_STALE_DIST set in the job. vitest would downgrade (5) to a
 *      warning under it; no ci.yml job may carry it.
 *
 * It never falls back to building. A job that cannot get the build fails.
 *
 * Self-test: scripts/check-dist-artifact.test.mjs drives every refusal red.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Where the receipt lives: beside the bundle, outside dist/public, which is served. */
export const RECEIPT = ".build-artifact.json";

const HERE = import.meta.dirname;

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/** Every file under dist/ except the receipt, as sorted forward-slash paths. */
export function distFiles(distDir) {
  const out = [];
  const odd = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const rel = path.relative(distDir, full).split(path.sep).join("/");
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) {
        if (rel !== RECEIPT) out.push(rel);
      } else odd.push(rel);
    }
  };
  walk(distDir);
  return { files: out.sort(), odd };
}

/** One digest over the names and the bytes, so a renamed, added or dropped file changes it. */
export function treeDigest(distDir) {
  const { files, odd } = distFiles(distDir);
  const h = crypto.createHash("sha256");
  let bytes = 0;
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(distDir, rel));
    bytes += buf.length;
    h.update(`${rel}\0${sha256(buf)}\n`);
  }
  return { files: files.length, bytes, digest: `sha256:${h.digest("hex")}`, odd };
}

function gitHead(root) {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** The build job's half. Returns the receipt it wrote. */
export function writeReceipt(root, env = process.env) {
  const distDir = path.join(root, "dist");
  if (!fs.existsSync(path.join(distDir, "index.js"))) {
    throw new Error("dist/index.js is missing, so there is no build to describe. Run pnpm build first.");
  }
  const head = gitHead(root);
  const sha = env.GITHUB_SHA || head;
  if (!sha) throw new Error("No GITHUB_SHA and no git HEAD: nothing can say which commit this build is.");
  if (head && sha !== head) {
    throw new Error(`GITHUB_SHA is ${sha} but the checkout is ${head}. This is not the build of the commit the run is for.`);
  }
  const tree = treeDigest(distDir);
  if (tree.odd.length) throw new Error(`dist/ holds entries that are neither files nor folders: ${tree.odd.join(", ")}`);
  const receipt = {
    sha,
    runId: env.GITHUB_RUN_ID || null,
    runAttempt: env.GITHUB_RUN_ATTEMPT || null,
    job: env.GITHUB_JOB || null,
    builtAt: new Date().toISOString(),
    files: tree.files,
    bytes: tree.bytes,
    digest: tree.digest,
  };
  fs.writeFileSync(path.join(distDir, RECEIPT), `${JSON.stringify(receipt, null, 2)}\n`);
  return receipt;
}

/**
 * Every job that downloads the build. Returns { problems, notes }; an empty
 * problems list is a pass. `freshness` is distFreshnessReport, passed in so
 * the caller decides how the TypeScript module is loaded.
 */
export function checkReceipt(root, { expectSha, env = process.env, freshness }) {
  const problems = [];
  const notes = [];
  const distDir = path.join(root, "dist");

  if (env.ALLOW_STALE_DIST) {
    problems.push(
      "ALLOW_STALE_DIST is set in this job. vitest's globalSetup downgrades a stale bundle to a warning under it, " +
        "so a shard could test code that is not this commit. No ci.yml job may set it.",
    );
  }
  if (!expectSha) problems.push("No --expect-sha was given, so there is no commit to hold the build to.");

  if (!fs.existsSync(path.join(distDir, "index.js"))) {
    problems.push(
      "dist/index.js is missing. The build artifact did not arrive. This job does not build for itself: " +
        "a missing build fails here, and the build job's own log says why it is missing.",
    );
    return { problems, notes };
  }
  const receipt = readJson(path.join(distDir, RECEIPT));
  if (!receipt) {
    problems.push(
      `dist/${RECEIPT} is missing or unreadable, so nothing can say which commit or run built this dist. ` +
        "Only the build job writes it (node scripts/check-dist-artifact.mjs --write).",
    );
    return { problems, notes };
  }

  // 2. The commit.
  if (expectSha && receipt.sha !== expectSha) {
    problems.push(`This dist is the build of ${receipt.sha}, not of ${expectSha}. A job tests the build of its own commit only.`);
  }
  const head = gitHead(root);
  if (expectSha && head !== expectSha) {
    problems.push(`The checkout here is ${head ?? "not a git checkout"}, not ${expectSha}, so its sources are not the commit the build was held to.`);
  }
  const inputs = readJson(path.join(distDir, ".build-inputs.json"));
  if (expectSha && inputs && typeof inputs.sha === "string" && !(inputs.sha && expectSha.startsWith(inputs.sha))) {
    problems.push(`dist/.build-inputs.json was stamped by a build of ${inputs.sha || "(no sha)"}, which is not ${expectSha}.`);
  }

  // 3. The run.
  if (env.GITHUB_RUN_ID && String(receipt.runId) !== String(env.GITHUB_RUN_ID)) {
    problems.push(`This dist was built by run ${receipt.runId}, not by this run (${env.GITHUB_RUN_ID}).`);
  }

  // 4. The bytes.
  const tree = treeDigest(distDir);
  if (tree.files !== receipt.files || tree.digest !== receipt.digest) {
    problems.push(
      `The files under dist/ are not the ones the build job recorded: ${tree.files} file(s) here against ${receipt.files} built, ` +
        `digest ${tree.digest} against ${receipt.digest}. Something changed, dropped or added a file on the way.`,
    );
  }

  // 5. The bundle against the sources in this checkout.
  const fresh = freshness();
  if (fresh.problem) problems.push(fresh.problem);
  if (fresh.inputs === 0) problems.push("The freshness receipts list no inputs at all, so they vouch for nothing.");
  notes.push(
    `freshness: ${fresh.hashed} of ${fresh.inputs} inputs hashed ` +
      `(server receipt written ${fresh.builtHere.server ? "here" : "elsewhere"}, client receipt ${fresh.builtHere.client ? "here" : "elsewhere"})`,
  );
  notes.push(
    `dist: ${tree.files} files, ${(tree.bytes / 1048576).toFixed(1)} MB, ${tree.digest.slice(0, 19)}..., ` +
      `built at ${receipt.sha} by run ${receipt.runId} attempt ${receipt.runAttempt} (${receipt.job}), ${receipt.builtAt}`,
  );
  return { problems, notes };
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const root = process.cwd();
  if (process.argv.includes("--write")) {
    const r = writeReceipt(root);
    console.log(`dist/${RECEIPT}: the build of ${r.sha}, ${r.files} files, ${(r.bytes / 1048576).toFixed(1)} MB, ${r.digest}`);
    return 0;
  }
  const expectSha = arg("--expect-sha");
  if (expectSha === undefined) {
    console.error("usage: node scripts/check-dist-artifact.mjs --write\n       node --import tsx scripts/check-dist-artifact.mjs --expect-sha <sha>");
    return 2;
  }
  let distFreshnessReport;
  try {
    ({ distFreshnessReport } = await import(pathToFileURL(path.join(HERE, "..", "server", "db", "distFreshness.ts")).href));
  } catch (e) {
    console.error(`FAIL  could not load server/db/distFreshness.ts (${e?.code ?? e}). Run this under node --import tsx.`);
    return 1;
  }
  const { problems, notes } = checkReceipt(root, { expectSha, freshness: distFreshnessReport });
  for (const n of notes) console.log(`  ${n}`);
  if (problems.length) {
    console.error(`FAIL  this dist is not the build of ${expectSha || "(no sha given)"}, so nothing here may test it:`);
    for (const p of problems) console.error(`  - ${p}`);
    return 1;
  }
  console.log(`ok    dist is this run's build of ${expectSha}, byte for byte, and matches the sources here`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`FAIL  ${e?.message ?? e}`);
      process.exit(1);
    },
  );
}
