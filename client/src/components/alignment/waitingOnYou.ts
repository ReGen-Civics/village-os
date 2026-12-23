import type { ServedAlignment } from "./alignmentsApi";

/** What waits on this reader: a text they are a party to, have not aligned with, and may align with now. */
export function waitingOnYou(alignments: readonly ServedAlignment[] | null | undefined): ServedAlignment[] {
  // A response without the list (an older server, a page's own test mock) waits on nothing.
  if (!Array.isArray(alignments)) return [];
  return alignments.filter((a) => a.you && !a.you.aligned && a.you.mayAlign);
}
