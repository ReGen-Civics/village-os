// The build compiles the English of a file that imports `@lingui/core` as a value and fails on a file that only uses
// `msg` ("English message(s) reached the bundle uncompiled"). The garden's own places.ts says the same line.
export { i18n as gatePlaceRuntime } from "@lingui/core";
/**
 * THE GATE'S DECLARATION (Release 2, 28 Nov 2026): read at once by the shell, so no React and no data here.
 *
 * The Gate is the road from a person applying to that person seated, and who holds what. Its own pages are views, never
 * rows of the old rail and never keys in shared/adminTabs.ts. "Coming in" is its first page (design/GATE.md 5.3, step 1):
 * every application by role and by stage, in the order they arrived, with no count of applicants anywhere. "One
 * application" is the path a person walks one application along (step 2); it is HIDDEN: it has no button in the row and
 * is never the door, and is opened by its address, `/admin?place=gate&view=application&id=op-<id>`.
 *
 * The lantern is the shell's: the kinds that light it come from shared/gardenInboxPlaces.ts (intake, application,
 * invite, hand and erasure waiting on a person), so this file declares none of its own (`lights` is left out).
 */
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    // The board (Rye, 29 Nov 2026: "a kanban board for all the applicants"): every applicant in the column of their
    // step, with the total and each column's number. The one view that may count applicants (gate/boardModel.ts).
    { key: "board", label: msg({ message: "The board", context: "admin gate, the board of everyone applying" }) },
    { key: "coming-in", label: msg({ message: "Coming in", context: "admin gate, the first page" }) },
    { key: "application", label: msg({ message: "One application", context: "admin gate, one application's path" }), hidden: true },
  ],
  first: "board",
  // The Gate's plaque line, accepted by the lead on 30 Nov 2026 with the merged Gate board plan ("Yes love all your
  // suggestions"), in place of the 29 Nov "Everyone asking to come in". Who holds what moved to the Hall (6B steps 2
  // and 3). The same catalogue entry as garden/places.ts, and the same words as the Gate lane's.
  subtitle: msg({ message: "Everyone proposing to join or work with the village", context: "garden place, what it holds" }),
};
