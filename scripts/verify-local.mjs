/**
 * `pnpm verify:local`: every step of ci.yml's `verify` job, run here, in CI's order.
 *
 * WHY THIS EXISTS. A release train kept needing several CI runs of 40 to 120
 * minutes each, because each run stopped at a DIFFERENT guard in `verify`: the
 * Tailwind palette ratchet, the guard self-tests, the economics narrative, the
 * raw SQL burn-down, the build-time guards. CI stops at the first red step, so
 * one run shows one failure. The coordinator ran guards by hand to get ahead of
 * it and still missed some, because a hand list is always shorter than the job.
 * This runs the whole job locally and does NOT stop at a failure: one command,
 * every failure, before the push.
 *
 * THE STEP LIST IS READ FROM ci.yml ON EVERY RUN. There is no list of steps in
 * this file. It reads the `verify` job's steps (name, run, if, env, uses) and
 * runs each `run:` the way the runner would, so a step added to ci.yml tomorrow
 * runs here tomorrow with nobody editing anything. What this file DOES hold is
 * how to stand in for CI-only context, keyed on what a step says rather than on
 * its name:
 *
 *   a `${{ }}` expression     replaced by its local value (EXPRESSIONS below). An
 *                             expression with no local value FAILS the step by
 *                             name; it is never dropped.
 *   the base ref              `--base <ref>`, default origin/main. A guard script
 *                             that reads GITHUB_BASE_REF is handed the ref with
 *                             the flag it parses (`--base` or `--since`), found
 *                             by reading the script, so a new diff guard gets it.
 *   GITHUB_STEP_SUMMARY,      files in this run's log folder, so a step that
 *   RUNNER_TEMP               writes to them works and nothing lands in the tree.
 *   `du -sk dist/public`      off Linux the filesystem is not ext4, so du is
 *                             answered by check-dist-budget.mjs's ext4 model,
 *                             which is what that script exists to be.
 *   CI's MySQL service        the job's TEST_DATABASE_URL points at a container
 *                             that is not here; the local .env's value is used.
 *   an action (`uses:`)       SKIPPED with its reason when it is one CI needs and
 *                             a local run does not (KNOWN_ACTIONS). Any other
 *                             action FAILS: an unknown step never passes quietly.
 *
 * A step that truly cannot run here is SKIPPED with the reason printed: one that
 * reads this CI run's own record from GitHub's API, one that needs a GitHub
 * token, and one that sets a GLOBAL MySQL setting (on CI that is a throwaway
 * container; here it is the server every worktree shares).
 *
 * WHAT IT IS NOT. It tests HEAD as it stands; CI's pull_request run tests HEAD
 * merged with main. The diff guards read COMMITS, so uncommitted work is not in
 * what they compare (the header says when the tree is dirty). It runs on your
 * Node, which on this project's dev boxes is three majors from CI's 22. And on
 * Windows, a failure whose output carries a known Windows-only signature (CRLF
 * line endings, a spawn without a shell, a kill signal, a locked file), or that
 * matches a failure already traced to Windows (KNOWN_WINDOWS_FAILURES), is shown
 * as "FAIL (Windows only?)" with that reason. It is still a FAIL and still sets
 * the exit code: a guess about the platform is not a pass.
 *
 * THE TREE IS PUT BACK. CI's checkout is thrown away after the job, so a step may
 * edit it: check-post-fold.mjs --fold folds client/src/locales in place, and a
 * lane that then committed the folded en.po would fail the generated-docs guard.
 * So every step that can write (install, typecheck, build, test, tooling, a
 * shell block) is watched: `git status` and the bytes of each dirty file before
 * it, and after it whatever it changed is put back, its own version copied into
 * the log folder first, so nothing is lost either way. The static guards only
 * read, and two `git status` calls each would cost --fast most of its time, so
 * they are not watched; the end of the run lists anything that changed outside
 * a watched step and leaves it alone (it may be your own edit). Editing the
 * worktree DURING a watched step is the one way to lose a change to this, and
 * the copy in the log folder is there for that.
 *
 * Usage:
 *   pnpm verify:local                   every step
 *   pnpm verify:local --fast            static guards only: no install, typecheck,
 *                                       build, test, or step that measures the build
 *   pnpm verify:local --only <pattern>  steps whose name or command matches (a
 *                                       case-insensitive regex; repeatable)
 *   pnpm verify:local --base <ref>      what diff guards compare with (origin/main)
 *   pnpm verify:local --list [--json]   print the plan and run nothing
 *   pnpm verify:local --verbose         stream each step's output as it runs
 *   --workflow <file> --job <name>      another workflow or job (the self-test)
 *
 * Exit 0 when no step failed, 1 when any did, 2 on bad usage or a workflow it
 * cannot read. Self-test: node scripts/verify-local.test.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIN = process.platform === "win32";

// ── Reading the workflow: a targeted line reader, not a YAML dependency ─────
//
// This repository refuses new dependencies (scripts/module-facts.mjs reads the
// same file the same way). The shape read here is a job's keys and its steps'
// keys at known depths. Anything it does not understand is reported as a
// problem, never skipped: a step key it cannot interpret fails that step.

const noise = (l) => l.trim() === "" || /^\s*#/.test(l);
const indentOf = (l) => /^ */.exec(l)[0].length;

function unquote(raw) {
  const v = raw.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    return v.slice(1, -1).replace(/\\(["\\nt])/g, (_, c) => ({ n: "\n", t: "\t" })[c] ?? c);
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  return v.replace(/\s+#.*$/, "");
}

/** A `|` or `>` block scalar's text, from its child lines. */
function blockScalar(children, style, chomp) {
  const first = children.find((l) => l.trim() !== "");
  if (!first) return "";
  const ci = indentOf(first);
  const body = children.map((l) => (l.trim() === "" ? "" : l.slice(ci)));
  while (body.length && body[body.length - 1] === "") body.pop();
  const end = chomp === "-" ? "" : "\n";
  if (style === "|") return body.join("\n") + end;
  // Folded: two plain lines join with a space, a blank line is a newline, and
  // a more-indented line keeps its own line (YAML 1.2, 8.1.3).
  let out = "";
  let prev = null;
  let blanks = 0;
  for (const line of body) {
    if (line === "") {
      blanks += 1;
      continue;
    }
    const more = /^\s/.test(line);
    if (prev === null) out += "\n".repeat(blanks);
    else if (prev === "text" && !more) out += blanks ? "\n".repeat(blanks) : " ";
    else out += "\n".repeat(blanks + 1);
    out += line;
    prev = more ? "more" : "text";
    blanks = 0;
  }
  return out + end;
}

/** The keys of a mapping at `indent` within lines[a, b), each with its value. */
function readMapping(lines, a, b, indent, problems) {
  const out = new Map();
  for (let i = a; i < b; i++) {
    const l = lines[i];
    if (noise(l) || indentOf(l) !== indent) continue;
    const m = /^\s*([A-Za-z_][\w-]*):(?:[ \t]+(.*?))?\s*$/.exec(l);
    if (!m) {
      problems.push(`line ${i + 1}: expected a key, read "${l.trim()}"`);
      continue;
    }
    let j = i + 1;
    while (j < b && (lines[j].trim() === "" || indentOf(lines[j]) > indent)) j++;
    const children = lines.slice(i + 1, j);
    const raw = m[2] ?? "";
    const block = /^([|>])([-+]?)\d?\s*(#.*)?$/.exec(raw);
    let value;
    if (block) value = blockScalar(children, block[1], block[2]);
    else if (raw === "" || raw.startsWith("#")) {
      // Read in place, not from a slice, so a nested key's line is the file's.
      // A sequence (steps:, ports:) is left for its reader; readJob walks steps.
      const first = children.find((c) => !noise(c));
      if (!first) value = "";
      else if (/^\s*-(\s|$)/.test(first)) value = { sequence: true };
      else value = readMapping(lines, i + 1, j, indentOf(first), problems);
    } else {
      const more = children.filter((c) => !noise(c)).map((c) => c.trim());
      value = unquote([raw, ...more].join(" "));
    }
    out.set(m[1], { value, line: i + 1 });
  }
  return out;
}

const STEP_KEYS = new Set(["name", "id", "if", "uses", "with", "run", "env", "shell", "continue-on-error", "timeout-minutes"]);

/**
 * One job of a workflow: its env, its timeout, whether it has services, and its
 * steps in order. `{ error }` when the job or its steps cannot be found.
 */
export function readJob(yml, jobName) {
  const lines = yml.replace(/\r\n?/g, "\n").split("\n");
  const problems = [];
  const jobsAt = lines.findIndex((l) => /^jobs:\s*(#.*)?$/.test(l));
  if (jobsAt === -1) return { error: "the workflow has no top-level jobs: key" };
  let jobsEnd = lines.length;
  for (let i = jobsAt + 1; i < lines.length; i++) {
    if (!noise(lines[i]) && indentOf(lines[i]) === 0) {
      jobsEnd = i;
      break;
    }
  }
  const firstJob = lines.slice(jobsAt + 1, jobsEnd).find((l) => !noise(l));
  if (!firstJob) return { error: "jobs: is empty" };
  const jobs = readMapping(lines, jobsAt + 1, jobsEnd, indentOf(firstJob), problems);
  const header = jobs.get(jobName);
  if (!header || !(header.value instanceof Map)) {
    return { error: `no job named "${jobName}" (jobs here: ${[...jobs.keys()].join(", ") || "none"})` };
  }
  const job = header.value;
  const stepsEntry = job.get("steps");
  if (!stepsEntry) return { error: `job "${jobName}" has no steps:` };

  // The steps are a sequence, which readMapping does not read: walk it here.
  const at = stepsEntry.line - 1;
  const keyIndent = indentOf(lines[at]);
  let end = at + 1;
  while (end < lines.length && (lines[end].trim() === "" || indentOf(lines[end]) > keyIndent)) end++;
  const body = lines.slice(at + 1, end);
  const firstItem = body.find((l) => !noise(l));
  if (!firstItem || !/^\s*-\s/.test(firstItem)) return { error: `job "${jobName}" steps: is not a list` };
  const itemIndent = indentOf(firstItem);
  const starts = [];
  body.forEach((l, k) => {
    if (indentOf(l) === itemIndent && /^\s*-\s/.test(l)) starts.push(k);
  });
  const steps = starts.map((s, n) => {
    const e = n + 1 < starts.length ? starts[n + 1] : body.length;
    const item = body.slice(s, e);
    item[0] = item[0].replace(/^(\s*)-\s/, "$1  ");
    const keys = readMapping(item, 0, item.length, itemIndent + 2, problems);
    const get = (k) => {
      const v = keys.get(k)?.value;
      return typeof v === "string" ? v : undefined;
    };
    const env = keys.get("env")?.value;
    return {
      n: n + 1,
      line: at + 2 + s,
      name: get("name"),
      id: get("id"),
      if: get("if"),
      uses: get("uses"),
      with: keys.get("with")?.value instanceof Map ? keys.get("with").value : new Map(),
      run: get("run"),
      shell: get("shell"),
      continueOnError: get("continue-on-error") === "true",
      env: env instanceof Map ? new Map([...env].map(([k, v]) => [k, String(v.value)])) : new Map(),
      unknownKeys: [...keys.keys()].filter((k) => !STEP_KEYS.has(k)),
    };
  });
  const named = body.filter((l) => /^\s*-\s+name:/.test(l) && indentOf(l) === itemIndent).length;
  if (named !== steps.filter((s) => s.name !== undefined).length) {
    problems.push(`read ${steps.filter((s) => s.name).length} named steps where the text has ${named}`);
  }
  const jobEnv = job.get("env")?.value;
  return {
    steps,
    problems,
    env: jobEnv instanceof Map ? new Map([...jobEnv].map(([k, v]) => [k, String(v.value)])) : new Map(),
    timeoutMinutes: Number(job.get("timeout-minutes")?.value) || null,
    hasServices: job.has("services"),
  };
}

// ── Standing in for CI ───────────────────────────────────────────────────────

/** `${{ expr }}` → its local value. Unlisted expressions fail their step by name. */
const EXPRESSIONS = [
  [/^github\.base_ref(\s*\|\|\s*'[^']*')?$/, (c) => c.baseBranch],
  [/^github\.event\.pull_request\.number$/, () => ""], // no pull request locally
  [/^github\.event\.pull_request\.base\.sha$/, (c) => c.baseSha],
  [/^github\.sha$/, (c) => c.headSha],
  [/^github\.workspace$/, (c) => c.root],
  [/^github\.event_name$/, () => "pull_request"],
  [/^runner\.temp$/, (c) => c.runnerTemp],
];
const NEEDS_TOKEN = /^(github\.token|secrets\.)/;

/** Actions CI needs and a local run does not, with what stands in for each. */
const KNOWN_ACTIONS = {
  "actions/checkout": (c) => `CI's checkout. Here the tree is your worktree at ${c.headShort}; base ${c.base} ${c.baseSha ? `is ${c.baseSha.slice(0, 8)}` : "DOES NOT RESOLVE (git fetch origin main)"}`,
  "pnpm/action-setup": () => "CI installs pnpm from package.json's packageManager; this run uses the pnpm on your PATH",
  "actions/setup-node": (c, step) => {
    const want = step.with.get("node-version")?.value;
    const have = process.versions.node.split(".")[0];
    return `CI installs Node ${want ?? "(unstated)"}; this run is Node ${process.versions.node}${want && String(want) !== have ? ", a different major, so a result can differ" : ""}`;
  },
  "actions/upload-artifact": () => "uploads a CI artifact; there is nothing to upload locally",
  "actions/download-artifact": () => "downloads a CI artifact from another job; nothing to fetch locally",
  "actions/cache": () => "CI's dependency cache; a local tree keeps its own",
};

function resolveExpressions(text, ctx) {
  const unresolved = [];
  let token = false;
  const out = text
    .replace(/origin\/\$\{\{\s*github\.base_ref(?:\s*\|\|\s*'[^']*')?\s*\}\}/g, () => ctx.base)
    .replace(/\$\{\{\s*([\s\S]*?)\s*\}\}/g, (all, expr) => {
      if (NEEDS_TOKEN.test(expr)) {
        token = true;
        return "";
      }
      for (const [re, fn] of EXPRESSIONS) if (re.test(expr)) return fn(ctx);
      unresolved.push(expr);
      return all;
    });
  return { text: out, unresolved, token };
}

/** A single-line `node ...` command as argv, or null when it needs a shell. */
export function nodeArgv(cmd) {
  const line = cmd.trim();
  if (line.includes("\n")) return null;
  const out = [];
  let cur = "";
  let has = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" || ch === '"') {
      const close = line.indexOf(ch, i + 1);
      if (close === -1) return null;
      const inner = line.slice(i + 1, close);
      if (ch === '"' && /[$`\\]/.test(inner)) return null;
      cur += inner;
      has = true;
      i = close;
    } else if (/\s/.test(ch)) {
      if (has) out.push(cur);
      cur = "";
      has = false;
    } else if (/[|&;<>()$`\\*?[\]{}~#!]/.test(ch)) return null;
    else {
      cur += ch;
      has = true;
    }
  }
  if (has) out.push(cur);
  return out[0] === "node" && out.length > 1 ? out : null;
}

/** What a guard script spawns that makes it more than a static read (a quoted name, as spawn takes it). */
const HEAVY = [
  [/vitest\.mjs|["'`]vitest["'`]/, "test", "runs vitest"],
  [/["'`](pnpm|npx|npm)["'`]/, "tooling", "spawns pnpm or npx"],
  [/["'`]tsc["'`]/, "typecheck", "runs the TypeScript compiler"],
];

function scriptSource(rel, root) {
  try {
    return fs.readFileSync(path.join(root, rel), "utf8");
  } catch {
    return null;
  }
}

/** What kind of step a run is, read off its command. --fast keeps "guard". */
function categorize(run, root) {
  if (/\b(pnpm|npm)\s+(install|ci)\b/.test(run)) return { category: "install" };
  if (/\bpnpm\s+(run\s+)?check\b|\btsc\b/.test(run)) return { category: "typecheck" };
  if (/\bpnpm\s+(run\s+)?build\b/.test(run)) return { category: "build" };
  if (/\.test\.mjs\b|run-self-tests|\bvitest\b|\bpnpm\s+(run\s+)?test\b/.test(run)) return { category: "test" };
  for (const m of run.matchAll(/\bnode\s+(scripts\/[\w./-]+\.mjs)/g)) {
    const src = scriptSource(m[1], root) ?? "";
    for (const [re, category, why] of HEAVY) if (re.test(src)) return { category, detail: `${m[1]} ${why}` };
  }
  return { category: "guard" };
}

/**
 * How each step will run here: `{ how: "node" | "bash" | "skip" | "cannot", ... }`.
 * Pure apart from reading the scripts a step names, so --list and the self-test
 * can show the plan without running anything.
 */
export function planSteps(job, ctx) {
  const buildIds = new Set();
  return job.steps.map((step) => {
    const display = step.name ?? (step.uses ? `Run ${step.uses}` : `step ${step.n}`);
    const base = { step, display, notes: [], category: "setup" };
    if (step.unknownKeys.length) {
      return { ...base, how: "cannot", reason: `has ${step.unknownKeys.join(", ")}, which verify:local does not interpret; teach scripts/verify-local.mjs` };
    }
    if (step.uses) {
      const action = step.uses.split("@")[0];
      // CI builds once in its `build` job and verify downloads that dist/ (#1944). Here there
      // is no artifact, so the download is where this tree builds its own dist/, exactly as
      // verify used to run `pnpm build` at that point.
      if (action === "actions/download-artifact" && step.with?.get?.("path")?.value === "dist") {
        if (step.id) buildIds.add(step.id);
        const plan = { ...base, command: "pnpm build", env: new Map(), category: "build", isBuild: true, needsBuild: false };
        if (ctx.fast) return { ...plan, how: "skip", reason: "--fast: build step (CI downloads the build job's dist/; here it is built)", fastSkip: true };
        return { ...plan, how: "bash", notes: ["CI downloads the build job's dist/; here the tree builds its own"] };
      }
      const known = KNOWN_ACTIONS[action];
      return known
        ? { ...base, how: "skip", reason: known(ctx, step) }
        : { ...base, how: "cannot", reason: `runs the action ${step.uses}, which verify:local cannot reproduce; run its equivalent by hand or add it to KNOWN_ACTIONS` };
    }
    if (step.run === undefined) return { ...base, how: "cannot", reason: "has neither run: nor uses:" };
    if (step.shell && step.shell !== "bash") return { ...base, how: "cannot", reason: `runs under shell: ${step.shell}; verify:local runs bash` };

    const env = new Map();
    const unresolved = [];
    let token = false;
    for (const [k, v] of step.env) {
      const r = resolveExpressions(v, ctx);
      env.set(k, r.text);
      unresolved.push(...r.unresolved);
      token ||= r.token;
    }
    const r = resolveExpressions(step.run, ctx);
    unresolved.push(...r.unresolved);
    token ||= r.token;
    const command = r.text;
    const { category, detail } = categorize(command, ctx.root);
    const needsBuild =
      [...(step.if ?? "").matchAll(/steps\.([\w-]+)\./g)].some((m) => buildIds.has(m[1])) || /(^|[\s"'=])dist\//.test(command);
    if (category === "build" && step.id) buildIds.add(step.id);
    const plan = { ...base, command, env, category, detail, needsBuild, isBuild: category === "build" };

    if (/check-dist-artifact\.mjs/.test(command) && !/--write\b/.test(command)) {
      return { ...plan, how: "skip", reason: "checks the CI artifact's receipt against this run; here dist/ is this tree's own build" };
    }
    if (/\$GITHUB_RUN_ID|\$\{?GITHUB_RUN_ATTEMPT|\bgh\s+api\b/.test(command)) {
      return { ...plan, how: "skip", reason: "reads this CI run's own record from GitHub's API; verify:local prints its own summary at the end" };
    }
    if (token) return { ...plan, how: "skip", reason: "needs a GitHub token (github.token or a secret), which a local run does not have" };
    if (/\bSET\s+GLOBAL\b/i.test(command)) {
      return { ...plan, how: "skip", reason: "sets a GLOBAL setting on CI's throwaway MySQL container; here that server is shared by every worktree, so it is left alone" };
    }
    if (unresolved.length) {
      return { ...plan, how: "cannot", reason: `uses \${{ ${unresolved[0]} }}, which has no local value; add one to EXPRESSIONS in scripts/verify-local.mjs` };
    }
    if (category === "install" && ctx.nodeModulesLink) {
      return { ...plan, how: "skip", reason: `node_modules is a link to a shared store (${ctx.nodeModulesLink}); installing here would change it for every worktree that shares it` };
    }
    if (ctx.fast && (category !== "guard" || needsBuild)) {
      const why = needsBuild && category === "guard" ? "measures the build" : `${category} step${detail ? `: ${detail}` : ""}`;
      return { ...plan, how: "skip", reason: `--fast: ${why}`, fastSkip: true };
    }

    const argv = nodeArgv(command);
    if (argv) {
      const script = /^scripts\/[\w.-]+\.mjs$/.test(argv[1]) ? argv[1] : null;
      const src = script ? scriptSource(script, ctx.root) : null;
      if (src && /GITHUB_BASE_REF/.test(src) && !argv.includes("--base") && !argv.includes("--since")) {
        const flag = src.includes('"--base"') ? "--base" : src.includes('"--since"') ? "--since" : null;
        if (flag) {
          argv.push(flag, ctx.base);
          plan.notes.push(`given ${flag} ${ctx.base}`);
        } else if (ctx.base.startsWith("origin/")) {
          env.set("GITHUB_BASE_REF", ctx.baseBranch);
          plan.notes.push(`given GITHUB_BASE_REF=${ctx.baseBranch}`);
        } else plan.notes.push(`reads GITHUB_BASE_REF and takes no flag, so it compared with its own default, not ${ctx.base}`);
      }
      return { ...plan, how: "node", argv };
    }
    return { ...plan, how: "bash" };
  });
}

// ── Windows ──────────────────────────────────────────────────────────────────

const WINDOWS_SIGNS = [
  [/spawn(?:Sync)? \S+ (?:ENOENT|EINVAL)|spawn EINVAL|is not recognized as an internal or external command/, "a child process spawned without a shell, which Windows cannot do for pnpm.cmd, npx.cmd or a script"],
  [/\\r(?![A-Za-z0-9_])|\r(?!\n)/, "line endings: core.autocrlf checks files out with CRLF here, and CI's checkout is LF"],
  [/SyntaxError: Invalid or unexpected token/, "a CRLF shebang: vitest cannot import a script whose first line core.autocrlf turned into #!...\\r"],
  [/\bSIG(?:TERM|KILL|INT|HUP)\b|killed by signal|kill ESRCH/, "a kill signal: Windows has no POSIX signals, so a kill ends a process without one"],
  [/\bE(?:BUSY|PERM)\b[^\n]*\b(?:unlink|rmdir|rename|scandir|open)\b/, "a locked file: Windows will not delete or rename a file that is still open"],
];

/**
 * Self-tests whose failure on Windows was traced to the platform and whose
 * output carries no signature of it, each matched on its own failure text so a
 * different failure of the same file is not excused. Diagnosed 2026-11-28 on
 * b2b14cf0, whose parent's ci run (5b9e670c) passed both on Linux. Not fixed
 * here: this list only names them.
 */
const KNOWN_WINDOWS_FAILURES = [
  {
    file: "check-admin-affordances.test.mjs",
    out: /1 finding\\\(s\\\) in 1 file\\\(s\\\)\/\. Input:\s*''/,
    why: "check-admin-affordances.mjs runs main() only when import.meta.url equals `file://${process.argv[1]}`, which a Windows path never does, so the spawned guard prints nothing",
  },
  {
    file: "check-generated-docs-untouched.test.mjs",
    out: /group .* does not split on/,
    why: "line endings: the test reads generated-docs.yml with /^concurrency:\\n/, which a CRLF checkout never matches",
  },
];

/** The Windows-only reason a failure's output suggests, or null. `file` names a failing self-test. */
export function windowsReason(out, platform = process.platform, file = null) {
  if (platform !== "win32") return null;
  const known = KNOWN_WINDOWS_FAILURES.find((k) => k.file === file && k.out.test(out));
  if (known) return `${known.why} (a known Windows failure)`;
  for (const [re, why] of WINDOWS_SIGNS) {
    const m = re.exec(out);
    if (m) return `${why} (output: "${m[0].replace(/\r/g, "\\r").trim()}")`;
  }
  return null;
}

/** Failing files in scripts/run-self-tests.mjs output, each with its own lines. */
export function selfTestFailures(out) {
  const lines = out.split("\n");
  const fails = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^FAIL {2}(\S+\.test\.mjs)\b/.exec(lines[i]);
    if (!m) continue;
    const block = [lines[i]];
    while (i + 1 < lines.length && /^ {8}/.test(lines[i + 1])) block.push(lines[++i]);
    fails.push({ file: m[1], text: block.join("\n") });
  }
  return fails;
}

// ── Running ──────────────────────────────────────────────────────────────────

function git(args) {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim() };
}

function findBash() {
  if (!WIN) return "bash";
  // Not `bash` off PATH: on Windows that can be WSL's, a different machine. Git's
  // own bin/bash.exe puts Git's /usr/bin (find, awk, du, stat) first on PATH.
  const exec = git(["--exec-path"]).out;
  const gitRoot = exec ? path.resolve(exec, "..", "..", "..") : "C:/Program Files/Git";
  for (const c of [path.join(gitRoot, "bin", "bash.exe"), path.join(gitRoot, "usr", "bin", "bash.exe")]) {
    if (fs.existsSync(c)) return c;
  }
  return "bash";
}

/** Functions defined before a bash step off Linux. Each announces itself on stderr. */
const PRELUDE_OFF_LINUX = `
du() {
  if [ "$#" -eq 2 ] && [ "$1" = "-sk" ] && [ "$2" = "dist/public" ]; then
    echo "verify:local: du -sk dist/public answered by scripts/check-dist-budget.mjs's ext4 model (this filesystem is not ext4)" >&2
    printf '%s\\t%s\\n' "$(GITHUB_STEP_SUMMARY= node scripts/check-dist-budget.mjs --json --report | sed -n 's/.*"blockChargedKb": *\\([0-9]*\\).*/\\1/p')" "$2"
  else
    command du "$@"
  fi
}
`;

let current = null;

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (WIN) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

function runProcess(cmd, args, { env, timeoutMs, verbose }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const chunks = [];
    const child = spawn(cmd, args, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: !WIN, windowsHide: true });
    current = child;
    const take = (d) => {
      chunks.push(d);
      if (verbose) process.stdout.write(d);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    const done = (code, signal, extra = "") => {
      clearTimeout(timer);
      current = null;
      resolve({ code, signal, timedOut, ms: Date.now() - started, out: Buffer.concat(chunks).toString("utf8") + extra });
    };
    child.on("error", (e) => done(1, null, `\nverify:local could not start ${cmd}: ${e.message}`));
    child.on("close", (code, signal) => done(code, signal));
  });
}

/** `git status` plus the bytes of every dirty or untracked file. */
function snapshotTree() {
  const r = spawnSync("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  const parts = r.stdout.toString("utf8").split("\0");
  const state = new Map();
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    state.set(parts[i].slice(3), parts[i].slice(0, 2));
    if (/^[RC]/.test(parts[i])) i++; // a rename's next entry is its old path
  }
  const content = new Map();
  for (const p of state.keys()) {
    try {
      content.set(p, fs.readFileSync(path.join(ROOT, p)));
    } catch {
      content.set(p, null);
    }
  }
  return { state, content };
}

/**
 * The paths whose status or bytes differ between two snapshots: "new" (an
 * untracked file that was not there), "clean" (a tracked file that was clean, so
 * the index holds it exactly) or "dirty" (it was already changed, so the
 * snapshot holds it).
 */
function changedPaths(before, after) {
  const changed = [];
  for (const p of new Set([...before.state.keys(), ...after.state.keys()])) {
    const was = before.content.get(p);
    const now = after.content.get(p) ?? (fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null);
    if (!before.state.has(p)) changed.push({ p, kind: after.state.get(p) === "??" ? "new" : "clean" });
    else if (before.state.get(p) !== after.state.get(p) || !(was === null ? now === null : now !== null && was.equals(now))) {
      changed.push({ p, kind: "dirty" });
    }
  }
  return changed;
}

/** Put back what a step changed, after copying the step's version into backupDir. */
function restoreChanges(before, changed, backupDir) {
  for (const { p } of changed) {
    const src = path.join(ROOT, p);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(backupDir, ...p.split("/"));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  const failed = [];
  const clean = changed.filter((c) => c.kind === "clean").map((c) => c.p);
  for (let i = 0; i < clean.length; i += 100) {
    if (!git(["checkout", "--", ...clean.slice(i, i + 100)]).ok) failed.push(...clean.slice(i, i + 100));
  }
  for (const { p, kind } of changed) {
    const abs = path.join(ROOT, p);
    try {
      if (kind === "new") fs.rmSync(abs, { force: true });
      if (kind === "dirty") {
        const was = before.content.get(p);
        if (was === null) fs.rmSync(abs, { force: true });
        else {
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, was);
        }
      }
    } catch {
      failed.push(p);
    }
  }
  return { changed: changed.map((c) => c.p), failed };
}

function evaluateIf(expr, results) {
  if (!expr) return { run: true, notes: [] };
  const inner = expr.trim().replace(/^\$\{\{\s*/, "").replace(/\s*\}\}$/, "");
  const notes = [];
  for (const t of inner.split(/\s*&&\s*/)) {
    if (/^(!\s*cancelled\(\)|always\(\)|success\(\))$/.test(t)) continue;
    const m = /^steps\.([\w-]+)\.(outcome|conclusion)\s*==\s*'(\w+)'$/.exec(t);
    if (m) {
      const r = results.get(m[1]);
      if (!r || r.status === "SKIPPED") {
        notes.push(`step ${m[1]} did not run in this pass`);
        continue;
      }
      const outcome = r.status === "PASS" ? "success" : "failure";
      if (outcome !== m[3]) return { run: false, reason: `runs only when step ${m[1]} is ${m[3]}, and it was ${outcome} (CI skips it then too)` };
      continue;
    }
    notes.push(`its condition (${t}) is not evaluated locally, so it ran`);
  }
  return { run: true, notes };
}

const secs = (ms) => (ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60000)}m${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}s`);
const tail = (out, n = 15) => out.replace(/\r\n/g, "\n").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-n);
/** Forward slashes: Node and Git's bash both read C:/x/y, and bash mangles a backslash. */
const fwd = (p) => p.split(path.sep).join("/");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

function localValue(key) {
  if (process.env[key]) return { value: process.env[key], from: "your environment" };
  try {
    const m = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)$`, "m").exec(fs.readFileSync(path.join(ROOT, ".env"), "utf8"));
    if (m) return { value: unquote(m[1]), from: ".env" };
  } catch {
    /* no .env */
  }
  return null;
}

function parseArgs(argv) {
  const o = { fast: false, only: [], base: "origin/main", list: false, json: false, verbose: false, workflow: ".github/workflows/ci.yml", job: "verify" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, undefined];
    const value = () => {
      const v = inline ?? argv[++i];
      if (v === undefined || v === "") throw new Error(`${flag} needs a value`);
      return v;
    };
    if (flag === "--fast") o.fast = true;
    else if (flag === "--list") o.list = true;
    else if (flag === "--json") o.json = true;
    else if (flag === "--verbose" || flag === "-v") o.verbose = true;
    else if (flag === "--only") o.only.push(value());
    else if (flag === "--base") o.base = value();
    else if (flag === "--workflow") o.workflow = value();
    else if (flag === "--job") o.job = value();
    else throw new Error(`unknown argument ${a}`);
  }
  return o;
}

export async function main(argv) {
  let o;
  try {
    o = parseArgs(argv);
  } catch (e) {
    console.error(`verify:local: ${e.message}\nusage: pnpm verify:local [--fast] [--only <pattern>] [--base <ref>] [--list [--json]] [--verbose]`);
    return 2;
  }
  const wfPath = path.resolve(ROOT, o.workflow);
  let yml;
  try {
    yml = fs.readFileSync(wfPath, "utf8");
  } catch {
    console.error(`verify:local: cannot read ${o.workflow}. Without it there is no step list, and that is a failure, not an empty run.`);
    return 2;
  }
  const job = readJob(yml, o.job);
  if (job.error || !job.steps.length) {
    console.error(`verify:local: cannot read the ${o.job} job of ${o.workflow}: ${job.error ?? "it has no steps"}`);
    return 2;
  }

  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-local-"));
  const runnerTemp = path.join(logDir, "runner-temp");
  fs.mkdirSync(runnerTemp);
  const baseSha = git(["rev-parse", "--verify", "--quiet", `${o.base}^{commit}`]).out || null;
  const headSha = git(["rev-parse", "HEAD"]).out;
  let nodeModulesLink = null;
  try {
    if (fs.lstatSync(path.join(ROOT, "node_modules")).isSymbolicLink()) nodeModulesLink = fs.readlinkSync(path.join(ROOT, "node_modules"));
  } catch {
    /* no node_modules: the Install step makes one */
  }
  const ctx = {
    root: ROOT,
    base: o.base,
    baseBranch: o.base.replace(/^origin\//, ""),
    baseSha,
    headSha,
    headShort: headSha.slice(0, 8),
    runnerTemp: fwd(runnerTemp),
    fast: o.fast,
    nodeModulesLink,
  };
  let plans = planSteps(job, ctx);
  const total = plans.length;
  if (o.only.length) {
    const res = o.only.map((p) => {
      try {
        return new RegExp(p, "i");
      } catch {
        return new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      }
    });
    plans = plans.filter((p) => res.some((re) => re.test(p.display) || re.test(p.command ?? p.step.uses ?? "")));
    if (!plans.length) {
      console.error(`verify:local: no step of ${o.job} matches --only ${o.only.join(", ")}`);
      return 2;
    }
  }

  if (o.list) {
    if (o.json) {
      const rows = plans.map((p) => ({ n: p.step.n, name: p.display, how: p.how, category: p.category, command: p.how === "node" ? p.argv.join(" ") : (p.command ?? null), reason: p.reason ?? null, notes: p.notes }));
      console.log(JSON.stringify({ workflow: o.workflow, job: o.job, total, problems: job.problems, steps: rows }, null, 2));
    } else {
      console.log(`${o.workflow}, job ${o.job}: ${total} steps${o.only.length ? `, ${plans.length} selected` : ""}`);
      for (const p of plans) {
        const what = p.how === "node" ? p.argv.join(" ") : p.how === "bash" ? `bash: ${p.command.trim().split("\n")[0]}${p.command.trim().includes("\n") ? " ..." : ""}` : `${p.how === "skip" ? "SKIPPED" : "FAIL"}: ${p.reason}`;
        console.log(`[${String(p.step.n).padStart(2)}] ${p.display}\n       ${what}`);
      }
      for (const pr of job.problems) console.log(`problem: ${pr}`);
    }
    return job.problems.length ? 1 : 0;
  }

  // Header: what this run is measured against.
  const before = snapshotTree();
  const dirty = before ? before.state.size : 0;
  const ciNode = job.steps.find((s) => s.uses?.startsWith("actions/setup-node"))?.with.get("node-version")?.value;
  const env = { ...process.env, CI: "true", GITHUB_STEP_SUMMARY: fwd(path.join(logDir, "step-summary.md")), RUNNER_TEMP: fwd(runnerTemp), GITHUB_WORKSPACE: fwd(ROOT) };
  const dbNotes = [];
  for (const [k, raw] of job.env) {
    const v = resolveExpressions(raw, ctx).text;
    if (job.hasServices && /@(127\.0\.0\.1|localhost)(:\d+)?\//.test(v)) {
      const local = localValue(k);
      if (local) env[k] = local.value;
      else delete env[k];
      dbNotes.push(`${k} ${local ? `from ${local.from}` : "NOT SET here (steps that need it fail, as they would in CI without one)"}; CI points it at its own MySQL service`);
    } else env[k] = v;
  }
  console.log(`verify:local: the ${o.job} job of ${o.workflow}, ${total} steps in CI's order${o.only.length ? `, ${plans.length} selected by --only` : ""}${o.fast ? ", --fast" : ""}`);
  console.log(`  head   ${ctx.headShort} on ${git(["rev-parse", "--abbrev-ref", "HEAD"]).out}${dirty ? `, ${dirty} uncommitted path(s): the diff guards read commits and do not see them` : ", clean tree"}`);
  console.log(`  base   ${o.base} ${baseSha ? `= ${baseSha.slice(0, 8)} ${git(["log", "-1", "--format=%s (%cr)", baseSha]).out}` : "DOES NOT RESOLVE: run git fetch origin main, or pass --base"}`);
  console.log(`  node   ${process.versions.node}${ciNode ? ` (CI: ${ciNode})` : ""}, ${process.platform}${WIN ? "; CI runs Linux, so Windows-only failures are marked" : ""}`);
  for (const n of dbNotes) console.log(`  db     ${n}`);
  console.log("  tree   a step that can write (install, typecheck, build, test, tooling, shell) is watched, and what it changes is put back when it ends");
  console.log(`  logs   ${logDir}\n`);
  for (const pr of job.problems) console.log(`  problem reading the workflow: ${pr}`);

  const bash = findBash();
  let watching = null;
  const restoreFailed = [];
  /** After a watched step: put back what it changed, and say so in its line. */
  const putBack = (pre, n, notes) => {
    const post = pre && snapshotTree();
    if (!post) return;
    const changed = changedPaths(pre, post);
    if (!changed.length) return;
    const dir = path.join(logDir, `tree-as-step-${n}-left-it`);
    restoreFailed.push(...restoreChanges(pre, changed, dir).failed);
    const some = changed.slice(0, 3).map((c) => c.p).join(", ");
    notes.push(`put back the ${changed.length} file(s) it changed in the tree (${some}${changed.length > 3 ? ", ..." : ""}); its copies are in ${dir}`);
  };
  const results = new Map();
  const rows = [];
  const started = Date.now();
  const timeoutMs = (job.timeoutMinutes ?? 30) * 60000;
  let coldDone = false;

  const finish = () => {
    const end = before && snapshotTree();
    const leftover = end ? changedPaths(before, end) : null;
    const count = (s) => rows.filter((r) => r.status === s).length;
    const failures = rows.filter((r) => r.status.startsWith("FAIL"));
    console.log("");
    for (const r of failures) {
      console.log(`${r.status}  ${r.display}  (${r.what})`);
      if (r.reason) console.log(`    ${r.reason}`);
      if (r.selfTests?.length) {
        for (const f of r.selfTests) {
          console.log(`    ${f.file}${f.windows ? `: Windows only? ${f.windows}` : ""}`);
          // From the first error line, which is the reason; a tail is mostly the error object.
          const lines = tail(f.text, Infinity);
          const at = lines.findIndex((l) => /\b\w*Error\b|\bFAIL\b/.test(l) && !/^FAIL {2}/.test(l));
          for (const l of (at === -1 ? lines.slice(-15) : lines.slice(at, at + 15))) console.log(`      | ${l}`);
        }
      } else for (const l of tail(r.out ?? "")) console.log(`    | ${l}`);
      if (r.log) console.log(`    full log: ${r.log}`);
    }
    const skipped = rows.filter((r) => r.status === "SKIPPED" && !r.fastSkip);
    if (skipped.length) {
      console.log("\nSKIPPED, and why:");
      for (const r of skipped) console.log(`  ${r.display}: ${r.reason}`);
    }
    const fastSkipped = rows.filter((r) => r.fastSkip).length;
    if (fastSkipped) console.log(`  (${fastSkipped} more skipped by --fast: install, typecheck, build, tests, tooling, and what measures the build)`);
    if (restoreFailed.length) console.log(`\nCOULD NOT PUT BACK, after a step changed them: ${restoreFailed.join(", ")}`);
    if (!leftover) console.log("\ngit status failed, so the tree was not compared before and after the run.");
    else if (leftover.length) {
      console.log(`\n${leftover.length} path(s) changed while the run went, outside the steps it watches, and were left as they are:`);
      for (const c of leftover.slice(0, 20)) console.log(`  ${c.p}`);
      if (leftover.length > 20) console.log(`  ... and ${leftover.length - 20} more`);
    }
    const winOnly = count("FAIL (Windows only?)");
    const plain = count("FAIL");
    console.log(
      `\nverify:local: ${count("PASS")} PASS, ${plain} FAIL${winOnly ? `, ${winOnly} FAIL (Windows only?)` : ""}, ${count("SKIPPED")} SKIPPED, of ${rows.length} step(s) in ${secs(Date.now() - started)} (base ${o.base})`,
    );
    return failures.some((r) => !r.advisory) ? 1 : 0;
  };

  process.once("SIGINT", () => {
    killTree(current);
    console.log("\nverify:local: interrupted.");
    if (watching) putBack(watching, "interrupted", []);
    finish();
    process.exit(130);
  });

  for (const p of plans) {
    const prefix = `[${String(p.step.n).padStart(String(total).length)}/${total}]`;
    const what = p.how === "node" ? p.argv.join(" ") : (p.command ?? p.step.uses ?? "").trim().split("\n")[0];
    const row = { display: p.display, what, id: p.step.id, isBuild: p.isBuild, fastSkip: p.fastSkip, advisory: p.step.continueOnError };
    const record = (status, extra = {}) => {
      Object.assign(row, { status }, extra);
      rows.push(row);
      if (row.id) results.set(row.id, row);
      const time = row.ms === undefined ? "" : secs(row.ms);
      const note = [row.reason, ...(row.notes ?? [])].filter(Boolean).join("; ");
      console.log(`${prefix} ${status.padEnd(20)} ${time.padStart(6)}  ${p.display}${note ? `  (${note})` : ""}`);
    };

    if (p.how === "skip") {
      record("SKIPPED", { reason: p.reason });
      continue;
    }
    if (p.how === "cannot") {
      record("FAIL", { reason: `cannot run here: ${p.reason}` });
      continue;
    }
    const cond = evaluateIf(p.step.if, results);
    if (!cond.run) {
      record("SKIPPED", { reason: cond.reason });
      continue;
    }
    const notes = [...p.notes, ...cond.notes];
    if (p.needsBuild) {
      const build = [...rows].reverse().find((r) => r.isBuild);
      if (build && build.status !== "PASS") {
        record("SKIPPED", { reason: "the Build step failed in this run, so dist/ is not this tree's build" });
        continue;
      }
      if (!build) notes.push("Build was not run in this pass, so this read the dist/ already on disk");
    }
    if (p.category === "typecheck" && !coldDone) {
      // CI's runner starts cold, and tsconfig.tests.json says why that matters:
      // a warm incremental cache can miss an error. So the first typecheck here
      // runs cold too, and later ones see what it wrote, as on CI.
      coldDone = true;
      const m = /"tsBuildInfoFile"\s*:\s*"([^"]+)"/.exec(scriptSource("tsconfig.json", ROOT) ?? "");
      const info = m && path.join(ROOT, m[1]);
      if (info && fs.existsSync(info)) {
        fs.rmSync(info, { force: true });
        notes.push(`cold: removed ${m[1]} first, as CI starts without it`);
      }
    }
    const stepEnv = { ...env, ...Object.fromEntries(p.env) };
    const log = path.join(logDir, `${String(p.step.n).padStart(2, "0")}-${slug(p.display)}.log`);
    const pre = p.category !== "guard" || p.how === "bash" ? snapshotTree() : null;
    watching = pre;
    let res;
    if (p.how === "node") res = await runProcess(process.execPath, p.argv.slice(1), { env: stepEnv, timeoutMs, verbose: o.verbose });
    else {
      // As the runner does it: the step's script in a file, run by bash with
      // pipefail, so no argument quoting stands between ci.yml and bash.
      const script = log.replace(/\.log$/, ".sh");
      fs.writeFileSync(script, (process.platform === "linux" ? "" : PRELUDE_OFF_LINUX) + p.command);
      res = await runProcess(bash, ["--noprofile", "--norc", "-eo", "pipefail", fwd(script)], { env: stepEnv, timeoutMs, verbose: o.verbose });
    }
    fs.writeFileSync(log, res.out);
    watching = null;
    putBack(pre, p.step.n, notes);
    if (res.code === 0 && !res.timedOut) {
      record("PASS", { ms: res.ms, notes });
      continue;
    }
    const why = res.timedOut ? `timed out after ${secs(timeoutMs)} (the job's timeout-minutes)` : res.code === null ? `killed by signal ${res.signal}` : `exit ${res.code}`;
    const selfTests = selfTestFailures(res.out).map((f) => ({ ...f, windows: windowsReason(f.text, process.platform, f.file) }));
    const windows = selfTests.length ? (selfTests.every((f) => f.windows) ? "every failing self-test has a Windows-only signature" : null) : windowsReason(res.out);
    record(windows ? "FAIL (Windows only?)" : "FAIL", {
      ms: res.ms,
      notes,
      out: res.out,
      log,
      selfTests,
      reason: [why, windows && !selfTests.length ? `Windows only? ${windows}` : null, p.step.continueOnError ? "continue-on-error: CI does not fail the job on it" : null].filter(Boolean).join("; "),
    });
  }
  return finish();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
