/**
 * The generated-docs flow's own guard: can each part of it go red, and does a
 * route-only change stay green?
 *
 * (Rye, 2026-11-09. The design is in scripts/lib/generatedDocs.mjs and
 * docs/GENERATED_DOCS.md.) Five claims, each with a control that fails for the
 * reason the claim names:
 *
 *   1. A pull request that changes code and no generated file passes.
 *   2. A pull request that hand-edits a generated file fails, in plain words.
 *      ECONOMICS.md is half prose: editing the prose passes, editing a
 *      generated region fails.
 *   3. In pr mode a stale GOVERNANCE.md passes and its would-be diff reaches the
 *      job summary; in strict mode the same stale file fails.
 *   4. A generator is idempotent: a second run writes the same bytes.
 *   5. The workflow that owns the files is portable (no secret, no repo name)
 *      and is the one place strict mode is switched on.
 *   6. The bot's own commit gets no ci run, and nothing else is skipped:
 *      ci.yml's push paths-ignore is exactly BOT_COMMIT_PATHS.
 *
 * Run: node scripts/check-generated-docs-untouched.test.mjs
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findViolations } from "./check-generated-docs-untouched.mjs";
import { BOT_COMMIT_PATHS, BOT_COMMIT_SUBJECT, GENERATED_FILES, docsMode, driftIsFatal, generatedGlob, isBotCommitPath } from "./lib/generatedDocs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
let passed = 0;
function check(name, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    throw err;
  }
  passed += 1;
  console.log(`  PASS  ${name}`);
}
const run = (script, env = {}, args = []) =>
  spawnSync(process.execPath, [path.join(HERE, script), ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, GENERATED_DOCS_MODE: "", GITHUB_STEP_SUMMARY: "", ...env },
  });

console.log("generated docs flow: the guards can go red, and a route-only change stays green\n");

// 1 and 2: the pure decision.
const econ = (body, prose = "prose") => `${prose}\n<!-- generated:tokens start -->\n${body}\n<!-- generated:tokens end -->\n`;
const io = (base, head) => ({ readBase: (f) => base[f] ?? null, readHead: (f) => head[f] ?? null });
check("a change to a route and no generated file passes", () => {
  assert.deepEqual(findViolations({ changed: ["server/routes/foo.ts", "server/routes/foo.test.ts"], ...io({}, {}) }), []);
});
check("CONTROL: a hand-edited GOVERNANCE.md fails", () => {
  const bad = findViolations({ changed: ["docs/GOVERNANCE.md"], ...io({}, {}) });
  assert.equal(bad.length, 1);
  assert.equal(bad[0].file, "docs/GOVERNANCE.md");
});
check("CONTROL: every whole-file generated doc and the English catalog is refused", () => {
  for (const g of GENERATED_FILES.filter((x) => x.kind === "whole")) {
    assert.equal(findViolations({ changed: [g.path], ...io({}, {}) }).length, 1, g.path);
  }
});
check("CONTROL: any file under the system registry's folder is refused, and its words outside it are not", () => {
  const bad = findViolations({ changed: ["docs/registry/routes.json", "docs/registry/views/moves-value.json", "scripts/registry/words/route.json"], ...io({}, {}) });
  assert.deepEqual(bad.map((b) => b.file).sort(), ["docs/registry/routes.json", "docs/registry/views/moves-value.json"]);
});
check("the system registry's folder is on BOT_COMMIT_PATHS as one glob, and its words are not", () => {
  assert.ok(BOT_COMMIT_PATHS.includes("docs/registry/**"));
  assert.ok(isBotCommitPath("docs/registry/index.json"));
  assert.ok(!isBotCommitPath("scripts/registry/words/route.json"));
});
check("editing ECONOMICS.md prose passes", () => {
  const f = "docs/ECONOMICS.md";
  assert.deepEqual(findViolations({ changed: [f], ...io({ [f]: econ("a") }, { [f]: econ("a", "new prose") }) }), []);
});
check("CONTROL: editing an ECONOMICS.md generated region fails", () => {
  const f = "docs/ECONOMICS.md";
  const bad = findViolations({ changed: [f], ...io({ [f]: econ("a") }, { [f]: econ("b") }) });
  assert.equal(bad.length, 1);
  assert.match(bad[0].why, /generated:tokens/);
});
check("a region that is new in the pull request is allowed (a new region needs its markers)", () => {
  const f = "docs/ECONOMICS.md";
  assert.deepEqual(findViolations({ changed: [f], ...io({ [f]: "prose\n" }, { [f]: econ("x") }) }), []);
});
check("CRLF alone is not an edit", () => {
  const f = "docs/ECONOMICS.md";
  assert.deepEqual(findViolations({ changed: [f], ...io({ [f]: econ("a") }, { [f]: econ("a").replace(/\n/g, "\r\n") }) }), []);
});

// The script itself, end to end, in a scratch repository.
function scratchRepo(editGenerated) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gendocs-repo-"));
  const g = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  g("init", "-q", "-b", "main");
  g("config", "user.email", "t@example.test");
  g("config", "user.name", "t");
  fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
  fs.writeFileSync(path.join(dir, "docs", "GOVERNANCE.md"), "one\n");
  g("add", "-A");
  g("commit", "-qm", "base");
  g("checkout", "-qb", "lane");
  fs.writeFileSync(path.join(dir, "route.ts"), "x\n");
  if (editGenerated) fs.writeFileSync(path.join(dir, "docs", "GOVERNANCE.md"), "two\n");
  g("add", "-A");
  g("commit", "-qm", "lane");
  // The script resolves its repository from its own location, so it runs from a copy inside the scratch repo.
  fs.mkdirSync(path.join(dir, "scripts", "lib"), { recursive: true });
  fs.copyFileSync(path.join(HERE, "check-generated-docs-untouched.mjs"), path.join(dir, "scripts", "check-generated-docs-untouched.mjs"));
  fs.copyFileSync(path.join(HERE, "lib", "generatedDocs.mjs"), path.join(dir, "scripts", "lib", "generatedDocs.mjs"));
  return dir;
}
const guardIn = (dir, env = {}, args = ["--base", "main"]) =>
  spawnSync(process.execPath, [path.join(dir, "scripts", "check-generated-docs-untouched.mjs"), ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
check("end to end: a lane that only changes a route exits 0", () => {
  const r = guardIn(scratchRepo(false));
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
check("CONTROL end to end: a lane that edits GOVERNANCE.md exits 1 and says what to do", () => {
  const r = guardIn(scratchRepo(true));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /Main regenerates these after every merge; drop your change/);
  assert.match(r.stdout, /git checkout main -- docs\/GOVERNANCE\.md/);
});
check("a push (main, where the bot commits) is not checked", () => {
  const r = guardIn(scratchRepo(true), { GITHUB_EVENT_NAME: "push" }, []);
  assert.equal(r.status, 0, r.stdout);
});

// 3: the mode, with a deliberately stale committed document.
check("docsMode is pr unless strict is asked for by name", () => {
  assert.equal(docsMode({}), "pr");
  assert.equal(docsMode({ GENERATED_DOCS_MODE: "yes" }), "pr");
  assert.equal(docsMode({ GENERATED_DOCS_MODE: "strict" }), "strict");
});
check("driftIsFatal: pr mode reports and passes, strict mode is fatal", () => {
  const summary = path.join(os.tmpdir(), `gendocs-summary-${process.pid}.md`);
  fs.rmSync(summary, { force: true });
  const args = { label: "docs/X.md", found: "a\nb\n", wanted: "a\nc\n", seen: true, regenerate: "gen" };
  assert.equal(driftIsFatal(args, { GITHUB_STEP_SUMMARY: summary }), false);
  assert.match(fs.readFileSync(summary, "utf8"), /-b\n\+c/);
  assert.equal(driftIsFatal(args, { GENERATED_DOCS_MODE: "strict" }), true);
  fs.rmSync(summary, { force: true });
});
const GOV = path.join(ROOT, "docs", "GOVERNANCE.md");
const original = fs.readFileSync(GOV);
try {
  fs.writeFileSync(GOV, `${original.toString("utf8")}\nA sentence a hand added.\n`);
  const summary = path.join(os.tmpdir(), `gendocs-gov-${process.pid}.md`);
  fs.rmSync(summary, { force: true });
  check("pr mode: a stale GOVERNANCE.md passes, and the would-be diff is in the job summary", () => {
    const r = run("check-governance-doc.mjs", { GITHUB_STEP_SUMMARY: summary });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const text = fs.readFileSync(summary, "utf8");
    assert.match(text, /docs\/GOVERNANCE\.md: what main will publish/);
    assert.match(text, /A sentence a hand added/);
  });
  check("CONTROL: strict mode, the same stale GOVERNANCE.md fails", () => {
    const r = run("check-governance-doc.mjs", { GENERATED_DOCS_MODE: "strict" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /have come apart/);
  });
  fs.rmSync(summary, { force: true });
} finally {
  fs.writeFileSync(GOV, original);
}

// 3b: the real case. A pull request adds a governance route and changes NO document.
const ROUTE = path.join(ROOT, "server", "routes", "governanceMode.ts");
const routeOriginal = fs.readFileSync(ROUTE);
try {
  fs.writeFileSync(ROUTE, `${routeOriginal.toString("utf8")}\napp.get("/api/governance/zz-probe", requireAuth, (_req, res) => res.json({}));\n`);
  const summary = path.join(os.tmpdir(), `gendocs-route-${process.pid}.md`);
  fs.rmSync(summary, { force: true });
  check("a PR that adds a governance route and changes no document passes the governance guard, and the diff names the route", () => {
    const r = run("check-governance-doc.mjs", { GITHUB_STEP_SUMMARY: summary });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(fs.readFileSync(summary, "utf8"), /zz-probe/);
  });
  check("CONTROL: the same route change with no regenerated document fails in strict mode", () => {
    const r = run("check-governance-doc.mjs", { GENERATED_DOCS_MODE: "strict" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
  });
  fs.rmSync(summary, { force: true });
} finally {
  fs.writeFileSync(ROUTE, routeOriginal);
}

// 4: idempotent.
check("the governance generator is idempotent: two runs write the same bytes", () => {
  const a = run("generate-governance-doc.mjs", {}, ["--stdout"]);
  const b = run("generate-governance-doc.mjs", {}, ["--stdout"]);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(a.stdout, b.stdout);
  assert.ok(a.stdout.length > 1000);
});

// 5: the workflow.
const wf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "generated-docs.yml"), "utf8");
check("the workflow runs on main, needs no secret but its deploy key, names no repository, and is where strict is set", () => {
  assert.match(wf, /branches: \["main"\]/);
  assert.match(wf, /contents: write/);
  assert.match(wf, /GENERATED_DOCS_MODE: strict/);
  // The one secret is the deploy key that lets the bot push to the protected main (1.3.40, DOCS_DEPLOY_KEY in
  // docs/FORK_RUNBOOK.md). Any other secret is still refused.
  assert.deepEqual(wf.match(/secrets\.[A-Z0-9_]+/g) ?? [], ["secrets.DOCS_DEPLOY_KEY"]);
  assert.doesNotMatch(wf, /Rieki777|village-os|railway/i);
  for (const g of ["governance", "economics", "token", "variables", "modules", "capabilities"]) {
    assert.match(wf, new RegExp(`generate-${g}-doc`));
  }
  assert.match(wf, /i18n:extract/);
});
check("the bot's own commit runs in its own concurrency group, so it cannot cancel the strict check of the run that pushed it", () => {
  const group = wf.match(/^concurrency:\n\s+group:\s*(.+)$/m)?.[1] ?? "";
  // The job skips its own commit by this message; the group must split on the same words.
  const skip = wf.match(/startsWith\(github\.event\.head_commit\.message, '([^']+)'\)/)?.[1];
  assert.ok(skip, "the job's own-commit skip");
  assert.ok(group.includes(`startsWith(github.event.head_commit.message, '${skip}')`), `group ${group} does not split on "${skip}"`);
  assert.notEqual(group.trim(), "generated-docs", "CONTROL: one shared group lets the bot's run cancel the committing run");
});
check("CONTROL: ci.yml never sets strict, because a merge commit is one bot commit older than its docs", () => {
  const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
  assert.doesNotMatch(ci, /GENERATED_DOCS_MODE:\s*strict/);
  assert.match(ci, /check-generated-docs-untouched\.mjs/);
});
// THE DOCS BOT'S COMMIT GETS NO ci RUN (the lead, 26 Nov 2026). ci.yml skips it with
// paths-ignore, so that list IS the rule: a path on it that a person can change would
// let a human commit land with no run, and a generated file missing from it would
// bring the full run back for every bot commit that touches it.
const ciYml = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
function pushPathsIgnore(text) {
  const push = text.match(/^on:\n  push:\n([\s\S]*?)^  pull_request:/m)?.[1] ?? "";
  const block = push.match(/^    paths-ignore:\n((?:      - .*\n)+)/m)?.[1] ?? "";
  return block.split("\n").filter(Boolean).map((l) => l.replace(/^      - /, "").trim());
}
check("ci.yml's push paths-ignore is exactly BOT_COMMIT_PATHS: the generated files and the fragments the fold deletes", () => {
  assert.deepEqual([...pushPathsIgnore(ciYml)].sort(), [...BOT_COMMIT_PATHS].sort());
  for (const g of GENERATED_FILES) assert.ok(BOT_COMMIT_PATHS.includes(generatedGlob(g)), g.path);
});
check("CONTROL: a person's file on the list, or a generated file off it, is caught", () => {
  const extra = ciYml.replace("      - client/src/locales/es.d/**\n", "      - client/src/locales/es.d/**\n      - client/src/App.tsx\n");
  assert.notDeepEqual([...pushPathsIgnore(extra)].sort(), [...BOT_COMMIT_PATHS].sort());
  const missing = ciYml.replace("      - docs/GOVERNANCE.md\n", "");
  assert.notDeepEqual([...pushPathsIgnore(missing)].sort(), [...BOT_COMMIT_PATHS].sort());
});
check("pull requests are never path-filtered: every pull_request run is whole", () => {
  const pr = ciYml.match(/^  pull_request:\n([\s\S]*?)^\S/m)?.[1] ?? "";
  assert.doesNotMatch(pr, /paths(-ignore)?:/);
});
check("the bot commits with BOT_COMMIT_SUBJECT, the subject isBotCommit and its own-commit skip read", () => {
  assert.ok(wf.includes(`commit -q -m "${BOT_COMMIT_SUBJECT}\n`), "generated-docs.yml's commit subject");
  assert.ok(wf.includes(`startsWith(github.event.head_commit.message, '${BOT_COMMIT_SUBJECT}')`));
});
// THE GREEN RUN CLOSES THE ISSUE THE RED RUN OPENED (the coordinator, 30 Nov 2026). #1990 stayed
// open about 14 hours across five green runs because closing it was left to a person.
function stepBlock(name) {
  const at = wf.indexOf(`- name: ${name}`);
  if (at < 0) return "";
  const next = wf.indexOf("\n      - name:", at + 1);
  return wf.slice(at, next < 0 ? undefined : next);
}
check("a green run closes the open failure issue, only when it owned the regeneration, by the same title the red run opens it with", () => {
  const close = stepBlock("Close the issue, main's docs are current again");
  const open = stepBlock("Open or update the issue");
  assert.ok(close, "generated-docs.yml has no step that closes the failure issue");
  assert.match(close, /if: success\(\) && steps\.commit\.outputs\.moved != 'true'/, "the close must wait for a whole green job, and leave a run that found main moved to the newer run");
  assert.match(close, /gh issue close "\$n" --reason completed --comment/);
  const titleOf = (block) => /title="([^"]+)"/.exec(block)?.[1];
  assert.ok(titleOf(open), "the opening step names its title");
  assert.strictEqual(titleOf(close), titleOf(open), "the close looks for a different title than the open writes, so it would never find the issue");
  assert.ok(wf.indexOf(close) < wf.indexOf(open), "the close step sits after Commit and before the failure step");
  assert.match(stepBlock("Commit"), /echo "pushed=\$\(git rev-parse --short HEAD\)" >> "\$GITHUB_OUTPUT"/, "Commit says which commit reached main, for the closing comment");
});
check("CONTROL: a close step that ran on any outcome, or looked for another title, is caught", () => {
  const close = stepBlock("Close the issue, main's docs are current again");
  assert.doesNotMatch(close.replace("if: success() && steps.commit.outputs.moved != 'true'", "if: always()"), /if: success\(\) && steps\.commit\.outputs\.moved != 'true'/);
  const titleOf = (block) => /title="([^"]+)"/.exec(block)?.[1];
  assert.notStrictEqual(titleOf(close.replace('title="Generated docs failed on main"', 'title="Generated docs failed"')), titleOf(stepBlock("Open or update the issue")));
});
check("every generator in the registry exists", () => {
  for (const g of GENERATED_FILES) if (g.generator.startsWith("scripts/")) assert.ok(fs.existsSync(path.join(ROOT, g.generator)), g.generator);
});

console.log(`\n${passed} check(s) passed`);
