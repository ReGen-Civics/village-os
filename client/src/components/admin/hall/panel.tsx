/**
 * THE HALL'S VIEWS (loaded only when the Hall opens: gardenMount/placeKit.ts reads this file lazily).
 *
 * Waiting, Held, Decided and Batches are the review list itself (pages/AdminReview.tsx), drawn at the Hall's own
 * address so every view and tag it links to stays in the Hall. `page` is one page beside Admin that belongs to the
 * Hall, drawn by gardenOutside/OutsideInGarden.tsx from its `page` parameter.
 *
 * The Hall's redesign on the shared kit (design/HALL.md, showing/PASS-2.md) replaces the list's body here; the
 * addresses stay.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { AdminReviewBody } from "@/pages/AdminReview";
import OutsideInGarden from "@/components/admin/gardenOutside/OutsideInGarden";
import { outsideOf } from "@/components/admin/gardenOutside/outsideAddress";

/** The base every review link keeps: the Hall's own address (the view and the rest ride beside it). */
const HALL_BASE = "/admin?place=hall";

export function View({ view, params }: PlaceViewProps) {
  if (view === "page") {
    const open = outsideOf(`?page=${encodeURIComponent(params.page ?? "")}`);
    return open ? <OutsideInGarden open={open} /> : null;
  }
  return <AdminReviewBody base={HALL_BASE} />;
}
