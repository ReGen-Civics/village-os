#!/usr/bin/env node
// May this commit be tagged as this release? The guards behind
// .github/workflows/tag-release.yml, which lets a release be tagged by
// dispatching a workflow instead of a person running `git push origin vX.Y.Z`.
//
// The workflow decides nothing itself. It checks out the repository with full
// history, asks the API for ci's push runs on the commit, has this file's
// --gather-pr-proof mode read the second proof's facts with `gh api` (below),
// and hands all of it to this file, which answers. The decisions live here so
// a wrong one fails in server/tagRelease.test.ts, in a pull request, and not
// on the day somebody needs a release out. The second proof is gathered here
// rather than in the workflow's shell because each read needs the one before
// it (the merge's second parent, then its pull request, then that pull
// request's latest run, then that run's jobs, then each job's log, then the
// commit the logs name), and a chain like that in shell is untested.
//
// THE GUARDS, every one checked and every failure reported together:
//
//   1. the version is a plain release number, X.Y.Z. A prerelease is still
//      tagged by hand (docs/RELEASING.md, step 5).
//   2. the commit is on main: an ancestor of main's tip, or the tip itself.
//   3. at that commit, package.json's version, PLATFORM_VERSION in
//      server/lib/identity.ts, a `## X.Y.Z` section in CHANGELOG.md and the
//      default image in docker-compose.yml all name the version. release.yml
//      refuses a tag the first two or the compose file disagree with, and the
//      release notes come from the changelog section, so a tag without them is
//      a tag release.yml would turn away after it already exists.
//   4. no tag vX.Y.Z exists yet on the remote. A published version is final.
//   5. ci passed on the tree at that commit, by ONE of two proofs:
//
//      THE PUSH RUN: ci concluded success on a PUSH run at exactly that
//      commit, which is the question release.yml asks again before it builds
//      anything. A merge commit's own run on main is never cancelled (25 Nov
//      2026).
//
//      THE TRAIN'S OWN RUN (28 Nov 2026): the commit is a two-parent merge of
//      a pull request, and that pull request's own green run tested exactly
//      the tree the merge commit carries. THE SECOND PROOF, below, says what is
//      checked and why it is sound.
//
//      A push run on the commit that FINISHED without success (red, cancelled,
//      timed out) refuses the tag whatever the pull request's run says. A push
//      run still going, or none at all, leaves the second proof to decide.
//
//      RETIRED on 26 Nov 2026 (the lead, item 1b): the TESTED TWIN, which also
//      passed a merge commit whose tree equalled its second parent's when that
//      parent (an integration branch) had a whole green push run. It rescued a
//      merge commit whose own run was cancelled (712becf, 1.3.66); that
//      cannot happen since 25 Nov, and integration branches get no push run
//      since 26 Nov, so the twin had no way through left.
//
//      NOT accepted: a docs-bot commit on top of a tested one. Its files look
//      like documentation, but client/src/locales/en.po is compiled into
//      dist/public (lingui.config.ts), so the image built from it is not the
//      image that was tested. Since 26 Nov it has no ci run at all (ci.yml's
//      paths-ignore; isBotCommit in scripts/lib/generatedDocs.mjs), so:
//        - with no --sha, the commit is main's newest commit that is NOT the
//          bot's: the merge commit whose own push run judged the landing;
//        - a --sha naming the bot's commit is refused, and the refusal names
//          the commit to tag instead. Neither proof is read for it.
//
// THE SECOND PROOF: THE TRAIN'S OWN RUN. The lead, 28 Nov 2026: skip the
// second full ci wait on main "IF we look back at the last few rounds of this
// and it had found nothing (proving it's safe to skip)". Measured that day:
// since 24 Nov every ci push run on main for a "Merge pull request" commit had
// concluded success, 33 of 33, none red (10 more were cancelled under the old
// cancel rule). That run took 40 to 120 minutes, on a tree the release train's
// pull_request run had already tested.
//
//   WHAT IS CHECKED (checkPrProof). The commit M has exactly two parents, P1
//   (main before the merge) and P2. Every one of these holds, or the proof is
//   refused with every reason named:
//     a. M is the merge commit of a pull request merged into main whose head
//        is P2 (GET commits/M/pulls: merge_commit_sha, merged_at, base.ref,
//        head.sha);
//     b. that pull request's LATEST ci pull_request run at head P2 is
//        completed and concluded success. A newer run still going refuses,
//        even beside an older green one;
//     c. every one of ci's jobs (REQUIRED_CI_JOBS, ten since build-once; the
//        floor CLAUDE.md sets) is in that run and concluded success, and no other job in it
//        concluded anything else. A count of "success" alone is not enough: a
//        draft's run creates the jobs and skips every one, and jobs appear as
//        a run goes;
//     d. each of those jobs' own log shows actions/checkout fetching
//        `+X:refs/remotes/pull/N/merge`, one commit X in every line of every
//        job, and N this pull request;
//     e. X, read from the API (GET git/commits/X), has parents exactly
//        [P1, P2], and its tree is M's tree.
//
//   WHY IT IS SOUND. A pull_request run never tests the branch alone. It tests
//   GitHub's test merge of the branch into main: the commit X (GITHUB_SHA)
//   that actions/checkout fetches, the first step of every ci.yml job. (e)
//   says X merged the same two commits M merges, in the same order, so the run
//   merged against P1; and it compares the trees directly instead of inferring
//   one from the other. A tree id is a hash of every file in the tree, so
//   every file each job read (ci.yml among them, which decided what ran) is
//   the file M carries. (d) ties X to what each of those jobs checked out,
//   not to the run in general. So the run's green is a green on the tree being
//   tagged, and M's own push run would test that same tree a second time.
//
//   WHAT THE API EXPOSES (measured on 5b9e670c, the merge of #1918, whose
//   pull_request run was 46170902557), and so why the base is read this way:
//     - the run's `pull_requests` is [] once its pull request has merged, and
//       so are the check suite's and each check run's. There is no base sha to
//       read when a tag is wanted. (While the pull request is open, that
//       field's base is the pull request's, which need not be the base the run
//       merged against.)
//     - the run's `head_sha` and `head_commit` are P2, and the check suite's
//       `before` is the branch's previous head. No structured field names X.
//     - refs/pull/N/merge is deleted at the merge (404), and while it exists it
//       moves with main, so it never says what an earlier run tested.
//     - each job's log names X, in checkout's fetch line, and GET
//       git/commits/X still serves X after the merge, with its parents and
//       tree. On #1918: X = 399fca02, parents [291a08e0, 7728eebf], exactly
//       5b9e670c's, and tree 9acef688, exactly 5b9e670c's.
//   So X comes from the logs, and its parents and tree from the API. A log
//   line is text, and a step could echo one, so: every checkout line in a
//   job's log must name the same X, and a job whose log cannot be read
//   (expired, deleted), names no checkout or names two is a refusal. Only a
//   deliberate forgery naming a commit with M's exact tree could pass (e),
//   and whoever can add that step to ci.yml can gut ci.yml for the push run
//   just as well.
//
//   THE PUSH RUN STILL RUNS, exactly as before (nothing in ci.yml changed), and
//   still judges the landing for main-red.yml and release.yml's :edge build.
//   It only stops gating the tag. A red one refuses a tag not yet made.
//
// THIS FILE NEVER TAGS. It prints its verdict and exits 1 on any refusal.
//
// Usage (from the repository root, in a clone with full history):
//   node scripts/tag-release-check.mjs --version 1.3.21 [--sha <commit>]
//        [--main-ref origin/main] --ci-runs runs.json --remote-tags tags.txt
//        [--pr-proof pr-proof.json]
//
//   --ci-runs      the JSON body of GET .../actions/workflows/ci.yml/runs?head_sha=<sha>
//   --remote-tags  the output of `git ls-remote --tags origin`
//   --pr-proof     the second proof's facts, as --gather-pr-proof printed them.
//                  Without it only the push run can pass guard 5.
//   --sha          defaults to main's tip, or below it past the docs bot's commits
//   --untold-target <ref>  print the commit to tag when no sha was given:
//                  <ref>, or below it past the docs bot's commits, and exit
//   --gather-pr-proof <sha> [--repo owner/name]  print the second proof's facts
//                  for <sha> as JSON, read with `gh api` (GH_TOKEN; the
//                  repository defaults to GITHUB_REPOSITORY). Always exits 0:
//                  what it could not read is written down, and guard 5 refuses
//                  on it.
//   --ci-proof-only --sha <sha> --ci-runs runs.json [--pr-proof pr-proof.json]
//                  guard 5 alone, for release.yml's "Require a green ci run".
//
// When GITHUB_OUTPUT is set, a passing run writes sha=, tag=, version=, proof=
// (push or pull_request) and proof_note= (one line, for the tag message) to it.
// When GITHUB_STEP_SUMMARY is set, it also says there which proof passed.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { BOT_COMMIT_SUBJECT, isBotCommit } from "./lib/generatedDocs.mjs";

/** A plain release number. The tag is `v` followed by this. */
export const RELEASE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Guard 1. */
export function checkVersionInput(version) {
  if (typeof version !== "string" || version.trim() === "") {
    return ["No version was given. Dispatch with the version to tag, for example 1.3.21."];
  }
  if (version.startsWith("v")) {
    return [`The version is "${version}". Give the number without the v, for example ${version.slice(1)}; the tag adds it.`];
  }
  if (!RELEASE_VERSION.test(version)) {
    return [`"${version}" is not a release number of the form X.Y.Z. A prerelease is tagged by hand (docs/RELEASING.md, step 5).`];
  }
  return [];
}

/** What package.json says. Null when it cannot be read. */
export function packageVersion(packageJson) {
  try {
    const v = JSON.parse(packageJson).version;
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

/** PLATFORM_VERSION, read the way release.yml reads it. */
export function platformVersion(identityTs) {
  const m = /PLATFORM_VERSION = "([^"]+)"/.exec(identityTs ?? "");
  return m ? m[1] : null;
}

/** The default image tag docker-compose.yml starts. Owner-agnostic, like
 *  scripts/release-train.mjs, so a fork publishing under its own owner reads the same. */
export function composeVersion(compose) {
  const m = /ghcr\.io\/[a-z0-9_.-]+\/village-os:([0-9A-Za-z.+-]+)/.exec(compose ?? "");
  return m ? m[1] : null;
}

/** A `## X.Y.Z` heading, alone or followed by a space (the date). The same
 *  test release-train-land.yml and release.yml's notes step apply. */
export function hasChangelogSection(changelog, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^## ${escaped}( |$)`, "m").test((changelog ?? "").replace(/\r/g, ""));
}

/** Guard 3. `files` holds the four files' text at the commit, or null for a missing one. */
export function checkVersionSites(version, files) {
  const problems = [];
  const pkg = packageVersion(files.packageJson);
  if (pkg !== version) {
    problems.push(`package.json says ${pkg ?? "nothing readable"}, not ${version}.`);
  }
  const plat = platformVersion(files.identityTs);
  if (plat !== version) {
    problems.push(`PLATFORM_VERSION in server/lib/identity.ts says ${plat ?? "nothing readable"}, not ${version}.`);
  }
  if (!hasChangelogSection(files.changelog, version)) {
    problems.push(`CHANGELOG.md has no section headed "## ${version}". release.yml writes the release notes from it.`);
  }
  const compose = composeVersion(files.compose);
  if (compose !== version) {
    problems.push(`docker-compose.yml starts the village-os image at ${compose ?? "(no image found)"}, not ${version}. release.yml refuses that tag.`);
  }
  return problems;
}

/** Guard 4. `remoteTags` is `git ls-remote --tags origin` output. */
export function tagExists(remoteTags, tag) {
  return (remoteTags ?? "")
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[1])
    .some((ref) => ref === `refs/tags/${tag}` || ref === `refs/tags/${tag}^{}`);
}

export function checkTagFree(remoteTags, tag) {
  return tagExists(remoteTags, tag)
    ? [`The tag ${tag} already exists. A published version is final; release the next number instead.`]
    : [];
}

/** Guard 5. `runs` is the API's `workflow_runs` array for ci on this commit. */
export function greenPushRuns(runs, sha) {
  return (Array.isArray(runs) ? runs : []).filter(
    (r) => r && r.head_sha === sha && r.event === "push" && r.status === "completed" && r.conclusion === "success",
  );
}

export function checkCiGreen(runs, sha) {
  if (greenPushRuns(runs, sha).length > 0) return [];
  const all = (Array.isArray(runs) ? runs : []).filter((r) => r && r.head_sha === sha);
  const seen = all.length
    ? all.map((r) => `${r.event}/${r.status}/${r.conclusion ?? "none"}`).join(", ")
    : "no ci runs at all";
  return [`ci has not concluded success on a push run at ${sha} (found: ${seen}). Wait for ci on main to pass on this commit, then dispatch again.`];
}

/** Push runs on this commit that finished without success. Any one refuses both proofs. */
export function redPushRuns(runs, sha) {
  return (Array.isArray(runs) ? runs : []).filter(
    (r) => r && r.head_sha === sha && r.event === "push" && r.status === "completed" && r.conclusion !== "success",
  );
}

// ---------------------------------------------------------------------------
// THE SECOND PROOF: the train's own run (the header says what and why).
// ---------------------------------------------------------------------------

/**
 * ci's jobs: ten since build-once (#1944) put `build` in front of the nine. A
 * green is all of them (CLAUDE.md: "The FLOOR when you assert ci.yml's job count
 * is 10"), and the messages below count this list rather than naming a number,
 * so they cannot go stale. server/tagRelease.test.ts holds this list equal to the job
 * names ci.yml defines, shards included, so a job added there fails the test
 * until it is added here.
 */
export const REQUIRED_CI_JOBS = Object.freeze([
  // `build` builds once per run and every other job tests that build (#1944).
  "build",
  "verify",
  "test (1/6)",
  "test (2/6)",
  "test (3/6)",
  "test (4/6)",
  "test (5/6)",
  "test (6/6)",
  "tests-ran-once",
  "browser-smoke",
]);

/** actions/checkout's fetch of a pull request's test merge, as its log prints it:
 *  `git ... fetch ... +<sha>:refs/remotes/pull/<N>/merge`. */
const CHECKOUT_FETCH = /\+([0-9a-f]{40}):refs\/remotes\/pull\/(\d+)\/merge(?![\w/-])/g;

/** Every fetch of a test merge named in a log's lines: [{ sha, pr }]. */
export function checkoutsInLog(lines) {
  const found = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    for (const m of String(line).matchAll(CHECKOUT_FETCH)) found.push({ sha: m[1], pr: Number(m[2]) });
  }
  return found;
}

/** The pull request whose merge into main made `sha`, from GET commits/<sha>/pulls. */
export function mergedPullRequest(pulls, sha) {
  return (
    (Array.isArray(pulls) ? pulls : []).find(
      (p) => p && p.merge_commit_sha === sha && p.merged_at && p.base?.ref === "main",
    ) ?? null
  );
}

/** That pull request's ci runs at its head, from GET .../ci.yml/runs?head_sha=<P2>&event=pull_request. */
export function prRunsFor(runs, headSha, headRef) {
  return (Array.isArray(runs) ? runs : []).filter(
    (r) => r && r.event === "pull_request" && r.head_sha === headSha && r.head_branch === headRef,
  );
}

/** The newest run: created last, and the higher id when two share a second. */
export function latestRun(runs) {
  const time = (r) => Date.parse(r.created_at ?? "") || 0;
  return [...(Array.isArray(runs) ? runs : [])].sort((a, b) => time(b) - time(a) || (b.id ?? 0) - (a.id ?? 0))[0] ?? null;
}

/**
 * Is `sha` a merge whose pull request's own green run tested exactly its tree?
 * `commit` is { parents, tree } for `sha`, read from git by the caller, never
 * from the gathered facts. `proof` is what --gather-pr-proof printed.
 * Returns { ok, problems, note }. Every check is the header's a to e.
 */
export function checkPrProof(sha, commit, proof) {
  const fail = (problems) => ({
    ok: false,
    problems: [...problems, ...(proof?.errors ?? []).map((e) => `while gathering: ${e}`)],
    note: null,
  });
  const parents = commit?.parents;
  if (!Array.isArray(parents)) return fail([`the parents of ${sha} were not read, so it cannot be shown to be a merge.`]);
  if (parents.length !== 2) {
    return fail([
      `${sha} is not a merge commit (it has ${parents.length} parent${parents.length === 1 ? "" : "s"}). Only a two-parent merge of a pull request can be shown to carry the tree its run tested.`,
    ]);
  }
  const [p1, p2] = parents;
  if (!proof || proof.sha !== sha) {
    return fail([`no facts were gathered for ${sha} (--gather-pr-proof${proof?.sha ? ` was run on ${proof.sha}` : ""}).`]);
  }

  // a. the pull request this commit merged.
  const pr = mergedPullRequest(proof.pulls, sha);
  if (!pr) return fail([`${sha} is not the merge commit of a pull request merged into main (GET commits/${sha}/pulls names none).`]);
  if (pr.head?.sha !== p2) {
    return fail([`#${pr.number}'s head is ${pr.head?.sha ?? "unknown"}, not ${sha}'s second parent ${p2}.`]);
  }

  // b. its latest run, finished and green.
  const run = latestRun(prRunsFor(proof.runs, p2, pr.head.ref));
  if (!run) return fail([`#${pr.number} has no ci pull_request run at its head ${p2}.`]);
  const where = `#${pr.number}'s latest ci run ${run.id} (at ${p2})`;
  if (run.status !== "completed") {
    return fail([`${where} is still ${run.status}. Wait for it, or for the push run on ${sha}.`]);
  }
  if (run.conclusion !== "success") return fail([`${where} concluded ${run.conclusion ?? "nothing"}.`]);

  // c. every required job present and green, and nothing else in the run anything but green.
  const problems = [];
  const jobs = (Array.isArray(proof.jobs) ? proof.jobs : []).filter((j) => j && j.run_id === run.id);
  if (!Array.isArray(proof.jobs)) problems.push(`the jobs of ${where} were not read.`);
  for (const name of REQUIRED_CI_JOBS) {
    const named = jobs.filter((j) => j.name === name);
    if (!named.length) {
      problems.push(`${where} has no job "${name}". A green is all ${REQUIRED_CI_JOBS.length} of ci's jobs, and a job not yet created is not a pass.`);
      continue;
    }
    for (const j of named) {
      if (j.status !== "completed" || j.conclusion !== "success") {
        const why = j.conclusion === "skipped" ? " A draft's run skips every job, and a skip is not a pass." : "";
        problems.push(`job "${name}" in ${where} is ${j.status}/${j.conclusion ?? "none"}.${why}`);
      }
    }
  }
  for (const j of jobs.filter((x) => !REQUIRED_CI_JOBS.includes(x.name))) {
    if (j.status !== "completed" || j.conclusion !== "success") {
      problems.push(`job "${j.name}" in ${where} is ${j.status}/${j.conclusion ?? "none"}; every job in the run must succeed.`);
    }
  }
  if (problems.length) return fail(problems);

  // d. every job checked out one test merge, of this pull request.
  const tested = new Set();
  for (const name of REQUIRED_CI_JOBS) {
    const job = jobs.find((j) => j.name === name);
    const lines = proof.checkouts?.[String(job.id)];
    if (!Array.isArray(lines)) {
      problems.push(`the log of job "${name}" (${job.id}) was not read, so what it checked out is not known.`);
      continue;
    }
    const found = checkoutsInLog(lines);
    if (!found.length) {
      problems.push(`the log of job "${name}" (${job.id}) names no checkout of refs/remotes/pull/N/merge, so what it tested is not known.`);
      continue;
    }
    const shas = [...new Set(found.map((f) => f.sha))];
    const prs = [...new Set(found.map((f) => f.pr))];
    if (shas.length > 1) problems.push(`the log of job "${name}" (${job.id}) names ${shas.length} different test merges: ${shas.join(", ")}.`);
    if (prs.some((n) => n !== pr.number)) problems.push(`job "${name}" (${job.id}) checked out pull request #${prs.join(", #")}, not #${pr.number}.`);
    shas.forEach((s) => tested.add(s));
  }
  if (problems.length) return fail(problems);
  if (tested.size !== 1) return fail([`the ${REQUIRED_CI_JOBS.length} jobs of ${where} checked out ${tested.size} different commits: ${[...tested].join(", ")}.`]);
  const [x] = tested;

  // e. that test merge had M's parents, and carries M's tree.
  const tm = proof.testMerge;
  if (!tm || tm.sha !== x) return fail([`the commit the run tested, ${x}, was not read from the API (GET git/commits/${x}).`]);
  const tmParents = (Array.isArray(tm.parents) ? tm.parents : []).map((p) => p?.sha);
  if (tmParents.length !== 2 || tmParents[0] !== p1 || tmParents[1] !== p2) {
    problems.push(
      `the run tested ${x}, a merge of ${tmParents.slice(1).join(", ") || "nothing"} into ${tmParents[0] ?? "nothing"}, but ${sha} merges ${p2} into ${p1}: main moved between that run and the merge, so the run tested another tree. Wait for the push run on ${sha}.`,
    );
  }
  if (!commit.tree || tm.tree?.sha !== commit.tree) {
    problems.push(`the tree the run tested, ${tm.tree?.sha ?? "unknown"}, is not ${sha}'s tree, ${commit.tree ?? "which was not read"}.`);
  }
  if (problems.length) return fail(problems);

  return {
    ok: true,
    problems: [],
    note: `the train's own run: ci run ${run.id} on #${pr.number} concluded success with all ${REQUIRED_CI_JOBS.length} jobs at ${p2}, testing ${x}, which merged ${p2} into ${p1} exactly as ${sha} does and carries its tree ${commit.tree}.`,
  };
}

/**
 * Guard 5 whole: the docs bot's commit, then the push run, then the second
 * proof. Returns { problems, proof, note }: proof is "push", "pull_request" or
 * null, and note says in one line what passed.
 */
export function checkCiProof(facts) {
  const sha = facts.sha;
  const botProblems = checkNotBotCommit(sha, facts.botParent ?? null);
  if (botProblems.length) return { problems: botProblems, proof: null, note: null };
  const runs = facts.ciRuns;
  if (greenPushRuns(runs, sha).length > 0) {
    return { problems: [], proof: "push", note: `the push run: ci concluded success on a push run at ${sha}.` };
  }
  const red = redPushRuns(runs, sha);
  if (red.length) {
    const seen = red.map((r) => `${r.event}/${r.status}/${r.conclusion ?? "none"}`).join(", ");
    return {
      problems: [
        `ci has not concluded success on a push run at ${sha} (found: ${seen}). A push run that finished without success refuses the tag, whatever the pull request's run says. Fix main and land again.`,
      ],
      proof: null,
      note: null,
    };
  }
  const pr = checkPrProof(sha, facts.commit, facts.prProof);
  if (pr.ok) return { problems: [], proof: "pull_request", note: pr.note };
  return {
    problems: [...checkCiGreen(runs, sha), ...pr.problems.map((p) => `Nor does the second proof (the train's own run) hold: ${p}`)],
    proof: null,
    note: null,
  };
}

/** Guard 2. */
export function checkOnMain(onMain, sha) {
  return onMain ? [] : [`${sha} is not on main. Only a commit main already carries can be released.`];
}

/**
 * Guard 5, before any run is read: the docs bot's commit has no ci run to read
 * (ci.yml's paths-ignore). `botParent` is its parent's sha, or null when the
 * commit is not the bot's.
 */
export function checkNotBotCommit(sha, botParent) {
  if (!botParent) return [];
  return [
    `${sha} is the docs bot's commit ("${BOT_COMMIT_SUBJECT}"), which gets no ci run since 26 Nov 2026 (ci.yml, paths-ignore). Tag the commit under it, ${botParent}, whose own push run judged this landing: dispatch again with sha=${botParent}, or with no sha at all.`,
  ];
}

/**
 * Every guard over facts already gathered. Pure, so the test can drive it.
 * facts: { version, sha, onMain, files, remoteTags, ciRuns, botParent?,
 *          commit?: { parents, tree }, prProof? }
 * Returns { ok, tag, problems, proof, note }: proof is "push" or
 * "pull_request" when guard 5 passed, and note says which, in one line.
 */
export function evaluate(facts) {
  const versionProblems = checkVersionInput(facts.version);
  if (versionProblems.length) return { ok: false, tag: null, problems: versionProblems, proof: null, note: null };
  const tag = `v${facts.version}`;
  const ci = checkCiProof(facts);
  const problems = [
    ...checkOnMain(facts.onMain, facts.sha),
    ...checkVersionSites(facts.version, facts.files),
    ...checkTagFree(facts.remoteTags, tag),
    ...ci.problems,
  ];
  const ok = problems.length === 0;
  return { ok, tag, problems, proof: ok ? ci.proof : null, note: ok ? ci.note : null };
}

// ---------------------------------------------------------------------------
// The command line: gather from git and the two files, then evaluate.
// ---------------------------------------------------------------------------

function git(args, opts = {}) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();
}

function gitOk(args) {
  try {
    execFileSync("git", args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function showAt(sha, file) {
  try {
    return execFileSync("git", ["show", `${sha}:${file}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function readJson(file, fallback) {
  if (!file) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** isBotCommit's facts about one commit, from git. */
export function commitFacts(sha) {
  const parents = git(["rev-list", "--parents", "-n", "1", sha]).split(/\s+/).length - 1;
  return {
    subject: git(["log", "-1", "--format=%s", sha]),
    parents,
    paths: parents === 1 ? git(["diff-tree", "--no-commit-id", "--name-only", "-r", sha]).split("\n").filter(Boolean) : [],
  };
}

/** The commit to tag when no sha was given: `tip`, or below it past the docs bot's commits. */
export function untoldTarget(tip, isBot = (c) => isBotCommit(commitFacts(c))) {
  let sha = tip;
  while (isBot(sha)) sha = git(["rev-parse", `${sha}^1`]);
  return sha;
}

/** The second proof's facts about `sha` that git holds: its parents and its tree. */
export function mergeFacts(sha, run = git) {
  return {
    parents: run(["rev-list", "--parents", "-n", "1", sha]).split(/\s+/).filter(Boolean).slice(1),
    tree: run(["rev-parse", `${sha}^{tree}`]),
  };
}

/** A checkout line worth keeping from a job's log: one that names a pull request's test merge. */
const CHECKOUT_LINE = /refs\/remotes\/pull\/\d+\/merge/;

/**
 * Read the second proof's facts for `sha`, one read leading to the next, and
 * return them for checkPrProof. It decides nothing: it stops reading where the
 * proof could no longer pass, and it never throws, so a read that failed is in
 * `errors` and the guard names it. `api(path)` returns a parsed JSON body,
 * `apiText(path)` a body as text; both are `gh api` on the command line.
 * Every read is a GET, so a failed one is tried `attempts` times in all, with
 * `pause()` between: a TLS handshake timeout on one of the job log reads cost
 * a real check its proof while this was being measured.
 */
export function gatherPrProof(sha, { repo, api, apiText, gitRun = git, attempts = 3, pause = () => sleep(2000) }) {
  const proof = { sha, parents: null, tree: null, pull: null, pulls: null, runs: null, run: null, jobs: null, checkouts: {}, testMerge: null, errors: [] };
  const read = (what, fn) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return fn();
      } catch (e) {
        if (attempt < attempts) {
          pause();
          continue;
        }
        const why = String(e?.stderr ?? "").trim() || String(e?.message ?? e);
        proof.errors.push(`${what}: ${why.split("\n")[0].slice(0, 300)}${attempts > 1 ? ` (${attempts} attempts)` : ""}`);
        return null;
      }
    }
  };
  const facts = read(`git's parents and tree of ${sha}`, () => mergeFacts(sha, gitRun));
  proof.parents = facts?.parents ?? null;
  proof.tree = facts?.tree ?? null;
  if (!proof.parents || proof.parents.length !== 2) return proof;
  const p2 = proof.parents[1];

  proof.pulls = read(`GET commits/${sha}/pulls`, () => api(`repos/${repo}/commits/${sha}/pulls?per_page=100`));
  const pr = mergedPullRequest(proof.pulls, sha);
  if (!pr) return proof;
  proof.pull = pr.number;

  const runs = read(`GET ci.yml's pull_request runs at ${p2}`, () =>
    api(`repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${p2}&event=pull_request&per_page=100`),
  );
  proof.runs = Array.isArray(runs?.workflow_runs) ? runs.workflow_runs : null;
  const run = latestRun(prRunsFor(proof.runs, p2, pr.head?.ref));
  if (!run || run.status !== "completed" || run.conclusion !== "success") return proof;
  proof.run = run.id;

  const jobs = read(`GET the jobs of run ${run.id}`, () => api(`repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`));
  proof.jobs = Array.isArray(jobs?.jobs) ? jobs.jobs : null;
  for (const name of REQUIRED_CI_JOBS) {
    const job = (proof.jobs ?? []).find((j) => j && j.run_id === run.id && j.name === name);
    if (!job) continue;
    const text = read(`GET the log of job "${name}" (${job.id})`, () => apiText(`repos/${repo}/actions/jobs/${job.id}/logs`));
    if (typeof text === "string") {
      proof.checkouts[String(job.id)] = text
        .split(/\r?\n/)
        .filter((l) => CHECKOUT_LINE.test(l))
        .slice(0, 20)
        .map((l) => l.slice(0, 600));
    }
  }

  const tested = new Set(Object.values(proof.checkouts).flatMap((lines) => checkoutsInLog(lines).map((c) => c.sha)));
  if (tested.size === 1) {
    const [x] = tested;
    proof.testMerge = read(`GET git/commits/${x}`, () => api(`repos/${repo}/git/commits/${x}`));
  }
  return proof;
}

/** Block for `ms`: the gathering is synchronous, like every other read in this file. */
function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** `gh api`, as the workflow's token. Logs carry terminal colours, which gh refuses to print without the flag. */
function ghApi(path) {
  return JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }));
}
function ghApiText(path) {
  return execFileSync("gh", ["api", "--allow-escape-sequences", path], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** The second proof's facts from a file, or null with the reason it could not be read. */
function readProof(file) {
  if (!file) return { proof: null, why: null };
  try {
    return { proof: JSON.parse(fs.readFileSync(file, "utf8")), why: null };
  } catch (e) {
    return { proof: null, why: `could not read ${file}: ${e.message}` };
  }
}

/** Say which proof passed, on the run's summary page, when there is one. */
function summarise(heading, text) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${heading}\n\n${text}\n\n`);
}

function resolveSha(want) {
  try {
    return git(["rev-parse", "--verify", "--quiet", `${want}^{commit}`]);
  } catch {
    return "";
  }
}

export function main(argv) {
  if (argv.includes("--untold-target")) {
    // tag-release.yml's shell, given no sha: print the commit to tag instead of main's tip.
    console.log(untoldTarget(git(["rev-parse", "--verify", `${arg(argv, "--untold-target")}^{commit}`])));
    return 0;
  }
  if (argv.includes("--gather-pr-proof")) {
    // tag-release.yml's and release.yml's shell: the second proof's facts, as JSON on stdout.
    const want = (arg(argv, "--gather-pr-proof") ?? "").trim();
    const sha = (/^[0-9a-f]{7,40}$/i.test(want) && resolveSha(want)) || want;
    const repo = arg(argv, "--repo") ?? process.env.GITHUB_REPOSITORY ?? "";
    const proof = repo
      ? gatherPrProof(sha, { repo, api: ghApi, apiText: ghApiText })
      : { sha, errors: ["no repository: pass --repo owner/name or set GITHUB_REPOSITORY"] };
    console.log(JSON.stringify(proof, null, 2));
    return 0;
  }
  const ciOnly = argv.includes("--ci-proof-only");
  const version = (arg(argv, "--version") ?? "").trim();
  const mainRef = arg(argv, "--main-ref") ?? "origin/main";
  const wantSha = (arg(argv, "--sha") ?? "").trim() || mainRef;
  const runsFile = arg(argv, "--ci-runs");
  const tagsFile = arg(argv, "--remote-tags");
  if (!runsFile || (!tagsFile && !ciOnly) || (ciOnly && !arg(argv, "--sha")?.trim())) {
    console.error(
      "usage: node scripts/tag-release-check.mjs --version X.Y.Z [--sha <commit>] [--main-ref origin/main] --ci-runs runs.json --remote-tags tags.txt [--pr-proof pr-proof.json]",
    );
    console.error("       node scripts/tag-release-check.mjs --ci-proof-only --sha <commit> --ci-runs runs.json [--pr-proof pr-proof.json]");
    return 2;
  }

  if (arg(argv, "--sha")?.trim() && !/^[0-9a-f]{7,40}$/i.test(wantSha)) {
    console.error(`::error::"${wantSha}" is not a commit sha. Give a hex sha, or leave it empty for main's tip.`);
    return 1;
  }

  let sha = resolveSha(wantSha);
  if (!sha) {
    console.error(`::error::"${wantSha}" is not a commit in this repository.`);
    return 1;
  }

  // An untold sha means main's tip, and the tip is usually the docs bot's
  // commit, which has no run: walk down to the merge commit that has one.
  // A told sha is taken as given, and guard 5 refuses it if it is the bot's.
  let botParent = null;
  if (!arg(argv, "--sha")?.trim()) {
    const tip = sha;
    sha = untoldTarget(tip);
    if (sha !== tip) console.log(`main's tip ${tip} is the docs bot's commit, which gets no ci run; the commit to tag is ${sha}.`);
  } else if (isBotCommit(commitFacts(sha))) {
    botParent = git(["rev-parse", `${sha}^1`]);
  }

  let ciRuns = [];
  try {
    ciRuns = JSON.parse(fs.readFileSync(runsFile, "utf8")).workflow_runs ?? [];
  } catch (e) {
    console.error(`::error::Could not read ci's runs from ${runsFile}: ${e.message}`);
    return 1;
  }

  // The second proof: the merge's parents and tree come from git, never from
  // the gathered file; everything else from the file, which checkPrProof
  // checks again from the raw API bodies it holds.
  const { proof: prProof, why } = readProof(arg(argv, "--pr-proof"));
  const commit = mergeFacts(sha);
  const prFacts = why ? { sha, errors: [why] } : prProof;

  if (ciOnly) {
    const ci = checkCiProof({ sha, botParent, ciRuns, commit, prProof: prFacts });
    if (ci.problems.length) {
      for (const p of ci.problems) console.error(`::error::${p}`);
      console.error(`ci has not passed on the tree at ${sha} by either proof.`);
      return 1;
    }
    console.log(`ci passed on the tree at ${sha}, by ${ci.note}`);
    summarise("The ci proof", `ci passed on the tree at ${sha}, by ${ci.note}`);
    return 0;
  }

  const verdict = evaluate({
    version,
    sha,
    botParent,
    onMain: gitOk(["merge-base", "--is-ancestor", sha, mainRef]),
    files: {
      packageJson: showAt(sha, "package.json"),
      identityTs: showAt(sha, "server/lib/identity.ts"),
      changelog: showAt(sha, "CHANGELOG.md"),
      compose: showAt(sha, "docker-compose.yml"),
    },
    remoteTags: fs.readFileSync(tagsFile, "utf8"),
    ciRuns,
    commit,
    prProof: prFacts,
  });

  if (!verdict.ok) {
    for (const p of verdict.problems) console.error(`::error::${p}`);
    console.error(`Not tagging. ${verdict.problems.length} guard(s) refused ${version || "(no version)"} at ${sha}.`);
    return 1;
  }
  console.log(
    `${verdict.tag} may be tagged at ${sha}: on main, every version site says ${version}, no such tag yet, and ci passed on its tree by ${verdict.note}`,
  );
  summarise(`The ci proof for ${verdict.tag}`, `ci passed on the tree at ${sha} by ${verdict.note}`);
  if (process.env.GITHUB_OUTPUT) {
    const note = `ci passed on this tree by ${verdict.note}`.replace(/[\r\n]+/g, " ");
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `sha=${sha}\ntag=${verdict.tag}\nversion=${version}\nproof=${verdict.proof}\nproof_note=${note}\n`,
    );
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
