/**
 * ACTS THE REGISTRY HOLDS TO A PERSON BY ITS OWN RULING (shared/adminActs.ts, `actReason`).
 *
 * The class of an act is read from the lists that own the rules (NEVER_PROPOSED, the connector's ALWAYS_A_PERSON, the
 * helper's dials). Those lists are not this lane's to edit. Two things are the registry's own, and live here:
 *
 *   ARRIVES_PERSON_ONLY   an act new in the route-homes import that touches a vote, a place in a role or a signature
 *                         arrives no wider than Rye has ruled: a person's alone until Rye rules on it. The overseer,
 *                         28 Nov 2026, relayed by the coordinator.
 *   RULED_PERSON_ONLY     an act that is a person's alone for good, by a ruling already made, quoted in its words.
 *
 * Both are asked AFTER the lists above, so no act those lists already decide changes its reason. Each only ever
 * moves an act to the person's side: a name added here can never widen what the guide may do. The guide may say what
 * the act does and open its page; it may not fill the act's control.
 *
 * The registry describes and is never a gate: nothing on the server reads this to decide access.
 *
 * Pure: no I/O, no clock.
 */

/** Why a new act waits for Rye: the words every one of them carries. */
export const AWAITING_RYE = "Arrives person-only, awaiting Rye's ruling (28 Nov 2026). The guide may say what it does and open its page, and may not fill its control.";

/** The acts new in this import that touch a vote, a place in a role or a signature, by id. */
export const ARRIVES_PERSON_ONLY: readonly string[] = [
  // Votes: closing one, ruling on an objection, a steward's no objection, the steward slate, a forum decision, the
  // quorum failsafe, carrying a mechanics change to its vote and landing it, opening a vote on the village's data,
  // and the funding pots and rounds the village votes in.
  "hall.ballots.close",
  "hall.ballots.rule-objection",
  "hall.ballots.no-objection",
  "hall.ballots.steward-slate",
  "hall.forum.decide",
  "gate.weights.failsafe",
  "greenhouse.mechanics.passed",
  "greenhouse.mechanics.apply",
  "greenhouse.mechanics.to-hypha",
  "spring.export.put-to-village",
  "store.funding.counted-voice",
  "store.funding.open-pot",
  "store.funding.open-round",
  // Not in the overseer's list by name, and in its class (the funding pots and rounds the village votes in): a new act,
  // so it arrives no wider than the rest.
  "store.funding.round-dates",
  // Places in roles: who holds a role and for how long, a role's circle and how many hold it, renewing every role,
  // and carrying a person to a role on a new chart.
  "gate.org.change-seating",
  "gate.org.role-card",
  "gate.renewals.renew-all",
  "hall.carry.move-seat",
  // A signature: the second signature on a pay figure.
  "store.pay.sign",
];

/** The ruling on applicants, in its own words (Rye's hard rule). A prepared Accept on a person is a recommendation. */
const NO_AI_ON_APPLICANTS = {
  key: "no_ai_on_applicants",
  words: "No AI selects, ranks, scores or recommends applicants. A prepared answer to a person at the door would be a recommendation, so it is a person's alone.",
};

/** Acts a ruling already made holds to a person for good, by id. */
export const RULED_PERSON_ONLY: Readonly<Record<string, { key: string; words: string }>> = {
  "gate.door.accept": NO_AI_ON_APPLICANTS,
  "gate.door.decline": NO_AI_ON_APPLICANTS,
};

/** The registry's own ruling on one act, or null. */
export function ruledReason(id: string | undefined, awaiting: readonly string[] = ARRIVES_PERSON_ONLY): { key: string; words: string } | null {
  if (!id) return null;
  if (Object.prototype.hasOwnProperty.call(RULED_PERSON_ONLY, id)) return RULED_PERSON_ONLY[id];
  return awaiting.includes(id) ? { key: "arrives_person_only", words: AWAITING_RYE } : null;
}
