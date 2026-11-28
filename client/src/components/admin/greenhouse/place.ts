/**
 * THE GREENHOUSE'S OWN PAGES, as the shell reads them (gardenMount/placeKit.ts, Release 2 of showing\RELEASE-1.md).
 *
 * Its views come first in the place's one row, and its old tabs (Season, Quests, Season shapes and the other rooms) sit
 * behind "More rooms". The door opens the shelf. Season and Changes join as views when they are drawn here (steps 8
 * and 9 of the design); until then Season is the old tab. Read at once: no React, no data.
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
  ],
  first: "shelf",
  // The old addresses this place now draws (Release 3): in the garden `?tab=modules&module=x` opens the shelf with
  // that module's leaf, and `?tab=variables&variable=key` the dials with that dial's card. Outside the garden the old
  // tabs open as always.
  serves: { modules: "shelf", variables: "dials" },
  subtitle: msg({ message: "What the village runs", context: "greenhouse, the place's line" }),
};
