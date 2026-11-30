/**
 * PEOPLE'S VOTES, COMMENTS AND TAGS ON THE GATE'S CARDS (Rye, 29 Nov 2026, his exact words: "Anyone who can see those
 * cards can give an up or down vote on it to help prioritize how we go through them. This is simply a sorting
 * mechanism where cards are ranked by vote. and I should be able to add a comment directly on the card there to add a
 * comment box (where again, all comment boxes should have the ability to voice dictate). And these cards can have a tag
 * saying what part of the process they're in and a separate kanban view to show all cards and where they're at in the
 * process.").
 *
 * The contract, read by both sides. PURE: nothing is fetched here.
 *
 *   - ONE PERSON, ONE VOTE PER CARD: up, down, or none, and they may change it. The table's unique key holds it.
 *   - A VOTE SORTS AND DOES NOTHING ELSE. It moves nobody, sends nothing, opens or closes no conversation.
 *   - The order is people's: the net of their votes, ties in arrival order. No software votes, scores, ranks or
 *     suggests a vote (Rye's rule: no AI selects, ranks or judges applicants). No model reads these tables.
 *   - WHO SEES THE TOTALS: the onboarding team only. Rye's answer, 30 Nov 2026 (relayed by the coordinator): a member
 *     who is not on the onboarding team sees ONLY the order; the onboarding team (whoever may open the applicant
 *     process) sees the totals. Everyone else who sees the cards gets a `rank` that says ahead, level or behind, never
 *     a number of votes. The rule is one line, `VOTE_TOTALS_FOR`.
 *   - Comments are people's notes. They are never sent to the applicant.
 */
import type { CalendarFlag } from "./calendarBooking";

/**
 * WHO SEES HOW MANY VOTES A CARD HAS (Rye, 30 Nov 2026): only the onboarding team, the people who take an application
 * through its steps (the placers and the onboarding role's holders, `applicationDeciders` in
 * server/lib/onboardingRole.ts). Everyone else who sees the cards sees the order alone.
 *   "onboarding_team"   his ruling;
 *   "card_readers"      everyone who sees the cards sees totals (not his ruling; kept so a change is one line).
 */
export const VOTE_TOTALS_FOR: "onboarding_team" | "card_readers" = "onboarding_team";

/** Whether this reader sees totals, from the one switch above. */
export function seesVoteTotals(onTeam: boolean): boolean {
  return VOTE_TOTALS_FOR === "card_readers" || onTeam;
}

export type VoteChoice = "up" | "down" | "none";
/** As stored: 1 up, -1 down. "none" is no row. */
export type StoredVote = 1 | -1;

export function parseVote(raw: unknown): VoteChoice | null {
  return raw === "up" || raw === "down" || raw === "none" ? raw : null;
}

export const voteValue = (v: VoteChoice): StoredVote | null => (v === "up" ? 1 : v === "down" ? -1 : null);
export const voteChoice = (n: number | null | undefined): VoteChoice => (n === 1 ? "up" : n === -1 ? "down" : "none");

/** The longest comment, in characters. */
export const COMMENT_MAX = 2000;

/** A comment's words, trimmed, or null when empty or too long. */
export function cleanComment(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\r\n?/g, "\n").trim();
  return s && s.length <= COMMENT_MAX ? s : null;
}

/**
 * The ORDER ALONE, from the net of the votes: a dense rank where 0 is a card with no net vote (and every card nobody
 * voted on), 1, 2, ... are ahead of it and -1, -2, ... behind it. Two cards with the same net share a rank. It says
 * which card is ahead of which and nothing more: never how many votes. PURE.
 */
export function ranksOf(nets: ReadonlyMap<string, number>): Map<string, number> {
  const above = Array.from(new Set(Array.from(nets.values()).filter((n) => n > 0))).sort((a, b) => a - b);
  const below = Array.from(new Set(Array.from(nets.values()).filter((n) => n < 0))).sort((a, b) => b - a);
  const out = new Map<string, number>();
  for (const [ref, n] of Array.from(nets)) out.set(ref, n > 0 ? above.indexOf(n) + 1 : n < 0 ? -(below.indexOf(n) + 1) : 0);
  return out;
}

/** One card's votes, as served to one reader. `up` and `down` only when they may see totals. */
export interface CardVotes {
  /** The order alone (`ranksOf`): higher goes first; 0 for a card nobody has voted ahead or behind. */
  rank: number;
  /** This reader's own vote. */
  mine: VoteChoice;
  up?: number;
  down?: number;
  /** How many comments the card has (people's notes on one card, not a count of applicants). */
  comments: number;
}

export interface GateCardsRead {
  /** Whether this reader sees totals (`seesVoteTotals`). */
  totals: boolean;
  /** Per application ref; a card absent here has rank 0, no vote of this reader's and no comment. */
  cards: Record<string, CardVotes>;
  /** Per application ref, when its review last took a step (ISO); absent when it has taken none. For the waiting filter only. */
  lastStep?: Record<string, string>;
  /** Per proposal ref, why a booking from the village's calendar was flagged (shared/calendarBooking.ts); absent when none was. */
  calendarFlags?: Record<string, CalendarFlag[]>;
}

/** The waiting filter's choices of days, and the one it starts at. */
export const WAITING_DAYS = [3, 7, 14, 30] as const;
export const WAITING_DAYS_DEFAULT = 7;

/**
 * WAITS ON ME FOR MORE THAN N DAYS (U12). A FILTER, never an order: it keeps or hides a card, and people's votes stay the
 * only ranking. A card qualifies when its next act is this reader's and its last step (or, with none, the day it
 * arrived) is more than `days` whole days ago. With neither time it is kept, so a card is never hidden for want of a date.
 * PURE.
 */
export function waitsOnMeLonger(card: { yours: boolean; arrived: string | null }, lastStep: string | undefined, days: number, now: number): boolean {
  if (!card.yours) return false;
  const since = Date.parse(lastStep ?? card.arrived ?? "");
  if (Number.isNaN(since)) return true;
  return now - since > days * 86_400_000;
}

export interface GateComment {
  id: number;
  /** The writer's first name. */
  by: string;
  body: string;
  at: string;
  mine: boolean;
  /** The step the application stood at when it was written (`stageAt`, 4b): a TRACK key, or null when unknown. */
  stage?: "received" | "review" | "references" | "final_interview" | "agreement" | "start" | null;
}

/**
 * THE CARDS RANKED BY PEOPLE'S VOTES: the higher rank first, and within a rank the order they arrived (`byArrival`,
 * the board's own). PURE; it returns a new array.
 */
export function rankedByVotes<T extends { ref: string }>(cards: readonly T[], read: Pick<GateCardsRead, "cards"> | null, byArrival: (a: T, b: T) => number): T[] {
  const rank = (c: T) => read?.cards[c.ref]?.rank ?? 0;
  return [...cards].sort((a, b) => rank(b) - rank(a) || byArrival(a, b));
}
