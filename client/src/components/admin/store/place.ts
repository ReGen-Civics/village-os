/**
 * THE STORE'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data. Each view's address is `/admin?place=store&view=<view>`; the door opens Now.
 *
 * Pay, Budgets, Mint and Ledger join the views when their steps land (design/STORE.md 5.3). Until then every old tab
 * stays behind "More rooms", and no `serves` is named: Now replaces no old tab whole.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: the build compiles the messages only of a file
// that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as storePlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [{ key: "now", label: msg({ message: "Now", context: "the Store, a page: what the village holds, owes and has promised" }) }],
  first: "now",
  subtitle: msg({ message: "Money: what the village holds, owes and has promised", context: "the Store, the line under its name" }),
};

/** The Store's view keys, as the address names them. */
export type StoreView = "now";

export function storeView(_view: string): StoreView {
  return "now";
}
