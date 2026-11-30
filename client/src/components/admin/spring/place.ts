/**
 * THE SPRING'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data. Each view's address is `/admin?place=spring&view=<view>`; the door opens Now.
 *
 * Now is the first step of design/SPRING.md 5.3: one honest picture of the village's health, each line that is not
 * well opening its fix in one press. The old rooms, What is failing and Integrations, stay whole behind "More rooms",
 * so nothing an admin does there today is lost. No `serves` yet: Now replaces no old tab whole.
 *
 * Agents are not the Spring's: the founder made them an eleventh place, the Macaw Nest. Now keeps one door there.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: the build compiles the messages only of a file
// that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as springPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "now", label: msg({ message: "Now", context: "the Spring, a page: whether the village is well" }) },
    // Opened from Now's crash line only: the crash list members' browsers sent (design 2.7, D5), kept in the garden.
    { key: "crashes", label: msg({ message: "Crashes", context: "the Spring, a page: pages that crashed in members' browsers" }), hidden: true },
  ],
  first: "now",
  subtitle: msg({ message: "The village's health", context: "the Spring, the line under its name" }),
};

/** The Spring's view keys, as the address names them. */
export type SpringView = "now" | "crashes";

export function springView(view: string): SpringView {
  return view === "crashes" ? "crashes" : "now";
}
