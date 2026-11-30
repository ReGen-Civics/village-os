#!/usr/bin/env node
/**
 * DID THE RELEASE REACH THE VILLAGES THAT FOLLOW IT? (30 Nov 2026)
 *
 * WHY THIS EXISTS. 1.4.23 released green and never reached the first village: the village's own deploy
 * crashed in its staging smoke and skipped production, and nothing on this side said so. The release path
 * ended at release-notify's repository_dispatch, which is green the moment the village is TOLD. This looks
 * at the outcome instead: each watched village's public handshake (`/api/platform/info`, on the entrance's
 * OPEN_APIS) reports the version it serves, and this waits until it reports the one just released.
 *
 * It sees THAT a village did not get there, never why; the village's own deploy runs say why. A crash, a
 * skipped production job, a pin that never moved and a host that failed all look the same from here, which
 * is the point: every one of them leaves the village on the old version.
 *
 *   RELEASE_WATCH   the repository variable: one `label=https://address` per village, separated by commas or
 *                   new lines. The address is the village's public origin. It is a variable, never in this
 *                   tree, and it is masked in the log: only the label is ever printed, in the run, its summary
 *                   or the issue. Unset or blank, nothing is watched and the run ends green saying so.
 *   VERSION         X.Y.Z to look for (a dispatch's input), or TAG (vX.Y.Z, the release run's tag).
 *   RELEASE_WATCH_MINUTES   how long to wait for the last village (default 45; 1.4.22 took about 13).
 *
 * The verdict is one issue, ISSUE_TITLE: opened when a village did not get there, commented on when it is
 * already open, and closed by the next release that reaches every watched village.
 *
 * Exit: 0 every watched village serves the version, or nothing is watched; 1 one did not; 2 usage.
 * Self-test: server/releaseLanded.test.ts
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";

export const ISSUE_TITLE = "A release did not reach a village that follows releases";
export const DEFAULT_MINUTES = 45;
export const INTERVAL_MS = 60_000;

const LABEL = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/;
const STABLE = /^\d+\.\d+\.\d+$/;

/** The watched villages, from the variable's text, and what is wrong with any entry (by its position, never its text). */
export function parseWatch(text) {
  const villages = [];
  const problems = [];
  const entries = String(text ?? "").split(/[\n,]/).map((e) => e.trim()).filter(Boolean);
  entries.forEach((entry, i) => {
    const eq = entry.indexOf("=");
    const label = eq > 0 ? entry.slice(0, eq).trim() : "";
    const raw = eq > 0 ? entry.slice(eq + 1).trim() : "";
    let url = null;
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" && !u.username && !u.password) url = u.origin;
    } catch {
      url = null;
    }
    if (!LABEL.test(label) || !url) {
      problems.push(`entry ${i + 1} is not label=https://address`);
      return;
    }
    if (villages.some((v) => v.label === label)) {
      problems.push(`entry ${i + 1} repeats the label "${label}"`);
      return;
    }
    villages.push({ label, url });
  });
  return { villages, problems };
}

/** The version to look for: a dispatch's VERSION, else a release tag's TAG. Null when neither is a stable release. */
export function targetVersion(env) {
  const v = String(env.VERSION ?? "").trim() || String(env.TAG ?? "").trim().replace(/^v/, "");
  return STABLE.test(v) ? v : null;
}

/**
 * What a village's handshake says it serves. A failure is named by its kind alone (a status, or the error's
 * code), never its message, because a network error's message carries the host this run must not print.
 */
export async function readServed(url, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`${url}/api/platform/info`, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
    if (!res.ok) return { version: null, problem: `HTTP ${res.status}` };
    const body = await res.json().catch(() => null);
    const version = typeof body?.version === "string" ? body.version : null;
    return version ? { version, problem: null } : { version: null, problem: "no version in the answer" };
  } catch (e) {
    return { version: null, problem: String(e?.cause?.code ?? e?.name ?? "no answer").slice(0, 40) };
  }
}

/**
 * Ask every village until each serves `version` or the time is up. A village that reached it is not asked
 * again. The clock and the wait are handed in, so the self-test runs the whole deadline in no time.
 */
export async function watch({ villages, version, read = (u) => readServed(u), now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), deadlineMs, intervalMs = INTERVAL_MS }) {
  const until = now() + deadlineMs;
  const last = new Map(villages.map((v) => [v.label, { version: null, problem: "not asked yet" }]));
  const reached = new Set();
  for (;;) {
    for (const v of villages) {
      if (reached.has(v.label)) continue;
      const seen = await read(v.url);
      last.set(v.label, seen);
      if (seen.version === version) reached.add(v.label);
    }
    if (reached.size === villages.length || now() >= until) break;
    await sleep(Math.min(intervalMs, Math.max(0, until - now())));
  }
  return villages.map((v) => ({ label: v.label, reached: reached.has(v.label), ...last.get(v.label) }));
}

/** One line a village, by its label: what it serves, or what kept it from answering. Never its address. */
export function resultLine(r, version) {
  if (r.reached) return `- **${r.label}** serves ${version}.`;
  if (r.version) return `- **${r.label}** still serves ${r.version}, not ${version}.`;
  return `- **${r.label}** gave no version (${r.problem}).`;
}

export function issueBody(version, results, minutes, runUrl) {
  const missed = results.filter((r) => !r.reached);
  return [
    `${missed.length === 1 ? "A village that follows releases" : `${missed.length} villages that follow releases`} did not serve ${version} within ${minutes} minutes of its release.`,
    "",
    ...results.map((r) => resultLine(r, version)),
    "",
    "The release itself was built, booted, published and smoked; this is the village's own deploy. Its pin repository's deploy runs say why: a crash in its smoke, a skipped production job, a pin that never moved, or the host.",
    "",
    runUrl ? `Run: ${runUrl}` : "",
    "",
    "The next release that reaches every watched village closes this issue itself.",
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim();
}

/** The open verdict issue's number, or null. Matched by its exact title: a search alone also returns near titles. */
export function findOpenIssue(gh) {
  const list = JSON.parse(gh(["issue", "list", "--state", "open", "--search", `"${ISSUE_TITLE}" in:title`, "--json", "number,title", "--limit", "20"]) || "[]");
  return list.find((i) => i.title === ISSUE_TITLE)?.number ?? null;
}

/**
 * The issue follows the verdict: opened (or commented on, when already open) while a village did not get
 * there, and closed when every watched village did. Returns what it did.
 */
export function reconcileIssue({ gh, version, results, minutes, runUrl }) {
  const open = findOpenIssue(gh);
  const missed = results.some((r) => !r.reached);
  if (missed) {
    const body = issueBody(version, results, minutes, runUrl);
    if (open) {
      gh(["issue", "comment", String(open), "--body", body]);
      return "commented";
    }
    gh(["issue", "create", "--title", ISSUE_TITLE, "--body", body]);
    return "opened";
  }
  if (open) {
    gh(["issue", "close", String(open), "--reason", "completed", "--comment", `${version} reached every watched village${runUrl ? ` (${runUrl})` : ""}. Closed by release-landed.`]);
    return "closed";
  }
  return "none";
}

const realGh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

export async function main(env = process.env, deps = {}) {
  const log = deps.log ?? ((s) => console.log(s));
  const summary = (s) => {
    if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${s}\n`);
  };
  const watchText = String(env.RELEASE_WATCH ?? "").trim();
  if (!watchText) {
    const msg = "No village is watched: the repository variable RELEASE_WATCH is not set, so nothing is checked. docs/RELEASING.md has the setup.";
    log(`::notice::${msg}`);
    summary(`### Release landed: nothing watched\n\n${msg}`);
    return 0;
  }
  const { villages, problems } = parseWatch(watchText);
  // Mask every address before anything else is printed, so no later line can show one.
  for (const v of villages) log(`::add-mask::${v.url}`);
  if (problems.length || villages.length === 0) {
    log(`::error::RELEASE_WATCH is not readable: ${problems.join("; ") || "it names no village"}. Each entry is label=https://address.`);
    return 2;
  }
  const version = targetVersion(env);
  if (!version) {
    log(`::notice::${env.TAG || env.VERSION || "(none)"} is not a stable release, so no village is expected to take it.`);
    return 0;
  }
  const minutes = Number(env.RELEASE_WATCH_MINUTES) > 0 ? Number(env.RELEASE_WATCH_MINUTES) : DEFAULT_MINUTES;
  log(`Looking for ${version} on ${villages.map((v) => v.label).join(", ")}, for up to ${minutes} minutes.`);
  const results = await watch({ villages, version, deadlineMs: minutes * 60_000, ...(deps.watch ?? {}) });
  const lines = results.map((r) => resultLine(r, version));
  for (const l of lines) log(l);
  const missed = results.filter((r) => !r.reached);
  summary(`### Release landed: ${missed.length ? `${missed.length} of ${results.length} did not` : "every watched village"}\n\n${lines.join("\n")}`);
  const runUrl = env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : "";
  const did = reconcileIssue({ gh: deps.gh ?? realGh, version, results, minutes, runUrl });
  log(`The verdict issue: ${did}.`);
  if (missed.length) {
    log(`::error::${missed.map((r) => r.label).join(", ")} did not serve ${version} within ${minutes} minutes.`);
    return 1;
  }
  return 0;
}

if (process.argv[1]?.endsWith("release-landed.mjs")) {
  main().then((code) => process.exit(code), (e) => {
    console.error(`release-landed: ${e?.stack ?? e}`);
    process.exit(1);
  });
}
