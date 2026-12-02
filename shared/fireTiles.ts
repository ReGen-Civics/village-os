/**
 * THE FIRE'S OTHER TWO VITALS (6B item 5; the lead's answers of 30 Nov 2026 on the Fire's pictures): "Waiting on others"
 * and "Decided this week", each from a read the member already makes, and each a door to where those things live.
 *
 *   waiting on others   what this member brought that still waits on somebody else's answer, from their own Governance
 *                       read (`GET /api/governance/now`, `yours`): a change request in review or in a vote, and a hand
 *                       they have up for a power (that list carries only hands still up). A request still gathering is
 *                       theirs to send, and a closed one is settled: neither waits on others. Door: /governance#now-yours.
 *   decided this week   village votes closed in the last seven days, from the record (`GET /api/governance/ballots`).
 *                       Never a vote on a role application, the same rule the Governance page keeps: no count of anybody
 *                       applying travels. Door: /governance/decisions.
 *
 * Pure: no React, no I/O.
 */

export const WAITING_ON_OTHERS_DOOR = "/governance#now-yours";
export const DECIDED_DOOR = "/governance/decisions";
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** How many ballots the record is read for: the newest, which a week's decisions sit among. */
export const BALLOTS_READ = 200;

/** Change-request states in which it waits on others: being read, or in a vote. */
const CHANGE_WAITS = new Set(["in_review", "voting"]);
/** Votes about a person applying are never counted (shared/communityReview.ts keeps the same two out). */
const APPLICATION_SUBJECTS = new Set(["role_application", "seat_application"]);

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** How many things this member brought still wait on somebody else, from their Governance read. Null when it is not that shape. */
export function waitingOnOthers(now: unknown): number | null {
  const yours = obj(now)?.yours;
  if (!Array.isArray(yours)) return null;
  return yours.filter((x) => {
    const it = obj(x);
    if (!it) return false;
    if (it.kind === "hand") return true;
    return it.kind === "change" && typeof it.state === "string" && CHANGE_WAITS.has(it.state);
  }).length;
}

/** How many village votes closed within the last seven days. Null when the record is not a list. */
export function decidedThisWeek(ballots: unknown, now: number): number | null {
  if (!Array.isArray(ballots)) return null;
  return ballots.filter((x) => {
    const b = obj(x);
    if (!b || b.status === "open" || typeof b.subjectType !== "string" || APPLICATION_SUBJECTS.has(b.subjectType)) return false;
    const at = typeof b.closedAt === "string" ? Date.parse(b.closedAt) : NaN;
    return Number.isFinite(at) && at <= now && now - at <= WEEK_MS;
  }).length;
}
