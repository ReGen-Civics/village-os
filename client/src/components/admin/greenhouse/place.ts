/**
 * THE GREENHOUSE'S OWN PAGES, as the shell reads them (gardenMount/placeKit.ts, Release 2 of showing\RELEASE-1.md).
 *
 * Its views come first in the place's one row, and its old tabs (Season, Quests, Season shapes and the other rooms) sit
 * behind "More rooms". The door opens the shelf. One module's page is a hidden view, opened by its address. Read at
 * once: no React, no data.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps: the English precompile skips a module that imports no lingui runtime, and a
// msg-only file then reaches the bundle uncompiled (garden/places.ts says the same).
export { i18n as greenhousePlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "shelf", label: msg({ message: "Shelf", context: "greenhouse, the view of every module" }) },
    { key: "dials", label: msg({ message: "Dials", context: "greenhouse, the view of every dial" }) },
    // "seasons", never "season": a view is never an old tab's key (placeKit.ts), and the Season tab stays behind More rooms.
    { key: "seasons", label: msg({ message: "Season", context: "greenhouse, the view of the season" }) },
    { key: "changes", label: msg({ message: "Changes", context: "greenhouse, the view of what changed" }) },
    // Edit words' list of words waiting to go live (docs/EDIT_WORDS_SPEC.md 2.4); drawn by components/words/WordsWaiting.
    { key: "words", label: msg({ message: "Words", context: "greenhouse, the view of the words waiting to go live" }) },
    // One module's page: opened by its address only (`&module=<id>`), never a button in the row (Release 7).
    { key: "module", label: msg({ message: "One module", context: "greenhouse, the view of one module" }), hidden: true },
  ],
  first: "shelf",
  // The old addresses this place now draws (Release 3): in the garden `?tab=modules&module=x` opens the shelf with
  // that module's leaf, and `?tab=variables&variable=key` the dials with that dial's card. Outside the garden the old
  // tabs open as always.
  serves: { modules: "shelf", variables: "dials" },
  subtitle: msg({ message: "What the village runs", context: "greenhouse, the place's line" }),
  rail: msg({ message: "Find", context: "admin garden, a phone: the button that opens a place's own finder and side tools" }),
};
