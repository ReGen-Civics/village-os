/**
 * ACTS THE REGISTRY HOLDS TO A PERSON BY A RULING (shared/adminActs.ts, `actReason`).
 *
 * The class of an act is read from the lists that own the rules (NEVER_PROPOSED, the connector's ALWAYS_A_PERSON, the
 * helper's dials). An act a ruling has placed but none of those lists names is held here, quoted in the ruling's own
 * words. It is asked AFTER those lists, so no act they already decide changes its reason, and it only ever moves an
 * act to the person's side: a name added here can never widen what the guide may do. The guide may say what the act
 * does and open its page; it may not fill or press its control.
 *
 * The registry describes and is never a gate: nothing on the server reads this to decide access.
 *
 * Pure: no I/O, no clock.
 */

/** Rye, 28 Nov 2026 (question 44, ruled in the coordinator's session by taking the suggestion). */
const NEVER_PREPARES_A_SIGNATURE = {
  key: "never_prepares_a_signature",
  words: "The guide never prepares a vote's close, a change to who holds a role, a pay signature or the second signature on a production key (Rye, 28 Nov 2026). A person gives a signature themselves.",
};

/** Acts a ruling already made holds to a person for good, by id. */
export const RULED_PERSON_ONLY: Readonly<Record<string, { key: string; words: string }>> = {
  "hall.keys.cosign": NEVER_PREPARES_A_SIGNATURE,
};

/** The registry's own ruling on one act, or null. */
export function ruledReason(id: string | undefined): { key: string; words: string } | null {
  if (!id) return null;
  return Object.prototype.hasOwnProperty.call(RULED_PERSON_ONLY, id) ? RULED_PERSON_ONLY[id] : null;
}
