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
  // The Fire: what is decided from the review list (6B; Rye, 29 Nov 2026: "the Fire weaves in everything that's in the
  // Hall right now"; 30 Nov, "Go with the rest of your suggestions", the inventory's Q12: the Fire opens to the holders
  // of the placing and people powers, each seeing only their own rows). The Fire's views draw this work since step 4.
  connector: "fire",
  claim: "fire",
  approval: "fire",
  sera: "fire",
  consent: "fire",
  structure: "fire",
  vote: "fire",
  change: "fire",
  suggestion: "fire",
  // The ledger puts the waiting keys' co-sign with the decisions (D14); it moved with them to the Fire.
  cosign: "fire",
  // Feedback and reports need a person to read and act, so they wait at the Fire with the rest of the review work (the
  // lead, 1 Dec 2026, the rooms audit: "yes"); their rooms moved there too, and the Hall keeps a breadcrumb.
  feedback: "fire",
  report: "fire",
  // Every form someone sent waits at the Fire with its room, All forms (the rooms audit, 1 Dec 2026). The forms the
  // Gate's board holds are claimed by the Gate (gate/place.ts `lights`), so each form is counted in one place.
  form: "fire",
  // The Hall: what its own old tabs still hold (the guide's drafts). Agent requests stay here until the Macaw Nest takes
  // them (the inventory's Q10, a step of its own).
  agent: "hall",
  assistant: "hall",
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
