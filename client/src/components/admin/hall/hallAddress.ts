/**
 * THE HALL'S ADDRESSES (command-centre-rework/design/HALL.md 2.2). Pure.
 *
 *   in the garden   /admin?place=hall&view=<waiting|held|decided|batches>, carrying the review list's own words:
 *                   find, tags, kind
 *   garden off      the place's `whenOff` (place.ts): /admin/review with the same view
 */
import { viewAddress } from "@/components/admin/gardenMount/placeKit";

const VIEWS = ["waiting", "held", "decided", "batches"] as const;
const CARRIED = ["find", "tags", "kind"] as const;

/** The review list's address (/admin/review?<search>) as the Hall's view, for a person in the garden. */
export function hallFromReview(search: string): string {
  const from = new URLSearchParams(search);
  const asked = from.get("view");
  const view = (VIEWS as readonly string[]).includes(asked ?? "") ? asked! : "waiting";
  const params: Record<string, string> = {};
  for (const k of CARRIED) {
    const v = from.get(k);
    if (v) params[k] = v;
  }
  return viewAddress("hall", view, params).replace(/%2C/g, ",");
}
