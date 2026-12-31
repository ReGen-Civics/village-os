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
 *   - Comments are people's notes. They are never sent to the applicant. One holds a whole conversation, and a long one is
 *     read back as its opening first (shared/wholeCall.ts, one rule with a conversation's notes).
 */
import type { LetterLost, UnseenApplication } from "./confirmationLetter";
import type { CalendarFlag } from "./calendarBooking";
import type { StepKind } from "./applicationReview";
import { WHOLE_CALL_MAX, readWholeCall, type RestOfText } from "./wholeCall";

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

/** The longest comment, in characters: a whole conversation (it was 2,000). */
export const COMMENT_MAX = WHOLE_CALL_MAX;

/** A comment's words, trimmed, or null when empty or too long (`commentOver` says which). */
export function cleanComment(raw: unknown): string | null {
  const read = readWholeCall(raw);
  return read.ok ? read.body : null;
}

/** How many characters a comment is over the limit; 0 when it fits or is empty. */
export function commentOver(raw: unknown): number {
  const read = readWholeCall(raw);
  return !read.ok && read.error === "too_long" ? read.over : 0;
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

/**
 * A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026: "up and down votes must count per role application, not per
 * person across all their roles"). A proposal for two roles stands in both roles' sections, and each role has its own
 * votes. A card that names no role (a form, a conversation) has one vote for the card, under the role ''.
 *
 * A vote from before (0447's `gate_card_votes`, one per person and application) counts for every role of its
 * application until that person votes on a role: their vote on that role then stands in front of it there (a "none" on
 * a role is kept as a 0 for just that). Nothing old is moved or deleted.
 */
export interface RoleVotes {
  rank: number;
  mine: VoteChoice;
  up?: number;
  down?: number;
}

/** A role id a vote may be for: '' (the card itself) or an id of the shape roles have. */
export function parseVoteRole(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return "";
  return typeof raw === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(raw) ? raw : null;
}

/** The key one role application's votes are counted and ranked under. */
export const roleVoteKey = (ref: string, roleId: string): string => `${ref}\u001f${roleId}`;

/** One person's vote as kept: 1 up, -1 down, 0 none (kept on a role only to stand in front of an older vote). */
export interface KeptVote {
  ref: string;
  userId: string;
  vote: number;
}

/**
 * Each role application's votes, person by person: their vote on the role where they gave one, else their vote from
 * before on the whole application. Only the role applications someone has voted on by role are here; any other role of
 * an application counts its votes from before, which `wholeVotes` gives. PURE.
 */
export function roleVotesOf(before: readonly KeptVote[], byRole: ReadonlyArray<KeptVote & { roleId: string }>): Map<string, Map<string, number>> {
  const old = wholeVotes(before);
  const out = new Map<string, Map<string, number>>();
  for (const v of byRole) {
    const key = roleVoteKey(v.ref, v.roleId);
    if (!out.has(key)) out.set(key, new Map(old.get(v.ref) ?? []));
  }
  for (const v of byRole) out.get(roleVoteKey(v.ref, v.roleId))!.set(v.userId, v.vote);
  return out;
}

/** The votes from before, person by person, by application. PURE. */
export function wholeVotes(before: readonly KeptVote[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const v of before) {
    const m = out.get(v.ref) ?? new Map<string, number>();
    m.set(v.userId, v.vote);
    out.set(v.ref, m);
  }
  return out;
}

/** Ups and downs among one set of votes (a 0 counts for neither). PURE. */
export function tallyOf(votes: ReadonlyMap<string, number> | undefined): { up: number; down: number } {
  let up = 0;
  let down = 0;
  for (const v of Array.from(votes?.values() ?? [])) {
    if (v > 0) up += 1;
    else if (v < 0) down += 1;
  }
  return { up, down };
}

/** One role application's votes from a card as served: its role's own, else the card's (the votes from before). PURE. */
export function votesForRole(card: CardVotes | undefined, roleId: string): RoleVotes | undefined {
  if (!card) return undefined;
  return card.roles?.[roleId] ?? { rank: card.rank, mine: card.mine, ...(card.up !== undefined ? { up: card.up, down: card.down } : {}) };
}

/**
 * One application's votes added up over the roles it is for. A vote on a role counts for that role, so one person who
 * votes on two roles counts twice; a vote from before counts ONCE, while it still stands for at least one of the roles
 * (its giver has not voted on every one). PURE.
 */
export function sumOfVotes(roleIds: readonly string[], before: ReadonlyMap<string, number> | undefined, byRole: ReadonlyArray<{ roleId: string; userId: string; vote: number }>): { up: number; down: number } {
  const own = byRole.filter((v) => roleIds.includes(v.roleId));
  const counted = new Map<string, number>(own.map((v) => [roleVoteKey(v.userId, v.roleId), v.vote]));
  for (const [userId, vote] of Array.from(before ?? [])) {
    if (roleIds.some((r) => !counted.has(roleVoteKey(userId, r)))) counted.set(roleVoteKey(userId, ""), vote);
  }
  return tallyOf(counted);
}

/**
 * A card's votes where it stands once, over every role it is for: the counts added up (0 for a reader they are not
 * served to), and this reader's own vote, or null when their votes on the roles differ. A vote from before is counted
 * once: with votes by role beside it the server sends the sum, and with none it is the card's own. PURE.
 */
export function votesAcross(card: CardVotes | undefined, roleIds: readonly string[]): { up: number; down: number; mine: VoteChoice | null } {
  const each = (roleIds.length ? roleIds : [""]).map((r) => votesForRole(card, r));
  const own = each.map((v) => v?.mine ?? "none");
  const mine = own.every((m) => m === own[0]) ? own[0] : null;
  const byRole = roleIds.some((r) => card?.roles?.[r]);
  const parts = card?.sum ? [card.sum] : byRole ? each : each.slice(0, 1);
  return { up: parts.reduce((n, v) => n + (v?.up ?? 0), 0), down: parts.reduce((n, v) => n + (v?.down ?? 0), 0), mine };
}

/** Whether this reader has voted on every role the card is for, by role or from before: what "Not yet voted by me" hides. PURE. */
export const votedOnAll = (card: CardVotes | undefined, roleIds: readonly string[]): boolean =>
  (roleIds.length ? roleIds : [""]).every((r) => (votesForRole(card, r)?.mine ?? "none") !== "none");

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
  /** Each role application someone has voted on by role (`votesForRole` reads the rest from the card itself). */
  roles?: Record<string, RoleVotes>;
  /** The votes over all its roles (`sumOfVotes`), sent with totals and only where votes from before and votes by role both stand. */
  sum?: { up: number; down: number };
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
  /** Per application ref, its latest step by kind and time (shared/gateBoard.ts): the card's status line. */
  latest?: Record<string, { kind: StepKind; at: string }>;
  /** Per proposal ref, how the confirmation letter to an address not confirmed yet was lost (shared/confirmationLetter.ts). */
  letterLost?: Record<string, LetterLost>;
  /** Applications nobody may open yet whose letter was lost: their roles and when they are cleared, never whose they are. */
  unseen?: UnseenApplication[];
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
  /** Its words: all of them, or a long one's opening when `rest` is there. */
  body: string;
  /** A long comment's length, and the door that serves the whole of it to a reader it asks about again. */
  rest?: RestOfText;
  at: string;
  mine: boolean;
  /** The step the application stood at when it was written (`stageAt`, 4b): a TRACK key, or null when unknown. */
  stage?: "received" | "review" | "references" | "final_interview" | "agreement" | "start" | null;
}

/**
 * THE CARDS RANKED BY PEOPLE'S VOTES: the higher rank first, and within a rank the order they arrived (`byArrival`,
 * the board's own). PURE; it returns a new array.
 */
export function rankedByVotes<T extends { ref: string }>(cards: readonly T[], read: Pick<GateCardsRead, "cards"> | null, byArrival: (a: T, b: T) => number, roleOf?: (c: T) => string | null): T[] {
  // In a role's section the order is that role application's votes; elsewhere the card's own.
  const rank = (c: T) => {
    const role = roleOf?.(c);
    return (role != null ? votesForRole(read?.cards[c.ref], role)?.rank : read?.cards[c.ref]?.rank) ?? 0;
  };
  return [...cards].sort((a, b) => rank(b) - rank(a) || byArrival(a, b));
}
