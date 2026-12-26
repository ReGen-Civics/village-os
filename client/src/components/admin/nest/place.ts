/**
 * THE MACAW NEST'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts). Read at once by the shell: no React,
 * no data. The eleventh place (Rye, 28 Nov 2026): what agents did, and who directed them. Each view's address is
 * `/admin?place=nest&view=<view>`; the door opens What agents did.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: precompileEnglish compiles the messages only of a
// file that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as nestPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "did", label: msg({ message: "What agents did", context: "the Macaw Nest, a page: every agent act, newest first" }) },
    { key: "agents", label: msg({ message: "Each agent", context: "the Macaw Nest, a page: every agent account and connector" }) },
    { key: "may", label: msg({ message: "What agents may do", context: "the Macaw Nest, a page: the three shelves of what an agent may do" }) },
  ],
  first: "did",
  subtitle: msg({ message: "What agents did, and who directed them", context: "the Macaw Nest, the line under its name" }),
  rail: msg({ message: "Filters", context: "admin garden, a phone: the button that opens the Nest's filters" }),
};
