/**
 * THE SUN WATCHTOWER'S OWN PAGE, declared to the garden (gardenMount/placeKit.ts). Read at once by the shell: no React,
 * no data. Its address is `/admin?place=watchtower&view=vitals`; the door opens Vitals.
 *
 * Vitals is one screen of tiles, the village's status at a glance, each tile a door to the building where you dig in
 * (the lead, 29 Nov 2026). It has no old tab of its own, so with the garden off its address opens Home, where the old
 * admin keeps what needs you.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: the build compiles the messages only of a file
// that imports it, and without this line the view's name reaches the bundle uncompiled and the build fails.
export { i18n as watchtowerPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [{ key: "vitals", label: msg({ message: "Vitals", context: "the Sun Watchtower, a page: the village's status at a glance" }) }],
  first: "vitals",
  subtitle: msg({ message: "The village's vitals, each one a door to its building", context: "the Sun Watchtower, the line under its name" }),
  whenOff: "/admin?tab=home",
};
