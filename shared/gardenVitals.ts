/**
 * THE GARDEN'S VITALS, DECLARED ONCE (the Admin Garden's 6D, step 0; the lead, 29 Nov 2026: "The Suntower has all the
 * counts and is the second place that all totals and information like that is found. Give a number.").
 *
 * Every total the Admin Garden knows is declared here, once: what it counts, the building it belongs to, the room
 * (place, view and filter) a person opens to act on it, the routes it is read from, and who may see it. One server read
 * answers them all for the person asking (`GET /api/admin/garden/vitals`, server/routes/gardenVitals.ts), with the pure
 * answers below, so a building's tile, the Sun Watchtower, a lantern and Scarlet's greeting read the same answer and can
 * never disagree.
 *
 * THE TRUTH RULES (QA, non-negotiable), kept by `answerVital`:
 *   - a read that failed, or answered in a shape its building would not draw, is "unknown": never 0, never quiet;
 *   - a read refused to this person (401, 403) is "refused": they may not open the room, so they do not get the number;
 *   - nothing is invented: every number below is a field a building's own route already sends.
 *
 * WHO MAY SEE A VITAL is the room's own rule, never re-decided here: the server reads each route over the loopback AS the
 * person asking (the review inbox's way), so the one capability gate, every module switch and the applicant doors'
 * guard answer exactly as they answer on the building's own page. On top of that, an `applicant` vital (a number about
 * people applying) is refused to an agent account (its sign-in or its token), and to a person's own agent through the
 * connector until the village has approved AI agents; a client shows it in the two homes `APPLICANT_TOTAL_HOMES` names
 * and nowhere else.
 *
 * Pure: no database, no Express, no React. Read by the server's route and by the garden's admin chunks only.
 */
import type { GardenPlaceKey } from "./gardenArt";
import { readWaiting } from "./waitingOnYou";
import { OPEN_STATUSES } from "./seatApplications";
import { TRACK } from "./applicantOnboarding";
import { testFailed, type TowerNeedsSettings } from "./towerNeeds";
import { LANTERN_OF } from "./gardenLanternOf";
import type { InboxSource } from "./reviewInboxSources";
import { flowOf, invoicesOf, investorsOf, outstandingOf, owedOf, type FlowFact, type InvestorsFact, type InvoicesFact, type OutstandingFact, type OwedFact } from "./storeVitals";

/** How many of the agent record's newest acts are read (the Nest's own ACTIONS_READ_LIMIT; a test holds the two equal). */
export const AGENT_ACTS_READ_LIMIT = 500;

/**
 * THE TWO HOMES OF AN APPLICANT NUMBER (Rye, 29 Nov 2026). The Gate's board is the first (its own read,
 * gate/boardModel.ts `APPLICANT_COUNT_HOME`); the Sun Watchtower is the second. A client hands an applicant vital to no
 * other surface (`vitalsFor`), and gardenVitals.test.ts refuses any other client file that names one.
 */
export const APPLICANT_TOTAL_HOMES = ["gate.board", "watchtower.vitals"] as const;
export type VitalSurface = (typeof APPLICANT_TOTAL_HOMES)[number] | "building";

/** The routes the vitals are read from, each the one its building's own page reads today. */
export const VITAL_ROUTES = {
  inbox: "/api/admin/review/inbox",
  waiting: "/api/governance/waiting-on-me",
  desk: "/api/admin/open-proposals",
  memberApplications: "/api/governance/role-applications",
  budgets: "/api/budgets",
  seasons: "/api/admin/seasons",
  road: "/api/admin/road",
  comms: "/api/admin/comms/settings",
  agentActs: `/api/admin/agent-actions?limit=${AGENT_ACTS_READ_LIMIT}`,
  cashQueue: "/api/cash-owed/queue",
  moonQueue: "/api/moon-review/queue",
  payBoard: "/api/moon-review/pay-board",
  moonFlow: "/api/admin/store/moon-flow",
  investorInterest: "/api/admin/submissions?type=investor-interest",
  investorKeys: "/api/admin/investor-access",
} as const;
export type VitalRoute = keyof typeof VITAL_ROUTES;

/** The places a lantern counts decisions for (`LANTERN_OF`), in the garden's order. */
const LANTERN_PLACES = (["fire", "hall", "gate", "store", "tower", "greenhouse"] as const).filter((p) => Object.values(LANTERN_OF).includes(p));

export const VITAL_IDS = [
  "fire.needs",
  "fire.waiting",
  "hall.waiting",
  "gate.applicants",
  "gate.yourMove",
  "gate.waiting",
  "store.purse",
  "store.waiting",
  "store.owed",
  "store.invoices",
  "store.outstanding",
  "store.flow",
  "store.investors",
  "tower.mail",
  "tower.troubles",
  "tower.waiting",
  "greenhouse.season",
  "greenhouse.waiting",
  "ceiba.road",
  "spring.health",
  "nest.agents",
] as const;
export type VitalId = (typeof VITAL_IDS)[number];

export interface VitalDeclaration {
  id: VitalId;
  /** The building it belongs to: the Watchtower groups by this. */
  place: GardenPlaceKey;
  /** Its name, in English, for the server and the registry. A page says it in the reader's language. */
  label: string;
  /** What it counts, one sentence. */
  counts: string;
  /** The room a person opens to act on it, filtered to what it counted where that room has a filter. */
  door: { place: GardenPlaceKey; view: string; params?: Readonly<Record<string, string>> };
  /** The routes it is read from, as the person asking. Empty for a vital its building reads itself (`answeredBy`). */
  reads: readonly VitalRoute[];
  /** Who may see it, in words: always the room's own rule. */
  sees: string;
  /** A number about people applying: two homes only; never an agent account's; a connector's only with AI agents approved. */
  applicant?: true;
  /**
   * "server": answered by the one read. "building": a state, never a total, that its building works out from reads of its
   * own (the Spring's verdict reads nine routes and its own rules); a page reads it from that building's code.
   */
  answeredBy: "server" | "building";
}

const ROOM = "Whoever the room's own read answers: the read is made as the person asking.";
const APPLICANT_ROOM = `${ROOM} Never an agent account; a person's own agent through the connector only once the village has approved AI agents.`;

const waitingHere = (place: (typeof LANTERN_PLACES)[number], door: VitalDeclaration["door"], applicant = false): VitalDeclaration => ({
  id: `${place}.waiting` as VitalId,
  place,
  label: "Decisions waiting here",
  counts: `The decisions waiting on this person that belong to this building: its lantern on the map, the one count split by place.`,
  door,
  reads: ["inbox"],
  sees: applicant ? APPLICANT_ROOM : ROOM,
  ...(applicant ? { applicant: true as const } : {}),
  answeredBy: "server",
});

export const GARDEN_VITALS: readonly VitalDeclaration[] = [
  {
    id: "fire.needs",
    place: "fire",
    label: "What needs you",
    counts: "Every decision waiting on this person (the one count): applications are listed and never counted in it.",
    door: { place: "fire", view: "today" },
    reads: ["inbox"],
    sees: ROOM,
    answeredBy: "server",
  },
  waitingHere("fire", { place: "fire", view: "today" }),
  waitingHere("hall", { place: "hall", view: "waiting" }),
  {
    id: "gate.applicants",
    place: "gate",
    label: "Everyone applying",
    counts: "Every application in the process, once each: the desk's applications at a step of the process and members' open applications for a role. The Gate board's total.",
    door: { place: "gate", view: "board" },
    reads: ["desk", "memberApplications"],
    sees: `${APPLICANT_ROOM} The whole desk must be open to them, as the board asks.`,
    applicant: true,
    answeredBy: "server",
  },
  {
    id: "gate.yourMove",
    place: "gate",
    label: "Applications",
    counts: "The applications whose next act is this person's, once each, and the day the oldest arrived.",
    door: { place: "gate", view: "coming-in" },
    reads: ["waiting"],
    sees: APPLICANT_ROOM,
    applicant: true,
    answeredBy: "server",
  },
  // The Gate's lantern counts invitations and intake asks: it is held to the applicant homes as well, to be safe.
  waitingHere("gate", { place: "gate", view: "coming-in" }, true),
  {
    id: "store.purse",
    place: "store",
    label: "Money",
    counts: "This moon's purse: what is left of what was planned.",
    door: { place: "store", view: "books", params: { panel: "holds" } },
    reads: ["budgets"],
    sees: ROOM,
    answeredBy: "server",
  },
  waitingHere("store", { place: "store", view: "now" }),
  // The Store's command centre (Rye, 30 Nov 2026: "That's an acceptable v1"). Each worked out in shared/storeVitals.ts.
  {
    id: "store.owed",
    place: "store",
    label: "Payouts waiting",
    counts: "Cash the village owes its members and has not paid: how many people and lines, and the amount in each currency.",
    door: { place: "store", view: "books", params: { panel: "owes" } },
    reads: ["cashQueue"],
    sees: `${ROOM} The holder of the power to pay cash.`,
    answeredBy: "server",
  },
  {
    id: "store.invoices",
    place: "store",
    label: "Invoices waiting",
    counts: "Moon invoices waiting for approval: a floor when the queue withholds an invoice from this person.",
    door: { place: "store", view: "books", params: { panel: "promised" } },
    reads: ["moonQueue"],
    sees: `${ROOM} A holder of one of the moon review's keys.`,
    answeredBy: "server",
  },
  {
    id: "store.outstanding",
    place: "store",
    label: "Outstanding",
    counts: "Token lines approved or waiting for approval and not yet issued, in each token.",
    door: { place: "store", view: "books", params: { panel: "promised" } },
    reads: ["payBoard"],
    sees: `${ROOM} The holder of the power to pay cash, or to approve the moon alone.`,
    answeredBy: "server",
  },
  {
    id: "store.flow",
    place: "store",
    label: "This moon in and out",
    counts: "Money the platform took this moon, money reversed, and cash marked paid to members, in each currency.",
    door: { place: "store", view: "record" },
    reads: ["moonFlow"],
    sees: `${ROOM} An admin or the holder of the power to pay cash; never an agent.`,
    answeredBy: "server",
  },
  {
    id: "store.investors",
    place: "store",
    label: "Investors",
    counts: "How many people hold a key to the investor page, and how many investor answers wait for a decision. New interest is decided where it arrives.",
    door: { place: "store", view: "investors" },
    // The keys decide who holds one; when they cannot be read the answers do, as on the Stage (`FALLBACK_READS`).
    reads: ["investorInterest", "investorKeys"],
    sees: `${ROOM} Whoever may read the forms desk's investor answers.`,
    answeredBy: "server",
  },
  {
    id: "tower.mail",
    place: "tower",
    label: "Mail",
    counts: "Whether the village's mail is live: the Tower's connection state.",
    door: { place: "tower", view: "connection" },
    reads: ["comms"],
    sees: ROOM,
    answeredBy: "server",
  },
  {
    id: "tower.troubles",
    place: "tower",
    label: "Mail troubles",
    counts: "What waits on this person in the Tower that is not a decision: a broken connection, letters that failed.",
    door: { place: "tower", view: "connection" },
    reads: ["inbox"],
    sees: `${ROOM} Only a person who may look at the village's mail.`,
    answeredBy: "server",
  },
  waitingHere("tower", { place: "tower", view: "desk" }),
  {
    id: "greenhouse.season",
    place: "greenhouse",
    label: "The season",
    counts: "The season that covers today, and its last day.",
    door: { place: "greenhouse", view: "seasons" },
    reads: ["seasons"],
    sees: ROOM,
    answeredBy: "server",
  },
  waitingHere("greenhouse", { place: "greenhouse", view: "changes" }),
  {
    id: "ceiba.road",
    place: "ceiba",
    label: "The road to launch",
    counts: "The stones walked of the total, what still blocks the vote, and whether it carried.",
    door: { place: "ceiba", view: "road" },
    reads: ["road"],
    sees: ROOM,
    answeredBy: "server",
  },
  {
    id: "spring.health",
    place: "spring",
    label: "Health",
    counts: "The Spring's verdict on the village's health: a state, never a total.",
    door: { place: "spring", view: "now" },
    reads: [],
    sees: "Whoever the Spring's own reads answer.",
    answeredBy: "building",
  },
  {
    id: "nest.agents",
    place: "nest",
    label: "Agents",
    counts: "The agents' acts in the record (its newest 500), and the ones a guard refused.",
    door: { place: "nest", view: "did" },
    reads: ["agentActs"],
    sees: ROOM,
    answeredBy: "server",
  },
];

/**
 * Reads a vital falls back from rather than failing on: when one of these is refused or fails, the vital is still known,
 * from its other reads, and its fact says which. Each is named here so the truth rule ("a failed read is unknown") has
 * its exceptions written down, and gardenVitals.test.ts holds each one to its fallback.
 */
export const FALLBACK_READS: Readonly<Partial<Record<VitalId, readonly VitalRoute[]>>> = {
  "store.investors": ["investorKeys"],
};

export const VITAL_OF: Readonly<Record<VitalId, VitalDeclaration>> = Object.fromEntries(GARDEN_VITALS.map((v) => [v.id, v])) as Record<VitalId, VitalDeclaration>;

/** The vitals the one read answers. */
export const SERVER_VITAL_IDS = GARDEN_VITALS.filter((v) => v.answeredBy === "server").map((v) => v.id);
export type ServerVitalId = Exclude<VitalId, "spring.health">;

// ── What each vital knows ──────────────────────────────────────────────────────────────────────────────────────

/** The one count, as the review inbox's answer sends it (`counts`), with the queues that did not load. */
export interface NeedsFact {
  decisions: number;
  applications: number;
  /** Of `applications`, those waiting on this reader (shared/reviewInbox.ts `decisionCounts`). */
  applicationsYours: number;
  blocked: number;
  unknown: string[];
  waiting: number;
}
/** A number, and whether it is a floor because some queue it counts did not load. */
export interface CountFact {
  count: number;
  atLeast: boolean;
}
export type YourMoveFact = { waits: false } | { waits: true; count: number; oldestOn: string };
export type PurseFact = { moon: false } | { moon: true; leftMinor: number; plannedMinor: number; currency: string };
export type MailKind = "not-connected" | "test-failed" | "paused" | "rehearsing" | "off-connected" | "live" | "module-off";
export interface MailFact {
  kind: MailKind;
}
export type SeasonFact = { running: false } | { running: true; name: string; endsOn: string | null };
export interface RoadFact {
  walked: number;
  total: number;
  blocking: number | null;
  carried: boolean;
}
export interface AgentsFact {
  acts: number;
  refused: number;
}

export interface VitalFacts {
  "fire.needs": NeedsFact;
  "fire.waiting": CountFact;
  "hall.waiting": CountFact;
  "gate.applicants": CountFact;
  "gate.yourMove": YourMoveFact;
  "gate.waiting": CountFact;
  "store.purse": PurseFact;
  "store.waiting": CountFact;
  "store.owed": OwedFact;
  "store.invoices": InvoicesFact;
  "store.outstanding": OutstandingFact;
  "store.flow": FlowFact;
  "store.investors": InvestorsFact;
  "tower.mail": MailFact;
  "tower.troubles": CountFact;
  "tower.waiting": CountFact;
  "greenhouse.season": SeasonFact;
  "greenhouse.waiting": CountFact;
  "ceiba.road": RoadFact;
  "nest.agents": AgentsFact;
}

export type VitalAnswer<F> = { state: "unknown" } | { state: "refused" } | { state: "known"; fact: F };
export type VitalAnswers = { [K in ServerVitalId]: VitalAnswer<VitalFacts[K]> };

/** The one read's body. `at` is when it was read (ISO), so every tile can say how fresh it is. */
export interface GardenVitalsBody {
  at: string;
  vitals: Partial<VitalAnswers>;
}

/** One route's answer, as the server's loopback read keeps it. A read that never arrived is status 0 or 5xx. */
export interface RouteRead {
  status: number;
  body: unknown;
}

const UNKNOWN = { state: "unknown" } as const;
const REFUSED = { state: "refused" } as const;
const isRefusal = (status: number) => status === 401 || status === 403;
const isOk = (status: number) => status >= 200 && status < 300;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Refused first (any read refused), then unknown (any read failed), then the body's own answer. */
function gate<F>(reads: readonly RouteRead[], known: (...bodies: unknown[]) => F | null): VitalAnswer<F> {
  if (reads.some((r) => isRefusal(r.status))) return REFUSED;
  if (reads.some((r) => !isOk(r.status))) return UNKNOWN;
  const fact = known(...reads.map((r) => r.body));
  return fact === null ? UNKNOWN : { state: "known", fact };
}

/** The one count from the inbox's answer. A server one release behind always sends `counts`; without it, unknown. */
export function needsOf(body: unknown): NeedsFact | null {
  // The inbox always sends its sections with its counts; an answer without them is not the inbox's, as the Fire reads it.
  const c = obj(body) && Array.isArray(body.sections) ? body.counts : null;
  if (!obj(c) || !num(c.decisions)) return null;
  return {
    decisions: c.decisions,
    applications: num(c.applications) ? c.applications : 0,
    // An older answer without it: every listed application read as the reader's, as the sentence said before.
    applicationsYours: num(c.applicationsYours) ? c.applicationsYours : num(c.applications) ? c.applications : 0,
    blocked: num(c.blocked) ? c.blocked : 0,
    unknown: Array.isArray(c.unknown) ? c.unknown.filter((s): s is string => typeof s === "string") : [],
    waiting: num(c.waiting) ? c.waiting : 0,
  };
}

/** One place's lantern: `byPlace[place]`, a floor when a queue of that place did not load. */
export function waitingHereOf(body: unknown, place: GardenPlaceKey): CountFact | null {
  if (!obj(body) || !obj(body.byPlace)) return null;
  const v = body.byPlace[place];
  const count = num(v) ? v : 0;
  const failed = Array.isArray(body.failedSources) ? body.failedSources : [];
  const atLeast = failed.some((s) => typeof s === "string" && (LANTERN_OF as Record<string, GardenPlaceKey>)[s as InboxSource] === place);
  return { count, atLeast };
}

/** The Gate board's total: the desk's applications at a step of the process, and members' open applications, once each. */
export function applicantsOf(desk: unknown, members: unknown): CountFact | null {
  const d = obj(desk) && Array.isArray(desk.proposals) ? desk.proposals : null;
  const m = obj(members) && Array.isArray(members.applications) ? members.applications : null;
  if (!d || !m) return null;
  const outside = new Set<string>();
  for (const p of d) if (obj(p) && typeof p.id === "string" && p.id && obj(p.stage) && (TRACK as readonly unknown[]).includes(p.stage.key)) outside.add(p.id);
  const inside = new Set<string>();
  for (const a of m) if (obj(a) && typeof a.id === "string" && a.id && (OPEN_STATUSES as readonly unknown[]).includes(a.status)) inside.add(a.id);
  return { count: outside.size + inside.size, atLeast: false };
}

/** What waits on this person at the Gate: each application once, by its id, and the day the oldest arrived. */
export function yourMoveOf(body: unknown): YourMoveFact | null {
  const w = readWaiting(body);
  if (!w) return null;
  const days = [...w.applications.map((a) => a.appliedOn), ...(w.openProposals ?? []).map((o) => o.confirmedOn)].filter((d): d is string => typeof d === "string" && d.length > 0).sort();
  const count = new Set([...w.applications.map((a) => a.id), ...(w.openProposals ?? []).map((o) => o.id)]).size;
  return days.length === 0 || count === 0 ? { waits: false } : { waits: true, count, oldestOn: days[0] };
}

export function purseOf(body: unknown): PurseFact | null {
  if (!obj(body)) return null;
  const f = body.figure;
  if (!f) return { moon: false };
  if (!obj(f) || typeof f.leftMinor !== "number" || typeof f.plannedMinor !== "number" || typeof f.currency !== "string") return null;
  return { moon: true, leftMinor: f.leftMinor, plannedMinor: f.plannedMinor, currency: f.currency };
}

/** The Tower's connection state, by the Tower's own order (tower/towerState.ts `connectionState`; a test holds the two equal). */
export function mailKindOf(s: TowerNeedsSettings & { settings?: { paused?: boolean } | null }): MailKind {
  const failed = testFailed(s);
  const open = (s.checklist ?? []).filter((i) => i.required && !i.done && !(failed && i.key === "test-email"));
  if (open.length > 0) return "not-connected";
  if (failed && s.testEmail) return "test-failed";
  if (s.settings?.paused) return "paused";
  if (s.lifecycle === "preview") return "rehearsing";
  if (s.lifecycle !== "members" && s.lifecycle !== "public") return "off-connected";
  return "live";
}

/** The inbox's `towerWaits`: a number; null when the person may not look at the mail; "failed" when it did not load. */
export function troublesOf(body: unknown): VitalAnswer<CountFact> {
  if (!obj(body) || !("towerWaits" in body)) return UNKNOWN;
  const t = body.towerWaits;
  if (t === null) return REFUSED;
  if (num(t)) return { state: "known", fact: { count: t, atLeast: false } };
  return UNKNOWN;
}

export function seasonOf(body: unknown): SeasonFact | null {
  if (!obj(body) || !Array.isArray(body.seasons)) return null;
  const current = body.seasons.find((s) => obj(s) && s.id === body.currentId && typeof s.name === "string") as Record<string, unknown> | undefined;
  if (!current) return { running: false };
  const endsOn = typeof current.endsOn === "string" && current.endsOn ? current.endsOn : null;
  return { running: true, name: current.name as string, endsOn };
}

export function roadOf(body: unknown): RoadFact | null {
  if (!obj(body) || !num(body.walked) || !num(body.total)) return null;
  return { walked: body.walked, total: body.total, blocking: num(body.blocking) ? body.blocking : null, carried: obj(body.vote) && body.vote.carried === true };
}

export function agentsOf(body: unknown): AgentsFact | null {
  const actions = obj(body) ? body.actions : null;
  if (!Array.isArray(actions)) return null;
  return { acts: actions.length, refused: actions.filter((a) => obj(a) && a.state === "refused").length };
}

/**
 * One vital's answer from its routes' reads (in its declaration's `reads` order). PURE. The caller has already decided
 * whether the person may see an applicant vital at all.
 */
export function answerVital<K extends ServerVitalId>(id: K, reads: readonly RouteRead[]): VitalAnswer<VitalFacts[K]> {
  type A = VitalAnswer<VitalFacts[K]>;
  switch (id) {
    case "fire.needs":
      return gate(reads, needsOf) as A;
    case "fire.waiting":
    case "hall.waiting":
    case "gate.waiting":
    case "store.waiting":
    case "tower.waiting":
    case "greenhouse.waiting":
      return gate(reads, (b) => waitingHereOf(b, VITAL_OF[id].place)) as A;
    case "gate.applicants":
      return gate(reads, applicantsOf) as A;
    case "gate.yourMove":
      return gate(reads, yourMoveOf) as A;
    case "store.purse":
      return gate(reads, purseOf) as A;
    case "store.owed":
      return gate(reads, owedOf) as A;
    case "store.invoices":
      return gate(reads, invoicesOf) as A;
    case "store.outstanding":
      return gate(reads, outstandingOf) as A;
    case "store.flow":
      return gate(reads, flowOf) as A;
    case "store.investors": {
      // The answers are the room's own read: refused or failed there, so is the vital. The keys only sharpen it: when
      // they are refused (an admin's read) or failed, the count falls back to the answers and says so (`fromKeys`).
      const [answers, keys] = reads;
      const g = gate(answers ? [answers] : [], () => true);
      if (g.state !== "known") return g as A;
      const fact = investorsOf(answers!.body, keys && isOk(keys.status) ? keys.body : null);
      return (fact ? { state: "known", fact } : UNKNOWN) as A;
    }
    case "tower.mail": {
      // The messages module switched off answers 404 `module_disabled`: that is a state the Tower says, not a failure.
      const r = reads[0];
      if (r && r.status === 404 && obj(r.body) && r.body.error === "module_disabled") return { state: "known", fact: { kind: "module-off" } } as A;
      return gate(reads, (b) => (obj(b) ? { kind: mailKindOf(b as never) } : null)) as A;
    }
    case "tower.troubles": {
      const g = gate(reads, () => true);
      return (g.state === "known" ? troublesOf(reads[0]?.body) : g) as A;
    }
    case "greenhouse.season":
      return gate(reads, seasonOf) as A;
    case "ceiba.road":
      return gate(reads, roadOf) as A;
    case "nest.agents":
      return gate(reads, agentsOf) as A;
  }
  return UNKNOWN as A;
}

/**
 * The vitals a surface may draw, from the declaration. A building's own page gets every vital but an applicant one; the
 * two applicant homes get them all. PURE.
 */
export function vitalsFor(surface: VitalSurface, ids: readonly VitalId[] = VITAL_IDS): VitalId[] {
  return ids.filter((id) => !VITAL_OF[id].applicant || (APPLICANT_TOTAL_HOMES as readonly string[]).includes(surface));
}

/** Whole days from `today` (YYYY-MM-DD) to `endsOn`, the end day counted; null for a day out of shape. */
export function daysUntil(endsOn: string, today: string): number | null {
  const at = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) : NaN);
  const a = at(today);
  const b = at(endsOn);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000) + 1);
}
