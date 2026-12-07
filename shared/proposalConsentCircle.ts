/**
 * WHICH CIRCLE CONSENTS TO A MEMBER'S ROLE PROPOSAL (the lead's process for next-season proposals, 7 Dec 2026).
 *
 * A role proposal for next season asks a circle to consent (shared/roleProposalConsent.ts). Until this dial, the
 * circle was always the one each proposed role sits in. A village whose anchor circle consents to every seating
 * says so here:
 *
 *   role    the circles the proposed roles sit in (the default, and the behaviour before this dial)
 *   anchor  the circle the org chart marks as anchor (`circles.is_anchor`, falling back to the coordinating
 *           circle: `anchorCircleId` in shared/circlePicker.ts), whichever circle the roles sit in
 *   both    the roles' circles and the anchor circle
 *
 * The proposer is never asked about their own proposal, and each person is asked once, whichever way the dial
 * reads (`circleAsksFor` in server/lib/roleProposals.ts). The dial chooses who is ASKED. It never seats anybody:
 * a holder of the seating power still records the adoption.
 *
 * Kept in a file of its own so the dial registry and the server read one spelling with no import cycle.
 */

export const ROLE_PROPOSAL_CONSENT_KEY = "org.role_proposal_consent_circle";

export type ProposalConsentCircle = "role" | "anchor" | "both";

export const PROPOSAL_CONSENT_CIRCLES: readonly ProposalConsentCircle[] = ["role", "anchor", "both"];

/** The dial's stored value, read strictly: anything unknown reads as the default, "role". PURE. */
export function proposalConsentCircle(value: unknown): ProposalConsentCircle {
  return (PROPOSAL_CONSENT_CIRCLES as readonly unknown[]).includes(value) ? (value as ProposalConsentCircle) : "role";
}

/**
 * The circles a proposal asks, in order, each once. `roleCircles` are the circles the proposed roles sit in,
 * in the proposal's order; `anchor` is the village's anchor circle, or null when it has none.
 *
 * An "anchor" village with no anchor circle falls back to the roles' circles, so a proposal is never submitted
 * to nobody because a circle was unmarked. PURE.
 */
export function circlesAsked(mode: ProposalConsentCircle, roleCircles: readonly string[], anchor: string | null): string[] {
  const out: string[] = [];
  const add = (id: string | null | undefined) => {
    if (id && !out.includes(id)) out.push(id);
  };
  if (mode === "anchor" && anchor) {
    add(anchor);
    return out;
  }
  if (mode === "both" && anchor) add(anchor);
  for (const id of roleCircles) add(id);
  return out;
}
