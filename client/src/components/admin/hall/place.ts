/**
 * THE HALL, AS A PLACE (command-centre-rework/design/HALL.md; the shell's contract: gardenMount/placeKit.ts).
 *
 * Its views are the review list's own (Waiting, Held, Decided, Batches), then two pages beside Admin it holds whole:
 * Approvals (/governance/work) and Decisions (/governance/decisions). Any other page beside Admin that belongs to the
 * Hall (an org chart draft) opens as the hidden view `page`, by its address only:
 * `/admin?place=hall&view=page&page=<its address>`. The decision pages (one decision, a change request, a proposal sent
 * for consent, a structure review) wait at the Fire since the rooms audit (1 Dec 2026); their old Hall addresses still
 * open here, since the Hall keeps this view.
 *
 * With the garden not drawn, a Hall view lands on the review list's own page, with the same view.
 *
 * 6B STEP 4 (Rye, 29 Nov 2026: "the Fire weaves in everything that's in the Hall right now"): the review views now live
 * in the Fire, and their Hall addresses land there (shared/gardenHomes.ts). They stay declared here, HIDDEN (no button,
 * drawn by address only), for one reason: a person who is not an admin and reaches the Hall today through a power they
 * hold (intake.moderate, org.decide, operator.config) cannot open the Fire until Rye's Q12 answer lands in its own pull
 * request, so their review addresses fall back to these (Admin.tsx, askedView). `first` stays "waiting" so a bare
 * `/admin?place=hall` still opens the review list where it lives now.
 */
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

// The build compiles messages only in a file that imports @lingui/core as a value (RELEASE-1.md, Release 6).
export { i18n as hallPlaceRuntime } from "@lingui/core";

export const PLACE: PlaceMeta = {
  views: [
    { key: "waiting", label: msg({ message: "Waiting", context: "admin garden, the Hall's view: what waits on you" }), hidden: true },
    { key: "held", label: msg({ message: "Held", context: "admin garden, the Hall's view: held suggestions" }), hidden: true },
    { key: "decided", label: msg({ message: "Decided", context: "admin garden, the Hall's view: what was decided" }), hidden: true },
    { key: "batches", label: msg({ message: "Batches", context: "admin garden, the Hall's view: proposal batches" }), hidden: true },
    { key: "approvals", label: msg({ message: "Approvals", context: "admin garden, the Hall's view: the approvals page" }), hidden: true },
    { key: "decisions", label: msg({ message: "Decisions", context: "admin garden, the Hall's view: the village's decisions" }), hidden: true },
    { key: "page", label: msg({ message: "A page", context: "admin garden, the Hall's hidden view: a page beside Admin" }), hidden: true },
  ],
  first: "waiting",
  // The lead, 30 Nov 2026, "YES": the Hall's plaque says "People, roles and powers" (the regroup's second reading, 29 Nov).
  // The same catalogue entry as garden/places.ts.
  subtitle: msg({ message: "People, roles and powers", context: "garden place, what it holds" }),
  rail: msg({ message: "Find", context: "admin garden, a phone: the button that opens a place's own finder and side tools" }),
  whenOff: "/admin/review?view={view}",
};
