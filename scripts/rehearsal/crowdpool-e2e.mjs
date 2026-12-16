/**
 * THE CROWDPOOL WALK'S MACHINERY: one Journey per test account, each step recorded with what was expected, what
 * happened, the evidence and a screenshot; a finding for every failed step, routed to the lane that owns the file;
 * the outbox read back; the report written.
 *
 * The rule the whole walk keeps (lane E2E's brief): a finding without a repro (account, steps, expected, actual,
 * screenshot) is not a finding, and a pass without proof that the condition was present is not a pass. So:
 *   - every step that fails records the account, the steps taken so far, expected, actual and a screenshot path;
 *   - every journey starts with `precondition`, which READS the module's state and the switches it depends on from
 *     the running server; a journey whose condition is absent is NOT RUN, never passed;
 *   - an assertion against the server's state reads it from the server (an API read), never from what the walk did.
 *
 * Pure helpers (laneFor, findingsOf, markdownReport) are exported for the self-test.
 */
import fs from "node:fs";
import path from "node:path";
import { isLoopbackUrl } from "./guard.mjs";

/**
 * The lane that owns a failure, by what it points at (PROGRAM.md section 5). A step that names its lane keeps it. Else
 * its route decides first, since a route names its file: the public share document and the jobs are FLOW's; the ledger,
 * money in, Voice and the lease lock are ECON's; every other crowdpool route is ENGINE's (plan.md section 4: "ENGINE
 * builds"). Then the surface: the Store's room is ROOM's, a member page is MEMBER's, the hub is HUB's; letters are
 * FLOW's. The coordinator may re-route any.
 */
export const LANE_BY_ROUTE = [
  { lane: "FLOW", re: /\/api\/public\/crowdpool|share\.json|^job |crowdpool-(lapse|reminders|behind|digest)/i, file: "server/routes/crowdpoolShare.ts, server/lib/crowdpoolJobs.ts (and their mounts in server/index.ts)" },
  { lane: "ECON", re: /token_ledger|money_in|unit_locks|village-voice|ledger/i, file: "server/lib/moneyIn.ts, server/lib/ledger.ts, server/repos/unitLocks.ts" },
  { lane: "HUB", re: /\bhub\b|linkVillageCampaign/i, file: "the hub's repository: server/lib/village-share*.ts" },
  { lane: "ENGINE", re: /\/api\/(admin\/)?crowdpool|scratch schema crowdpool_/i, file: "server/routes/crowdpool{Village,Admin}.ts, server/repos/crowdpool*.ts" },
];
export const LANE_BY_SURFACE = [
  { lane: "ROOM", re: /^room\b|store's crowdpool room/i, file: "client/src/components/admin/store/Crowdpool*" },
  { lane: "HUB", re: /^hub\b/i, file: "the hub's repository: client/src/pages/VillageCampaign.tsx" },
  { lane: "FLOW", re: /^mail\b/i, file: "server/lib/crowdpoolMail.ts (and its listener at boot)" },
  { lane: "MEMBER", re: /^page\b/i, file: "client/src/pages/Crowdpool*.tsx, client/src/components/crowdpool/**" },
];

/** The owning lane for a step: its own `lane`, else its route, else its surface. */
export function laneFor(step) {
  if (step.lane) return { lane: step.lane, file: step.file ?? null };
  const byRoute = step.route ? LANE_BY_ROUTE.find((l) => l.re.test(step.route)) : null;
  if (byRoute) return { lane: byRoute.lane, file: step.file ?? byRoute.file };
  const bySurface = step.surface ? LANE_BY_SURFACE.find((l) => l.re.test(step.surface)) : null;
  if (bySurface) return { lane: bySurface.lane, file: step.file ?? bySurface.file };
  return { lane: "UNKNOWN (the coordinator routes it)", file: step.file ?? null };
}

/** A severity from what failed: money, tokens, privacy and refusals that let something through are highest. */
export function severityOf(step) {
  if (step.severity) return step.severity;
  const t = `${step.name} ${step.expected ?? ""}`.toLowerCase();
  if (/token|units|voice|cash|lease lock|private|name|public tall|refus|twice|second confirm|nothing is recorded/.test(t)) return "high";
  if (/email|waitlist|lapse|first come|floor|accept all/.test(t)) return "medium";
  return "low";
}

/** One step's record, as the report and the findings read it. */
export function stepRecord({ journey, account, name, ok, expected, actual, evidence, shot, url, error, skipped, notRun, surface, route, lane, file, severity, ms }) {
  return { journey, account, name, ok: !!ok, expected: expected ?? null, actual: actual ?? null, evidence: evidence ?? null, shot: shot ?? null, url: url ?? null, error: error ?? null, skipped: !!skipped, notRun: !!notRun, surface: surface ?? null, route: route ?? null, lane: lane ?? null, file: file ?? null, severity: severity ?? null, ms: ms ?? null };
}

/** The findings: every failed step that ran, with its repro (the account and the steps that led to it). */
export function findingsOf(steps) {
  const out = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.ok || s.skipped || s.notRun) continue;
    const before = steps.slice(0, i).filter((p) => p.journey === s.journey && p.account === s.account && !p.skipped).map((p) => p.name);
    const { lane, file } = laneFor(s);
    out.push({
      id: `${s.journey}-${String(out.length + 1).padStart(2, "0")}`,
      journey: s.journey,
      account: s.account,
      step: s.name,
      repro: [...before, s.name],
      expected: s.expected,
      actual: s.actual ?? s.error,
      screenshot: s.shot,
      url: s.url,
      route: s.route,
      lane,
      file,
      severity: severityOf(s),
    });
  }
  return out;
}

/**
 * One markdown table cell. The backslash is escaped FIRST, then the pipe: escaping only the pipe turns a value's own
 * `\|` into `\\|`, a literal backslash and a bare pipe that splits the cell (CodeQL js/incomplete-sanitization).
 * Cut to 300 before escaping, so the cut can never land between a backslash and the character it escapes.
 */
export const cellOf = (v) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .slice(0, 300)
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|");

/** The report as markdown: conditions, then each journey's steps, then the findings with their repros. */
export function markdownReport({ meta, steps, findings }) {
  const lines = [];
  lines.push(`# Crowdpool e2e walk`, "", `Run ${meta.startedAt} to ${meta.finishedAt}, against ${meta.base} (schema ${meta.schema}, build ${meta.build ?? "?"}).`);
  if (meta.offBase) lines.push(`Legal switch OFF village: ${meta.offBase} (schema ${meta.offSchema}).`);
  lines.push("", "## Conditions read back before walking", "", "```json", JSON.stringify(meta.conditions, null, 1), "```", "");
  const journeys = [...new Set(steps.map((s) => s.journey))];
  const counts = (js) => {
    const ss = steps.filter((s) => s.journey === js);
    return { pass: ss.filter((s) => s.ok).length, fail: ss.filter((s) => !s.ok && !s.skipped && !s.notRun).length, skipped: ss.filter((s) => s.skipped).length, notRun: ss.filter((s) => s.notRun).length };
  };
  lines.push("## Summary", "", "| Journey | Pass | Fail | Not reached | Not run (condition absent) |", "|---|---|---|---|---|");
  for (const j of journeys) {
    const c = counts(j);
    lines.push(`| ${j} | ${c.pass} | ${c.fail} | ${c.skipped} | ${c.notRun} |`);
  }
  for (const j of journeys) {
    lines.push("", `## Journey ${j}`, "", "| # | Account | Step | Result | Expected | Actual / evidence | Screenshot |", "|---|---|---|---|---|---|---|");
    steps
      .filter((s) => s.journey === j)
      .forEach((s, i) => {
        const result = s.ok ? "PASS" : s.notRun ? "NOT RUN" : s.skipped ? "not reached" : "FAIL";
        const ev = s.ok ? s.evidence ?? s.actual : s.actual ?? s.error;
        lines.push(`| ${i + 1} | ${cellOf(s.account)} | ${cellOf(s.name)} | ${result} | ${cellOf(s.expected)} | ${cellOf(typeof ev === "string" ? ev : JSON.stringify(ev))} | ${cellOf(s.shot)} |`);
      });
  }
  lines.push("", "## Findings", "");
  if (!findings.length) lines.push("None.");
  for (const f of findings) {
    lines.push(`### ${f.id} (${f.severity}) ${f.step}`, "", `- Lane: ${f.lane}${f.file ? ` (${f.file})` : ""}`, `- Account: ${f.account}`, `- Repro: ${f.repro.map((r, i) => `${i + 1}. ${r}`).join("; ")}`, `- Expected: ${f.expected}`, `- Actual: ${typeof f.actual === "string" ? f.actual : JSON.stringify(f.actual)}`, `- Screenshot: ${f.screenshot ?? "none (an API step)"}`, ...(f.route ? [`- Route: ${f.route}`] : []), "");
  }
  return lines.join("\n") + "\n";
}

/**
 * Reads the stand-up's outbox: every captured email, oldest first, with its recipient, subject and body, and its
 * `origin` (a crowdpool letter's is `crowdpool.<event>`, FLOW's crowdpoolLetter), which names the letter without its words.
 */
export function readOutbox(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-.*\.json$/.test(f))
    .sort()
    .map((f) => {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const b = j.body ?? {};
      return { file: path.join(dir, f), at: j.at, origin: typeof j.origin === "string" ? j.origin : null, letterKey: typeof j.letterKey === "string" ? j.letterKey : null, to: [].concat(b.to ?? []), subject: b.subject ?? "", html: b.html ?? "", text: b.text ?? "", idempotencyKey: j.idempotencyKey ?? null };
    });
}

/**
 * The crowdpool letters of one event among `mails` (FLOW's `crowdpool.<event>` origin, e.g. "value-changed" or
 * "add-on-answered"), so a check never keys on a subject line a copy edit can change. Pure.
 */
export function lettersOf(mails, event) {
  return (mails ?? []).filter((m) => m?.origin === `crowdpool.${event}`);
}

/** The emails to one address, newest last. */
export function mailTo(dir, email) {
  return readOutbox(dir).filter((m) => m.to.some((t) => String(t).toLowerCase().includes(email.toLowerCase())));
}

/** Every loopback link in an email's body. A link that leaves this machine is never followed. */
export function linksIn(mail, { publicOrigin = null, base = null } = {}) {
  const hrefs = [...String(mail.html).matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const bare = [...String(mail.text).matchAll(/https?:\/\/[^\s)>"]+/g)].map((m) => m[0]);
  return [...new Set([...hrefs, ...bare].map((u) => homeLink(u, publicOrigin, base)))].filter((u) => isLoopbackUrl(u));
}

/**
 * A letter's link back to the loopback village, when the village signs its letters with a public origin (journey F's
 * https .test address). Only a whole origin is swapped, at the start: `https://village.example.test.evil.org/` is not
 * the village and stays as it is, so the loopback filter drops it.
 */
export function homeLink(u, publicOrigin, base) {
  if (!publicOrigin || !base || publicOrigin === base || !u.startsWith(publicOrigin)) return u;
  const rest = u.slice(publicOrigin.length);
  return rest === "" || /^[/?#]/.test(rest) ? base + rest : u;
}

/**
 * One account walking one journey. `step` runs an act and records it; a failed act stops the acts after it in the
 * same journey (they depend on it) unless the step says `independent: true`.
 */
export class Journey {
  constructor({ id, account, person, browser, base, shotsDir, steps, viewport, ip }) {
    Object.assign(this, { id, account, person, browser, base, shotsDir, steps, viewport, ip });
    this.stopped = false;
    this.n = 0;
  }

  async open() {
    const ctx = await this.browser.newContext({ ...this.viewport, locale: "en-GB", extraHTTPHeaders: { "Accept-Language": "en-GB", "x-forwarded-for": this.ip } });
    await ctx.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("blob:") || isLoopbackUrl(url)) return route.continue();
      return route.abort();
    });
    if (this.person?.token) {
      await ctx.addInitScript((t) => {
        try {
          localStorage.setItem("village-auth-token", t);
        } catch {}
      }, this.person.token);
    }
    this.ctx = ctx;
    this.page = await ctx.newPage();
    this.page.setDefaultTimeout(10_000);
    this.consoleErrors = [];
    this.page.on("console", (m) => m.type() === "error" && this.consoleErrors.push(m.text().slice(0, 200)));
    this.page.on("pageerror", (e) => this.consoleErrors.push(`page error ${String(e).slice(0, 200)}`));
    return this.page;
  }

  async goto(route) {
    await this.page.goto(this.base + route, { waitUntil: "domcontentloaded" });
    try {
      await this.page.waitForLoadState("networkidle", { timeout: 8000 });
    } catch {}
    await this.page.waitForTimeout(400);
  }

  /**
   * A screenshot of the evidence itself, for a step with no page of its own (an API read, a ledger row): a plain card
   * with the journey, account, step, route, expected and actual, drawn in a page of its own so the finding has a
   * picture like every other.
   */
  async evidenceShot(name, rec) {
    const page = await this.browser.newPage({ viewport: { width: 900, height: 600 } });
    try {
      const esc = (x) => String(x ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
      await page.setContent(`<!doctype html><meta charset="utf-8"><body style="font:14px system-ui,sans-serif;margin:24px;max-width:860px"><h1 style="font-size:18px">Journey ${esc(rec.journey)}: ${esc(rec.name)}</h1><p><b>Account</b> ${esc(rec.account)}<br><b>Route</b> ${esc(rec.route)}<br><b>When</b> ${new Date().toISOString()}<br><b>Village</b> ${esc(this.base)}</p><h2 style="font-size:15px">Expected</h2><pre style="white-space:pre-wrap">${esc(rec.expected)}</pre><h2 style="font-size:15px">Actual</h2><pre style="white-space:pre-wrap;background:#f6f6f6;padding:8px">${esc(rec.actual)}</pre></body>`);
      this.n++;
      const file = path.join(this.shotsDir, `${this.id}-${this.account}-${String(this.n).padStart(2, "0")}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}.png`);
      await page.screenshot({ path: file, fullPage: true });
      return file;
    } catch {
      return null;
    } finally {
      await page.close().catch(() => {});
    }
  }

  async shot(name) {
    if (!this.page) return null;
    this.n++;
    const file = path.join(this.shotsDir, `${this.id}-${this.account}-${String(this.n).padStart(2, "0")}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}.png`);
    await this.page.screenshot({ path: file, fullPage: true, animations: "disabled", caret: "hide" }).catch(() => {});
    return fs.existsSync(file) ? file : null;
  }

  /**
   * Runs one act. `fn` returns `{ actual, evidence }` (or nothing) on a pass and throws on a fail; a thrown
   * `Mismatch` carries its own actual. `opts.shot` takes a screenshot on a pass too (a fail always takes one).
   */
  async step(name, opts, fn) {
    const { expected, surface, route, lane, file, severity, shot = false, independent = false } = opts ?? {};
    const base = { journey: this.id, account: this.account, name, expected, surface, route, lane, file, severity };
    if (this.stopped && !independent) {
      this.steps.push(stepRecord({ ...base, ok: false, skipped: true }));
      return undefined;
    }
    const started = Date.now();
    try {
      const out = (await fn(this.page)) ?? {};
      const s = shot ? await this.shot(name) : null;
      this.steps.push(stepRecord({ ...base, ok: true, actual: out.actual, evidence: out.evidence, shot: s, url: this.page?.url() ?? null, ms: Date.now() - started }));
      return out.value ?? out;
    } catch (e) {
      const actual = e?.actual ?? String(e?.message ?? e).split("\n")[0].slice(0, 400);
      const error = e?.actual ? String(e?.message ?? "").slice(0, 300) : null;
      // A step about a page gets the page; a step about a route or a row gets its evidence drawn as a card.
      const s = surface || !route ? (await this.shot(`FAIL-${name}`)) ?? (await this.evidenceShot(`FAIL-${name}`, { ...base, actual: `${error ? `${error}\n` : ""}${actual}` })) : await this.evidenceShot(`FAIL-${name}`, { ...base, actual: `${error ? `${error}\n` : ""}${actual}` });
      this.steps.push(stepRecord({ ...base, ok: false, actual, error, shot: s, url: this.page?.url() ?? null, ms: Date.now() - started }));
      if (!independent) this.stopped = true;
      return undefined;
    }
  }

  /** Marks the whole journey NOT RUN because a condition it needs is absent, with the reading that says so. */
  notRun(reason, reading) {
    this.steps.push(stepRecord({ journey: this.id, account: this.account, name: "precondition", ok: false, notRun: true, expected: reason, actual: JSON.stringify(reading) }));
    this.stopped = true;
  }

  async close() {
    await this.ctx?.close().catch(() => {});
  }
}

/** A failed expectation carrying what was actually seen, so the report says it in its own column. */
export class Mismatch extends Error {
  constructor(message, actual) {
    super(message);
    this.actual = typeof actual === "string" ? actual : JSON.stringify(actual)?.slice(0, 600);
  }
}

/** Throws a Mismatch unless `cond`. */
export function expect(cond, message, actual) {
  if (!cond) throw new Mismatch(message, actual);
}
