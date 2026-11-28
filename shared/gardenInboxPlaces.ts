/**
 * WHICH PLACE IN THE GARDEN EACH KIND OF DECISION LIGHTS (the lanterns on the grounds).
 *
 * The review list already counts every decision waiting on a person, kind by kind (shared/reviewInbox.ts, "the one
 * count"). A lantern on the grounds is that same count, split by the place the decision belongs to, so the lanterns
 * together add up to the one count and no place ever counts on its own.
 *
 * Keyed by the source union, so a new queue cannot be added to the list without a place: the compiler asks for it.
 * The places follow the plan's map of the ten places (the Hall holds review and proposals, the Gate people and
 * admissions, the Store money, the Tower messages, the Greenhouse what the village runs, the Fire a person's today).
 *
 * Pure: imported by the server's inbox route only, so it never reaches a member's chunk.
 */
import type { InboxSource } from "./reviewInboxSources";
import type { GardenPlaceKey } from "./gardenArt";
import { LISTED_NOT_COUNTED, orderInbox, type InboxItem } from "./reviewInbox";

export const LANTERN_OF: Readonly<Record<InboxSource, GardenPlaceKey>> = {
  // The Hall: review and proposals.
  connector: "hall",
  quest: "hall",
  claim: "hall",
  approval: "hall",
  agent: "hall",
  sera: "hall",
  consent: "hall",
  open: "hall",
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
  invite: "gate",
  hand: "gate",
  erasure: "gate",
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

/** The decisions waiting, by place: the one count's own rule (not listed-only, not blocked), split by LANTERN_OF. */
export function decisionsByPlace(all: readonly Pick<InboxItem, "source" | "blocked">[]): Partial<Record<GardenPlaceKey, number>> {
  const out: Partial<Record<GardenPlaceKey, number>> = {};
  for (const i of all) {
    if (LISTED_NOT_COUNTED.includes(i.source) || i.blocked) continue;
    const place = LANTERN_OF[i.source];
    out[place] = (out[place] ?? 0) + 1;
  }
  return out;
}

/**
 * Where each place's first waiting decision is decided, in the list's one order (what lapses first, then the oldest):
 * a lit place's door opens there, so the garden takes a person straight to the work its lantern counts.
 */
export function firstAtByPlace(all: readonly InboxItem[]): Partial<Record<GardenPlaceKey, string>> {
  const out: Partial<Record<GardenPlaceKey, string>> = {};
  for (const i of orderInbox(all.filter((x) => !LISTED_NOT_COUNTED.includes(x.source) && !x.blocked))) {
    const place = LANTERN_OF[i.source];
    if (!(place in out)) out[place] = i.decideAt;
  }
  return out;
}
