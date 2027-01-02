/**
 * THE GARDEN'S PLACES AND VIEWS, FOR ADMIN SEARCH (QA pass 8, P8-2).
 *
 * The places' names are the garden's own words (garden/places.ts, each person's own renaming on top), and the garden's
 * code is fetched only while the garden is drawn, so search cannot import them. The garden's shell, which already holds
 * them, hands search one entry per place this person may open, and one per page of that place, here. With the garden
 * off nothing is handed over, and search finds the old pages as it always did.
 *
 * An entry is words and an address, nothing else: `/admin?place=<place>&view=<view>`. It decides no access; the shell
 * hands over only the places it draws as doors for this person, and every page keeps its own gate.
 */
import { useSyncExternalStore } from "react";
import type { AdminSearchEntry } from "@shared/adminSearch";

/** One place as the shell knows it, for this person. */
export interface PlaceFind {
  key: string;
  /** The name this person sees: their own, then the village's, then the platform's. */
  name: string;
  /** The platform's own name, found by too when the person renamed the place. */
  platformName: string;
  /** What the place holds, in a line. */
  holds: string;
  /** Where its door opens. */
  door: string;
  /** Its pages, hidden ones left out, each with its address. */
  views: ReadonlyArray<{ key: string; label: string; href: string }>;
  /**
   * Every other page behind its door, in the order its row draws them: its old rooms, then the pages beside Admin. Search
   * already finds these by name (the menu's rows, the registry's outside pages), so they are listed and never indexed twice.
   */
  rooms?: ReadonlyArray<{ key: string; label: string; href: string }>;
}

/** One place and every page of it, for the list Find shows before a word is typed. */
export interface PlaceGroup {
  key: string;
  name: string;
  pages: ReadonlyArray<{ id: string; title: string; href: string }>;
}

/** Every page, grouped by its place. A page listed once is not listed again under the same address. Pure. */
export function placeGroups(places: readonly PlaceFind[]): PlaceGroup[] {
  const seen = new Set<string>();
  return places
    .map((p) => ({
      key: p.key,
      name: p.name,
      pages: [
        ...p.views.map((v) => ({ id: `place.${p.key}.${v.key}`, title: v.label, href: v.href })),
        ...(p.rooms ?? []).map((r) => ({ id: `room.${r.key}`, title: r.label, href: r.href })),
      ].filter((page) => !seen.has(page.href) && !!seen.add(page.href)),
    }))
    .filter((g) => g.pages.length > 0);
}

/** One entry per place and per page of a place. Pure. */
export function placeEntries(places: readonly PlaceFind[]): AdminSearchEntry[] {
  const out: AdminSearchEntry[] = [];
  for (const p of places) {
    out.push({
      id: `place.${p.key}`,
      kind: "place",
      title: p.name,
      help: p.holds,
      synonyms: p.platformName && p.platformName !== p.name ? [p.platformName] : [],
      path: p.door,
    });
    for (const v of p.views) {
      out.push({
        id: `place.${p.key}.${v.key}`,
        kind: "place",
        title: v.label,
        help: p.name,
        synonyms: [`${p.name} ${v.label}`, ...(p.platformName && p.platformName !== p.name ? [`${p.platformName} ${v.label}`] : [])],
        path: v.href,
      });
    }
  }
  return out;
}

let held: readonly AdminSearchEntry[] = [];
let heldGroups: readonly PlaceGroup[] = [];
const listeners = new Set<() => void>();

/** The shell hands over the places it draws, when they change. An empty list takes them back. */
export function setPlaces(next: readonly PlaceFind[]): void {
  held = placeEntries(next);
  heldGroups = placeGroups(next);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

/** Every page by its place, for the list before a word is typed. Empty while the garden is not drawn. */
export function usePlaceGroups(): readonly PlaceGroup[] {
  return useSyncExternalStore(subscribe, () => heldGroups, () => heldGroups);
}

/** The places search can find now. Empty while the garden is not drawn. */
export function usePlaceEntries(): readonly AdminSearchEntry[] {
  return useSyncExternalStore(subscribe, () => held, () => held);
}
