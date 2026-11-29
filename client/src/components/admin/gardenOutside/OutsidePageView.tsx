/**
 * A PAGE BESIDE ADMIN, AS ANY PLACE'S HIDDEN VIEW (the outside pages, ready-made for every place).
 *
 * A place takes the pages beside Admin that belong to it (shared/gardenOutsidePages.ts) with two lines:
 *
 *   place.ts    views: [..., { key: "page", label: msg`A page`, hidden: true }]
 *   panel.tsx   if (view === "page") return <OutsidePageView params={params} />;
 *
 * Then Admin sends each of that place's old outside addresses (`/admin?tab=outside&page=...`, where the pages' own gate
 * sends a person in the garden) to `/admin?place=<place>&view=page&page=<its address>`, and the place's row links there.
 * A page the place draws whole as one of its named views is named in the table's `view` instead.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import OutsideInGarden from "./OutsideInGarden";
import { OUTSIDE_TAB, outsideOf } from "./outsideAddress";

/** The page named by the view's `page` parameter (its path and search), drawn unchanged inside the place. */
export function OutsidePageView({ params, page }: { params?: PlaceViewProps["params"]; page?: string }) {
  const href = page ?? params?.page ?? "";
  const open = outsideOf(`?tab=${OUTSIDE_TAB}&page=${encodeURIComponent(href)}`);
  return open ? <OutsideInGarden open={open} /> : null;
}
