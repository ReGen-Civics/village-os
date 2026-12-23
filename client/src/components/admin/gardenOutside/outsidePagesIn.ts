/**
 * THE PAGES BESIDE ADMIN THAT OPEN FROM A PLACE, each with the address its link goes to: one list, read by the place's row
 * (OutsideRow.tsx) and by Find's list of every page (gardenMount/AdminGardenShell.tsx), so the two always hold the same.
 *
 * A page whose module this village does not run is left out, and so is one the place draws as a view of its own.
 */
import type { GardenPlaceKey } from "@shared/gardenArt";
import { outsideRow, type OutsidePage } from "@shared/gardenOutsidePages";
import { hasView, viewAddress } from "@/components/admin/gardenMount/placeKit";
import { gardenAddressOf } from "./outsideAddress";

/** Where a page's link goes inside the garden: its place's own `page` view where the place has one, else the old address. */
function insideAddress(place: GardenPlaceKey, href: string, view?: string): string {
  if (view && hasView(place, view)) return viewAddress(place, view);
  if (!hasView(place, "page")) return gardenAddressOf(href);
  const at = href.indexOf("#");
  return `${viewAddress(place, "page", { page: at < 0 ? href : href.slice(0, at) })}${at < 0 ? "" : href.slice(at)}`;
}

export function outsidePagesIn(place: GardenPlaceKey, runs: (module: string) => boolean): Array<{ page: OutsidePage; href: string }> {
  return outsideRow(place)
    .filter((p) => (!p.module || runs(p.module)) && !(p.view && hasView(place, p.view)))
    .map((page) => ({ page, href: page.door ? page.href! : insideAddress(place, page.href!, page.view) }));
}
