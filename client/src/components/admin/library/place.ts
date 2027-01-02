/**
 * THE LIBRARY'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 Releases 2, 6 and 7). Read at once
 * by the shell: no React, no data. Each view's address is `/admin?place=library&view=<view>`; the door opens the
 * village's words, the same page whether or not the village has finished setting up (this ends the moving door, design
 * LIBRARY.md L29 and C2). The Library's old tabs stay as they are, behind "More rooms".
 *
 * No lantern of its own yet (design 2.13): `lights` is left out, so the platform's table decides, and that table puts no
 * waiting kind in the Library today.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: the English precompile compiles the messages only
// of a file that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as libraryPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

/**
 * LOOK AND NAMES, ITS PARTS (the Library's `look` view): one key per panel, in the order the page lists them, and the
 * settings an address names them by. Read at once by the shell: no React, no words. The panels are SetupWizard.tsx's,
 * the words libraryWords.ts's. In this file and no other: a place's declaration is the one file of the garden Admin reads
 * with the garden off (scripts/lib/distSplit.mjs).
 *
 * AN ADDRESS NAMES A PANEL BY ITS SETTING: `/admin?tab=setup&setting=look.menu`. The old Setup tab still opens for a
 * person on the old admin, and in the garden the same link opens this page on that panel, as
 * `/admin?place=library&view=look&part=menu`. `look` alone opens the list of parts.
 */
export const LOOK_GROUPS = {
  names: ["name", "words", "menu", "notices"],
  look: ["pictures", "colours", "fonts", "sounds", "characters", "pack", "guides"],
} as const;

export type LookGroup = keyof typeof LOOK_GROUPS;
export type LookPart = (typeof LOOK_GROUPS)[LookGroup][number];

export const LOOK_PARTS: readonly LookPart[] = [...LOOK_GROUPS.names, ...LOOK_GROUPS.look];

/** The part an address asks for, or null for the list of parts (and for a word that is no part). */
export function lookPart(v: string | undefined): LookPart | null {
  return (LOOK_PARTS as readonly string[]).includes(v ?? "") ? (v as LookPart) : null;
}

/** Each setting that means a part, with the params it stands for. A control inside a panel keeps its own setting, so it takes focus. */
export const LOOK_SETTINGS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  look: {},
  ...Object.fromEntries(LOOK_PARTS.map((part) => [`look.${part}`, { part }])),
  "menu.module-name": { part: "menu", setting: "menu.module-name" },
  "menu.module-place": { part: "menu", setting: "menu.module-place" },
};

export const PLACE: PlaceMeta = {
  views: [
    { key: "words", label: msg({ message: "The village's words", context: "the Library, a page: find and change any of the village's words" }) },
    // The look, the menu, the sounds, the notices, the characters: one panel at a time (`&part=menu`, LOOK_GROUPS above).
    { key: "look", label: msg({ message: "Look and names", context: "the Library, a page: how the village looks and what it calls things" }) },
    // One piece of words, opened by its address only (`&page=&section=&field=`), never a button in the row.
    { key: "word", label: msg({ message: "One piece of words", context: "the Library, a page: one piece of the village's words" }), hidden: true },
  ],
  first: "words",
  // The old Setup tab's links that name one of those panels (`?tab=setup&setting=look.menu`) open it here. Every other
  // link to that tab is the road to launch's (./../ceiba/place.ts).
  serves: { setup: { view: "look", settings: LOOK_SETTINGS } },
  subtitle: msg({ message: "Words, documents, pictures, and what the guide is told", context: "the Library, the line under its name" }),
  rail: msg({ message: "Find", context: "admin garden, a phone: the button that opens a place's own finder and side tools" }),
};

export type LibraryView = "words" | "word" | "look";

export function libraryView(view: string): LibraryView {
  return view === "word" || view === "look" ? view : "words";
}
