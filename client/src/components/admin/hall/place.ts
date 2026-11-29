/**
 * THE HALL, AS A PLACE (command-centre-rework/design/HALL.md; the shell's contract: gardenMount/placeKit.ts).
 *
 * Its views are the review list's own (Waiting, Held, Decided, Batches), then two pages beside Admin it holds whole:
 * Approvals (/governance/work) and Decisions (/governance/decisions). Any other page beside Admin that belongs to the
 * Hall (one decision, a change request, an org chart draft, a structure review) opens as the hidden view `page`, by
 * its address only: `/admin?place=hall&view=page&page=<its address>`.
 *
 * With the garden not drawn, a Hall view lands on the review list's own page, with the same view.
 */
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

// The build compiles messages only in a file that imports @lingui/core as a value (RELEASE-1.md, Release 6).
export { i18n as hallPlaceRuntime } from "@lingui/core";

export const PLACE: PlaceMeta = {
  views: [
    { key: "waiting", label: msg({ message: "Waiting", context: "admin garden, the Hall's view: what waits on you" }) },
    { key: "held", label: msg({ message: "Held", context: "admin garden, the Hall's view: held suggestions" }) },
    { key: "decided", label: msg({ message: "Decided", context: "admin garden, the Hall's view: what was decided" }) },
    { key: "batches", label: msg({ message: "Batches", context: "admin garden, the Hall's view: proposal batches" }) },
    { key: "approvals", label: msg({ message: "Approvals", context: "admin garden, the Hall's view: the approvals page" }) },
    { key: "decisions", label: msg({ message: "Decisions", context: "admin garden, the Hall's view: the village's decisions" }) },
    { key: "page", label: msg({ message: "A page", context: "admin garden, the Hall's hidden view: a page beside Admin" }), hidden: true },
  ],
  first: "waiting",
  subtitle: msg({ message: "Review and proposals", context: "admin garden, the Hall's line on its plaque" }),
  whenOff: "/admin/review?view={view}",
};
