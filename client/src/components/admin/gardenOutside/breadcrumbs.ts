/**
 * BREADCRUMBS BETWEEN PLACES (the lead, 1 Dec 2026, on the rooms audit): "For places where it's unclear if it belongs
 * in one or the other, we can go with the one most likely and leave a breadcrumb to link them (such as we can have a
 * breadcrumb in the hall for a 'explore role proposals in the gate' and link to there."
 *
 * A room moves to the place it belongs in, and the place it left keeps one line that opens it there. A breadcrumb
 * points at an old tab by its key, which never changes, so it opens wherever that tab lives now. It is drawn after the
 * place's own row (OutsideRow.tsx), only for a person who can open the room it points at.
 *
 * ADDING ONE: a row here, with the place it is drawn in, the tab it opens, and its words. Each move of the rooms audit
 * adds its own row in the same pull request that moves the room.
 */
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { GardenPlaceKey } from "@shared/gardenArt";
// The runtime as a value the build keeps: the English precompile compiles the messages only of a file that imports it.
export { i18n as breadcrumbsRuntime } from "@lingui/core";

export interface Breadcrumb {
  /** The place the line is drawn in: the room's old home. */
  in: GardenPlaceKey;
  /** The old tab it opens, by its key (shared/adminTabs.ts), wherever that tab lives now. */
  tab: string;
  /** What the line says. */
  label: MessageDescriptor;
}

export const BREADCRUMBS: readonly Breadcrumb[] = [
  // Rooms audit, move 1: Compare proposals is about people proposing to come in, so it lives at the Gate.
  { in: "hall", tab: "compare", label: msg({ message: "Explore role proposals in the Gate", context: "admin garden, a breadcrumb in the Hall to Compare proposals at the Gate" }) },
  // Move 3: feedback and reports need a person to read and act, so they wait at the Fire.
  { in: "hall", tab: "feedback", label: msg({ message: "Read feedback at the Fire", context: "admin garden, a breadcrumb in the Hall to Feedback at the Fire" }) },
  { in: "hall", tab: "reports", label: msg({ message: "Look at reports at the Fire", context: "admin garden, a breadcrumb in the Hall to Reports at the Fire" }) },
];

/** The breadcrumbs drawn in one place, in the table's order. */
export function breadcrumbsIn(place: GardenPlaceKey, table: readonly Breadcrumb[] = BREADCRUMBS): Breadcrumb[] {
  return table.filter((b) => b.in === place);
}
