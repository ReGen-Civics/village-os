/**
 * The build-once check's own proof.
 *
 * scripts/check-dist-artifact.mjs is what stands between a test shard and a
 * dist that is not the build of its commit. A check nobody has watched refuse
 * reports green either way, so every refusal it promises is driven here, by
 * running the REAL script as ci.yml does (node --import tsx, with the real
 * server/db/distFreshness.ts) against a tiny git repository with a dist in it.
 *
 * The case that matters most is the stale source with an OLD mtime. On the
 * runner that downloads the build, an mtime proves nothing about the bundle,
 * so a receipt written elsewhere must have every input hashed. Its control
 * runs the same edit with a receipt that says it was written HERE, where the
 * mtime pre-filter is trusted, and shows that one pass: so the refusal is
 * because the receipt came from elsewhere, and for no other reason.
 *
 * The clean case runs first and again last, so a check that refuses
 * everything cannot pass this file either.
 *
 * Run: node scripts/check-dist-artifact.test.mjs
 */
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkoutIdentity } from "./lib/checkoutIdentity.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, "check-dist-artifact.mjs");
// Resolved from this repository, because the fixture has no node_modules.
const TSX = import.meta.resolve("tsx");

let run = 0;
const check = (name, fn) => {
  fn();
  run += 1;
  console.log(`  PASS  ${name}`);
};

function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.strictEqual(r.status, 0, `git ${args.join(" ")} failed in the fixture:\n${r.stdout ?? ""}${r.stderr ?? ""}`);
  return (r.stdout ?? "").trim();
}

const h16 = (buf) => crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);

const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "dist-artifact-test-")));
const at = (rel) => path.join(root, ...rel.split("/"));
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), text);
};

write("server/a.ts", "export const a = 1;\n");
write("client/src/b.ts", "export const b = 2;\n");
write("pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
git(root, ["init", "-q", "-b", "main"]);
git(root, ["config", "user.email", "guard-self-test@example.invalid"]);
git(root, ["config", "user.name", "guard self test"]);
git(root, ["config", "commit.gpgsign", "false"]);
write(".gitignore", "dist/\n");
git(root, ["add", "-A"]);
git(root, ["commit", "-q", "-m", "base"]);
const HEAD = git(root, ["rev-parse", "HEAD"]);

const ELSEWHERE = { host: "the-build-runner", root: "/home/runner/work/village-os/village-os" };
// What the real build scripts stamp, from the same helper distFreshness reads with.
const HERE_NOW = checkoutIdentity(root);
// Run 46202598838: another runner with this runner's hostname and path. Only the directory differs.
const TWIN = { ...HERE_NOW, dir: "1:1" };

/** A dist as `pnpm build` leaves it, with both freshness receipts. */
function makeDist({ builtOn = ELSEWHERE, sha = HEAD.slice(0, 7) } = {}) {
  fs.rmSync(at("dist"), { recursive: true, force: true });
  const builtAt = Date.now();
  write("dist/index.js", "console.log('server');\n");
  write("dist/public/index.html", "<!doctype html><title>x</title>\n");
  write("dist/public/assets/app.js", "export default 1;\n");
  write(
    "dist/.build-inputs.json",
    JSON.stringify({ sha, builtAt, builtOn, server: { "server/a.ts": h16(fs.readFileSync(at("server/a.ts"))) }, lockfile: h16(fs.readFileSync(at("pnpm-lock.yaml"))) }),
  );
  write("dist/.build-inputs.client.json", JSON.stringify({ builtAt, builtOn, client: { "client/src/b.ts": h16(fs.readFileSync(at("client/src/b.ts"))) } }));
}

const BASE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GITHUB_") && k !== "ALLOW_STALE_DIST" && k !== "NODE_OPTIONS"),
);
const CI_ENV = { GITHUB_SHA: HEAD, GITHUB_RUN_ID: "4242", GITHUB_RUN_ATTEMPT: "1", GITHUB_JOB: "build" };

function runIt(args, env = {}) {
  const r = spawnSync(process.execPath, ["--import", TSX, SCRIPT, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...BASE_ENV, ...env },
  });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}
const writeReceipt = (env = CI_ENV) => {
  const r = runIt(["--write"], env);
  assert.strictEqual(r.status, 0, `--write failed:\n${r.out}`);
  return r;
};
const checkIt = (env = {}, sha = HEAD) => runIt(["--expect-sha", sha], { GITHUB_RUN_ID: "4242", ...env });
const refused = (r, pattern, why) => {
  assert.strictEqual(r.status, 1, `${why}: expected a refusal, got exit ${r.status}:\n${r.out}`);
  assert.match(r.out, pattern, `${why}: refused, but not for the reason claimed:\n${r.out}`);
};
const passes = (r, why) => {
  assert.strictEqual(r.status, 0, `${why}: expected a pass, got exit ${r.status}:\n${r.out}`);
  assert.match(r.out, /ok {4}dist is this run's build/, why);
};

try {
  check("the build of this commit, downloaded intact, passes, with every input hashed", () => {
    makeDist();
    const w = writeReceipt();
    assert.match(w.out, new RegExp(`the build of ${HEAD}`));
    const r = checkIt();
    passes(r, "clean");
    assert.match(r.out, /freshness: 2 of 2 inputs hashed \(server receipt written elsewhere, client receipt elsewhere\)/, r.out);
  });

  check("--write refuses a checkout that is not GITHUB_SHA", () => {
    makeDist();
    const r = runIt(["--write"], { ...CI_ENV, GITHUB_SHA: "0".repeat(40) });
    assert.strictEqual(r.status, 1, r.out);
    assert.match(r.out, /not the build of the commit the run is for/);
  });

  check("a dist from another sha is refused", () => {
    makeDist();
    writeReceipt();
    refused(checkIt({}, "f".repeat(40)), new RegExp(`This dist is the build of ${HEAD}, not of f{40}`), "other sha");
  });

  check("a checkout that has moved past the build's commit is refused", () => {
    makeDist();
    writeReceipt();
    write("README.md", "one more commit\n");
    git(root, ["add", "README.md"]);
    git(root, ["commit", "-q", "-m", "moved"]);
    const moved = git(root, ["rev-parse", "HEAD"]);
    refused(checkIt({}, HEAD), new RegExp(`The checkout here is ${moved}, not ${HEAD}`), "moved checkout");
    git(root, ["reset", "-q", "--hard", HEAD]);
  });

  check("a .build-inputs.json stamped by another commit is refused", () => {
    makeDist({ sha: "abcdef0" });
    writeReceipt();
    refused(checkIt(), /stamped by a build of abcdef0/, "inputs sha");
  });

  check("a dist built by another run is refused", () => {
    makeDist();
    writeReceipt();
    refused(checkIt({ GITHUB_RUN_ID: "9999" }), /built by run 4242, not by this run \(9999\)/, "other run");
  });

  check("one changed byte under dist/ is refused", () => {
    makeDist();
    writeReceipt();
    fs.appendFileSync(at("dist/public/assets/app.js"), "//\n");
    refused(checkIt(), /are not the ones the build job recorded/, "changed byte");
  });

  check("a hidden receipt the upload dropped is refused (upload-artifact skips dot files unless told)", () => {
    makeDist();
    writeReceipt();
    fs.rmSync(at("dist/.build-inputs.client.json"));
    const r = checkIt();
    refused(r, /4 file\(s\) here against 5 built/, "dropped receipt");
    assert.match(r.out, /dist\/public exists but carries no receipt/, "freshness names it too");
  });

  check("a file added under dist/ is refused", () => {
    makeDist();
    writeReceipt();
    write("dist/public/extra.js", "1\n");
    refused(checkIt(), /6 file\(s\) here against 5 built/, "added file");
  });

  check("STALE SOURCE, OLD MTIME: a receipt from elsewhere hashes it and refuses it by name", () => {
    makeDist();
    writeReceipt();
    write("server/a.ts", "export const a = 'not what was built';\n");
    // Older than the build, as a checkout on another disk can be.
    fs.utimesSync(at("server/a.ts"), new Date("2001-01-01"), new Date("2001-01-01"));
    const r = checkIt();
    refused(r, /source file\(s\) that went INTO dist\/index\.js have changed since it was built: server\/a\.ts/, "stale, old mtime");
    assert.match(r.out, /compared by hash, never by mtime/, r.out);
    git(root, ["checkout", "-q", "--", "server/a.ts"]);
  });

  check("CONTROL: the same edit passes when the receipt says it was written here, so the refusal above is the hashing", () => {
    makeDist({ builtOn: HERE_NOW });
    writeReceipt();
    write("server/a.ts", "export const a = 'not what was built';\n");
    fs.utimesSync(at("server/a.ts"), new Date("2001-01-01"), new Date("2001-01-01"));
    const r = checkIt();
    passes(r, "the mtime pre-filter is trusted in the checkout that built");
    assert.match(r.out, /freshness: 0 of 2 inputs hashed \(server receipt written here, client receipt here\)/, r.out);
    git(root, ["checkout", "-q", "--", "server/a.ts"]);
  });

  check("a receipt with this host and this path but another checkout directory is elsewhere, so the stale edit is refused", () => {
    makeDist({ builtOn: TWIN });
    writeReceipt();
    write("server/a.ts", "export const a = 'not what was built';\n");
    fs.utimesSync(at("server/a.ts"), new Date("2001-01-01"), new Date("2001-01-01"));
    const r = checkIt();
    refused(r, /have changed since it was built: server\/a\.ts/, "hostname twin");
    assert.match(r.out, /2 of 2 inputs hashed \(server receipt written elsewhere/, r.out);
    git(root, ["checkout", "-q", "--", "server/a.ts"]);
  });

  check("a stale client source from elsewhere is refused too", () => {
    makeDist();
    writeReceipt();
    write("client/src/b.ts", "export const b = 3;\n");
    fs.utimesSync(at("client/src/b.ts"), new Date("2001-01-01"), new Date("2001-01-01"));
    refused(checkIt(), /client source file\(s\) have changed since dist\/public was built: client\/src\/b\.ts/, "stale client");
    git(root, ["checkout", "-q", "--", "client/src/b.ts"]);
  });

  check("a lockfile that changed since the build is refused", () => {
    makeDist();
    writeReceipt();
    write("pnpm-lock.yaml", "lockfileVersion: '9.1'\n");
    refused(checkIt(), /pnpm-lock\.yaml has changed since the build/, "lockfile");
    git(root, ["checkout", "-q", "--", "pnpm-lock.yaml"]);
  });

  check("ALLOW_STALE_DIST in the job is refused", () => {
    makeDist();
    writeReceipt();
    refused(checkIt({ ALLOW_STALE_DIST: "1" }), /ALLOW_STALE_DIST is set in this job/, "allow stale");
  });

  check("no build receipt is refused", () => {
    makeDist();
    refused(checkIt(), /dist\/\.build-artifact\.json is missing or unreadable/, "no receipt");
  });

  check("no dist at all fails: the artifact never arrived, and nothing builds instead", () => {
    fs.rmSync(at("dist"), { recursive: true, force: true });
    refused(checkIt(), /dist\/index\.js is missing\. The build artifact did not arrive/, "no dist");
    assert.ok(!fs.existsSync(at("dist")), "the check must never build a dist of its own");
  });

  check("and the clean case still passes, so nothing above passed by refusing everything", () => {
    makeDist();
    writeReceipt();
    passes(checkIt(), "clean again");
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`ok  check-dist-artifact: ${run} cases`);
