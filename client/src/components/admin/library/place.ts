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

export const PLACE: PlaceMeta = {
  views: [
    { key: "words", label: msg({ message: "The village's words", context: "the Library, a page: find and change any of the village's words" }) },
    // One piece of words, opened by its address only (`&page=&section=&field=`), never a button in the row.
    { key: "word", label: msg({ message: "One piece of words", context: "the Library, a page: one piece of the village's words" }), hidden: true },
  ],
  first: "words",
  subtitle: msg({ message: "Words, documents, pictures, and what the guide is told", context: "the Library, the line under its name" }),
};

export type LibraryView = "words" | "word";

export function libraryView(view: string): LibraryView {
  return view === "word" ? "word" : "words";
}
