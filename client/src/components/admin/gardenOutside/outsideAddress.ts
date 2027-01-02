/**
 * AN OUTSIDE PAGE'S ADDRESS INSIDE THE GARDEN (the Admin Garden, the outside pages). Pure.
 *
 *   /admin?tab=outside&page=<the page's own address, encoded>
 *
 * The page's own file sends a person in the garden here (shared/gardenOutsideGate.ts, which writes the same shape),
 * and Admin draws the page inside its place (OutsideInGarden.tsx). Anyone not in the garden who lands here is sent to
 * the page's own address, where they get the page itself.
 */
import { GARDEN_OUTSIDE_ADDRESS } from "@shared/gardenOutsideGate";
import { outsidePageAt } from "@shared/gardenOutsidePages";
import { hasView as placeHasView, viewAddress } from "@/components/admin/gardenMount/placeKit";
import type { GardenPlaceKey } from "@shared/gardenArt";
import type { AdminTabEntry } from "@shared/adminTabs";

export const OUTSIDE_TAB = "outside";

/** An outside page's address inside the garden; its hash rides the garden's own address, so the page's anchors work. */
export function gardenAddressOf(href: string): string {
  const at = href.indexOf("#");
  const page = at < 0 ? href : href.slice(0, at);
  return `${GARDEN_OUTSIDE_ADDRESS}${encodeURIComponent(page)}${at < 0 ? "" : href.slice(at)}`;
}

/**
 * The page an old outside address names (`?tab=outside&page=<path and search>`), or null when the address is not one.
 * Only `tab=outside` makes it one: a place's own view may carry a `page` parameter of its own.
 */
export function outsideOf(adminSearch: string): { href: string; path: string; search: string; found: ReturnType<typeof outsidePageAt> } | null {
  const address = new URLSearchParams(adminSearch);
  if (address.get("tab") !== OUTSIDE_TAB) return null;
  const href = address.get("page");
  if (!href || !href.startsWith("/") || href.startsWith("//")) return null;
  const q = href.indexOf("?");
  const path = q < 0 ? href : href.slice(0, q);
  const search = q < 0 ? "" : href.slice(q + 1);
  return { href, path, search, found: outsidePageAt(path) };
}

/**
 * The page an address copied from Admin's bar names, in either shape it has there: the old one (`?tab=outside&page=`), and a
 * place's own (`?place=<place>&view=page&page=`, `landingOf` below). Null when it names none the garden draws, so an address
 * nobody listed is never followed. Admin sends anybody without Admin to the page itself, where its own gate answers.
 */
export function sharedPage(adminSearch: string): { href: string; place: string | null } | null {
  const q = new URLSearchParams(adminSearch);
  const place = q.get("place");
  if (q.get("tab") !== OUTSIDE_TAB && !(place && q.get("view") === "page")) return null;
  const href = q.get("page") ?? "";
  return href.startsWith("/") && outsidePageAt(href.replace(/[?#].*$/, "")) ? { href, place } : null;
}

/**
 * Where an old outside address lands in the garden, or null to draw it as an outside page of its place (as today):
 *   1. the place's own view that draws the page whole, when the table names it and the place declares it
 *   2. else the place's hidden `page` view, when the place declares one
 * The hash rides along. `hasView` is the shell's (gardenMount/placeKit.ts), handed in for the test.
 */
export function landingOf(open: ReturnType<typeof outsideOf>, hash = "", hasView: (place: GardenPlaceKey, view: string) => boolean = placeHasView): string | null {
  const found = open?.found;
  if (!open || !found) return null;
  const place = found.place as GardenPlaceKey;
  if (found.page.view && hasView(place, found.page.view)) return `${viewAddress(place, found.page.view)}${hash}`;
  if (hasView(place, "page")) return `${viewAddress(place, "page", { page: open.href })}${hash}`;
  return null;
}

/**
 * The tab table Admin hands the garden, with one more row while an outside page is open: `outside`, placed in that
 * page's place and named after it, so the shell draws that place around it. It is in no menu group, so no door and
 * no row ever opens it; only its address does.
 */
export function withOutsideTab(tabs: readonly AdminTabEntry[], open: ReturnType<typeof outsideOf>): readonly AdminTabEntry[] {
  if (!open?.found) return tabs;
  return [...tabs, { key: OUTSIDE_TAB, area: "inbox", place: open.found.place, name: open.found.page.label, help: "" }];
}

/**
 * Whether the place's header already says the page's own title, so the page's title block may give way to it: true for
 * a page at one fixed address (the Store's Treasury, named "Treasury" in the header), whose h1 is its row's label. A page
 * whose address names one record (`/governance/decisions/changes/:id`, `/role-applications/:id`) keeps its title block:
 * the header names the kind of page, and the block names the record, who started it and where it stands.
 */
export function titleRepeatsHeader(pattern: string): boolean {
  return !pattern.split("/").some((part) => part.startsWith(":"));
}
