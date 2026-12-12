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
 * The lane that owns a surface, by the file or route a failure points at (PROGRAM.md section 5). First match wins.
 * Used to route a finding; the coordinator may re-route it.
 */
export const LANE_BY_SURFACE = [
  { lane: "FLOW", re: /share\.json|crowdpoolShare|\/share\b|outbox|mail|lapse|reminder|crowdpool-(lapse|reminders|behind|digest)|deliver|lease|crowdpoolDelivery|crowdpoolLots|crowdpoolMail|crowdpoolJobs/i, file: "server/lib/crowdpool{Mail,Jobs,Lots,Delivery}.ts, server/routes/crowdpoolShare.ts" },
  { lane: "ECON", re: /money.?in|moneyIn|cash_tokens_on|cash.?voice|ledger|voice|mint|units? (issued|held)|sign.?off|second key/i, file: "server/lib/moneyIn.ts, server/lib/ledger.ts, server/lib/economy.ts" },
  { lane: "ROLES", re: /tagged|seat application|open proposal|role library|\/roles\b|crowdpoolRoles|founding seeder|renewal/i, file: "server/lib/crowdpoolRoles.ts" },
  { lane: "ROOM", re: /\/admin|store|room|board|shortlist board|accept all button|steward page/i, file: "client/src/components/admin/store/Crowdpool*" },
  { lane: "HUB", re: /\bhub\b|villageCampaign|campaigns\/village/i, file: "the hub's repository: server/lib/village-share*.ts, client/src/pages/VillageCampaign.tsx" },
  { lane: "MEMBER", re: /(?<!api)\/crowdpool\/|\bpage\b|builder|gate|acknowledg|investor door|button|screen|offer page|status page/i, file: "client/src/pages/Crowdpool*.tsx, client/src/components/crowdpool/**" },
  { lane: "ENGINE", re: /\/api\/crowdpool|\/api\/admin\/crowdpool|refus|checkOffer|accept.?all|approvals|campaign|offer|route/i, file: "server/routes/crowdpool{Village,Admin}.ts, server/repos/crowdpool*.ts" },
];

/** The owning lane for a step: its own `lane` when it names one, else the first surface its text matches. */
export function laneFor(step) {
  if (step.lane) return { lane: step.lane, file: step.file ?? null };
  const text = [step.surface, step.route, step.name, step.actual].filter(Boolean).join(" ");
  const hit = LANE_BY_SURFACE.find((l) => l.re.test(text));
  return hit ? { lane: hit.lane, file: step.file ?? hit.file } : { lane: "UNKNOWN (the coordinator routes it)", file: step.file ?? null };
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

const cellOf = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 300);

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

/** Reads the stand-up's outbox: every captured email, oldest first, with its recipient, subject and body. */
export function readOutbox(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-.*\.json$/.test(f))
    .sort()
    .map((f) => {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const b = j.body ?? {};
      return { file: path.join(dir, f), at: j.at, to: [].concat(b.to ?? []), subject: b.subject ?? "", html: b.html ?? "", text: b.text ?? "", idempotencyKey: j.idempotencyKey ?? null };
    });
}

/** The emails to one address, newest last. */
export function mailTo(dir, email) {
  return readOutbox(dir).filter((m) => m.to.some((t) => String(t).toLowerCase().includes(email.toLowerCase())));
}

/** Every loopback link in an email's body. A link that leaves this machine is never followed. */
export function linksIn(mail) {
  const hrefs = [...String(mail.html).matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const bare = [...String(mail.text).matchAll(/https?:\/\/[^\s)>"]+/g)].map((m) => m[0]);
  return [...new Set([...hrefs, ...bare])].filter((u) => isLoopbackUrl(u));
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
      const s = await this.shot(`FAIL-${name}`);
      this.steps.push(stepRecord({ ...base, ok: false, actual: e?.actual ?? String(e?.message ?? e).split("\n")[0].slice(0, 400), error: e?.actual ? String(e?.message ?? "").slice(0, 300) : null, shot: s, url: this.page?.url() ?? null, ms: Date.now() - started }));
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
