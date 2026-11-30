/**
 * A PUSH THAT ONLY MOVES THE VERSION PASSES AT ONCE (the lead, 28 Nov 2026:
 * a commit which only bumps the version "should pass straight away").
 *
 * ci.yml's build job runs this first. It answers one question, fast or full,
 * and every other job reads the answer from the build job's output: on FAST,
 * verify, the six shards, tests-ran-once and browser-smoke each run one step
 * that prints the proof and succeed under their own names, and nothing is
 * built or tested. On FULL, which is every other case, the run is exactly the
 * run ci.yml always ran.
 *
 * FAST needs ALL of this, and each refusal is printed by name:
 *
 *   1. a pull_request run for a push to the PR (`synchronize`), so the event
 *      names the PR's PREVIOUS head (`before`). A push to main, an opened,
 *      reopened or ready-for-review PR always runs in full.
 *   2. ci's newest run on that previous head is COMPLETED and SUCCESS, and in
 *      its latest attempt each of the nine jobs after `build` (verify,
 *      test (1/6) to test (6/6), tests-ran-once, browser-smoke) succeeded;
 *      each needs `build`, so `build` succeeded too.
 *      No run, a run still going, a red run, or a missing job: full.
 *   3. that run's `tested-tree` receipt (written by this script in every run,
 *      fast or full) names the previous head as the head it tested and the
 *      SAME base as this run's merge commit. A pull_request run tests the PR
 *      merged with its base, so a base that moved since then is a tree nobody
 *      tested: full.
 *   4. the previous head and this head differ ONLY in the version-bump files,
 *      each in its permitted way (VERSION_FILES below):
 *        package.json            the "version" line only
 *        server/lib/identity.ts  the PLATFORM_VERSION line only
 *        docker-compose.yml      the image tag line only
 *        START_HERE.md           version numbers only
 *        CHANGELOG.md            additions only
 *      Any other file, any other line, a file added, deleted, renamed or with
 *      its mode changed: full.
 *
 * Anything this script cannot establish (an API error, a commit it cannot
 * fetch, a receipt it cannot read) is a refusal, never a pass: the cost of a
 * wrong refusal is one ordinary run.
 *
 * WHAT IT TRUSTS. A pull_request run executes the pull request's own copy of
 * ci.yml and of this file, as every check here always has; this guards
 * against a version push carrying anything else, not against a pull request
 * rewriting its own checks, which review sees.
 *
 *   node scripts/version-only-fast-path.mjs --out <dir>
 *     writes <dir>/tested-tree.json, `fast=true|false` to GITHUB_OUTPUT, and
 *     the proof or the refusals to GITHUB_STEP_SUMMARY. Always exits 0 with
 *     an answer; a crash answers full.
 *
 * Self-test: scripts/version-only-fast-path.test.mjs, every refusal driven.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The nine jobs after `build`, by name. A green is ten (CLAUDE.md; REQUIRED_CI_JOBS in
 * scripts/tag-release-check.mjs); `build` is left out here because every one of these needs it,
 * so their green is its green too, and rule 2 also requires the run itself to have succeeded.
 */
export const NINE = [
  "verify",
  "test (1/6)",
  "test (2/6)",
  "test (3/6)",
  "test (4/6)",
  "test (5/6)",
  "test (6/6)",
  "tests-ran-once",
  "browser-smoke",
];

/** The receipt every run uploads, so the NEXT run can prove what this one tested. */
export const RECEIPT_ARTIFACT = "tested-tree-attempt-";
export const RECEIPT_FILE = "tested-tree.json";

const VERSION = /\bv?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/g;
const sameButVersion = (a, b) => a.replace(VERSION, "<version>") === b.replace(VERSION, "<version>");
const lines = (text) => String(text ?? "").replace(/\r\n/g, "\n").split("\n");

/** Every changed line must satisfy `allowed`, and no line may be added or removed. */
function onlyLines(label, allowed) {
  return (before, after) => {
    const a = lines(before);
    const b = lines(after);
    if (a.length !== b.length) return `${label}: lines were added or removed (${a.length} before, ${b.length} after)`;
    const bad = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !allowed(a[i], b[i])) bad.push(i + 1);
    return bad.length ? `${label}: line ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? ", ..." : ""} changed, which is not ${label === "START_HERE.md" ? "a version number" : "the version line"}` : null;
  };
}

/** The old text must survive whole, in order: lines may only be added. */
function additionsOnly(label) {
  return (before, after) => {
    const a = lines(before);
    const b = lines(after);
    let j = 0;
    for (const line of b) if (j < a.length && line === a[j]) j++;
    return j === a.length ? null : `${label}: a line was removed or changed (line ${j + 1} of the previous version is gone), and only additions are allowed`;
  };
}

const PACKAGE_VERSION = /^\s*"version":\s*"[^"]*",?\s*$/;
const PLATFORM_VERSION = /^export const PLATFORM_VERSION = "[^"]*";\s*$/;
const IMAGE_LINE = /^\s*image:\s.*\/village-os:[^\s]+\s*$/;

/** Each version-bump file and the one way it may change. A function returns the refusal, or null. */
export const VERSION_FILES = {
  "package.json": onlyLines("package.json", (a, b) => PACKAGE_VERSION.test(a) && PACKAGE_VERSION.test(b)),
  "server/lib/identity.ts": onlyLines("server/lib/identity.ts", (a, b) => PLATFORM_VERSION.test(a) && PLATFORM_VERSION.test(b)),
  "docker-compose.yml": onlyLines("docker-compose.yml", (a, b) => IMAGE_LINE.test(a) && IMAGE_LINE.test(b) && sameButVersion(a, b)),
  "START_HERE.md": onlyLines("START_HERE.md", sameButVersion),
  "CHANGELOG.md": additionsOnly("CHANGELOG.md"),
};

/**
 * The verdict, from facts already gathered. Pure, so the self-test drives it.
 *
 * facts: {
 *   event, action, before, head, merge: { sha, base, head },
 *   previous: { run, jobs, tested } | null,   // ci's newest run on `before`
 *   changes: [{ status, path, modeChanged }] | null,
 *   contents: { [path]: { before, after } },
 * }
 * Returns { fast, refusals, proof }.
 */
export function decide(facts) {
  const refusals = [];
  const refuse = (why) => {
    refusals.push(why);
    return { fast: false, refusals, proof: null };
  };

  if (facts.event !== "pull_request") return refuse(`this is a ${facts.event || "(unknown)"} run, and only a pull_request run may take the fast path; main always runs in full`);
  if (facts.action !== "synchronize") return refuse(`the pull request was ${facts.action || "(no action)"}, not pushed to, so there is no previous head to compare with`);
  if (!/^[0-9a-f]{40}$/.test(facts.before ?? "") || /^0+$/.test(facts.before)) return refuse("the event names no previous head");
  if (!facts.merge || facts.merge.head !== facts.head) {
    return refuse(`this run's merge commit does not merge the pushed head (${facts.merge?.head ?? "none"} against ${facts.head})`);
  }

  const prev = facts.previous;
  if (!prev || !prev.run) return refuse(`ci has no run on the previous head ${facts.before}`);
  const { run } = prev;
  if (run.status !== "completed") return refuse(`ci's run ${run.id} on the previous head is still ${run.status}, so it has proved nothing yet`);
  if (run.conclusion !== "success") return refuse(`ci's run ${run.id} on the previous head concluded ${run.conclusion}, not success`);
  const jobs = Array.isArray(prev.jobs) ? prev.jobs : [];
  for (const name of NINE) {
    const mine = jobs.filter((j) => j.name === name);
    if (mine.length === 0) return refuse(`run ${run.id} has no job named "${name}", so it is not a whole green`);
    const red = mine.find((j) => j.conclusion !== "success");
    if (red) return refuse(`run ${run.id}'s "${name}" concluded ${red.conclusion ?? red.status}, not success`);
  }

  const tested = prev.tested;
  if (!tested) return refuse(`run ${run.id} carries no ${RECEIPT_FILE}, so nothing says which tree it tested (a run from before the fast path)`);
  if (tested.head !== facts.before) return refuse(`run ${run.id} tested head ${tested.head}, not the previous head ${facts.before}`);
  if (tested.base !== facts.merge.base) {
    return refuse(`the base moved: run ${run.id} tested the previous head merged with ${tested.base}, and this run merges with ${facts.merge.base}, a combination nobody has tested`);
  }

  if (!Array.isArray(facts.changes)) return refuse("the two heads could not be compared");
  for (const c of facts.changes) {
    const rule = VERSION_FILES[c.path];
    if (!rule) return refuse(`${c.path} changed, and it is not a version-bump file`);
    if (c.status !== "M") return refuse(`${c.path} was ${({ A: "added", D: "deleted", R: "renamed", C: "copied", T: "retyped" })[c.status] ?? `changed (${c.status})`}, and a version bump only edits it`);
    if (c.modeChanged) return refuse(`${c.path} changed its file mode`);
    const body = facts.contents?.[c.path];
    if (!body || typeof body.before !== "string" || typeof body.after !== "string") return refuse(`${c.path} could not be read at both heads`);
    const why = rule(body.before, body.after);
    if (why) return refuse(why);
  }

  return {
    fast: true,
    refusals,
    proof: {
      previousHead: facts.before,
      previousRun: run.id,
      previousAttempt: run.run_attempt ?? null,
      previousRunUrl: run.html_url ?? null,
      base: facts.merge.base,
      files: facts.changes.map((c) => c.path),
    },
  };
}

// ---------------------------------------------------------------------------
// Gathering the facts on a runner: the event, git, and the GitHub API.

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, ...opts });
}

const api = (route) => JSON.parse(sh("gh", ["api", route]));

/** ci's newest run on `sha` for pull_request, with its latest attempt's jobs and its tested-tree receipt. */
function previousRun(repo, sha, tmp) {
  const { workflow_runs: runs = [] } = api(`repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&head_sha=${sha}&per_page=20`);
  const run = [...runs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  if (!run) return null;
  const { jobs = [] } = api(`repos/${repo}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
  let tested = null;
  const { artifacts = [] } = api(`repos/${repo}/actions/runs/${run.id}/artifacts?per_page=100`);
  const receipt = artifacts
    .filter((a) => a.name.startsWith(RECEIPT_ARTIFACT) && !a.expired)
    .sort((a, b) => Number(b.name.slice(RECEIPT_ARTIFACT.length)) - Number(a.name.slice(RECEIPT_ARTIFACT.length)))[0];
  if (receipt) {
    const zip = path.join(tmp, `receipt-${receipt.id}.zip`);
    fs.writeFileSync(zip, execFileSync("gh", ["api", `repos/${repo}/actions/artifacts/${receipt.id}/zip`], { maxBuffer: 16 * 1024 * 1024 }));
    tested = JSON.parse(sh("unzip", ["-p", zip, RECEIPT_FILE]));
  }
  return { run, jobs, tested };
}

/** `git diff --raw --no-renames -z` output, as { status, path, modeChanged }. */
export function parseRawDiff(raw) {
  const parts = String(raw).split("\0").filter(Boolean);
  const changes = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [oldMode, newMode, , , status] = parts[i].replace(/^:/, "").split(" ");
    changes.push({
      status: (status ?? "?")[0],
      path: parts[i + 1],
      modeChanged: oldMode !== newMode && oldMode !== "000000" && newMode !== "000000",
    });
  }
  return changes;
}

/** The files that differ between the two heads, and their text at each. */
export function compareHeads(before, head, { cwd = process.cwd(), fetch = true } = {}) {
  if (fetch) sh("git", ["fetch", "--no-tags", "--quiet", "--depth=1", "origin", before, head], { cwd });
  const changes = parseRawDiff(sh("git", ["diff", "--raw", "--no-renames", "-z", before, head], { cwd }));
  const contents = {};
  for (const c of changes) {
    if (!(c.path in VERSION_FILES) || c.status !== "M") continue;
    contents[c.path] = { before: sh("git", ["show", `${before}:${c.path}`], { cwd }), after: sh("git", ["show", `${head}:${c.path}`], { cwd }) };
  }
  return { changes, contents };
}

/**
 * The merge commit this run tests: { sha, base, head }. Read with cat-file,
 * because the checkout is shallow, and git shows a shallow commit as having no
 * parents at all; the object itself still names them.
 */
export function mergeOf(sha, { cwd = process.cwd() } = {}) {
  const parents = sh("git", ["cat-file", "-p", sha], { cwd })
    .split("\n")
    .filter((l) => l.startsWith("parent "))
    .map((l) => l.slice(7).trim());
  return { sha, base: parents[0] ?? null, head: parents[1] ?? null };
}

export function summary(verdict, facts) {
  if (verdict.fast) {
    const p = verdict.proof;
    return [
      "## Version-only fast path: every job passes at once",
      "",
      `This head differs from the previous head \`${p.previousHead}\` only in version-bump files (${p.files.length ? p.files.map((f) => `\`${f}\``).join(", ") : "none"}).`,
      `ci's run [${p.previousRun}](${p.previousRunUrl ?? "#"}) (attempt ${p.previousAttempt}) on that head completed green on all nine jobs, testing it merged with \`${p.base}\`, the base this run merges with too.`,
      "Nothing was built or tested here. scripts/version-only-fast-path.mjs has the rule.",
      "",
    ].join("\n");
  }
  return [
    "## Full run (the version-only fast path does not apply)",
    "",
    ...verdict.refusals.map((r) => `- ${r}`),
    "",
  ].join("\n");
}

async function main() {
  const outDir = process.argv[process.argv.indexOf("--out") + 1];
  if (!process.argv.includes("--out") || !outDir) {
    console.error("usage: node scripts/version-only-fast-path.mjs --out <dir>");
    return 2;
  }
  fs.mkdirSync(outDir, { recursive: true });
  const env = process.env;
  let event = {};
  try {
    event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  } catch {
    /* no event payload: the facts below refuse */
  }
  const merge = (() => {
    try {
      return mergeOf(env.GITHUB_SHA);
    } catch {
      return null;
    }
  })();

  let verdict;
  const facts = { event: env.GITHUB_EVENT_NAME, action: event.action, before: event.before, head: event.pull_request?.head?.sha, merge };
  try {
    if (facts.event === "pull_request" && facts.action === "synchronize") {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "version-only-"));
      facts.previous = previousRun(env.GITHUB_REPOSITORY, facts.before, tmp);
      Object.assign(facts, compareHeads(facts.before, facts.head));
    }
    verdict = decide(facts);
  } catch (e) {
    verdict = { fast: false, refusals: [`the proof could not be gathered, so this runs in full: ${String(e?.message ?? e).split("\n")[0]}`], proof: null };
  }

  // What THIS run tests, for the next run to read. Written either way.
  const receipt = {
    sha: env.GITHUB_SHA ?? null,
    base: merge?.base ?? null,
    head: merge?.head ?? null,
    event: env.GITHUB_EVENT_NAME ?? null,
    run: env.GITHUB_RUN_ID ?? null,
    attempt: env.GITHUB_RUN_ATTEMPT ?? null,
    mode: verdict.fast ? "version-only" : "full",
    provenBy: verdict.fast ? { run: verdict.proof.previousRun, head: verdict.proof.previousHead } : null,
  };
  fs.writeFileSync(path.join(outDir, RECEIPT_FILE), `${JSON.stringify(receipt, null, 2)}\n`);

  const text = summary(verdict, facts);
  console.log(text);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${text}\n`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `fast=${verdict.fast ? "true" : "false"}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`version-only fast path: ${e?.stack ?? e}`);
      // Never fail the build job over the shortcut; no output means full.
      process.exit(0);
    },
  );
}
