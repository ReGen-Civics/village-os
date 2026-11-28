/**
 * THE HALL'S WAITING LIST, INSIDE THE PLACE (command-centre-rework/design/HALL.md, step 1 of 5.3).
 *
 * Today's review list (pages/AdminReview.tsx), drawn unchanged inside the garden's Hall at /admin?tab=hall: every
 * queue, Waiting, Held, Decided, Batches, Find by code and the tag filter, each view staying at the Hall's address.
 * The Hall's own arrival (the Next card, the groups) replaces this body in step 3. Loaded only by Admin, lazily.
 */
import { AdminReviewBody } from "@/pages/AdminReview";
import { HALL_ADDRESS } from "./hallAddress";

export default function HallPlace() {
  return <AdminReviewBody base={HALL_ADDRESS} />;
}
