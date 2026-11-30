/**
 * THE VITALS AS DATA (the lead, 29 Nov 2026: "the place where all village vitals are found and they all link to their
 * buildings to dig in deeper"). Pure: no React, no fetching, so the truth rules below are tested on their own.
 *
 * Each vital is read from the route its own building reads, with that building's own parser, so a tile can never say a
 * number its building's page would not:
 *
 *   needs         the Fire's read (`GET /api/admin/review/inbox`), counted by `readAnswer`, said by the Fire's own line
 *   applications  what waits on this person (`GET /api/governance/waiting-on-me`, the Gate's "Your move"), and how many
 *                 (the lead, 29 Nov 2026: "The Suntower has all the counts and is the second place that all totals and
 *                 information like that is found. Give a number." The Gate's board is the first.)
 *   money         the Store's moon purse (`GET /api/budgets`, the first row of the Store's Now)
 *   season        the Greenhouse's season (`GET /api/admin/seasons`)
 *   road          the Ceiba's road (`GET /api/admin/road`): stones walked of the total
 *   mail          the Tower's connection (`GET /api/admin/comms/settings`, read by `connectionState`)
 *   health        the Spring's verdict (its own reads, `springFacts` and `verdictOf`)
 *   agents        the Nest's record (`GET /api/admin/agent-actions`): acts, and the ones refused
 *
 * THE TRUTH RULES (QA, non-negotiable):
 *   - a read that failed is "unknown": the tile says "Not known" with a way to try again, never zero, quiet or nothing;
 *   - a read refused to this person (401, 403) is "refused": the tile says "Closed to you";
 *   - an answer that is not the shape its building reads is "unknown" too: a building would not draw it either.
 */
import { readAnswer, type InboxCounts } from "@/components/reviewInbox/useReviewInbox";
import { readWaiting } from "@shared/waitingOnYou";
import type { RoadView } from "@shared/roadView";
import type { SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import { connectionState, type ConnectionState } from "@/components/admin/tower/towerState";
import type { BudgetRead } from "@/components/admin/store/picture";
/**
 * How many of the agent record's newest acts the Nest reads (nest/agentReads.ts ACTIONS_READ_LIMIT; a test in the Nest's
 * folder holds the two equal). Held here, so the Watchtower imports nothing from the Nest's folder (its chunk stays its own).
 */
export const AGENT_ACTS_READ_LIMIT = 500;

/** What the Watchtower reads of one agent act: whether a guard refused it, as the Nest's record counts it (kindOf). */
interface AgentActState {
  state?: string | null;
}
import type { Verdict } from "@/components/admin/spring/springFacts";
import type { GardenPlaceKey } from "@shared/gardenArt";

/** One read, as the Watchtower keeps it: its status, and for an answer that is not OK, its body too (a 404's word). */
export type VitalRead =
  | { phase: "loading" }
  | { phase: "answered"; status: number; ok: boolean; body: unknown; at: number }
  | { phase: "unreached"; at: number };

/** What a tile says: still reading, not known, closed to this person, or a fact. */
export type Vital<F> = { state: "loading" } | { state: "unknown" } | { state: "refused" } | { state: "known"; fact: F };

const isRefusal = (status: number): boolean => status === 401 || status === 403;

/** The common start of every vital: loading, refused and failed are said before any body is read. */
function gate<F>(read: VitalRead, known: (body: unknown) => F | null): Vital<F> {
  if (read.phase === "loading") return { state: "loading" };
  if (read.phase === "unreached") return { state: "unknown" };
  if (isRefusal(read.status)) return { state: "refused" };
  if (!read.ok) return { state: "unknown" };
  const fact = known(read.body);
  return fact === null ? { state: "unknown" } : { state: "known", fact };
}

// ── The eight vitals ───────────────────────────────────────────────────────────────────────────────────────────

/** What needs you: the Fire's own count of decisions, applications left out of it (the Fire's DecisionsLine). */
export function needsVital(read: VitalRead): Vital<{ counts: InboxCounts }> {
  return gate(read, (body) => {
    const answer = readAnswer(body);
    return answer ? { counts: answer.counts } : null;
  });
}

/** Applications: how many wait on this person, and the day the oldest arrived. */
export type ApplicationsFact = { waits: false } | { waits: true; count: number; oldestOn: string };
export function applicationsVital(read: VitalRead): Vital<ApplicationsFact> {
  return gate(read, (body) => {
    const w = readWaiting(body);
    if (!w) return null;
    const days = [...w.applications.map((a) => a.appliedOn), ...(w.openProposals ?? []).map((o) => o.confirmedOn)].filter((d) => typeof d === "string" && d.length > 0).sort();
    // Each waiting application once, by its id: one that waits on this person for two roles is one application.
    const count = new Set([...w.applications.map((a) => a.id), ...(w.openProposals ?? []).map((o) => o.id)]).size;
    return days.length === 0 || count === 0 ? { waits: false } : { waits: true, count, oldestOn: days[0] };
  });
}

/** Money: this moon's purse as the Store's Now shows it first: what is left, of what was planned. */
export type MoneyFact = { moon: false } | { moon: true; leftMinor: number; plannedMinor: number; currency: string };
export function moneyVital(read: VitalRead): Vital<MoneyFact> {
  return gate(read, (body) => {
    const b = body as BudgetRead | null;
    if (!b || typeof b !== "object") return null;
    const f = b.figure;
    if (!f) return { moon: false };
    if (typeof f.leftMinor !== "number" || typeof f.plannedMinor !== "number" || typeof f.currency !== "string") return null;
    return { moon: true, leftMinor: f.leftMinor, plannedMinor: f.plannedMinor, currency: f.currency };
  });
}

/** The season: the one that covers today, with its last day, and the days left to it counted from that day. */
export type SeasonFact = { running: false } | { running: true; name: string; endsOn: string | null; daysLeft: number | null };
interface SeasonsBody {
  seasons?: Array<{ id?: unknown; name?: unknown; endsOn?: unknown }>;
  currentId?: unknown;
}
/** Whole days from `today` (a civil date, YYYY-MM-DD) to `endsOn`, the end day counted; null for a day out of shape. */
export function daysUntil(endsOn: string, today: string): number | null {
  const at = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) : NaN);
  const a = at(today);
  const b = at(endsOn);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000) + 1);
}
export function seasonVital(read: VitalRead, today: string): Vital<SeasonFact> {
  return gate(read, (body) => {
    const b = body as SeasonsBody | null;
    if (!b || typeof b !== "object" || !Array.isArray(b.seasons)) return null;
    const current = b.seasons.find((s) => s && s.id === b.currentId && typeof s.name === "string");
    if (!current) return { running: false };
    const endsOn = typeof current.endsOn === "string" && current.endsOn ? current.endsOn : null;
    return { running: true, name: current.name as string, endsOn, daysLeft: endsOn ? daysUntil(endsOn, today) : null };
  });
}

/** The road to launch: stones walked of the total, and whether the vote carried. */
export type RoadFact = { walked: number; total: number; carried: boolean };
export function roadVital(read: VitalRead): Vital<RoadFact> {
  return gate(read, (body) => {
    const v = body as Partial<RoadView> | null;
    if (!v || typeof v.walked !== "number" || typeof v.total !== "number") return null;
    return { walked: v.walked, total: v.total, carried: v.vote?.carried === true };
  });
}

/** Mail: the Tower's one connection state, or the comms module switched off (its routes answer 404 `module_disabled`). */
export type MailFact = { kind: ConnectionState["kind"] } | { kind: "module-off" };
export function mailVital(read: VitalRead): Vital<MailFact> {
  if (read.phase === "answered" && read.status === 404 && (read.body as { error?: unknown } | null)?.error === "module_disabled") return { state: "known", fact: { kind: "module-off" } };
  return gate(read, (body) => (body && typeof body === "object" ? { kind: connectionState(body as SettingsPayload, "").kind } : null));
}

/**
 * Health: the Spring's own verdict. The Spring's first read is /health, the database's own answer; when that one could
 * not be reached at all, the verdict is not known, whatever the others said.
 */
export function healthVital(health: VitalRead, verdict: Verdict): Vital<{ verdict: Exclude<Verdict, { kind: "loading" }> }> {
  if (health.phase === "loading" || verdict.kind === "loading") return { state: "loading" };
  if (health.phase === "unreached") return { state: "unknown" };
  if (isRefusal(health.status)) return { state: "refused" };
  return { state: "known", fact: { verdict } };
}

/** Agents: the record's acts, and of them the ones a guard refused, as the Nest's record counts them (`kindOf`). */
export type AgentsFact = { acts: number; refused: number };
export function agentsVital(read: VitalRead): Vital<AgentsFact> {
  return gate(read, (body) => {
    const actions = (body as { actions?: unknown } | null)?.actions;
    if (!Array.isArray(actions)) return null;
    const rows = actions as AgentActState[];
    return { acts: rows.length, refused: rows.filter((a) => a.state === "refused").length };
  });
}

// ── Where each tile opens ──────────────────────────────────────────────────────────────────────────────────────

export const VITAL_KEYS = ["needs", "applications", "money", "season", "road", "mail", "health", "agents"] as const;
export type VitalKey = (typeof VITAL_KEYS)[number];

/** Each vital's building and the view of it to dig into. Held to declared views by the test. */
export const VITAL_DOOR: Record<VitalKey, { place: GardenPlaceKey; view: string; params?: Record<string, string> }> = {
  needs: { place: "fire", view: "today" },
  applications: { place: "gate", view: "coming-in" },
  money: { place: "store", view: "now" },
  season: { place: "greenhouse", view: "seasons" },
  road: { place: "ceiba", view: "road" },
  mail: { place: "tower", view: "connection" },
  health: { place: "spring", view: "now" },
  agents: { place: "nest", view: "did" },
};

/** Today as a civil date in this browser's own day. */
export function todayHere(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
