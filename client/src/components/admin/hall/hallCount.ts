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
  const here = gardenNeeds(read).waits.hall;
  const count = here.known ? here.waiting.length : 0;
  const kinds = wholeLightsOf("hall")
    .map((source) => ({ source, count: read.bySource[source] ?? 0 }))
    .filter((k) => k.count > 0);
  return { known: here.known, here: count, elsewhere: Math.max(0, read.decisions - count), kinds };
}
