/**
 * THE HALL'S FIVE GROUPS (design/HALL.md 2.3): each kind of waiting thing, by where its press happens. Pure.
 *
 *   decide       decided inside the Hall
 *   needs        work that stopped part way
 *   asked        votes, consent rounds and answers asked of you, each on its own page
 *   applications listed in the order they arrived, never counted (shared/reviewInbox.ts LISTED_NOT_COUNTED)
 *   elsewhere    decided in another place of the garden
 *
 * A kind that belongs to another place (gardenMount/needs.ts `lightsOf`) is "elsewhere", whatever else it is, so
 * the groups agree with the plaques: what the Hall counts is exactly what its first three groups hold.
 */
import { LISTED_NOT_COUNTED } from "@shared/reviewInbox";
import type { InboxSource } from "@shared/reviewInboxSources";
import { lightsOf } from "@/components/admin/gardenMount/needs";

export type HallGroup = "decide" | "needs" | "asked" | "applications" | "elsewhere";
export const HALL_GROUPS: readonly HallGroup[] = ["decide", "needs", "asked", "applications", "elsewhere"];

const ASKED: ReadonlySet<string> = new Set(["vote", "consent", "change", "hand", "tension", "task", "handoff", "vouch"]);
const NEEDS: ReadonlySet<string> = new Set(["erasure"]);

/**
 * The places whose kinds the review list draws as its own (6B, Q12): the Hall's old tabs' kinds and the review work the
 * Fire took, since the list itself is drawn in the Fire. Anything else is "elsewhere".
 */
export const REVIEW_LIST_PLACES = ["fire", "hall"] as const;

/** Whether a kind is the review list's own: it lights the Fire or the Hall. */
export function onTheReviewList(source: InboxSource): boolean {
  return REVIEW_LIST_PLACES.some((p) => lightsOf(p).includes(source));
}

export function hallGroupOf(source: InboxSource): HallGroup {
  if ((LISTED_NOT_COUNTED as readonly string[]).includes(source)) return "applications";
  if (!onTheReviewList(source)) return "elsewhere";
  if (ASKED.has(source)) return "asked";
  if (NEEDS.has(source)) return "needs";
  return "decide";
}
