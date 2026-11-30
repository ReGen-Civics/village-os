/**
 * verify-local.mjs's own proof: its step list comes from ci.yml, a step added
 * to ci.yml appears with nobody editing the runner, and a run keeps going past
 * a failure and says what it could not do.
 *
 * The step list is checked against an INDEPENDENT reading of ci.yml (a plain
 * line scan of the verify job's `- name:` and `- uses:` lines), so the runner's
 * own reader is not grading itself. The run-everything checks execute the real
 * script, copied into a scratch git repository with a fixture workflow, so a
 * step that edits the tree on purpose edits a throwaway tree and never this one
 * (the other self-tests read this one while this runs).
 *
 * Run: node scripts/verify-local.test.mjs
 */
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nodeArgv, selfTestFailures, windowsReason } from "./verify-local.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SCRIPT = path.join(HERE, "verify-local.mjs");
const CI = path.join(ROOT, ".github", "workflows", "ci.yml");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "verify-local-test-"));
let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
};
const run = (args, cwd = ROOT, script = SCRIPT) => {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const listJson = (args) => {
  const r = run(["--list", "--json", ...args]);
  assert.ok(r.status === 0 || r.status === 1, `--list exited ${r.status}:\n${r.out}`);
  return JSON.parse(r.out.slice(r.out.indexOf("{"), r.out.lastIndexOf("}") + 1));
};

/** The verify job's steps by a reading that shares no code with the runner. */
function independentSteps(yml) {
  const lines = yml.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => /^ {2}verify:\s*$/.test(l));
  assert.ok(start !== -1, "ci.yml has no `  verify:` job line");
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {2}[A-Za-z][\w-]*:\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const names = [];
  for (const l of lines.slice(start, end)) {
    const m = /^ {6}- (name|uses): (.+?)\s*$/.exec(l);
    if (m) names.push(m[1] === "name" ? m[2].replace(/^["']|["']$/g, "") : `Run ${m[2].replace(/\s+#.*$/, "")}`);
  }
  return names;
}

try {
  check("the step list is ci.yml's verify job, every step, in CI's order", () => {
    const want = independentSteps(fs.readFileSync(CI, "utf8"));
    assert.ok(want.length >= 40, `the independent reading found only ${want.length} steps, so it stopped matching`);
    const got = listJson([]);
    assert.deepStrictEqual(got.problems, [], `the reader reported problems with ci.yml: ${got.problems.join("; ")}`);
    assert.strictEqual(got.total, want.length);
    assert.deepStrictEqual(got.steps.map((s) => s.name), want);
  });

  check("a step added to a fixture ci.yml appears in its place, with its own command", () => {
    const yml = fs.readFileSync(CI, "utf8").replace(/\r\n/g, "\n");
    const anchor = yml.indexOf("      - name: Fork env audit");
    assert.ok(anchor !== -1, "ci.yml has no Fork env audit step to insert before");
    const fixture = path.join(scratch, "ci-plus-one.yml");
    fs.writeFileSync(fixture, `${yml.slice(0, anchor)}      - name: A guard added today\n        run: node scripts/a-guard-added-today.mjs --strict\n\n${yml.slice(anchor)}`);
    const base = listJson([]);
    const got = listJson(["--workflow", fixture]);
    assert.strictEqual(got.total, base.total + 1);
    const i = got.steps.findIndex((s) => s.name === "A guard added today");
    assert.ok(i !== -1, "the new step is not in the plan");
    assert.strictEqual(got.steps[i - 1].name, "Brand guard");
    assert.strictEqual(got.steps[i + 1].name, "Fork env audit");
    assert.strictEqual(got.steps[i].how, "node");
    assert.strictEqual(got.steps[i].command, "node scripts/a-guard-added-today.mjs --strict");
  });

  check("--fast keeps the static guards and skips install, typecheck, build, tests and what reads dist/", () => {
    const got = listJson(["--fast"]);
    const by = (name) => got.steps.find((s) => s.name === name);
    for (const name of ["Install", "Typecheck", "Typecheck tests", "Download the build", "Guard self-tests, all of them", "Bundle budget"]) {
      assert.strictEqual(by(name)?.how, "skip", `${name} was not skipped by --fast`);
      assert.match(by(name).reason, /^--fast/);
    }
    for (const name of ["Brand guard", "Tailwind palette ratchet", "Economics doc, narrative not stale"]) assert.strictEqual(by(name)?.how, "node", `${name} did not run under --fast`);
  });

  check("--base reaches the diff guards, with the flag each one parses", () => {
    const by = (got, name) => got.steps.find((s) => s.name === name).command;
    const got = listJson(["--base", "origin/some-train"]);
    assert.match(by(got, "Economics doc, narrative not stale"), /--base origin\/some-train$/);
    assert.match(by(got, "Generated docs are main's, not this pull request's"), /--base origin\/some-train$/);
    assert.match(by(got, "Migration numbers"), /--since origin\/some-train$/);
    assert.match(by(got, "Module validator, on every pull request"), /--diff=origin\/some-train/);
  });

  check("a run keeps going past a failure, puts the tree back, and never passes what it cannot run", () => {
    const repo = path.join(scratch, "repo");
    fs.mkdirSync(path.join(repo, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(repo, ".github", "workflows"), { recursive: true });
    fs.copyFileSync(SCRIPT, path.join(repo, "scripts", "verify-local.mjs"));
    fs.writeFileSync(path.join(repo, "tracked.txt"), "original\n");
    fs.writeFileSync(
      path.join(repo, ".github", "workflows", "ci.yml"),
      [
        "on: [pull_request]",
        "jobs:",
        "  verify:",
        "    runs-on: ubuntu-latest",
        "    steps:",
        "      - uses: actions/checkout@v9",
        "      - name: First guard",
        `        run: node -e "console.log('first guard ran')"`,
        "      - name: Failing guard",
        `        run: node -e "console.log('context line'); console.error('the reason it failed'); process.exit(3)"`,
        "      - name: A guard after the failure",
        `        run: node -e "if (process.argv[1] !== 'origin/a-train') process.exit(1)" origin/\${{ github.base_ref || 'main' }}`,
        "      - name: A shell block",
        "        run: |",
        '          echo "bash ran" >> "$GITHUB_STEP_SUMMARY"',
        '          test -s "$GITHUB_STEP_SUMMARY"',
        "      - name: A shell step that edits the tree",
        "        run: |",
        "          echo changed > tracked.txt",
        "          echo new > new.txt",
        "      - name: A guard that writes a file",
        `        run: node -e "require('fs').writeFileSync('left.txt', 'x')"`,
        "      - name: An unknown expression",
        "        run: node -e \"process.exit(0)\" ${{ github.something_new }}",
        "      - uses: some-org/new-action@v1",
        "      - name: Upload",
        "        uses: actions/upload-artifact@v9",
        "",
      ].join("\n"),
    );
    const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...a], { cwd: repo, encoding: "utf8" });
    assert.strictEqual(g("init", "-q").status, 0);
    assert.strictEqual(g("add", ".").status, 0);
    assert.strictEqual(g("commit", "-qm", "fixture").status, 0);

    const r = run(["--base", "origin/a-train"], repo, path.join(repo, "scripts", "verify-local.mjs"));
    assert.strictEqual(r.status, 1, `a run with failures exited ${r.status}:\n${r.out}`);
    const line = (name) => r.out.split("\n").find((l) => /^\[\s*\d+\/\d+\]/.test(l) && l.includes(name)) ?? "";
    assert.match(line("First guard"), /\bPASS\b/);
    assert.match(line("Failing guard"), /\bFAIL\b/);
    assert.match(line("A guard after the failure"), /\bPASS\b/, `the step after a failure did not run, or the base expression was not replaced:\n${r.out}`);
    assert.match(line("A shell block"), /\bPASS\b/, `the bash step failed:\n${r.out}`);
    assert.match(line("An unknown expression"), /\bFAIL\b.*github\.something_new/);
    assert.match(line("some-org/new-action"), /\bFAIL\b.*cannot reproduce/);
    assert.match(line("actions/checkout"), /\bSKIPPED\b/);
    assert.match(line("Upload"), /\bSKIPPED\b/);
    assert.match(r.out, /\| the reason it failed/, "the failure's own last lines were not printed");
    assert.match(r.out, /SKIPPED, and why:/);
    assert.match(r.out, /verify:local: 5 PASS, 3 FAIL.*2 SKIPPED, of 10 step\(s\)/, `wrong summary:\n${r.out}`);
    assert.strictEqual(fs.readFileSync(path.join(repo, "tracked.txt"), "utf8").replace(/\r/g, ""), "original\n", "the edited tracked file was not put back");
    assert.ok(!fs.existsSync(path.join(repo, "new.txt")), "the file the shell step created was not removed");
    assert.match(line("A shell step that edits the tree"), /put back the 2 file\(s\) it changed/);
    // A static guard is not watched: what it wrote is reported and left alone.
    assert.ok(fs.existsSync(path.join(repo, "left.txt")), "an unwatched step's file was removed");
    assert.match(r.out, /1 path\(s\) changed while the run went, outside the steps it watches[\s\S]*left\.txt/);
  });

  check("Windows-only signatures are recognised on Windows only, and a Windows path is not a CR", () => {
    assert.match(windowsReason("Error: spawnSync pnpm ENOENT", "win32"), /without a shell/);
    assert.match(windowsReason("expected 'a\\r' to equal 'a'", "win32"), /line endings/);
    assert.match(windowsReason("FAIL  x.test.mjs\n        (killed by signal SIGTERM)", "win32"), /kill signal/);
    assert.match(windowsReason(" FAIL  server/tagRelease.test.ts\nSyntaxError: Invalid or unexpected token", "win32"), /CRLF shebang/);
    assert.strictEqual(windowsReason("Error: spawnSync pnpm ENOENT", "linux"), null);
    assert.strictEqual(windowsReason("at C:\\repo\\scripts\\run-self-tests.mjs:12", "win32"), null);
    assert.strictEqual(windowsReason("  PASS  CRLF alone is not an edit\n  FAIL  a real one", "win32"), null, "a passing test's title is not evidence");
    // A known Windows failure is named only for its own file and its own failure text.
    const empty = "AssertionError: The input did not match the regular expression /1 finding\\(s\\) in 1 file\\(s\\)/. Input:\n        ''";
    assert.match(windowsReason(empty, "win32", "check-admin-affordances.test.mjs"), /import\.meta\.url/);
    assert.strictEqual(windowsReason(empty, "win32", "another.test.mjs"), null);
    assert.strictEqual(windowsReason("AssertionError: 2 findings, expected 1", "win32", "check-admin-affordances.test.mjs"), null);
    const fails = selfTestFailures("ok    a.test.mjs  fine\nFAIL  b.test.mjs  boom\n        b's reason\nok    c.test.mjs  fine\n");
    assert.deepStrictEqual(fails.map((f) => f.file), ["b.test.mjs"]);
    assert.match(fails[0].text, /b's reason/);
  });

  check("only a plain node command skips the shell; anything shell-shaped goes to bash", () => {
    assert.deepStrictEqual(nodeArgv(`node scripts/x.mjs --all --diff="origin/main"`), ["node", "scripts/x.mjs", "--all", "--diff=origin/main"]);
    assert.strictEqual(nodeArgv("node scripts/x.mjs | tee out"), null);
    assert.strictEqual(nodeArgv(`node -e "$X"`), null);
    assert.strictEqual(nodeArgv("pnpm build"), null);
  });
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`verify-local.test: ${passed} checks passed`);
