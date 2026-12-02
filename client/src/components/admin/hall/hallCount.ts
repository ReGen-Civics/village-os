/**
 * WHAT WAITS IN THE HALL, AS ONE NUMBER, read from the one result the plaque reads (gardenMount/needs.ts), so the
 * Hall's line and its plaque can never disagree (the end test measured "9 waiting" on the plaque against "10
 * decisions waiting on you" in the list). Pure.
 *
 * Kinds that belong to another place (a departure to settle, cash owed) are still listed in the Hall's one list, under
 * "Elsewhere"; they are said apart, so the Hall's own number is the plaque's.
 */
import type { InboxSource } from "@shared/reviewInboxSources";
import { gardenNeeds, wholeLightsOf } from "@/components/admin/gardenMount/needs";
import type { Lanterns } from "@/components/admin/gardenMount/useLanterns";
import { REVIEW_LIST_PLACES } from "./hallGroups";

export interface HallCount {
  /** The read did not answer: the Hall says so, never that it is quiet. */
  known: boolean;
  /** The decisions waiting that belong to the Hall: the plaque's number. */
  here: number;
  /** The decisions waiting that belong to other places. */
  elsewhere: number;
  /** The Hall's kinds with something waiting, in the Hall's own order, with each one's number. */
  kinds: { source: InboxSource; count: number }[];
}

export function hallCount(read: Lanterns): HallCount {
  if (read.phase !== "ready") return { known: false, here: 0, elsewhere: 0, kinds: [] };
  // The review list's own work is the Hall's and the Fire's (6B, Q12: the review work lights the Fire, the Hall's old
  // tabs' kinds still light the Hall), so the line counts both plaques, each kind once.
  const waits = gardenNeeds(read).waits;
  const places = REVIEW_LIST_PLACES.map((p) => waits[p]);
  const known = places.every((w) => w.known);
  const count = places.reduce((n, w) => n + (w.known ? w.waiting.length : 0), 0);
  const kinds = REVIEW_LIST_PLACES.flatMap((p) => wholeLightsOf(p))
    .map((source) => ({ source, count: read.bySource[source] ?? 0 }))
    .filter((k) => k.count > 0);
  return { known, here: count, elsewhere: Math.max(0, read.decisions - count), kinds };
}
