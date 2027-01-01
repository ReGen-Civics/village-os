/**
 * THE GARDEN'S ONE VITALS READ (the Admin Garden's 6D, step 0; the lead, 29 Nov 2026: "The Suntower has all the counts
 * and is the second place that all totals and information like that is found. Give a number.").
 *
 *   GET /api/admin/garden/vitals            every vital the garden declares (shared/gardenVitals.ts), for the reader
 *   GET /api/admin/garden/vitals?ids=a,b    only the vitals named: a building reads its own
 *
 * VISIBILITY IS DELEGATED, NEVER RE-DECIDED (the review inbox's rule, server/routes/reviewInbox.ts). Each vital is the
 * answer of its building's OWN read route, called over the loopback with the person's own authorization header, so a
 * vital holds what that building's page shows this person today and nothing more: the one capability gate, every module
 * switch and the applicant doors' guard answer here as they answer there. A route refused to the person makes the vital
 * "refused"; a route that failed makes it "unknown". Never 0.
 *
 * One rule is added, and it only takes away: an applicant vital (a number about people applying) is refused to an agent
 * ACCOUNT, by its own sign-in or its agent token (Rye: "Actually 2 is no"). A person's own agent, through the connector,
 * reads it once the village has recorded its approval of AI agents, the same approval every applicant read through an
 * agent waits on (shared/agentProposals.ts `parseAiApproval`, the `ai-agents-approval` document). Rye, 30 Nov 2026: "the
 * can have the number and information so they can tell me if I ask for it and help me process the MANY applications
 * we're getting and will get."
 *
 * READ-ONLY. Each route is read once per request, however many vitals share it. The `/admin/` prefix names the page,
 * not a gate: a steward who is not an admin reads this and is refused only the vitals whose rooms are closed to them.
 *
 *   GET /api/garden/holders                 who holds each building, for its line on the grounds
 *
 * WHO HOLDS EACH BUILDING (Rye, 28 Nov 2026: "name the roles (and the people in parentheses next to the role name) over
 * every building when we hover over it or click on it in mobile so we can 1. see who's holding things but also 2. see
 * what gaps there"). The platform's one answer to "who holds this power" (GET /api/village/powers), read over the same
 * loopback as the person asking and folded by place (shared/gardenPlacesFor.ts). THE NAMES FOLLOW THE CIRCLE CARD'S RULE
 * (server/routes/circleCard.ts `readsHolderNames`): a signed-in member whose account is live reads first names, anybody
 * else signed in reads the roles alone, and a visitor is asked to sign in.
 */
import type express from "express";
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { markAdminGate } from "../lib/adminGate";
import { isAgentAccount } from "../repos/agentAccounts";
import { getPool } from "../db/pool";
import { readConfigDocument } from "../repos/appConfigDocs";
import { AI_APPROVAL_DOC, parseAiApproval } from "../../shared/agentProposals";
import { holdersByPlace, type PowerRowHolders } from "../../shared/gardenPlacesFor";
import { readsHolderNames } from "./circleCard";
import { answerVital, GARDEN_VITALS, VITAL_ROUTES, type GardenVitalsBody, type RouteRead, type ServerVitalId, type VitalAnswers, type VitalRoute } from "../../shared/gardenVitals";
import { carriedReadOnlyHeaders, carryWriteRefused } from "../lib/readOnlyMark";

export type ReadAs = (path: string) => Promise<RouteRead>;

type Deps = Pick<AppDeps, "authedUser" | "overLimit"> & {
  port: () => number;
  clientIp: (req: express.Request) => string | null;
  /** The loopback reader, as the person in this request. Left out everywhere but a test. */
  readAs?: (req: express.Request) => ReadAs;
  /** Whether this account is an agent's. Left out everywhere but a test: the users table's own flag. */
  isAgent?: (userId: string) => Promise<boolean>;
  /** Whether the village has approved AI agents reading applicant data. Left out everywhere but a test: its own document. */
  applicantDataOpen?: () => Promise<boolean>;
  /** Whether this person reads the holders' first names. Left out everywhere but a test: the circle card's own rule. */
  readsNames?: (user: { id: unknown; role?: unknown }) => Promise<boolean>;
};

/** Each route's own read, as the person in this request. Timed out or unreadable is a failed read, never an empty one. */
function loopback(req: express.Request, deps: Deps): ReadAs {
  return async (path) => {
    try {
      const r = await fetch(`http://127.0.0.1:${deps.port()}${path}`, { // module-review-ok: the loopback to this same process, read as the person asking, never an outside host
        method: "GET",
        headers: {
          authorization: String(req.headers.authorization ?? ""),
          accept: "application/json",
          ...(deps.clientIp(req) ? { "x-forwarded-for": deps.clientIp(req)! } : {}),
          ...carriedReadOnlyHeaders(),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      carryWriteRefused(r.headers);
      const text = await r.text();
      try {
        return { status: r.status, body: text ? JSON.parse(text) : null };
      } catch {
        return { status: 502, body: null };
      }
    } catch {
      return { status: 504, body: null };
    }
  };
}

/** The ids asked for, among the server's own: none asked is all of them; an id it does not know is left out. */
export function idsAsked(q: unknown): ServerVitalId[] {
  const all = GARDEN_VITALS.filter((v) => v.answeredBy === "server").map((v) => v.id as ServerVitalId);
  if (typeof q !== "string" || !q.trim()) return all;
  const asked = new Set(q.split(",").map((s) => s.trim()));
  return all.filter((id) => asked.has(id));
}

/**
 * The answers for these ids, each route read once. `applicantsShut` refuses every applicant vital before its routes are
 * read. PURE but for `read`.
 */
export async function answerVitals(ids: readonly ServerVitalId[], read: ReadAs, applicantsShut: boolean): Promise<Partial<VitalAnswers>> {
  const decls = GARDEN_VITALS.filter((v) => (ids as readonly string[]).includes(v.id));
  const needed = new Set<VitalRoute>();
  for (const v of decls) if (!(v.applicant && applicantsShut)) for (const r of v.reads) needed.add(r);
  const reads = new Map<VitalRoute, RouteRead>();
  await Promise.all(Array.from(needed).map(async (r) => reads.set(r, await read(VITAL_ROUTES[r]))));
  const out: Partial<VitalAnswers> = {};
  for (const v of decls) {
    const id = v.id as ServerVitalId;
    (out as Record<string, unknown>)[id] = v.applicant && applicantsShut ? { state: "refused" } : answerVital(id, v.reads.map((r) => reads.get(r) ?? { status: 504, body: null }));
  }
  return out;
}

export function register(app: Express, deps: Deps): void {
  const { authedUser, overLimit } = deps;
  const isAgent = deps.isAgent ?? ((id: string) => isAgentAccount(getPool(), id));
  const applicantDataOpen = deps.applicantDataOpen ?? (async () => parseAiApproval(await readConfigDocument(getPool(), AI_APPROVAL_DOC)).approved);

  app.get("/api/admin/garden/vitals", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required", message: "Sign in first." });
    // The gate this route consults is each room's own, behind the loopback; the reader is known. Said to the
    // default-deny under /api/admin, which otherwise refuses a 2xx no gate was asked about.
    markAdminGate(req);
    if (await overLimit(`garden-vitals:${String(user.id)}`, 60, 60_000)) return res.status(429).json({ error: "too_many" });
    // An agent ACCOUNT gets no applicant number, by its own sign-in or its agent token (Rye: "Actually 2 is no"). When
    // the agent flag cannot be read, this steps aside as the applicant doors' guard does ("Let it through"): the desk's
    // own read behind the vital still asks the same guard.
    let agentAccount = !!(req as { agentToken?: unknown }).agentToken;
    if (!agentAccount) {
      try {
        agentAccount = await isAgent(String(user.id));
      } catch {
        agentAccount = false;
      }
    }
    // A person's own agent, through the connector, reads it once the village has approved AI agents (Rye, 30 Nov 2026).
    // An approval that cannot be read is not given: it starts off.
    let connectorShut = false;
    if (!agentAccount && cameThroughAnAgent(req)) {
      try {
        connectorShut = !(await applicantDataOpen());
      } catch {
        connectorShut = true;
      }
    }
    const read = (deps.readAs ?? ((r) => loopback(r, deps)))(req);
    const vitals = await answerVitals(idsAsked(req.query.ids), read, agentAccount || connectorShut);
    const body: GardenVitalsBody = { at: new Date().toISOString(), vitals };
    res.set("Cache-Control", "no-store");
    res.json(body);
  });

  const readsNames = deps.readsNames ?? ((u) => readsHolderNames(getPool(), u, u.role === "admin" || u.role === "founder"));
  app.get("/api/garden/holders", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required", message: "Sign in first." });
    if (await overLimit(`garden-holders:${String(user.id)}`, 60, 60_000)) return res.status(429).json({ error: "too_many" });
    const read = (deps.readAs ?? ((r) => loopback(r, deps)))(req);
    const powers = await read("/api/village/powers");
    const rows = (powers.body as { powers?: PowerRowHolders[] } | null)?.powers;
    // Never "nobody holds it" for an answer that did not arrive: the buildings then say nothing about who holds them.
    if (powers.status !== 200 || !Array.isArray(rows)) return res.status(502).json({ error: "unreadable" });
    res.set("Cache-Control", "private, no-store");
    res.json({ places: holdersByPlace(rows, await readsNames(user)) });
  });
}
