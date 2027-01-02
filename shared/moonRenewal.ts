import { termEndAfter } from "./cycleClock";
import type { CycleClock } from "./cycleClock";

/** The term a renewal writes: the moon after the one this term ends in. PURE. */
export function nextMoonTermEnd(currentTermEndsAt: Date, clock: CycleClock): Date {
  return termEndAfter(currentTermEndsAt, 1, clock);
}

export const CARRY_ON_QUESTION = "Carry on into the next moon?";
export const CONTRIBUTION_MAX = 1000;

/**
 * A term this short, from its start to its end, is a moon term (D34). Two
 * cycles are never under 58 days, so 40 days holds one moon on either clock.
 */
export const MOON_TERM_MAX_DAYS = 40;

export function isMoonTerm(startedAt: Date | null | undefined, termEndsAt: Date | null | undefined): boolean {
  if (!startedAt || !termEndsAt) return false;
  return termEndsAt.getTime() - startedAt.getTime() <= MOON_TERM_MAX_DAYS * 86_400_000;
}

/**
 * WHICH "CARRY ON" A ROLE HAS (23 Dec 2026). There are two, and a holder is offered one.
 *
 * True: the role runs moon by moon. In its last week its holder says "Carry on into the next moon?", which moves the
 * end by one moon. A moon term, with an end of its own.
 * False: the role is asked for again for a season, with a proposal. That is every longer term, and every term that ends
 * with its season however lately it began: a role taken up three weeks before the season turned was offered one more
 * moon, and its holder could think they had carried on for the season.
 *
 * The same measure of a moon term the season's turn reads (`isLapsed`), so a role the turn leaves running is never one
 * that has to be asked for again. PURE.
 */
export function runsByMoon(term: { startedAt: Date | null | undefined; termEndsAt: Date | null | undefined; followsSeason: boolean }): boolean {
  return !term.followsSeason && isMoonTerm(term.startedAt, term.termEndsAt);
}
