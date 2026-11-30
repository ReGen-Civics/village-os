/**
 * A CIRCLE CONSENTS BETWEEN MEETINGS: the routes (the lead, 30 Nov 2026).
 * The acts are server/lib/circleConsent.ts, the rules shared/circleConsent.ts,
 * the design docs/CIRCLE_CONSENT_DESIGN.md.
 *
 *   GET  /api/consent                       the board: open and recent proposals, and what waits on me
 *   GET  /api/consent/mine                  the asks waiting on me (the connector's list)
 *   GET  /api/consent/start                 what the form needs: my seats, the circle, the trial flag
 *   POST /api/consent                       send a proposal for consent
 *   GET  /api/consent/:id                   one proposal, as this reader sees it
 *   POST /api/consent/:id/answer            consent, advise, object or ask for a call
 *   POST /api/consent/:id/comment           a comment that answers nothing
 *   POST /api/consent/:id/call-held         the call was held; the clock runs again
 *   POST /api/consent/:id/amend             the proposer amends; a new round opens
 *   POST /api/consent/:id/withdraw          the proposer withdraws it
 *   GET  /api/consent/hub/outcomes?after=   the Hub's backend reads outcome records (its own key)
 *
 * ── WHY /api/consent, OUTSIDE /api/governance ──────────────────────────────
 *
 * A person's own assistant answers for them through the connector, with the
 * two-call confirm token (the lead: "sending our answers into the Game"), and
 * the connector keeps every /governance write for a person in the app. So the
 * routes sit here and each one asks the governance module itself.
 *
 * ── WHO ──────────────────────────────────────────────────────────────────────
 *
 * A member the village admitted. An AGENT ACCOUNT is refused everywhere. A
 * person's own assistant (their connector token) may read, answer and comment,
 * and the answer is recorded as "through their assistant"; sending, amending,
 * withdrawing and holding a call are done in the app.
 */
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { isAgentAccount } from "../repos/agentAccounts";
import * as consent from "../lib/circleConsent";
import * as store from "../repos/circleConsent";
import { effectiveLifecycle } from "../lib/modules";
import { registerJob } from "../lib/scheduler";
import type { LapseContext } from "../lib/orgChart";
import { CONSENT_COPY, DIGEST_DIAL, TRIAL_DIAL, WINDOW_HOURS_DIAL, windowHoursFrom, NEEDS_ONE_HUMAN_YES } from "../../shared/circleConsent";

export const CONSENT_JOB = "circle-consent";
export const CONSENT_EVERY_MS = 5 * 60 * 1000;
export const DIGEST_JOB = "circle-consent-digest";
export const DIGEST_EVERY_MS = 60 * 60 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const ACTS_PER_WINDOW = 30;
const SENDS_PER_WINDOW = 5;

type Deps = Pick<AppDeps, "authedUser" | "isAdmin" | "hasMembership" | "getPool" | "overLimit" | "notify" | "members"> & {
  lapse(): LapseContext;
  timeZone(): string;
  boolVar(key: string): boolean;
  numberVar(key: string): number;
  /** The Hub's own read key, from the write-only secrets store; "" when none is set. */
  hubKey(): string;
  now?: () => Date;
  governanceLifecycle?: () => string;
  sessionsOn?: () => boolean;
};

export function register(app: Express, deps: Deps): void {
  const { authedUser, isAdmin, hasMembership, getPool, overLimit, notify, members } = deps;
  const now = () => (deps.now ? deps.now() : new Date());
  const governance = deps.governanceLifecycle ?? (() => effectiveLifecycle("governance"));
  const sessionsOn = deps.sessionsOn ?? (() => effectiveLifecycle("sessions") !== "off");

  const consentDeps = (): consent.ConsentDeps => ({
    pool: getPool(),
    notify,
    now: now(),
    timeZone: deps.timeZone() || "UTC",
    lapse: { ...deps.lapse(), now: now() },
    trial: deps.boolVar(TRIAL_DIAL),
    windowHours: windowHoursFrom(deps.numberVar(WINDOW_HOURS_DIAL)),
    sessionsOn: sessionsOn(),
  });

  /** A member who may use this, or null after answering. `inApp` refuses a person's assistant too. */
  async function member(req: Request, res: Response, inApp: boolean): Promise<{ id: string; admin: boolean; viaAgent: boolean } | null> {
    res.set("Cache-Control", "no-store");
    if (governance() === "off") {
      res.status(404).json({ error: "module_off" });
      return null;
    }
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    const id = String(user.id);
    if (await isAgentAccount(getPool(), id)) {
      res.status(403).json({ error: "agent_account", message: CONSENT_COPY.agentAccount });
      return null;
    }
    const admin = await isAdmin(req);
    // In preview the module is the admins' own, as every module's preview is.
    if (governance() === "preview" && !admin) {
      res.status(404).json({ error: "module_off" });
      return null;
    }
    if (!admin && !hasMembership(user)) {
      res.status(403).json({ error: "members_only" });
      return null;
    }
    const viaAgent = cameThroughAnAgent(req);
    if (inApp && viaAgent) {
      res.status(403).json({ error: "person_only", message: "This is done in the app, by the person." });
      return null;
    }
    return { id, admin, viaAgent };
  }

  async function limited(res: Response, key: string, max: number): Promise<boolean> {
    if (await overLimit(key, max, WINDOW_MS)) {
      res.status(429).json({ error: "too_many", message: "That is a lot at once. Try again in a few minutes." });
      return true;
    }
    return false;
  }

  const send = (res: Response, out: consent.Outcome<unknown>, status = 200) => {
    if (!out.ok) return res.status(out.status).json({ error: out.error, message: out.message, ...(out.field ? { field: out.field } : {}) });
    return res.status(status).json(out.value ?? { ok: true });
  };

  const names = async (): Promise<(id: string) => string | null> => {
    const all = await members.all();
    const by = new Map(all.map((m) => [String(m.id), String(m.name ?? "").trim() || null]));
    return (id: string) => by.get(id) ?? null;
  };

  app.get("/api/consent", async (req, res) => {
    const who = await member(req, res, false);
    if (!who) return;
    const d = consentDeps();
    const list = await store.boardProposals(d.pool);
    res.json({ trial: d.trial, needsOneYes: NEEDS_ONE_HUMAN_YES, proposals: await consent.cards(d, list, who.id) });
  });

  app.get("/api/consent/mine", async (req, res) => {
    const who = await member(req, res, false);
    if (!who) return;
    const d = consentDeps();
    res.json({ trial: d.trial, asks: await consent.myOpenAsks(d, who.id) });
  });

  app.get("/api/consent/start", async (req, res) => {
    const who = await member(req, res, true);
    if (!who) return;
    const d = consentDeps();
    const anchor = await consent.anchorOf(d.pool);
    const seats = await store.seatsOf(d.pool, who.id);
    const asked = anchor ? await consent.askedIn(d.pool, anchor.circleId, who.id, d.lapse) : [];
    res.json({
      trial: d.trial,
      windowHours: d.windowHours,
      needsOneYes: NEEDS_ONE_HUMAN_YES,
      circle: anchor,
      askedCount: asked.length,
      seats: seats.map((s) => ({ roleId: s.roleId, roleName: s.roleName })),
    });
  });

  app.post("/api/consent", async (req, res) => {
    const who = await member(req, res, true);
    if (!who) return;
    if (await limited(res, `consent-send:${who.id}`, SENDS_PER_WINDOW)) return;
    send(res, await consent.sendProposal(consentDeps(), who.id, req.body), 201);
  });

  // ── The Hub's read, before /:id so the word "hub" is never read as an id ──
  app.get("/api/consent/hub/outcomes", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const key = deps.hubKey();
    const given = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const ok = key.length >= 24 && given.length === key.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
    if (!ok) return res.status(401).json({ error: "hub_key_required" });
    const after = Number(req.query.after ?? 0);
    const rows = await store.outcomeRecordsAfter(getPool(), Number.isFinite(after) ? after : 0, Number(req.query.limit ?? 100) || 100);
    res.json({ records: rows.map((r) => ({ cursor: r.cursor, ...r.record })), next: rows.length ? rows[rows.length - 1].cursor : Number.isFinite(after) ? after : 0 });
  });

  app.get("/api/consent/:id", async (req, res) => {
    const who = await member(req, res, false);
    if (!who) return;
    const d = consentDeps();
    const p = await store.readProposal(d.pool, String(req.params.id ?? ""));
    if (!p) return res.status(404).json({ error: "not_found", message: CONSENT_COPY.notFound });
    res.json({ needsOneYes: NEEDS_ONE_HUMAN_YES, proposal: await consent.proposalView(d, p, who.id, who.admin, await names()) });
  });

  app.post("/api/consent/:id/answer", async (req, res) => {
    const who = await member(req, res, false);
    if (!who) return;
    if (await limited(res, `consent-act:${who.id}`, ACTS_PER_WINDOW)) return;
    send(res, await consent.answer(consentDeps(), String(req.params.id ?? ""), who.id, req.body, who.viaAgent));
  });

  app.post("/api/consent/:id/comment", async (req, res) => {
    const who = await member(req, res, false);
    if (!who) return;
    if (await limited(res, `consent-act:${who.id}`, ACTS_PER_WINDOW)) return;
    send(res, await consent.comment(consentDeps(), String(req.params.id ?? ""), who.id, req.body, who.viaAgent), 201);
  });

  app.post("/api/consent/:id/call-held", async (req, res) => {
    const who = await member(req, res, true);
    if (!who) return;
    if (await limited(res, `consent-act:${who.id}`, ACTS_PER_WINDOW)) return;
    send(res, await consent.holdCall(consentDeps(), String(req.params.id ?? ""), who.id));
  });

  app.post("/api/consent/:id/amend", async (req, res) => {
    const who = await member(req, res, true);
    if (!who) return;
    if (await limited(res, `consent-send:${who.id}`, SENDS_PER_WINDOW)) return;
    send(res, await consent.amend(consentDeps(), String(req.params.id ?? ""), who.id, req.body));
  });

  app.post("/api/consent/:id/withdraw", async (req, res) => {
    const who = await member(req, res, true);
    if (!who) return;
    if (await limited(res, `consent-act:${who.id}`, ACTS_PER_WINDOW)) return;
    send(res, await consent.withdraw(consentDeps(), String(req.params.id ?? ""), who.id));
  });

  // The sweep: "reached" refreshed, and every round whose window closed settled. Nothing runs while governance is off.
  registerJob(CONSENT_JOB, CONSENT_EVERY_MS, async () => {
    if (governance() === "off") return;
    return consent.sweep(consentDeps());
  });

  // The daily digest, off unless the village turns its dial on. Once per person per village day.
  registerJob(DIGEST_JOB, DIGEST_EVERY_MS, async () => {
    if (governance() === "off" || !deps.boolVar(DIGEST_DIAL)) return;
    return consent.sendDigest(consentDeps());
  });
}

/** The Hub read key's card for Admin, Integrations: its own key, separate from the Sera bridge's. */
export const CONSENT_HUB_CARD = {
  key: "consent_hub_read_key" as const,
  title: "Consent outcomes, read by the Hub",
  unlocks:
    "A long random value the Hub's backend sends as a bearer key to read the anchor circle's consent outcomes (GET /api/consent/hub/outcomes). It reads outcome records only, which name roles and never people. Clear it and the Hub's read stops; the Sera bridge is unaffected. At least 24 characters.",
  getAt: "Make one yourself, for example with a password manager's generator, and give it to the role that keeps the Hub",
  placeholder: "at least 24 random characters",
};
