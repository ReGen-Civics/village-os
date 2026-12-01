/**
 * WHICH PLACE IN THE GARDEN EACH KIND OF DECISION BELONGS TO, as a pure table: types only, so the garden's own chunk
 * can read it without pulling the review list's code (shared/reviewInbox.ts) in with it. shared/gardenInboxPlaces.ts
 * counts with it on the server; the garden reads it to light a place that names no sources of its own.
 *
 * Keyed by the source union, so a new queue cannot be added to the list without a place: the compiler asks for it.
 */
import type { InboxSource } from "./reviewInboxSources";
import type { GardenPlaceKey } from "./gardenArt";

export const LANTERN_OF: Readonly<Record<InboxSource, GardenPlaceKey>> = {
  // The Hall: review and proposals.
  connector: "hall",
  claim: "hall",
  approval: "hall",
  agent: "hall",
  sera: "hall",
  consent: "hall",
  structure: "hall",
  vote: "hall",
  change: "hall",
  suggestion: "hall",
  assistant: "hall",
  feedback: "hall",
  form: "hall",
  report: "hall",
  // The ledger puts the waiting keys' co-sign in the Hall, with the circle (D14).
  cosign: "hall",
  // The Gate: people, admissions and roles.
  intake: "gate",
  application: "gate",
  // A proposal from outside is worked in the Gate's "Coming in" with the applications (Rye, 28 Nov: the onboarding role
  // holds the whole applicant process), so its lantern is the Gate's, never the Hall's.
  open: "gate",
  // A quest idea is a proposal, and every proposal waits at the Gate, a member's as much as anyone's (the lead, 30 Nov
  // 2026: "Actually have all applications and proposals be at the gate even if they're already a member. So leave it.",
  // and, asked about quest ideas, that members' quest proposals go to the Gate with every other proposal). Comparing
  // quest ideas side by side stays at the Fire.
  quest: "gate",
  invite: "gate",
  // A raised hand from someone already inside, and a member's erasure or exit request, are the Hall's (Rye, 29 Nov 2026,
  // answering the regroup's first reading: "yes"). An invitation sent to someone outside stays the Gate's.
  hand: "hall",
  erasure: "hall",
  // The Store: money.
  cash: "store",
  owed: "store",
  mint: "store",
  cycle: "store",
  exit: "store",
  // The Tower: messages.
  letter: "tower",
  // The Greenhouse: the land and the map the village runs.
  vouch: "greenhouse",
  photo: "greenhouse",
  // The Fire: a person's own today.
  task: "fire",
  tension: "fire",
  handoff: "fire",
  recap: "fire",
};
