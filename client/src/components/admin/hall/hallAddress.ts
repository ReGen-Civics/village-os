/**
 * THE HALL'S ADDRESSES (command-centre-rework/design/HALL.md 2.2). Pure.
 *
 *   in the garden   /admin?tab=hall, carrying the review list's own words: view, find, tags, kind
 *   garden off      /admin?tab=hall lands on /admin/review with the same words, so no link sent is lost
 */
export const HALL_ADDRESS = "/admin?tab=hall";
const CARRIED = ["view", "find", "tags", "kind"] as const;

/** The words of a review address that the list reads, as a query fragment ("&view=held"), or "". */
function carried(search: string): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const k of CARRIED) {
    const v = from.get(k);
    if (v) to.set(k, v);
  }
  const s = to.toString().replace(/%2C/g, ",");
  return s ? `&${s}` : "";
}

/** /admin/review?<search> as the Hall's address, for a person in the garden. */
export function hallFromReview(search: string): string {
  return `${HALL_ADDRESS}${carried(search)}`;
}

/** /admin?tab=hall&<search> as the review page's address, for a person who is not in the garden. */
export function reviewFromHall(search: string): string {
  const q = carried(search);
  return q ? `/admin/review?${q.slice(1)}` : "/admin/review";
}
