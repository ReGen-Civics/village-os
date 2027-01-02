/**
 * How far a role-proposal draft has got, for the card on a member's profile.
 *
 * Three parts, in the order a person meets them: a role, their own words,
 * and a season. A season is written once it holds what a proposal cannot be
 * sent without: an aim and one goal. Terms can stay open on purpose, so they
 * are not a part. The page says the count in the reader's language.
 * Pure: no clock, no pool.
 */

export const DRAFT_PARTS = 3;

export interface DraftFill {
  done: number;
  total: number;
}

interface DraftParts {
  roleCount: number;
  love?: string | null;
  offer?: string | null;
  why?: string | null;
  aim?: string | null;
  goalCount: number;
}

const written = (s: string | null | undefined): boolean => String(s ?? "").trim().length > 0;
const wordsWritten = (d: DraftParts): boolean => [d.love, d.offer, d.why].some(written);
const seasonWritten = (d: DraftParts): boolean => written(d.aim) && d.goalCount > 0;

export function draftFill(d: DraftParts): DraftFill {
  return { done: [d.roleCount > 0, wordsWritten(d), seasonWritten(d)].filter(Boolean).length, total: DRAFT_PARTS };
}

/**
 * Where a draft opens when this browser has no place stored for it: the first
 * part a proposal cannot be sent without and does not have yet (a role, then
 * the season's aim and one goal), else the terms. Your own words are optional,
 * so nobody is sent back to the three questions they passed over. Null when
 * nothing is written, so a fresh draft keeps its welcome. Derived from the
 * saved draft, so a new tab agrees.
 */
export function resumeAt(d: DraftParts): { front: "steps"; step: "roles" | "season" | "terms" } | null {
  if (d.roleCount === 0 && !wordsWritten(d) && !written(d.aim) && d.goalCount === 0) return null;
  if (d.roleCount === 0) return { front: "steps", step: "roles" };
  return { front: "steps", step: seasonWritten(d) ? "terms" : "season" };
}
