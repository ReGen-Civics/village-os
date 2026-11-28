/**
 * THE TOWER'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data. Each view's address is `/admin?place=tower&view=<view>`; the door opens the desk.
 *
 * Automatic and Record join the views when their slices land (design/TOWER.md 5.3 steps 7 and 8).
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: precompileEnglish compiles the messages only of a
// file that imports it, and without this line the three view names reach the bundle uncompiled and the build fails.
export { i18n as towerPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "desk", label: msg({ message: "The desk", context: "the Tower, a page: write to the village" }) },
    { key: "week", label: msg({ message: "This week", context: "the Tower, a page: what goes out in the next 7 days" }) },
    { key: "connection", label: msg({ message: "Connection", context: "the Tower, a page: the mail connection" }) },
  ],
  first: "desk",
  subtitle: msg({ message: "Messages: mail and the calendar", context: "the Tower, the line under its name" }),
};

/** The Tower's view keys, as the address names them. */
export type TowerView = "desk" | "week" | "connection";

export function towerView(view: string): TowerView {
  return view === "week" || view === "connection" ? view : "desk";
}
