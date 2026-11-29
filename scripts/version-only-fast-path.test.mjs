/**
 * The version-only fast path's own proof.
 *
 * scripts/version-only-fast-path.mjs lets a pull_request run report all nine
 * jobs green without building or testing. A shortcut like that is only as good
 * as its refusals, so every one is driven here: another file, another line in
 * package.json (and in each other version file), a red previous run, no
 * previous run, a previous run still in progress, a previous run missing a
 * job, a base that moved, a push to main, a PR that was opened rather than
 * pushed to. The accepted bump is the REAL release train's
 * (bumpVersionFiles in scripts/release-train.mjs) applied to the REAL files,
 * so a change in either side's format fails here first.
 *
 * Then git itself, in a scratch repository: the raw diff parser on a bump, a
 * mode change and an added file, and the merge commit's parents read from a
 * SHALLOW clone, which shows them as absent to `git show` and is what ci.yml
 * checks out.
 *
 * Last, ci.yml: every step of the four jobs that may be skipped carries the
 * fast-path condition, so a step added later cannot run (and fail) in a fast
 * run, or worse be left out of a full one.
 *
 * Run: node scripts/version-only-fast-path.test.mjs
 */
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bumpVersionFiles } from "./release-train.mjs";
import { NINE, compareHeads, decide, mergeOf, parseRawDiff, summary } from "./version-only-fast-path.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
let run = 0;
const check = (name, fn) => {
  fn();
  run += 1;
  console.log(`  PASS  ${name}`);
};

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const SITES = ["package.json", "server/lib/identity.ts", "docker-compose.yml", "START_HERE.md"];
const OLD = Object.fromEntries([...SITES, "CHANGELOG.md"].map((f) => [f, read(f)]));
const current = JSON.parse(OLD["package.json"]).version;
const next = current.replace(/\d+$/, (n) => String(Number(n) + 1));
const BUMPED = bumpVersionFiles(Object.fromEntries(SITES.map((f) => [f, OLD[f]])), next);
BUMPED["CHANGELOG.md"] = OLD["CHANGELOG.md"].replace(
  /^(## Unreleased[^\n]*\n)/m,
  `$1\n## ${next} (2026-11-29)\n\n### What changed for your village\n\n- A line added by the self-test.\n\n`,
);
assert.notStrictEqual(BUMPED["CHANGELOG.md"], OLD["CHANGELOG.md"], "the fixture changelog gained its section");

const sha = (c) => c.repeat(40);
const BEFORE = sha("a");
const HEAD = sha("b");
const BASE = sha("c");
const MERGE = { sha: sha("d"), base: BASE, head: HEAD };
const greenRun = (over = {}) => ({ id: 101, run_attempt: 1, status: "completed", conclusion: "success", html_url: "https://example.invalid/run/101", ...over });
const greenJobs = () => [{ name: "build", conclusion: "success" }, ...NINE.map((name) => ({ name, conclusion: "success" }))];
const tested = (over = {}) => ({ sha: sha("e"), base: BASE, head: BEFORE, mode: "full", ...over });

/** A bump of every version file, proven by a whole green run on the previous head. */
function facts(over = {}) {
  const files = Object.keys(BUMPED);
  return {
    event: "pull_request",
    action: "synchronize",
    before: BEFORE,
    head: HEAD,
    merge: MERGE,
    previous: { run: greenRun(), jobs: greenJobs(), tested: tested() },
    changes: files.map((p) => ({ status: "M", path: p, modeChanged: false })),
    contents: Object.fromEntries(files.map((p) => [p, { before: OLD[p], after: BUMPED[p] }])),
    ...over,
  };
}
const withFile = (p, after, before = OLD[p]) => {
  const f = facts();
  f.contents[p] = { before, after };
  return f;
};
const refused = (f, pattern, why) => {
  const v = decide(f);
  assert.strictEqual(v.fast, false, `${why}: took the fast path`);
  assert.match(v.refusals.join("\n"), pattern, `${why}: refused, but not for the reason claimed: ${v.refusals.join(" | ")}`);
};

check("the release train's own bump of every version file, on a whole green previous run, is fast", () => {
  const v = decide(facts());
  assert.strictEqual(v.fast, true, v.refusals.join(" | "));
  assert.deepStrictEqual(v.proof.files.sort(), Object.keys(BUMPED).sort());
  assert.strictEqual(v.proof.previousRun, 101);
  const text = summary(v);
  assert.match(text, new RegExp(`previous head \`${BEFORE}\``), "the summary names the previous head");
  assert.match(text, /run \[101\]/, "the summary names the run that proves it");
});

check("REFUSED: another file changed", () => {
  const f = facts();
  f.changes.push({ status: "M", path: "server/lib/ledger.ts", modeChanged: false });
  refused(f, /server\/lib\/ledger\.ts changed, and it is not a version-bump file/, "another file");
});

check("REFUSED: another line of package.json changed", () => {
  const after = BUMPED["package.json"].replace(/"private": (true|false)/, '"private": false').replace(/("name":\s*")[^"]+/, "$1not-village-os");
  assert.notStrictEqual(after, BUMPED["package.json"]);
  refused(withFile("package.json", after), /package\.json: line \d+ changed, which is not the version line/, "package.json other line");
});

check("REFUSED: a dependency's version moved in package.json (a version number, but not THE version line)", () => {
  const after = BUMPED["package.json"].replace(/("tsx":\s*"\^)\d+\.\d+\.\d+/, "$19.9.9");
  assert.notStrictEqual(after, BUMPED["package.json"], "the fixture has a tsx dependency to move");
  refused(withFile("package.json", after), /package\.json: line \d+ changed/, "dependency bump");
});

check("REFUSED: a line added to package.json", () => {
  refused(withFile("package.json", BUMPED["package.json"].replace("{\n", '{\n  "x": 1,\n')), /package\.json: lines were added or removed/, "added line");
});

check("REFUSED: identity.ts changed beyond PLATFORM_VERSION", () => {
  refused(withFile("server/lib/identity.ts", `${BUMPED["server/lib/identity.ts"]}`.replace("PLATFORM_VERSION", "PLATFORM_VERSION_RENAMED")), /server\/lib\/identity\.ts: line \d+ changed/, "identity other");
});

check("REFUSED: docker-compose.yml changed beyond the image tag", () => {
  refused(withFile("docker-compose.yml", BUMPED["docker-compose.yml"].replace(/restart: \S+/, "restart: never")), /docker-compose\.yml: line \d+ changed/, "compose other");
});

check("REFUSED: START_HERE.md changed in words, not only in a version number", () => {
  const after = BUMPED["START_HERE.md"].replace(/^# .*$/m, "# A different title");
  assert.notStrictEqual(after, BUMPED["START_HERE.md"]);
  refused(withFile("START_HERE.md", after), /START_HERE\.md: line \d+ changed, which is not a version number/, "start here words");
});

check("REFUSED: a line removed from CHANGELOG.md (only additions are allowed)", () => {
  const after = BUMPED["CHANGELOG.md"].replace(/^# Changelog\n/m, "");
  refused(withFile("CHANGELOG.md", after), /CHANGELOG\.md: a line was removed or changed/, "changelog deletion");
});

check("REFUSED: a version file deleted, added, or with its mode changed", () => {
  for (const [status, word] of [["D", "deleted"], ["A", "added"]]) {
    const f = facts();
    f.changes[0] = { ...f.changes[0], status };
    refused(f, new RegExp(`was ${word}`), word);
  }
  const f = facts();
  f.changes[0] = { ...f.changes[0], modeChanged: true };
  refused(f, /changed its file mode/, "mode");
});

check("REFUSED: the previous head's run is red", () => {
  refused(facts({ previous: { run: greenRun({ conclusion: "failure" }), jobs: greenJobs(), tested: tested() } }), /concluded failure, not success/, "red run");
});

check("REFUSED: no run on the previous head", () => {
  refused(facts({ previous: null }), /ci has no run on the previous head/, "no run");
  refused(facts({ previous: { run: null, jobs: [], tested: null } }), /ci has no run on the previous head/, "no run object");
});

check("REFUSED: the previous head's run is still in progress", () => {
  refused(facts({ previous: { run: greenRun({ status: "in_progress", conclusion: null }), jobs: greenJobs(), tested: tested() } }), /is still in_progress/, "in progress");
});

check("REFUSED: the previous run lacks one of the nine jobs, or one of them did not succeed", () => {
  for (const name of NINE) {
    refused(facts({ previous: { run: greenRun(), jobs: greenJobs().filter((j) => j.name !== name), tested: tested() } }), new RegExp(`no job named "${name.replace(/[()/]/g, "\\$&")}"`), `missing ${name}`);
  }
  const jobs = greenJobs().map((j) => (j.name === "browser-smoke" ? { ...j, conclusion: "skipped" } : j));
  refused(facts({ previous: { run: greenRun(), jobs, tested: tested() } }), /"browser-smoke" concluded skipped/, "skipped job");
});

check("REFUSED: the previous run carries no tested-tree receipt, or one for another head", () => {
  refused(facts({ previous: { run: greenRun(), jobs: greenJobs(), tested: null } }), /carries no tested-tree\.json/, "no receipt");
  refused(facts({ previous: { run: greenRun(), jobs: greenJobs(), tested: tested({ head: sha("f") }) } }), /tested head f{40}, not the previous head/, "receipt head");
});

check("REFUSED: the base moved since the previous run, so this merge was never tested", () => {
  refused(facts({ previous: { run: greenRun(), jobs: greenJobs(), tested: tested({ base: sha("9") }) } }), /the base moved/, "base moved");
});

check("REFUSED: a push run (main always runs in full), and a PR opened, reopened or marked ready", () => {
  refused(facts({ event: "push" }), /this is a push run/, "push");
  for (const action of ["opened", "reopened", "ready_for_review"]) refused(facts({ action }), new RegExp(`was ${action}`), action);
  refused(facts({ before: "0".repeat(40) }), /names no previous head/, "zero before");
});

check("REFUSED: a merge commit that does not merge the pushed head", () => {
  refused(facts({ merge: { ...MERGE, head: sha("7") } }), /does not merge the pushed head/, "merge head");
});

check("a previous run that was itself a fast run still proves the next bump (the receipt chains)", () => {
  assert.strictEqual(decide(facts({ previous: { run: greenRun(), jobs: greenJobs(), tested: tested({ mode: "version-only" }) } })).fast, true);
});

check("a push that changes nothing at all (an amended message) is fast", () => {
  assert.strictEqual(decide(facts({ changes: [], contents: {} })).fast, true);
});

// ── git itself, in a scratch repository ────────────────────────────────────

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "version-only-test-")));
const git = (cwd, args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.strictEqual(r.status, 0, `git ${args.join(" ")}:\n${r.stdout}${r.stderr}`);
  return r.stdout.trim();
};
try {
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(repo);
  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.email", "guard-self-test@example.invalid"]);
  git(repo, ["config", "user.name", "guard self test"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  git(repo, ["config", "core.autocrlf", "false"]);
  // The mode change below is made in the index alone. Without this, Linux sees
  // the working file's mode differ from the commit and refuses the checkout
  // that follows (run 46207631448); Windows never looks at the bit at all.
  git(repo, ["config", "core.fileMode", "false"]);
  const put = (files) => {
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
      fs.writeFileSync(path.join(repo, rel), text);
    }
  };
  put({ ...OLD, "server/x.ts": "export const x = 1;\n" });
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-q", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]);
  git(repo, ["checkout", "-q", "-b", "pr"]);
  git(repo, ["commit", "-q", "--allow-empty", "-m", "the previous head"]);
  const before = git(repo, ["rev-parse", "HEAD"]);
  put(BUMPED);
  git(repo, ["commit", "-q", "-am", "bump"]);
  const head = git(repo, ["rev-parse", "HEAD"]);

  check("git: the real bump, read from a real diff, is fast", () => {
    const cmp = compareHeads(before, head, { cwd: repo, fetch: false });
    assert.deepStrictEqual(cmp.changes.map((c) => `${c.status} ${c.path}`).sort(), Object.keys(BUMPED).map((p) => `M ${p}`).sort());
    assert.strictEqual(decide(facts(cmp)).fast, true);
  });

  check("git: an added file and a mode change are read as such, and refused", () => {
    put({ "server/y.ts": "export const y = 2;\n" });
    git(repo, ["add", "server/y.ts"]);
    git(repo, ["update-index", "--chmod=+x", "package.json"]);
    git(repo, ["commit", "-q", "-m", "more"]);
    const more = git(repo, ["rev-parse", "HEAD"]);
    const cmp = compareHeads(head, more, { cwd: repo, fetch: false });
    assert.deepStrictEqual(cmp.changes, [
      { status: "M", path: "package.json", modeChanged: true },
      { status: "A", path: "server/y.ts", modeChanged: false },
    ]);
    refused(facts(cmp), /package\.json changed its file mode|server\/y\.ts/, "real added and chmod");
    assert.deepStrictEqual(parseRawDiff(""), []);
  });

  check("git: the merge commit's parents are read from a SHALLOW clone, where git show reports none", () => {
    git(repo, ["checkout", "-q", "main"]);
    git(repo, ["merge", "-q", "--no-ff", "-m", `Merge ${head} into ${base}`, head]);
    const merge = git(repo, ["rev-parse", "HEAD"]);
    const shallow = path.join(tmp, "shallow");
    git(tmp, ["clone", "-q", "--depth", "1", `file://${repo.split(path.sep).join("/")}`, shallow]);
    assert.strictEqual(git(shallow, ["show", "-s", "--format=%P", merge]), "", "CONTROL: in a shallow clone git show names no parents");
    assert.deepStrictEqual(mergeOf(merge, { cwd: shallow }), { sha: merge, base, head });
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ── ci.yml: every skippable step carries the condition ─────────────────────

check("ci.yml: every step of verify, test, tests-ran-once and browser-smoke runs only on a full run, but one", () => {
  const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8").replace(/\r\n/g, "\n").split("\n");
  const FULL = "env.VERSION_ONLY != 'true'";
  const FAST = "env.VERSION_ONLY == 'true'";
  for (const job of ["verify", "test", "tests-ran-once", "browser-smoke"]) {
    const start = ci.indexOf(`  ${job}:`);
    assert.ok(start > 0, `ci.yml has a job ${job}`);
    let end = ci.findIndex((l, i) => i > start && /^ {2}[a-z][\w-]*:\s*$/.test(l));
    if (end < 0) end = ci.length;
    const block = ci.slice(start, end);
    assert.ok(block.some((l) => /^ {6}VERSION_ONLY: \$\{\{ needs\.build\.outputs\.fast \}\}\s*$/.test(l)), `${job} sets VERSION_ONLY from the build job's answer`);
    const stepStarts = block.map((l, i) => (/^ {6}- /.test(l) ? i : -1)).filter((i) => i >= 0);
    assert.ok(stepStarts.length >= 3, `${job}: found its steps`);
    let fast = 0;
    for (let k = 0; k < stepStarts.length; k++) {
      const step = block.slice(stepStarts[k], stepStarts[k + 1] ?? block.length);
      const label = step[0].trim();
      const ifLine = step.find((l) => /^ {8}if: /.test(l)) ?? "";
      if (ifLine.includes(FAST)) {
        fast++;
        continue;
      }
      assert.ok(ifLine.includes(FULL), `${job}: the step "${label}" has no \`${FULL}\` in its if:, so a version-only run would run it. Add it, joined to any condition it has.`);
    }
    assert.strictEqual(fast, 1, `${job}: exactly one step runs on the fast path, the one that prints the proof`);
  }
});

console.log(`ok  version-only fast path: ${run} cases`);
