/**
 * THE GATE BOARD'S STATUS LINE, STAMPS AND ARCHIVE (the lead, 11 Dec 2026: approved design for the applicant board).
 *
 *   - A status banner on every card's front: the latest step, when, and who acts next, coloured by who acts.
 *   - A decision stamp (Accepted, Declined, Withdrawn) once the decision letter has gone; "Letter not sent yet" before.
 *   - Decided cards stand in their own section at the foot of the board; active cards keep people's vote order.
 *   - Remove, one or many, decided cards only: it ARCHIVES the card from the board view and keeps the record. It is not
 *     erasure (erasing an applicant has its own rules and the 90-day name removal, server/repos/openProposals.ts).
 *
 * Everything here is pure. Nothing reads a score, and nothing orders a card: the board's order stays people's votes.
 */
import type { PrimaryAction } from "./applicantOnboarding";
import { kindOfRef, type StepKind } from "./applicationReview";

/** Who the next act waits on, for the banner's colour: the village's team, the applicant, or the anchor circle. */
export const WAITS_ON = ["team", "applicant", "circle"] as const;
export type WaitsOn = (typeof WAITS_ON)[number];

/**
 * Who a stage waits on, read from the track's own act and stage, never from its words (a copy edit must not recolour a
 * card). The applicant acts when the track waits on them (`wait_applicant`) or they send their proposal to the circle
 * (`send_to_circle`); the circle when Agreement waits on its decision; the team otherwise. PURE.
 */
export function waitsOnOf(t: { now: string; primary: PrimaryAction; jumped?: boolean }): WaitsOn {
  // Moved to Agreement offline: the deciders' own press, never the circle's.
  if (t.jumped) return "team";
  if (t.primary === "wait_applicant" || t.primary === "send_to_circle") return "applicant";
  if (t.now === "agreement" && t.primary === "decide") return "circle";
  return "team";
}

/** The banner turns amber once a card has waited on the village more than this many days. */
export const LATE_AFTER_DAYS = 7;

/** The banner's colour: the reader's own move, the team's, the applicant's, the circle's, or late. */
export type BannerTone = "yours" | "team" | "applicant" | "circle" | "late";

/**
 * The banner's tone. Late (amber) wins once the card has waited on the VILLAGE (anyone but the applicant) for more than
 * `LATE_AFTER_DAYS` whole days since its latest step, or since it arrived when it has taken none. A card with no date
 * is never late. PURE.
 */
export function bannerToneOf(c: { yours: boolean; waits: WaitsOn; since: string | null }, nowMs: number): BannerTone {
  const since = Date.parse(c.since ?? "");
  if (c.waits !== "applicant" && !Number.isNaN(since) && nowMs - since > LATE_AFTER_DAYS * 86_400_000) return "late";
  if (c.yours) return "yours";
  return c.waits;
}

/** A card's latest step as the gate-cards read serves it: its kind and when. */
export interface LatestStep {
  kind: StepKind;
  at: string;
}

/** How a decided application ended, as its stamp says it. */
export const OUTCOMES = ["accepted", "declined", "withdrawn"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** The proposal's stored status, as the stamp names it; null while it is not decided. PURE. */
export function outcomeOf(status: string): Outcome | null {
  return status === "adopted" ? "accepted" : status === "declined" ? "declined" : status === "withdrawn" ? "withdrawn" : null;
}

/** What became of the decision letter: gone, not gone yet, or none owed (no address to write to). */
export type LetterState = "sent" | "waiting" | "none";

/** The post office's statuses that mean the letter left (server/repos/commsMessages.ts). */
export const LETTER_WENT: ReadonlySet<string> = new Set(["sent", "delivered", "rehearsed", "complained"]);

/**
 * The decision letter's state from the post office's rows for it. Any row that went makes it sent; a row that did not
 * go (queued, failed, skipped, bounced) keeps it waiting; no row at all is waiting when the applicant has an address
 * and none owed when they have none (an agent's proposal, or details already erased). PURE.
 */
export function letterStateOf(statuses: readonly string[], hasAddress: boolean): LetterState {
  if (statuses.some((s) => LETTER_WENT.has(s))) return "sent";
  if (statuses.length) return "waiting";
  return hasAddress ? "waiting" : "none";
}

/** The post office keys of a decision's letter: what the decide routes and the applicant teller send it under. PURE. */
export function decisionLetterKeys(ref: string, outcome: Outcome): { exact: string[]; prefix: string | null } {
  if (outcome === "accepted") return { exact: [`open-proposal:${ref}:adopted`], prefix: `open-proposal:${ref}:adopted:` };
  // A no while our review waits is the not-invited letter, and that letter is the decision's (openProposalDecide.ts).
  if (outcome === "declined") return { exact: [`open-proposal:${ref}:declined`, `open-proposal:${ref}:not-invited`], prefix: null };
  return { exact: [`open-proposal:${ref}:update:withdrawn`], prefix: null };
}

/** Whether a decided card is stamped: only once its letter has gone, or when none is owed. PURE. */
export const isStamped = (letter: LetterState): boolean => letter !== "waiting";

/** One decided card as `GET /api/admin/gate-cards/decided` serves it. */
export interface DecidedCard {
  ref: string;
  /** The applicant's name, or null once the 90-day removal has taken it. */
  name: string | null;
  roles: Array<{ roleId: string; name: string | null; futureVenture?: true }>;
  outcome: Outcome;
  /** When it was decided (ISO), or null when the record has no time. */
  decidedAt: string | null;
  /** The first name of the person who decided, "applicant" for a withdrawal by the applicant, or null when unknown. */
  decidedBy: string | null;
  letter: LetterState;
  /** Archived from the board view (kept, never erased): who and when, or null. */
  archived: { by: string; at: string } | null;
}

export interface DecidedRead {
  cards: DecidedCard[];
  /** Whether this reader may remove (archive) decided cards: whoever may decide an application. */
  mayRemove: boolean;
}

/** At most this many refs in one remove. */
export const ARCHIVE_MAX = 100;

/** The refs a remove names: proposals' own refs only, each once, at most `ARCHIVE_MAX`. Null when the body is not that. PURE. */
export function archiveRefsOf(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > ARCHIVE_MAX) return null;
  const out: string[] = [];
  for (const r of raw) {
    if (kindOfRef(r) !== "open") return null;
    if (!out.includes(r as string)) out.push(r as string);
  }
  return out;
}

/** The app_config document that keeps the board's archive: per ref, who archived it and when. */
export const BOARD_ARCHIVE_KEY = "gate-board-archive";

/** The board's count line: "12 in review · 3 your move · 5 decided". PURE. */
export function countLineOf(active: ReadonlyArray<{ yours: boolean }>, decided: ReadonlyArray<{ archived: unknown }>): { review: number; yours: number; decided: number } {
  return { review: active.length, yours: active.filter((c) => c.yours).length, decided: decided.filter((d) => !d.archived).length };
}
