/**
 * THE FIRE'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data. The address is `/admin?place=fire&view=today`; the Fire's door opens it.
 *
 * THE LANTERN. No `lights` here: the Fire's plaque is lit by the platform's table (shared/gardenLanternOf.ts: a
 * person's own tasks, tensions, handoffs and recaps). The overseer's Q1 ("Anything that needs the person lights the
 * Fire") cannot be declared from this file: `lights` that named every kind would put each kind in two places, and the
 * shell's one result counts a kind in exactly one (gardenMount/needs.ts, `fireCount`, held by needs.test.ts). It is
 * the shell's one line to add: the Fire's lantern lit whenever any place is lit.
 *
 * NO `serves`. Today's Home (`?tab=home`) holds parts Today does not draw yet (the device switches, the tour, the
 * areas, the connections strip, the guide's setup ask, the role applications list), so Home stays an old tab behind
 * "More rooms" and every link to it still opens it. Today serves Home the day it carries all of it (FIRE.md 5.3 step 9).
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: the build compiles the messages only of a file
// that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as firePlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "today", label: msg({ message: "Today", context: "the Fire, a page: what needs you now" }) },
    // Every Fixes & features report as a board (docs/FIX_DESK_SPEC.md section 7). Rye, 4 Dec 2026: "if not it waits in
    // a fixes and features queue in the fire in admin."
    { key: "fixes", label: msg({ message: "Fixes & features", context: "the Fire, a page: the board of every fix and feature report" }) },
    // The Hall's review views, woven in as they are (6B step 4; Rye, 29 Nov 2026: "the Fire weaves in everything that's
    // in the Hall right now"). Same words and same catalogue entries as the Hall's, so no new translation. Declaring
    // them here is what turns on their aliases from the Hall's addresses (shared/gardenHomes.ts).
    { key: "waiting", label: msg({ message: "Waiting", context: "admin garden, the Hall's view: what waits on you" }) },
    // Held is not a room any more (the lead, 8 Dec 2026): its suggestions are let through or cleared on the approvals
    // desk, and its old addresses land there (shared/gardenHomes.ts).
    { key: "decided", label: msg({ message: "Decided", context: "admin garden, the Hall's view: what was decided" }) },
    { key: "batches", label: msg({ message: "Batches", context: "admin garden, the Hall's view: proposal batches" }) },
    { key: "approvals", label: msg({ message: "Approvals", context: "admin garden, the Hall's view: the approvals page" }) },
    { key: "decisions", label: msg({ message: "Decisions", context: "admin garden, the Hall's view: the village's decisions" }) },
    // The decision pages beside Admin (one decision, a change request, a proposal sent for consent, a structure review),
    // each opened by its address only (rooms audit, 1 Dec 2026). The same catalogue entry as the Hall's hidden view.
    { key: "page", label: msg({ message: "A page", context: "admin garden, the Hall's hidden view: a page beside Admin" }), hidden: true },
  ],
  first: "today",
  // The old Feedback tab's address (`/admin?tab=feedback`, and every link to it: the review list's rows, the Hall's
  // breadcrumb, search) opens the board in the garden. With the garden off the tab opens as it always did.
  serves: { feedback: "fixes" },
  // Rye, 29 Nov 2026, answering the regroup's second reading ("yes"): the Fire's plaque says "What needs you, and what
  // was decided". The same words and catalogue entry as the garden's own table (garden/places.ts).
  subtitle: msg({ message: "What needs you, and what was decided", context: "garden place, what it holds" }),
  rail: msg({ message: "Find", context: "admin garden, a phone: the button that opens a place's own finder and side tools" }),
};

/** The Fire's view keys, as the address names them. */
export type FireView = "today" | "fixes";

export function fireView(view: string): FireView {
  return view === "fixes" ? "fixes" : "today";
}
