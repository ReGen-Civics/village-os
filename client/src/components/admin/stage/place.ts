/**
 * THE STAGE, AS IT DECLARES ITSELF TO THE SHELL (gardenMount/placeKit.ts, the overseer's Release 2 of 28 Nov 2026).
 *
 * Its own views, in the order of its row, and the one its door opens. Each has an address a person can bookmark,
 * `/admin?place=stage&view=<key>`. Build progress (`?tab=milestones`) stays the Stage's old room, behind "More rooms".
 * Small and read at once: no React, no data.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, so precompileEnglish compiles this file's messages (garden/places.ts says why).
export { i18n as stagePlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

/** The Stage's view keys, in its row's order. */
export const STAGE_VIEWS = ["face", "visitor", "board", "investors"] as const;
export type StageView = (typeof STAGE_VIEWS)[number];

export const PLACE: PlaceMeta = {
  views: [
    { key: "face", label: msg({ message: "How we appear", context: "stage, the view of what visitors see" }) },
    { key: "visitor", label: msg({ message: "As a visitor", context: "stage, the view of what a signed-out visitor gets" }) },
    // "Village board", never "The board" (rooms audit, approved 1 Dec 2026): the Gate's board of applicants is "The board".
    { key: "board", label: msg({ message: "Village board", context: "stage, the view of the village board" }) },
    { key: "investors", label: msg({ message: "Investors", context: "stage, the view of who asked to read the investor page" }) },
  ],
  first: "face",
  subtitle: msg({ message: "The village board, and the village as others see it", context: "stage, the place line" }),
};
