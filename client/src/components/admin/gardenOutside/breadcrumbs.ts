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
  tab?: string;
  /** Or a door's address (shared/gardenOutsidePages.ts), for a page outside Admin that moved. */
  href?: string;
  /** The module a door needs on; an off module draws no breadcrumb. */
  module?: string;
  /** What the line says. */
  label: MessageDescriptor;
}

export const BREADCRUMBS: readonly Breadcrumb[] = [
  // Rooms audit, move 1: Compare proposals is about people proposing to come in, so it lives at the Gate.
  { in: "hall", tab: "compare", label: msg({ message: "Explore role proposals in the Gate", context: "admin garden, a breadcrumb in the Hall to Compare proposals at the Gate" }) },
  // Move 3: feedback and reports need a person to read and act, so they wait at the Fire.
  { in: "hall", tab: "feedback", label: msg({ message: "Read feedback at the Fire", context: "admin garden, a breadcrumb in the Hall to Feedback at the Fire" }) },
  { in: "hall", tab: "reports", label: msg({ message: "Look at reports at the Fire", context: "admin garden, a breadcrumb in the Hall to Reports at the Fire" }) },
  // Every form waits at the Fire, in All forms; the Gate's board keeps the forms of people asking in.
  { in: "hall", tab: "submissions", label: msg({ message: "Forms people sent are at the Fire", context: "admin garden, a breadcrumb in the Hall to All forms at the Fire" }) },
  { in: "gate", tab: "submissions", label: msg({ message: "Every form, members' included, is at the Fire", context: "admin garden, a breadcrumb in the Gate to All forms at the Fire" }) },
  // The investors rule (the lead, 1 Dec 2026): the Store holds the money and the keys; the page and the files an investor
  // reads are words and documents, in the Library.
  { in: "store", tab: "investor-summary", label: msg({ message: "The investor page and vault are in the Library", context: "admin garden, a breadcrumb in the Store to the Investor summary and vault in the Library" }) },
  // The unsure moves the lead approved (1 Dec 2026), each to its most likely home.
  // Pictures are the Library's word, and these are the paintings on the role cards.
  { in: "hall", tab: "art-library", label: msg({ message: "Role card pictures are in the Library", context: "admin garden, a breadcrumb in the Hall to the Art library in the Library" }) },
  // A badge can carry powers, through the one capability gate.
  { in: "greenhouse", tab: "badges-admin", label: msg({ message: "What badges let people do is in the Hall", context: "admin garden, a breadcrumb in the Greenhouse to Badges in the Hall" }) },
  // Money. The shelf still switches each module on and off.
  { in: "greenhouse", tab: "exchange-admin", label: msg({ message: "Run the exchange from the Store", context: "admin garden, a breadcrumb in the Greenhouse to the Exchange in the Store" }) },
  { in: "greenhouse", tab: "crowdpool-admin", label: msg({ message: "Run the crowdpool from the Store", context: "admin garden, a breadcrumb in the Greenhouse to the Crowdpool in the Store" }) },
  // Two doors (the rooms audit, approved 1 Dec 2026): documents to the Library, the land's health to the Greenhouse.
  { in: "stage", href: "/sessions", module: "sessions", label: msg({ message: "Meeting templates are in the Library", context: "admin garden, a breadcrumb in the Stage to Meeting templates in the Library" }) },
  // The decision pages wait at the Fire; the Hall keeps the line to them.
  { in: "hall", href: "/governance/decisions", module: "governance", label: msg({ message: "Changes to decide are at the Fire", context: "admin garden, a breadcrumb in the Hall to Decisions at the Fire" }) },
  { in: "spring", href: "/village-health", label: msg({ message: "The land's health ledger is in the Greenhouse", context: "admin garden, a breadcrumb in the Spring to Village health in the Greenhouse" }) },
  // The Tower holds mail and the calendar.
  { in: "greenhouse", tab: "calls-admin", label: msg({ message: "Scheduled calls are in the Tower", context: "admin garden, a breadcrumb in the Greenhouse to Calls in the Tower" }) },
];

/** The breadcrumbs drawn in one place, in the table's order. */
export function breadcrumbsIn(place: GardenPlaceKey, table: readonly Breadcrumb[] = BREADCRUMBS): Breadcrumb[] {
  return table.filter((b) => b.in === place);
}
