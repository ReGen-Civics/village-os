// The build compiles the English of a file that imports `@lingui/core` as a value and fails on a file that only uses
// `msg` ("English message(s) reached the bundle uncompiled"). The garden's own places.ts says the same line.
export { i18n as gatePlaceRuntime } from "@lingui/core";
/**
 * THE GATE'S DECLARATION (Release 2, 28 Nov 2026): read at once by the shell, so no React and no data here.
 *
 * The Gate is the road from a person proposing to that person seated: everyone proposing to join or work with the
 * village. Who holds what is the Hall's (the lead, 30 Nov 2026: "powers shouldn't be in the Gate!"). Its own pages are views, never
 * rows of the old rail and never keys in shared/adminTabs.ts. ONE BOARD (the lead, 30 Nov 2026: "The board" and "Coming
 * in" become one place, with the same tools on every card): the board is the Gate's one page, and the old Coming in
 * address lands on it through shared/gardenHomes.ts. A reader the board's desk refuses sees Coming in's page there. "One
 * application" is the path a person walks one application along (step 2); it is HIDDEN: it has no button in the row and
 * is never the door, and is opened by its address, `/admin?place=gate&view=application&id=op-<id>`.
 *
 * The lantern is the shell's: the kinds that light it come from shared/gardenInboxPlaces.ts (intake, application,
 * invite, hand and erasure waiting on a person), so this file declares none of its own (`lights` is left out).
 */
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";
import { INBOUND_TABS, INBOUND_TYPES } from "@shared/gateInbound";

export const PLACE: PlaceMeta = {
  views: [
    // The board (Rye, 29 Nov 2026: "a kanban board for all the applicants"): every applicant in the column of their
    // step, with the total and each column's number. The one view that may count applicants (gate/boardModel.ts).
    { key: "board", label: msg({ message: "The board", context: "admin gate, the board of everyone applying" }) },
    { key: "application", label: msg({ message: "One proposal", context: "admin gate, one application's path" }), hidden: true },
  ],
  first: "board",
  // The Hall's "All forms" (the old tab `submissions`) stays the full list; a link to it for a kind the board holds
  // (`?tab=submissions&type=contact`) opens the board on that kind's tab (the coordinator, 30 Nov 2026, ruling 4 (b)).
  serves: { submissions: { view: "board", types: INBOUND_TABS.flatMap((t) => INBOUND_TYPES[t]) } },
  subtitle: msg({ message: "Everyone proposing to join or work with the village", context: "admin gate, the plaque's line" }),
};
