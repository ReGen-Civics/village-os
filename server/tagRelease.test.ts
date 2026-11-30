/**
 * The guards behind .github/workflows/tag-release.yml (scripts/tag-release-check.mjs),
 * which lets the coordinator tag a release by dispatching a workflow. Each
 * guard is shown refusing, so a guard that stopped guarding fails here, in a
 * pull request, and not on the day a release is wanted:
 *
 *   1. the version is a plain X.Y.Z;
 *   2. the commit is on main;
 *   3. package.json, PLATFORM_VERSION, the changelog section and the compose
 *      image all name the version at that commit;
 *   4. the tag does not exist yet;
 *   5. ci passed on the tree at that commit: a green push run at exactly that
 *      commit, OR the train's own run (28 Nov 2026): the commit is a two-parent
 *      merge of a pull request whose latest pull_request run went green on all
 *      ten of ci's jobs, testing a merge with exactly the same parents and tree. Each
 *      refusal of that second proof is shown below on fixtures cut from the
 *      real API responses for 5b9e670c (#1918), and a push run that finished
 *      red refuses both. The tested twin (a merge whose tree equalled a green
 *      second parent's) was retired on 26 Nov 2026, and a test below holds it
 *      retired. The docs bot's commit, which gets no ci run, is never tagged.
 *
 * The last block drives the command line against a throwaway git repository,
 * so the gathering (git show at the commit, the ancestry check) is exercised
 * as well as the decisions.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without type declarations
import * as guard from "../scripts/tag-release-check.mjs";
import { isBotCommit } from "../scripts/lib/generatedDocs.mjs";

const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);

function files(version: string) {
  return {
    packageJson: JSON.stringify({ name: "village-os", version }),
    identityTs: `export const PLATFORM_VERSION = "${version}";\n`,
    changelog: `# Changelog\n\n## Unreleased\n\n## ${version} (2026-11-17)\n\n- a change\n`,
    compose: `services:\n  app:\n    image: \${VILLAGE_OS_IMAGE:-ghcr.io/example-owner/village-os:${version}}\n`,
  };
}

const greenRun = { head_sha: SHA, event: "push", status: "completed", conclusion: "success" };

function facts(over: Record<string, unknown> = {}) {
  return {
    version: "1.3.21",
    sha: SHA,
    onMain: true,
    files: files("1.3.21"),
    remoteTags: `${OTHER}\trefs/tags/v1.3.20\n${SHA}\trefs/tags/v1.3.20^{}\n`,
    ciRuns: [greenRun],
    ...over,
  };
}

describe("evaluate: every guard passes on a real release commit", () => {
  it("allows v1.3.21 when all five hold", () => {
    const v = guard.evaluate(facts());
    expect(v.problems).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.tag).toBe("v1.3.21");
  });
});

describe("guard 1: the version input", () => {
  it.each([
    ["", "No version was given"],
    ["v1.3.21", "without the v"],
    ["1.3", "not a release number"],
    ["1.3.21-rc1", "prerelease is tagged by hand"],
    ["01.3.21", "not a release number"],
  ])("refuses %j", (version, msg) => {
    const v = guard.evaluate(facts({ version }));
    expect(v.ok).toBe(false);
    expect(v.problems.join("\n")).toContain(msg);
  });
});

describe("guard 2: the commit is on main", () => {
  it("refuses a commit main does not carry", () => {
    const v = guard.evaluate(facts({ onMain: false }));
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual([`${SHA} is not on main. Only a commit main already carries can be released.`]);
  });
});

describe("guard 3: every version site names the version", () => {
  it("refuses a package.json on another number", () => {
    const v = guard.evaluate(facts({ files: { ...files("1.3.21"), packageJson: JSON.stringify({ version: "1.3.20" }) } }));
    expect(v.problems).toEqual(["package.json says 1.3.20, not 1.3.21."]);
  });
  it("refuses a PLATFORM_VERSION on another number", () => {
    const v = guard.evaluate(facts({ files: { ...files("1.3.21"), identityTs: 'export const PLATFORM_VERSION = "1.3.20";' } }));
    expect(v.problems).toEqual(["PLATFORM_VERSION in server/lib/identity.ts says 1.3.20, not 1.3.21."]);
  });
  it("refuses a changelog with no section for the version", () => {
    const v = guard.evaluate(facts({ files: { ...files("1.3.21"), changelog: "## Unreleased\n\n## 1.3.20 (2026-11-16)\n" } }));
    expect(v.problems.join("\n")).toContain('CHANGELOG.md has no section headed "## 1.3.21"');
  });
  it("does not take 1.3.210 for 1.3.21, or a mention in prose for a heading", () => {
    expect(guard.hasChangelogSection("## 1.3.210 (2026-11-17)\n", "1.3.21")).toBe(false);
    expect(guard.hasChangelogSection("see ## 1.3.21 above\n", "1.3.21")).toBe(false);
    expect(guard.hasChangelogSection("## 1.3.21\n", "1.3.21")).toBe(true);
    expect(guard.hasChangelogSection("## 1.3.21 (2026-11-17)\r\n", "1.3.21")).toBe(true);
  });
  it("refuses a compose file that starts another image", () => {
    const v = guard.evaluate(facts({ files: { ...files("1.3.21"), compose: files("1.3.20").compose } }));
    expect(v.problems.join("\n")).toContain("docker-compose.yml starts the village-os image at 1.3.20, not 1.3.21");
  });
  it("refuses missing files, naming each", () => {
    const v = guard.evaluate(facts({ files: { packageJson: null, identityTs: null, changelog: null, compose: null } }));
    expect(v.problems).toHaveLength(4);
    expect(v.problems[0]).toContain("package.json says nothing readable");
  });
});

describe("guard 4: no tag yet", () => {
  it("refuses a version whose tag exists", () => {
    const v = guard.evaluate(facts({ remoteTags: `${OTHER}\trefs/tags/v1.3.21\n${SHA}\trefs/tags/v1.3.21^{}\n` }));
    expect(v.problems).toEqual(["The tag v1.3.21 already exists. A published version is final; release the next number instead."]);
  });
  it("does not take v1.3.210 or v1.3.21-rc1 for v1.3.21", () => {
    expect(guard.tagExists(`${SHA}\trefs/tags/v1.3.210\n${SHA}\trefs/tags/v1.3.21-rc1\n`, "v1.3.21")).toBe(false);
  });
});

describe("guard 5: ci green on a push run at exactly this commit", () => {
  it.each([
    ["no runs at all", []],
    ["a red push run", [{ ...greenRun, conclusion: "failure" }]],
    ["an unfinished push run", [{ ...greenRun, status: "in_progress", conclusion: null }]],
    ["a cancelled push run", [{ ...greenRun, conclusion: "cancelled" }]],
    ["only a green pull_request run", [{ ...greenRun, event: "pull_request" }]],
    ["a green push run on another commit", [{ ...greenRun, head_sha: OTHER }]],
  ])("refuses %s", (_label, ciRuns) => {
    const v = guard.evaluate(facts({ ciRuns }));
    expect(v.ok).toBe(false);
    expect(v.problems.join("\n")).toContain(`ci has not concluded success on a push run at ${SHA}`);
  });
  it("allows one green push run beside a red one", () => {
    expect(guard.evaluate(facts({ ciRuns: [{ ...greenRun, conclusion: "failure" }, greenRun] })).ok).toBe(true);
  });
});

describe("evaluate reports every refusal at once", () => {
  it("lists all four failing guards together", () => {
    const v = guard.evaluate(
      facts({ onMain: false, files: files("1.3.20"), remoteTags: `${SHA}\trefs/tags/v1.3.21\n`, ciRuns: [] }),
    );
    // onMain, the four version sites, the tag, and guard 5: the push run's
    // line and the second proof's one reason (no parents were given).
    expect(v.problems.length).toBe(1 + 4 + 1 + 2);
  });
});

describe("which commit is the docs bot's (isBotCommit, the list ci.yml's paths-ignore holds)", () => {
  const subject = "Regenerate the generated docs and catalogs";
  it.each([
    ["the catalogs and a generated doc", { subject, parents: 1, paths: ["client/src/locales/en.po", "docs/GOVERNANCE.md"] }, true],
    ["a fold, which deletes the fragments", { subject, parents: 1, paths: ["client/src/locales/es.po", "client/src/locales/es.d/menu.po"] }, true],
    ["one other file beside them", { subject, parents: 1, paths: ["client/src/locales/en.po", "client/src/App.tsx"] }, false],
    ["a doc that is not generated", { subject, parents: 1, paths: ["docs/RELEASING.md"] }, false],
    ["another subject", { subject: "Fix the menu", parents: 1, paths: ["client/src/locales/en.po"] }, false],
    ["a merge commit", { subject, parents: 2, paths: [] }, false],
    ["no paths at all", { subject, parents: 1, paths: [] }, false],
  ])("%s", (_name, c, want) => {
    expect(isBotCommit(c)).toBe(want);
  });

  it("refuses the bot's commit by name in guard 5, in place of the ci message", () => {
    const v = guard.evaluate(facts({ ciRuns: [], botParent: OTHER }));
    expect(v.ok).toBe(false);
    expect(v.problems.join("\n")).toContain(`Tag the commit under it, ${OTHER}`);
    expect(v.problems.join("\n")).not.toContain("ci has not concluded success");
  });
});

// ---------------------------------------------------------------------------
// THE SECOND PROOF: THE TRAIN'S OWN RUN (the lead, 28 Nov 2026).
//
// The fixtures are the real API responses, read with `gh api` (GETs only) on
// 28 Nov 2026 for 5b9e670c, the merge of #1918 (train 149), cut down to the
// fields the guard reads and their neighbours, with the owner renamed and the
// authors dropped. Values are as GitHub returned them: note `pull_requests: []`
// on the run once the pull request had merged, which is why the base is read
// from the test merge commit instead.
// ---------------------------------------------------------------------------

const REAL = {
  M: "5b9e670caeb1633fcd23832265f4b5a97f57f8b0",
  P1: "291a08e00b9a14c331bf3d3a5fd6603725d3e731",
  P2: "7728eebf2c00cef1d335e07fc9b454644cda53e1",
  X: "399fca022f36966a8e7f59b0c8066e6840e2458d",
  TREE: "9acef688c9f80ddc44782f1d9da3d41d4663854d",
  P2_TREE: "8ee61eb88b6057d21bf635a2ffedd1b4cbe3a283",
  RUN: 46170902557,
};

/** ci's ten jobs, as the guard holds them. */
const REQUIRED_JOB_NAMES = [...guard.REQUIRED_CI_JOBS] as string[];

/** GET repos/{o}/{r}/commits/5b9e670c/pulls, one element, cut down. */
const realPull = {
  id: 5542832083,
  number: 1918,
  state: "closed",
  draft: false,
  merged_at: "2026-11-28T18:02:33Z",
  merge_commit_sha: REAL.M,
  head: { label: "example-owner:wt/train-149", ref: "wt/train-149", sha: REAL.P2 },
  base: { label: "example-owner:main", ref: "main", sha: REAL.P1 },
};

/** GET .../actions/workflows/ci.yml/runs?head_sha=7728eebf&event=pull_request, its one run, cut down. */
const realRun = {
  id: REAL.RUN,
  name: "ci",
  head_branch: "wt/train-149",
  head_sha: REAL.P2,
  path: ".github/workflows/ci.yml",
  run_number: 6919,
  event: "pull_request",
  status: "completed",
  conclusion: "success",
  workflow_id: 320855716,
  check_suite_id: 124901146653,
  pull_requests: [],
  created_at: "2026-11-28T17:31:10Z",
  updated_at: "2026-11-28T17:43:08Z",
  run_attempt: 1,
  run_started_at: "2026-11-28T17:31:10Z",
  head_commit: { id: REAL.P2, tree_id: REAL.P2_TREE },
};

/** The same commit's push run on main, as the API had it once it finished. */
const realPushRun = {
  id: 46173684159,
  name: "ci",
  head_branch: "main",
  head_sha: REAL.M,
  path: ".github/workflows/ci.yml",
  run_number: 6923,
  event: "push",
  status: "completed",
  conclusion: "success",
  pull_requests: [],
  created_at: "2026-11-28T18:02:37Z",
  run_attempt: 1,
};
const pushStillGoing = { ...realPushRun, status: "in_progress", conclusion: null };

/** GET .../actions/runs/46170902557/jobs?filter=latest, every job, cut down (steps dropped). */
const realJobs = [
  // The build job came with build-once (#1944), after this run; it is added here, with an id no
  // real job has, so the fixture still names every job REQUIRED_CI_JOBS asks for.
  [141058864900, "build", "2026-11-28T17:33:00Z"],
  [141058864918, "browser-smoke", "2026-11-28T17:39:05Z"],
  [141058865127, "test (2/6)", "2026-11-28T17:42:47Z"],
  [141058865133, "test (6/6)", "2026-11-28T17:40:54Z"],
  [141058865139, "test (3/6)", "2026-11-28T17:41:35Z"],
  [141058865143, "test (1/6)", "2026-11-28T17:40:59Z"],
  [141058865156, "test (4/6)", "2026-11-28T17:41:10Z"],
  [141058865201, "verify", "2026-11-28T17:41:21Z"],
  [141058865210, "test (5/6)", "2026-11-28T17:42:43Z"],
  [141062080415, "tests-ran-once", "2026-11-28T17:43:07Z"],
].map(([id, name, completed_at]) => ({
  id: id as number,
  run_id: REAL.RUN,
  workflow_name: "ci",
  head_branch: "wt/train-149",
  run_attempt: 1,
  head_sha: REAL.P2,
  status: "completed",
  conclusion: "success",
  completed_at: completed_at as string,
  name: name as string,
}));

/** The lines of a job's log that name the test merge, as actions/checkout printed them. */
const realCheckoutFull = [
  `2026-11-28T17:31:41.4311546Z [command]/usr/bin/git -c protocol.version=2 fetch --no-tags --prune --no-recurse-submodules origin +refs/heads/*:refs/remotes/origin/* +refs/tags/*:refs/tags/* +${REAL.X}:refs/remotes/pull/1918/merge`,
  "2026-11-28T17:31:54.3043306Z [command]/usr/bin/git checkout --progress --force refs/remotes/pull/1918/merge",
  "2026-11-28T17:31:55.0140965Z Note: switching to 'refs/remotes/pull/1918/merge'.",
];
const realCheckoutShallow = [
  `2026-11-28T17:42:51.4081949Z [command]/usr/bin/git -c protocol.version=2 fetch --no-tags --prune --no-recurse-submodules --depth=1 origin +${REAL.X}:refs/remotes/pull/1918/merge`,
  "2026-11-28T17:42:56.0711072Z [command]/usr/bin/git checkout --progress --force refs/remotes/pull/1918/merge",
  "2026-11-28T17:42:56.6096761Z Note: switching to 'refs/remotes/pull/1918/merge'.",
];

/** GET git/commits/399fca02, cut down: GitHub's test merge, which outlived refs/pull/1918/merge. */
const realTestMerge = {
  sha: REAL.X,
  tree: { sha: REAL.TREE },
  parents: [{ sha: REAL.P1 }, { sha: REAL.P2 }],
  message: `Merge ${REAL.P2} into ${REAL.P1}`,
};

const shallowJobs = new Set(["browser-smoke", "tests-ran-once"]);

/** What --gather-pr-proof printed for 5b9e670c, from the pieces above. */
function realProof(over: Record<string, unknown> = {}) {
  return {
    sha: REAL.M,
    parents: [REAL.P1, REAL.P2],
    tree: REAL.TREE,
    pull: 1918,
    pulls: [realPull],
    runs: [realRun],
    run: REAL.RUN,
    jobs: realJobs,
    checkouts: Object.fromEntries(realJobs.map((j) => [String(j.id), shallowJobs.has(j.name) ? realCheckoutShallow : realCheckoutFull])),
    testMerge: realTestMerge,
    errors: [],
    ...over,
  };
}

const realCommit = { parents: [REAL.P1, REAL.P2], tree: REAL.TREE };

function ci(over: Record<string, unknown> = {}) {
  return guard.checkCiProof({ sha: REAL.M, ciRuns: [pushStillGoing], commit: realCommit, prProof: realProof(), ...over });
}

/** A refusal of the second proof: no proof passed, and the reason is named. */
function refusedFor(v: { problems: string[]; proof: unknown }, reason: string) {
  expect(v.proof).toBeNull();
  expect(v.problems.join("\n")).toContain(reason);
}

describe("guard 5, the second proof: passes on #1918's own run (the real shapes)", () => {
  it("tags 5b9e670c while its push run is still going, and names the run, the test merge and the tree", () => {
    const v = ci();
    expect(v.problems).toEqual([]);
    expect(v.proof).toBe("pull_request");
    expect(v.note).toBe(
      `the train's own run: ci run ${REAL.RUN} on #1918 concluded success with all 10 jobs at ${REAL.P2}, testing ${REAL.X}, which merged ${REAL.P2} into ${REAL.P1} exactly as ${REAL.M} does and carries its tree ${REAL.TREE}.`,
    );
  });

  it("tags it with no push run at all", () => {
    expect(ci({ ciRuns: [] }).proof).toBe("pull_request");
  });

  it("passes every guard through evaluate, and says which proof", () => {
    const v = guard.evaluate(facts({ sha: REAL.M, ciRuns: [pushStillGoing], commit: realCommit, prProof: realProof() }));
    expect(v.problems).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.proof).toBe("pull_request");
    expect(v.note).toContain(`ci run ${REAL.RUN} on #1918`);
  });

  it("still takes a green push run first, without reading the second proof at all", () => {
    const v = ci({ ciRuns: [realPushRun], prProof: null, commit: null });
    expect(v.proof).toBe("push");
    expect(v.note).toBe(`the push run: ci concluded success on a push run at ${REAL.M}.`);
  });

  it("reads one fetch from checkout's three lines, and the shallow form too", () => {
    expect(guard.checkoutsInLog(realCheckoutFull)).toEqual([{ sha: REAL.X, pr: 1918 }]);
    expect(guard.checkoutsInLog(realCheckoutShallow)).toEqual([{ sha: REAL.X, pr: 1918 }]);
    expect(guard.checkoutsInLog([`+${REAL.X}:refs/remotes/pull/1918/merged`, `+${REAL.X}:refs/remotes/pull/1918/merge/x`])).toEqual([]);
  });
});

describe("guard 5, the second proof: every refusal", () => {
  it("refuses a commit that is not a merge", () => {
    refusedFor(ci({ commit: { parents: [REAL.P1], tree: REAL.TREE } }), `${REAL.M} is not a merge commit (it has 1 parent)`);
  });
  it("refuses an octopus merge", () => {
    refusedFor(ci({ commit: { parents: [REAL.P1, REAL.P2, OTHER], tree: REAL.TREE } }), "(it has 3 parents)");
  });
  it("refuses when the parents were never read", () => {
    refusedFor(ci({ commit: undefined }), "were not read, so it cannot be shown to be a merge");
  });

  it("refuses when the run merged onto an older main than the merge commit's first parent", () => {
    const older = "c".repeat(40);
    const v = ci({ prProof: realProof({ testMerge: { ...realTestMerge, parents: [{ sha: older }, { sha: REAL.P2 }] } }) });
    refusedFor(v, `the run tested ${REAL.X}, a merge of ${REAL.P2} into ${older}, but ${REAL.M} merges ${REAL.P2} into ${REAL.P1}: main moved between that run and the merge`);
  });
  it("refuses when the test merge's parents are the right two the other way round", () => {
    const v = ci({ prProof: realProof({ testMerge: { ...realTestMerge, parents: [{ sha: REAL.P2 }, { sha: REAL.P1 }] } }) });
    refusedFor(v, "main moved between that run and the merge");
  });
  it("refuses when the tested tree is not the merge commit's tree, even with the same parents", () => {
    const v = ci({ prProof: realProof({ testMerge: { ...realTestMerge, tree: { sha: REAL.P2_TREE } } }) });
    refusedFor(v, `the tree the run tested, ${REAL.P2_TREE}, is not ${REAL.M}'s tree, ${REAL.TREE}.`);
  });
  it("refuses when git's tree was not read", () => {
    refusedFor(ci({ commit: { parents: realCommit.parents, tree: null } }), "which was not read");
  });
  it("refuses when the test merge could not be read from the API", () => {
    refusedFor(ci({ prProof: realProof({ testMerge: null }) }), `the commit the run tested, ${REAL.X}, was not read from the API`);
  });

  it.each(REQUIRED_JOB_NAMES)("refuses a run with no %s job", (name) => {
    const v = ci({ prProof: realProof({ jobs: realJobs.filter((j) => j.name !== name) }) });
    refusedFor(v, `has no job "${name}"`);
  });
  it("refuses a draft's run: every job created and skipped, the run itself reported green", () => {
    const v = ci({ prProof: realProof({ jobs: realJobs.map((j) => ({ ...j, conclusion: "skipped" })) }) });
    refusedFor(v, `job "verify" in #1918's latest ci run ${REAL.RUN} (at ${REAL.P2}) is completed/skipped. A draft's run skips every job`);
    expect(v.problems.filter((p: string) => p.includes("completed/skipped"))).toHaveLength(REQUIRED_JOB_NAMES.length);
  });
  it.each(["failure", "cancelled", "timed_out"])("refuses a run with one job %s", (conclusion) => {
    const jobs = realJobs.map((j) => (j.name === "browser-smoke" ? { ...j, conclusion } : j));
    refusedFor(ci({ prProof: realProof({ jobs }) }), `job "browser-smoke" in #1918's latest ci run ${REAL.RUN} (at ${REAL.P2}) is completed/${conclusion}.`);
  });
  it("refuses a job still going", () => {
    const jobs = realJobs.map((j) => (j.name === "tests-ran-once" ? { ...j, status: "in_progress", conclusion: null } : j));
    refusedFor(ci({ prProof: realProof({ jobs }) }), `job "tests-ran-once" in #1918's latest ci run ${REAL.RUN} (at ${REAL.P2}) is in_progress/none.`);
  });
  it("refuses an eleventh job that did not succeed, though the ten did", () => {
    const jobs = [...realJobs, { ...realJobs[0], id: 1, name: "a new job", conclusion: "skipped" }];
    refusedFor(ci({ prProof: realProof({ jobs }) }), `job "a new job" in #1918's latest ci run ${REAL.RUN} (at ${REAL.P2}) is completed/skipped; every job in the run must succeed.`);
  });
  it("does not count jobs that belong to another run", () => {
    const jobs = realJobs.map((j) => (j.name === "verify" ? { ...j, run_id: 1 } : j));
    refusedFor(ci({ prProof: realProof({ jobs }) }), 'has no job "verify"');
  });
  it("refuses when the jobs were not read", () => {
    refusedFor(ci({ prProof: realProof({ jobs: null }) }), `the jobs of #1918's latest ci run ${REAL.RUN} (at ${REAL.P2}) were not read.`);
  });

  it("refuses when the pull request's run is still going", () => {
    const v = ci({ prProof: realProof({ runs: [{ ...realRun, status: "in_progress", conclusion: null }] }) });
    refusedFor(v, `#1918's latest ci run ${REAL.RUN} (at ${REAL.P2}) is still in_progress.`);
  });
  it("refuses when a newer run is still going beside an older green one", () => {
    const newer = { ...realRun, id: REAL.RUN + 5, status: "queued", conclusion: null, created_at: "2026-11-28T17:50:00Z" };
    refusedFor(ci({ prProof: realProof({ runs: [realRun, newer] }) }), `#1918's latest ci run ${REAL.RUN + 5} (at ${REAL.P2}) is still queued.`);
  });
  it("refuses when the pull request's run is red, even though an older one was green", () => {
    const newer = { ...realRun, id: REAL.RUN + 5, conclusion: "failure", created_at: "2026-11-28T17:50:00Z" };
    refusedFor(ci({ prProof: realProof({ runs: [realRun, newer] }) }), `#1918's latest ci run ${REAL.RUN + 5} (at ${REAL.P2}) concluded failure.`);
  });
  it("refuses when the pull request has no run at its head", () => {
    refusedFor(ci({ prProof: realProof({ runs: [] }) }), `#1918 has no ci pull_request run at its head ${REAL.P2}.`);
  });
  it("does not take a run of another branch, or a push run, at the same head", () => {
    const runs = [{ ...realRun, head_branch: "someone-else" }, { ...realRun, event: "push" }];
    refusedFor(ci({ prProof: realProof({ runs }) }), "#1918 has no ci pull_request run at its head");
  });

  it("refuses a merge commit no merged pull request names", () => {
    refusedFor(ci({ prProof: realProof({ pulls: [] }) }), `${REAL.M} is not the merge commit of a pull request merged into main`);
    refusedFor(ci({ prProof: realProof({ pulls: [{ ...realPull, merged_at: null }] }) }), "is not the merge commit of a pull request merged into main");
    refusedFor(ci({ prProof: realProof({ pulls: [{ ...realPull, base: { ...realPull.base, ref: "release/v1.4.9" } }] }) }), "merged into main");
    refusedFor(ci({ prProof: realProof({ pulls: [{ ...realPull, merge_commit_sha: OTHER }] }) }), "merged into main");
  });
  it("refuses when the pull request's head is not the merge commit's second parent", () => {
    refusedFor(ci({ prProof: realProof({ pulls: [{ ...realPull, head: { ...realPull.head, sha: OTHER } }] }) }), `#1918's head is ${OTHER}, not ${REAL.M}'s second parent ${REAL.P2}.`);
  });

  it("refuses a job whose log was not read", () => {
    const checkouts = { ...realProof().checkouts };
    delete checkouts["141058865201"];
    refusedFor(ci({ prProof: realProof({ checkouts }) }), 'the log of job "verify" (141058865201) was not read');
  });
  it("refuses a job whose log names no checkout of a test merge", () => {
    const checkouts = { ...realProof().checkouts, "141058865143": [realCheckoutFull[1], realCheckoutFull[2]] };
    refusedFor(ci({ prProof: realProof({ checkouts }) }), 'the log of job "test (1/6)" (141058865143) names no checkout');
  });
  it("refuses a job whose log names two different test merges", () => {
    const echoed = `+${"d".repeat(40)}:refs/remotes/pull/1918/merge`;
    const checkouts = { ...realProof().checkouts, "141058864918": [...realCheckoutShallow, echoed] };
    refusedFor(ci({ prProof: realProof({ checkouts }) }), 'the log of job "browser-smoke" (141058864918) names 2 different test merges');
  });
  it("refuses a job that checked out another pull request", () => {
    const checkouts = { ...realProof().checkouts, "141058865201": [`+${REAL.X}:refs/remotes/pull/1917/merge`] };
    refusedFor(ci({ prProof: realProof({ checkouts }) }), 'job "verify" (141058865201) checked out pull request #1917, not #1918.');
  });
  it("refuses jobs that checked out different commits", () => {
    const y = "e".repeat(40);
    const checkouts = { ...realProof().checkouts, "141058865210": [`+${y}:refs/remotes/pull/1918/merge`] };
    refusedFor(ci({ prProof: realProof({ checkouts }) }), "checked out 2 different commits");
  });

  it("refuses facts gathered for another commit, or none", () => {
    refusedFor(ci({ prProof: realProof({ sha: OTHER }) }), `no facts were gathered for ${REAL.M} (--gather-pr-proof was run on ${OTHER}).`);
    refusedFor(ci({ prProof: null }), `no facts were gathered for ${REAL.M}`);
  });
  it("names what the gathering could not read", () => {
    const v = ci({ prProof: realProof({ jobs: null, errors: ["GET the jobs of run 46170902557: HTTP 502"] }) });
    refusedFor(v, "while gathering: GET the jobs of run 46170902557: HTTP 502");
  });

  it.each(["failure", "cancelled", "timed_out", "startup_failure"])(
    "refuses when the push run on the commit finished %s, though the second proof holds",
    (conclusion) => {
      const v = ci({ ciRuns: [{ ...realPushRun, conclusion }] });
      refusedFor(v, `ci has not concluded success on a push run at ${REAL.M} (found: push/completed/${conclusion}). A push run that finished without success refuses the tag, whatever the pull request's run says.`);
      expect(v.problems).toHaveLength(1);
      expect(guard.checkPrProof(REAL.M, realCommit, realProof()).ok).toBe(true);
    },
  );
  it("refuses the docs bot's commit before reading either proof", () => {
    const v = ci({ botParent: OTHER });
    refusedFor(v, `Tag the commit under it, ${OTHER}`);
    expect(v.problems).toHaveLength(1);
  });
  it("names the push run and the second proof together when neither holds", () => {
    const v = guard.evaluate(facts({ sha: REAL.M, ciRuns: [pushStillGoing], commit: realCommit, prProof: realProof({ runs: [] }) }));
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual([
      `ci has not concluded success on a push run at ${REAL.M} (found: push/in_progress/none). Wait for ci on main to pass on this commit, then dispatch again.`,
      `Nor does the second proof (the train's own run) hold: #1918 has no ci pull_request run at its head ${REAL.P2}.`,
    ]);
  });
});

/** The job names ci.yml defines, a matrix job expanded the way GitHub names it. */
function ciJobNames(ciYml: string) {
  const text = ciYml.replace(/\r/g, "");
  const jobs = text.slice(text.search(/^jobs:\s*$/m));
  const keys = [...jobs.matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)];
  return keys.flatMap((k, i) => {
    const block = jobs.slice(k.index, keys[i + 1]?.index ?? jobs.length);
    const name = /^ {4}name:\s*(.+)$/m.exec(block)?.[1]?.trim();
    if (!name) return [k[1]];
    const shards = /^ {8}shard:\s*\[([^\]]*)\]/m.exec(block)?.[1].split(",").map((s) => s.trim()) ?? [];
    expect(name).toBe("test (${{ matrix.shard }}/${{ strategy.job-total }})");
    return shards.map((s) => `test (${s}/${shards.length})`);
  });
}

describe("the floor of ten is ci.yml's own jobs", () => {
  it("names exactly the jobs ci.yml runs, shards included", () => {
    const ciYml = fs.readFileSync(path.resolve(import.meta.dirname, "../.github/workflows/ci.yml"), "utf8");
    const defined = ciJobNames(ciYml);
    // The reading found the matrix, so a parse that missed it cannot pass.
    expect(defined.filter((n) => /^test \(\d+\/\d+\)$/.test(n)).length).toBeGreaterThan(1);
    expect(
      [...defined].sort(),
      "ci.yml's jobs are not REQUIRED_CI_JOBS. A job added to ci.yml, renamed or removed must be added to or taken from REQUIRED_CI_JOBS in scripts/tag-release-check.mjs, so the train's own run counts exactly the jobs a green is",
    ).toEqual([...REQUIRED_JOB_NAMES].sort());
  });
});

describe("--gather-pr-proof's reading, over the real responses", () => {
  const repo = "example-owner/village-os";
  const bodies: Record<string, unknown> = {
    [`repos/${repo}/commits/${REAL.M}/pulls?per_page=100`]: [realPull],
    [`repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${REAL.P2}&event=pull_request&per_page=100`]: { total_count: 1, workflow_runs: [realRun] },
    [`repos/${repo}/actions/runs/${REAL.RUN}/jobs?filter=latest&per_page=100`]: { total_count: 10, jobs: realJobs },
    [`repos/${repo}/git/commits/${REAL.X}`]: realTestMerge,
  };
  const logOf = (id: number) => {
    const job = realJobs.find((j) => j.id === id)!;
    const lines = shallowJobs.has(job.name) ? realCheckoutShallow : realCheckoutFull;
    return ["2026-11-28T17:31:14.8819841Z Current runner version: '2.338.2'", ...lines, `2026-11-28T17:31:54.3039362Z  * [new ref]  ${REAL.X} -> pull/1918/merge`, "\u001b[32m done \u001b[0m"].join("\r\n");
  };
  const gitRun = (args: string[]) => (args[0] === "rev-list" ? `${REAL.M} ${REAL.P1} ${REAL.P2}` : REAL.TREE);

  function gather(api = (p: string) => {
    if (!(p in bodies)) throw new Error(`unexpected GET ${p}`);
    return bodies[p];
  }) {
    const asked: string[] = [];
    const proof = guard.gatherPrProof(REAL.M, {
      repo,
      api: (p: string) => (asked.push(p), api(p)),
      apiText: (p: string) => (asked.push(p), logOf(Number(/jobs\/(\d+)\/logs$/.exec(p)![1]))),
      gitRun,
      pause: () => {},
    });
    return { proof, asked };
  }

  it("reads the pull request, its runs, the run's jobs, all ten logs and the test merge, and the result passes", () => {
    const { proof, asked } = gather();
    expect(proof.errors).toEqual([]);
    expect(asked).toHaveLength(4 + REQUIRED_JOB_NAMES.length);
    expect(asked.filter((p) => p.endsWith("/logs"))).toHaveLength(REQUIRED_JOB_NAMES.length);
    expect(proof.checkouts["141058865201"]).toEqual(realCheckoutFull);
    expect(guard.checkPrProof(REAL.M, realCommit, proof)).toMatchObject({ ok: true });
  });

  it("reads nothing from the API for a commit that is not a merge", () => {
    const asked: string[] = [];
    const proof = guard.gatherPrProof(REAL.P2, {
      repo,
      api: (p: string) => (asked.push(p), null),
      apiText: (p: string) => (asked.push(p), ""),
      gitRun: (args: string[]) => (args[0] === "rev-list" ? `${REAL.P2} ${REAL.P1}` : REAL.P2_TREE),
    });
    expect(asked).toEqual([]);
    expect(guard.checkPrProof(REAL.P2, { parents: [REAL.P1], tree: REAL.P2_TREE }, proof).problems[0]).toContain("is not a merge commit");
  });

  it("stops at a run that is not finished, before any job or log", () => {
    const going = { ...realRun, status: "in_progress", conclusion: null };
    const { proof, asked } = gather((p) => (p.includes("/runs?") ? { workflow_runs: [going] } : bodies[p]));
    expect(asked).toHaveLength(2);
    expect(guard.checkPrProof(REAL.M, realCommit, proof).problems[0]).toContain("is still in_progress");
  });

  it("never throws on a failed read: it writes it down, and the guard names it", () => {
    const { proof } = gather((p) => {
      if (p.includes("/jobs?")) throw Object.assign(new Error("Command failed: gh api"), { stderr: "gh: Server Error (HTTP 502)\n" });
      return bodies[p];
    });
    expect(proof.errors).toEqual([`GET the jobs of run ${REAL.RUN}: gh: Server Error (HTTP 502) (3 attempts)`]);
    expect(guard.checkPrProof(REAL.M, realCommit, proof).problems.join("\n")).toContain("while gathering: GET the jobs of run");
  });

  it("tries a failed read again, so one dropped connection does not cost the proof", () => {
    let failures = 0;
    const { proof, asked } = gather((p) => {
      if (p.includes("/git/commits/") && failures++ === 0) throw new Error("net/http: TLS handshake timeout");
      return bodies[p];
    });
    expect(failures).toBe(2);
    expect(asked).toHaveLength(4 + REQUIRED_JOB_NAMES.length + 1);
    expect(proof.errors).toEqual([]);
    expect(guard.checkPrProof(REAL.M, realCommit, proof).ok).toBe(true);
  });
});

describe("the command line, against a real git repository", () => {
  const SCRIPT = path.resolve(import.meta.dirname, "../scripts/tag-release-check.mjs");

  function repo() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tag-release-"));
    const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
    g("init", "-q", "-b", "main");
    const write = (version: string) => {
      const f = files(version);
      fs.mkdirSync(path.join(dir, "server/lib"), { recursive: true });
      fs.writeFileSync(path.join(dir, "package.json"), f.packageJson);
      fs.writeFileSync(path.join(dir, "server/lib/identity.ts"), f.identityTs);
      fs.writeFileSync(path.join(dir, "CHANGELOG.md"), f.changelog);
      fs.writeFileSync(path.join(dir, "docker-compose.yml"), f.compose);
      g("add", "-A");
      g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", `release ${version}`);
      return g("rev-parse", "HEAD");
    };
    const old = write("1.3.20");
    const tip = write("1.3.21");
    g("switch", "-qc", "side");
    const side = write("1.3.22");
    g("switch", "-q", "main");
    return { dir, old, tip, side };
  }

  function run(dir: string, args: string[], runs: unknown[], tags = "", prProof?: unknown) {
    fs.writeFileSync(path.join(dir, "runs.json"), JSON.stringify({ workflow_runs: runs }));
    fs.writeFileSync(path.join(dir, "tags.txt"), tags);
    const proofArgs: string[] = [];
    if (prProof !== undefined) {
      fs.writeFileSync(path.join(dir, "pr-proof.json"), JSON.stringify(prProof));
      proofArgs.push("--pr-proof", "pr-proof.json");
    }
    const out = path.join(dir, "gh-output");
    const summary = path.join(dir, "gh-summary");
    fs.writeFileSync(out, "");
    fs.writeFileSync(summary, "");
    const tagArgs = args.includes("--ci-proof-only") ? [] : ["--main-ref", "main", "--remote-tags", "tags.txt"];
    const r = spawnSync(process.execPath, [SCRIPT, ...args, ...tagArgs, "--ci-runs", "runs.json", ...proofArgs], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary },
    });
    return {
      status: r.status,
      text: `${r.stdout}${r.stderr}`,
      output: fs.readFileSync(out, "utf8"),
      summary: fs.readFileSync(summary, "utf8"),
    };
  }

  const green = (sha: string) => [{ head_sha: sha, event: "push", status: "completed", conclusion: "success" }];
  const pushNote = (sha: string) => `ci passed on this tree by the push run: ci concluded success on a push run at ${sha}.`;

  it("passes main's tip when no --sha is given, and writes the outputs", () => {
    const { dir, tip } = repo();
    const r = run(dir, ["--version", "1.3.21"], green(tip));
    expect(r.text).toContain(`v1.3.21 may be tagged at ${tip}`);
    expect(r.status).toBe(0);
    expect(r.output).toBe(`sha=${tip}\ntag=v1.3.21\nversion=1.3.21\nproof=push\nproof_note=${pushNote(tip)}\n`);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("reads the files AT the commit: an older commit on main carries the older number", () => {
    const { dir, old } = repo();
    const r = run(dir, ["--version", "1.3.21", "--sha", old], green(old));
    expect(r.status).toBe(1);
    expect(r.text).toContain("package.json says 1.3.20, not 1.3.21.");
    expect(r.output).toBe("");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a commit that is only on a side branch", () => {
    const { dir, side } = repo();
    const r = run(dir, ["--version", "1.3.22", "--sha", side], green(side));
    expect(r.status).toBe(1);
    expect(r.text).toContain(`${side} is not on main.`);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function merge(dir: string, side: string, sameTree: boolean) {
    const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
    const id = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
    // A batch built on current main and merged with --merge: main has not
    // moved, so the merge commit's tree is the batch head's. Otherwise main
    // moved first and the merged tree is one nobody tested.
    if (!sameTree) {
      fs.writeFileSync(path.join(dir, "extra.txt"), "only on main\n");
      g("add", "extra.txt");
      g(...id, "commit", "-qm", "main moved");
    }
    g(...id, "merge", "-q", "--no-ff", "-m", "Merge the batch", side);
    return g("rev-parse", "HEAD");
  }

  // THE TESTED TWIN WAS RETIRED on 26 Nov 2026 (the lead, item 1b): this
  // merge commit's tree IS its tested second parent's, and it is refused
  // all the same, because its own run is the only one that counts now.
  it("refuses a merge commit whose own run was cancelled, even when its tree is a green branch head's", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const cancelledRun = [
      { head_sha: m, event: "push", status: "completed", conclusion: "cancelled" },
      { head_sha: side, event: "push", status: "completed", conclusion: "success" },
    ];
    const r = run(dir, ["--version", "1.3.22", "--sha", m], cancelledRun);
    expect(r.status).toBe(1);
    expect(r.text).toContain(`ci has not concluded success on a push run at ${m} (found: push/completed/cancelled)`);
    expect(r.text).not.toContain("twin");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("no longer answers --twin-only, so a caller left behind fails loudly", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const r = spawnSync(process.execPath, [SCRIPT, "--twin-only", "--sha", m], { cwd: dir, encoding: "utf8" });
    expect(r.status).not.toBe(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // THE SECOND PROOF on a real merge (28 Nov 2026). GitHub's test merge is
  // made here the way GitHub makes it: the pull request's head merged into
  // the main the run saw, as a commit of its own.
  function localProof(dir: string, m: string, testedOnto?: string) {
    const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
    const [p1, p2] = g("rev-list", "--parents", "-n", "1", m).split(/\s+/).slice(1);
    const onto = testedOnto ?? p1;
    const tree = g("merge-tree", "--write-tree", onto, p2);
    const x = g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit-tree", tree, "-p", onto, "-p", p2, "-m", `Merge ${p2} into ${onto}`);
    const jobs = realJobs.map((j) => ({ ...j, run_id: 1, head_sha: p2, head_branch: "side" }));
    return {
      sha: m,
      parents: [p1, p2],
      pull: 7,
      pulls: [{ ...realPull, number: 7, merge_commit_sha: m, head: { ref: "side", sha: p2 }, base: { ref: "main", sha: p1 } }],
      runs: [{ ...realRun, id: 1, head_sha: p2, head_branch: "side" }],
      run: 1,
      jobs,
      checkouts: Object.fromEntries(jobs.map((j) => [String(j.id), [`[command]/usr/bin/git -c protocol.version=2 fetch --depth=1 origin +${x}:refs/remotes/pull/7/merge`]])),
      testMerge: { sha: x, tree: { sha: tree }, parents: [{ sha: onto }, { sha: p2 }] },
      errors: [],
    };
  }
  const pushGoing = (sha: string) => [{ head_sha: sha, event: "push", status: "in_progress", conclusion: null }];

  it("tags a merge commit on its pull request's own run while its push run is still going, and says so", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const r = run(dir, ["--version", "1.3.22", "--sha", m], pushGoing(m), "", localProof(dir, m));
    expect(r.text).toContain(`v1.3.22 may be tagged at ${m}`);
    expect(r.status).toBe(0);
    expect(r.output).toContain(`sha=${m}\ntag=v1.3.22\nversion=1.3.22\nproof=pull_request\nproof_note=ci passed on this tree by the train's own run: ci run 1 on #7 concluded success with all 10 jobs at ${side}`);
    expect(r.output.trim().split("\n")).toHaveLength(5);
    expect(r.summary).toContain("### The ci proof for v1.3.22");
    expect(r.summary).toContain("the train's own run: ci run 1 on #7");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses that tag when main moved between the run and the merge", () => {
    const { dir, side, tip } = repo();
    const m = merge(dir, side, false);
    const r = run(dir, ["--version", "1.3.22", "--sha", m], pushGoing(m), "", localProof(dir, m, tip));
    expect(r.status).toBe(1);
    expect(r.text).toContain("main moved between that run and the merge, so the run tested another tree");
    expect(r.text).toContain("is not " + m + "'s tree");
    expect(r.output).toBe("");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses it when the push run finished red, though the train's run holds", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const red = [{ head_sha: m, event: "push", status: "completed", conclusion: "failure" }];
    const r = run(dir, ["--version", "1.3.22", "--sha", m], red, "", localProof(dir, m));
    expect(r.status).toBe(1);
    expect(r.text).toContain("A push run that finished without success refuses the tag, whatever the pull request's run says.");
    expect(r.output).toBe("");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses it with no --pr-proof at all, so a workflow that never gathered cannot pass on it", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const r = run(dir, ["--version", "1.3.22", "--sha", m], pushGoing(m));
    expect(r.status).toBe(1);
    expect(r.text).toContain(`no facts were gathered for ${m}`);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("--ci-proof-only answers guard 5 alone, the way release.yml asks it", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const ok = run(dir, ["--ci-proof-only", "--sha", m], pushGoing(m), "", localProof(dir, m));
    expect(ok.status).toBe(0);
    expect(ok.text).toContain(`ci passed on the tree at ${m}, by the train's own run`);
    expect(ok.summary).toContain("### The ci proof");
    const no = run(dir, ["--ci-proof-only", "--sha", m], pushGoing(m));
    expect(no.status).toBe(1);
    expect(no.text).toContain(`ci has not passed on the tree at ${m} by either proof.`);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("--gather-pr-proof always exits 0 and writes down what it could not read", () => {
    const { dir, side } = repo();
    const m = merge(dir, side, true);
    const env = { ...process.env };
    delete env.GITHUB_REPOSITORY;
    const r = spawnSync(process.execPath, [SCRIPT, "--gather-pr-proof", m], { cwd: dir, encoding: "utf8", env });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ sha: m, errors: ["no repository: pass --repo owner/name or set GITHUB_REPOSITORY"] });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a sha that is not a commit at all", () => {
    const { dir } = repo();
    const r = run(dir, ["--version", "1.3.21", "--sha", "nonsense"], []);
    expect(r.status).toBe(1);
    expect(r.text).toContain('"nonsense" is not a commit sha.');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a hex sha the repository does not hold", () => {
    const { dir } = repo();
    const r = run(dir, ["--version", "1.3.21", "--sha", "c".repeat(40)], []);
    expect(r.status).toBe(1);
    expect(r.text).toContain("is not a commit in this repository.");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // THE DOCS BOT'S COMMIT (26 Nov 2026): it gets no ci run (ci.yml's
  // paths-ignore), so the commit to tag is the merge commit under it.
  function botCommit(dir: string, change: (dir: string) => void, subject = "Regenerate the generated docs and catalogs") {
    const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
    change(dir);
    g("add", "-A");
    g("-c", "user.name=github-actions[bot]", "-c", "user.email=bot@example.invalid", "commit", "-qm", `${subject}\n\nWritten by .github/workflows/generated-docs.yml.`);
    return g("rev-parse", "HEAD");
  }
  const regenerate = (dir: string) => {
    fs.mkdirSync(path.join(dir, "client/src/locales/es.d"), { recursive: true });
    fs.writeFileSync(path.join(dir, "client/src/locales/en.po"), `msgid "a"\nmsgstr "${Math.random()}"\n`);
    fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs/GOVERNANCE.md"), `# ${Math.random()}\n`);
  };

  it("with no --sha, tags the commit under the docs bot's commits, which have no ci run", () => {
    const { dir, tip } = repo();
    const bot1 = botCommit(dir, regenerate);
    const bot2 = botCommit(dir, regenerate);
    const r = run(dir, ["--version", "1.3.21"], green(tip));
    expect(r.text).toContain(`main's tip ${bot2} is the docs bot's commit, which gets no ci run; the commit to tag is ${tip}.`);
    expect(r.status).toBe(0);
    expect(r.output).toBe(`sha=${tip}\ntag=v1.3.21\nversion=1.3.21\nproof=push\nproof_note=${pushNote(tip)}\n`);
    expect(bot1).not.toBe(tip);
    // tag-release.yml's shell asks the same question through --untold-target.
    const t = spawnSync(process.execPath, [SCRIPT, "--untold-target", "main"], { cwd: dir, encoding: "utf8" });
    expect(t.status).toBe(0);
    expect(t.stdout.trim()).toBe(tip);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a --sha that names the docs bot's commit, and names the commit to tag", () => {
    const { dir, tip } = repo();
    const bot = botCommit(dir, regenerate);
    // Even a green run on it does not make it the tested image: en.po is compiled into dist.
    const r = run(dir, ["--version", "1.3.21", "--sha", bot], green(bot));
    expect(r.status).toBe(1);
    expect(r.text).toContain(`${bot} is the docs bot's commit`);
    expect(r.text).toContain(`dispatch again with sha=${tip}`);
    expect(r.output).toBe("");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("does not walk past a commit with the bot's subject that changed anything else", () => {
    const { dir } = repo();
    const odd = botCommit(dir, (d) => {
      regenerate(d);
      fs.writeFileSync(path.join(d, "server/lib/other.ts"), "export const x = 1;\n");
    });
    const t = spawnSync(process.execPath, [SCRIPT, "--untold-target", "main"], { cwd: dir, encoding: "utf8" });
    expect(t.stdout.trim()).toBe(odd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses when the tag is already on the remote", () => {
    const { dir, tip } = repo();
    const r = run(dir, ["--version", "1.3.21"], green(tip), `${tip}\trefs/tags/v1.3.21\n`);
    expect(r.status).toBe(1);
    expect(r.text).toContain("The tag v1.3.21 already exists.");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
