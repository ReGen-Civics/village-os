/**
 * WHO READS A CANDIDATE'S OWN WORDS BEYOND THE TERMS, on a member's application (server/routes/seatApplications.ts).
 *
 * About you (references, the background check), the three questions (shared/proposalPlace.ts), the terms offer and
 * Beyond the role (shared/beyondTheRole.ts) are for the people who decide the application, the people holding the
 * welcoming role, the people the circle asked for consent, and the people sent a role proposal to advise on. Never the candidate's peers, never a passer-by, and
 * never the candidate through this rule: what the candidate reads of their own is decided field by field.
 *
 * One rule in one place (circle consent lane, 1 Dec 2026), so the four cannot drift apart.
 */
export function readsAboutThem(o: {
  viewerId: string | null;
  /** The viewer is the candidate. */
  isCandidate: boolean;
  /** The viewer decides it, or holds the welcoming role (seatApplications.ts `readsIt`). */
  readsIt: boolean;
  /** The circle's consent asks on the role proposal it came from, if any. */
  asks: ReadonlyArray<{ userId: string }>;
  /** The viewer holds a role the village names to advise on role proposals, and this came from one (shared/proposalAskedRoles.ts). */
  advises?: boolean;
}): boolean {
  if (!o.viewerId || o.isCandidate) return false;
  return o.readsIt || !!o.advises || o.asks.some((k) => k.userId === o.viewerId);
}
