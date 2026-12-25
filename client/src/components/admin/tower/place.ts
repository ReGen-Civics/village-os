/**
 * THE TOWER'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data. Each view's address is `/admin?place=tower&view=<view>`; the door opens the desk.
 *
 * THE LANTERN. `lights` names the waiting kinds the shell counts for the Tower: a letter an agent drafted that waits for
 * a person (`letter`). The Tower's "Needs you" (towerNeeds.ts: mail not connected, a failed test, failures and spam
 * complaints of the last 7 days, delivery reports not connected; a bounce alone never) is read from the mail routes,
 * not the review list, so the shell cannot count it until those become a waiting kind of their own.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: precompileEnglish compiles the messages only of a
// file that imports it, and without this line the three view names reach the bundle uncompiled and the build fails.
export { i18n as towerPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";
import type { InboxSource } from "@shared/reviewInboxSources";

export const PLACE: PlaceMeta = {
  views: [
    { key: "desk", label: msg({ message: "The desk", context: "the Tower, a page: write to the village" }) },
    { key: "week", label: msg({ message: "This week", context: "the Tower, a page: what goes out in the next 7 days" }) },
    { key: "automatic", label: msg({ message: "Automatic", context: "the Tower, a page: what the village sends by itself" }) },
    { key: "record", label: msg({ message: "Record", context: "the Tower, a page: what went to whom" }) },
    { key: "connection", label: msg({ message: "Connection", context: "the Tower, a page: the mail connection" }) },
  ],
  lights: ["letter"] satisfies InboxSource[],
  first: "desk",
  subtitle: msg({ message: "Messages: mail and the calendar", context: "the Tower, the line under its name" }),
  rail: msg({ message: "Needs you", context: "admin garden, a phone: the button that opens what waits in the Tower" }),
};

/** The Tower's view keys, as the address names them. */
export type TowerView = "desk" | "week" | "automatic" | "record" | "connection";

export function towerView(view: string): TowerView {
  return view === "week" || view === "automatic" || view === "record" || view === "connection" ? view : "desk";
}
