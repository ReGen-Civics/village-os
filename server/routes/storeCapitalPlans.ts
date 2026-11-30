/**
 * THE STORE'S CAPITAL PLANS (Rye, 30 Nov 2026; the contract is shared/storeCapitalPlans.ts):
 *
 *   GET /api/admin/store/capital-plans   the rows this reader may see, the revision, and whether they may change it
 *   PUT /api/admin/store/capital-plans   { plans, revision }  the list, replaced whole
 *
 * The paths are written out (not CAPITAL_PLANS_ROUTE) because the act registry's test reads them from the source.
 *
 * A list of links to the village's own planning documents, kept in one `app_config` document. It moves no value and
 * holds no figure.
 *
 * WHO READS: an admin, or anybody the Store opens for (the garden's own answer, `gardenFor`), each row by its audience.
 * Never an investor: an investor's key opens the investor page, never the Store (Rye: "Never investors").
 * WHO CHANGES: an admin, or the holder of `role.pay` (Rye, the Store's question 7: "yes").
 * NEVER AN AGENT: an agent account, an agent token and the connector are refused both. These are the village's private
 * planning documents, and a link to one is as private as the document.
 *
 * A writer who cannot see a row (an "admins only" row, for the holder of role pay who is not an admin) cannot drop it
 * by saving: rows the writer cannot see are kept as they were, after the rows they sent.
 *
 * The admin record names a plan by its title. The link is never written to the record, a log or an error.
 */
import type { Express, Request } from "express";
import { randomBytes } from "node:crypto";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { recordEvent } from "../lib/events";
import { readsAsPlainMember } from "../lib/readAsMember";
import { isAgentAccount } from "../repos/agentAccounts";
import { readConfigDocument, writeConfigDocument } from "../repos/appConfigDocs";
import { gardenFor } from "./myCapabilities";
import {
  CAPITAL_PLANS_DOC,
  cleanPlans,
  PLAN_LIMITS,
  mayRead,
  planChanges,
  readPlans,
  type CapitalPlansAnswer,
  type CapitalPlansDoc,
  type PlanReader,
} from "../../shared/storeCapitalPlans";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "isAdmin" | "mayAct" | "capabilityCtx" | "overLimit"> & {
  /** Whether an account is an agent's. Left out everywhere but a test. */
  isAgent?: (userId: string) => Promise<boolean>;
  /** Whether the Store opens for this person. Left out everywhere but a test: the garden's own answer. */
  storeOpens?: (req: Request, user: any) => Promise<boolean>;
  /** The stored document. Left out everywhere but a test. */
  doc?: { read(): Promise<unknown>; write(d: CapitalPlansDoc): Promise<void> };
  now?: () => string;
};

const WRITES_PER_WINDOW = 30;
const READS_PER_WINDOW = 120;
const WINDOW_MS = 5 * 60 * 1000;

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, isAdmin, mayAct, capabilityCtx, overLimit } = deps;
  const isAgent = deps.isAgent ?? ((id: string) => isAgentAccount(getPool(), id));
  const storeOpens =
    deps.storeOpens ??
    (async (req: Request, user: any) => gardenFor(user.role, await capabilityCtx(user), readsAsPlainMember(req), true).places.includes("store"));
  const doc = deps.doc ?? {
    read: () => readConfigDocument(getPool(), CAPITAL_PLANS_DOC),
    write: (d: CapitalPlansDoc) => writeConfigDocument(getPool(), CAPITAL_PLANS_DOC, d as unknown as Record<string, unknown>),
  };
  const now = deps.now ?? (() => new Date().toISOString());

  type Who = { user: any; reader: PlanReader; mayChange: boolean };
  async function who(req: Request): Promise<{ ok: true; who: Who } | { ok: false; status: number; body: Record<string, string> }> {
    const user = await authedUser(req);
    if (!user) return { ok: false, status: 401, body: { error: "auth_required" } };
    if (cameThroughAnAgent(req) || (await isAgent(String(user.id)).catch(() => true))) {
      return { ok: false, status: 403, body: { error: "people_only", message: "The village's capital plans are read by a person, never an agent." } };
    }
    const admin = await isAdmin(req);
    const opens = admin ? true : await storeOpens(req, user).catch(() => false);
    if (!admin && !opens) return { ok: false, status: 403, body: { error: "store_closed", message: "The capital plans are for the people the Store opens for." } };
    const mayChange = admin || (await mayAct(req, "role.pay")).ok;
    return { ok: true, who: { user, reader: { isAdmin: admin, storeOpens: opens }, mayChange } };
  }

  app.get("/api/admin/store/capital-plans", async (req, res) => {
    const w = await who(req);
    if (!w.ok) return res.status(w.status).json(w.body);
    if (await overLimit(`store-plans-read:${String(w.who.user.id)}`, READS_PER_WINDOW, WINDOW_MS)) {
      return res.status(429).json({ error: "too_many", message: "That is a lot of reads in a few minutes. Wait a little and try again." });
    }
    try {
      const stored = readPlans(await doc.read());
      const answer: CapitalPlansAnswer = { plans: stored.plans.filter((p) => mayRead(p.audience, w.who.reader)), revision: stored.revision, mayChange: w.who.mayChange };
      res.set("Cache-Control", "private, no-store");
      res.json(answer);
    } catch {
      res.status(500).json({ error: "read_failed", message: "The capital plans could not be read just now." });
    }
  });

  app.put("/api/admin/store/capital-plans", async (req, res) => {
    const w = await who(req);
    if (!w.ok) return res.status(w.status).json(w.body);
    if (!w.who.mayChange) return res.status(403).json({ error: "role_pay_required", message: "The capital plans are changed by an admin or by whoever holds the power to set role pay." });
    if (await overLimit(`store-plans-write:${String(w.who.user.id)}`, WRITES_PER_WINDOW, WINDOW_MS)) {
      return res.status(429).json({ error: "too_many", message: "That is a lot of saves in a few minutes. Wait a little and try again." });
    }
    try {
      const stored = readPlans(await doc.read());
      if (req.body?.revision !== stored.revision) {
        return res.status(409).json({ error: "stale", message: "Somebody changed the plans since you opened them. Read them again, then save." });
      }
      const seen = stored.plans.filter((p) => mayRead(p.audience, w.who.reader));
      const hidden = stored.plans.filter((p) => !mayRead(p.audience, w.who.reader));
      const name = String(w.who.user.name ?? "").trim() || "A member";
      const cleaned = cleanPlans(req.body?.plans, seen, { name, now: now(), newId: () => `plan-${randomBytes(6).toString("hex")}` });
      if (!cleaned.ok) return res.status(400).json({ error: "bad_plans", message: cleaned.problem });
      const next: CapitalPlansDoc = { plans: [...cleaned.plans, ...hidden], revision: stored.revision + 1 };
      if (next.plans.length > PLAN_LIMITS.rows) return res.status(400).json({ error: "bad_plans", message: `That is more than ${PLAN_LIMITS.rows} plans. Take some out first.` });
      await doc.write(next);
      const c = planChanges(seen, cleaned.plans);
      const said = [
        ...c.added.map((t) => `added: ${t}`),
        ...c.changed.map((t) => `changed: ${t}`),
        ...c.removed.map((t) => `taken out: ${t}`),
      ];
      if (said.length) {
        void recordEvent(getPool(), {
          kind: "audit", text: `capital plans ${said.join("; ")}`.slice(0, 1000), actorUserId: String(w.who.user.id),
          entityType: "app_config", entityRef: CAPITAL_PLANS_DOC, audience: "admin",
        });
      }
      const answer: CapitalPlansAnswer = { plans: cleaned.plans, revision: next.revision, mayChange: true };
      res.json(answer);
    } catch {
      res.status(500).json({ error: "save_failed", message: "The capital plans could not be saved just now. Nothing changed." });
    }
  });
}
