/**
 * WHAT AN AGENT MAY DO, as three shelves read from the code's own lists on this tree (design/AGENTS.md 2.5, build
 * step 3; the founder, 28 Nov 2026, on the middle shelf: "NO leave them open to agents."). Pure: no I/O.
 *
 *   A person's alone          ALWAYS_A_PERSON (shared/agentAdmin.ts) and CLOSED_NOW (shared/valueRoutes.ts).
 *   Open to an agent today,   AWAITING_INSTRUCTION_CHECK (shared/valueRoutes.ts). The record of an instruction is not
 *   and marked for a          built, and nothing closes these: each says what the connector does with it TODAY.
 *   recorded instruction
 *   Open by the founder's     OPENED_BY_RULING (shared/valueRoutes.ts), then the agents' path list, the reads the
 *   ruling                    connector always has, and the lead-approved writes.
 *
 * TODAY is never assumed from the shelf a list puts a route on: it is the connector's own decision for that route
 * (adminRequestDecision), the same pure function the server runs at every `admin_request` call, with this village's
 * list as the agent-admin-paths read gives it. The full-access role's agent is decided by fullAccessDecision, which
 * reads the platform's whole variable table (about 60 KB in this chunk), so it is not run here: FULL_ACCESS_OPENS
 * names the routes on these shelves it opens with the shipped list, and shelves.test.ts runs fullAccessDecision over
 * every route on every shelf and fails by name when the code and this list part. The page says where it comes from.
 */
import { ALWAYS_A_PERSON, LEAD_APPROVED_WRITES, SHIPPED_AGENT_READS, adminRequestDecision, type AgentAdminPathsDoc, type PersonMode } from "@shared/agentAdmin";
import { AWAITING_INSTRUCTION_CHECK, CLOSED_NOW, OPENED_BY_RULING, type OpenedByRuling } from "@shared/valueRoutes";

export type Today = "open" | "refused";

/**
 * Of the routes on the three shelves, the ones fullAccessDecision opens to the full-access role's agent, with the
 * shipped agents' list. Pinned by shelves.test.ts against the decision itself, so it cannot drift from the code.
 */
export const FULL_ACCESS_OPENS: readonly string[] = [
  "POST /api/admin/org/drafts/:id/publish",
  "PUT /api/admin/submissions/:id/status",
  "PUT /api/admin/circles/:id",
  "POST /api/admin/seasons/roll",
  "PUT /api/admin/events/:id",
  "DELETE /api/admin/events/:id",
];

export interface RouteToday {
  route: string;
  method: string;
  path: string;
  /** What the connector does today for an agent held to the village's list. */
  listed: Today;
  /** What it does today for the full-access role's agent (FULL_ACCESS_OPENS). */
  fullAccess: Today;
  /** The connector's own words when it refuses the listed agent. */
  refusedWords: string | null;
}

/** "POST /api/admin/x/:id" as method, a concrete path the decision can read, and the path as written. */
function split(route: string): { method: string; path: string; concrete: string } {
  const at = route.indexOf(" ");
  const method = route.slice(0, at);
  const path = route.slice(at + 1);
  return { method, path, concrete: path.replace(/:[A-Za-z][A-Za-z0-9]*/g, "x") };
}

export function routeToday(route: string, doc: AgentAdminPathsDoc, opts: { leadApprovedWrites: boolean }): RouteToday {
  const { method, path, concrete } = split(route);
  const o = { leadApprovedWrites: opts.leadApprovedWrites, applicantDataOpen: false };
  const listed = adminRequestDecision(method, concrete, doc, null, o);
  return { route, method, path, listed: listed.ok ? "open" : "refused", fullAccess: FULL_ACCESS_OPENS.includes(route) ? "open" : "refused", refusedWords: listed.ok ? null : listed.words };
}

/** The area a route belongs to, for grouping: the first word after /api/admin/ or /api/. */
export function areaOf(path: string): string {
  const segs = path.split("/").filter(Boolean);
  return segs[1] === "admin" ? segs[2] ?? "admin" : segs[1] ?? "";
}

export interface PersonRule {
  key: string;
  words: string;
  mode: PersonMode;
}

export interface Shelves {
  personAlone: { rules: PersonRule[]; closedNow: RouteToday[] };
  openMarked: Array<{ area: string; routes: RouteToday[] }>;
  byRuling: Array<OpenedByRuling & RouteToday>;
  list: AgentAdminPathsDoc["paths"];
  shippedReads: typeof SHIPPED_AGENT_READS;
  leadApproved: { on: boolean; routes: Array<{ kind: string; method: string; path: string }> };
}

export function buildShelves(doc: AgentAdminPathsDoc, opts: { leadApprovedWrites: boolean }): Shelves {
  const groups = new Map<string, RouteToday[]>();
  for (const route of AWAITING_INSTRUCTION_CHECK) {
    const r = routeToday(route, doc, opts);
    const area = areaOf(r.path);
    groups.set(area, [...(groups.get(area) ?? []), r]);
  }
  return {
    personAlone: {
      rules: ALWAYS_A_PERSON.map((r) => ({ key: r.key, words: r.words, mode: r.mode })),
      closedNow: CLOSED_NOW.map((route) => routeToday(route, doc, opts)),
    },
    openMarked: Array.from(groups, ([area, routes]) => ({ area, routes })).sort((a, b) => a.area.localeCompare(b.area)),
    byRuling: OPENED_BY_RULING.map((o) => ({ ...o, ...routeToday(o.route, doc, opts) })),
    list: doc.paths,
    shippedReads: SHIPPED_AGENT_READS,
    leadApproved: { on: opts.leadApprovedWrites, routes: LEAD_APPROVED_WRITES.map((e) => ({ kind: e.kind, method: e.method, path: e.path })) },
  };
}

/** On the middle shelf: how many routes, how many the connector refuses a listed agent, and which the full-access role's agent reaches. */
export function openShelfToday(s: Shelves): { total: number; refusedListed: number; fullReaches: RouteToday[] } {
  const all = s.openMarked.flatMap((g) => g.routes);
  return { total: all.length, refusedListed: all.filter((r) => r.listed === "refused").length, fullReaches: all.filter((r) => r.fullAccess === "open") };
}
