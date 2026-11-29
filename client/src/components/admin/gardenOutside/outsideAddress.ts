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
 * The tab table Admin hands the garden, with one more row while an outside page is open: `outside`, placed in that
 * page's place and named after it, so the shell draws that place around it. It is in no menu group, so no door and
 * no row ever opens it; only its address does.
 */
export function withOutsideTab(tabs: readonly AdminTabEntry[], open: ReturnType<typeof outsideOf>): readonly AdminTabEntry[] {
  if (!open?.found) return tabs;
  return [...tabs, { key: OUTSIDE_TAB, area: "inbox", place: open.found.place, name: open.found.page.label, help: "" }];
}
