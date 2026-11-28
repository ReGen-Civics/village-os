/**
 * THE SPRING'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data.
 *
 * FOR NOW these are the views of the Macaw Nest, the Agents section (components/admin/agents/). The founder named it
 * an eleventh place, key `nest`, and the shell has no eleventh place yet, so it is mounted here. This file only declares
 * the views. Moving them to `nest` is a change to this file and spring/panel.tsx alone. The Spring's old tabs stay as
 * they are, behind "More rooms".
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: precompileEnglish compiles the messages only of a
// file that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as springPlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "did", label: msg({ message: "What agents did", context: "Agents section, a page: every agent act, newest first" }) },
    { key: "agents", label: msg({ message: "Each agent", context: "Agents section, a page: every agent account and connector" }) },
    { key: "may", label: msg({ message: "What agents may do", context: "Agents section, a page: the three shelves of what an agent may do" }) },
  ],
  first: "did",
  subtitle: msg({ message: "The Macaw Nest: what agents did, and who directed them", context: "the Spring, the line under its name while it holds the Macaw Nest" }),
};
