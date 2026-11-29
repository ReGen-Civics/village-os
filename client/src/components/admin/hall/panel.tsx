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
import { OUTSIDE_TAB, outsideOf } from "@/components/admin/gardenOutside/outsideAddress";

import { GARDEN_OUTSIDE_PAGES } from "@shared/gardenOutsidePages";

/** The Hall's views that are a page beside Admin, whole, as the outside pages' table names them. */
const PAGE_OF_VIEW: Readonly<Record<string, string>> = Object.fromEntries(
  GARDEN_OUTSIDE_PAGES.filter((m) => m.place === "hall").flatMap((m) => m.pages.filter((p) => p.view).map((p) => [p.view!, p.path])),
);

/** The base every review link keeps: the Hall's own address (the view and the rest ride beside it). */
const HALL_BASE = "/admin?place=hall";

export function View({ view, params }: PlaceViewProps) {
  const page = view === "page" ? params.page ?? "" : PAGE_OF_VIEW[view];
  if (page !== undefined) {
    const open = outsideOf(`?tab=${OUTSIDE_TAB}&page=${encodeURIComponent(page)}`);
    return open ? <OutsideInGarden open={open} /> : null;
  }
  return <AdminReviewBody base={HALL_BASE} />;
}
