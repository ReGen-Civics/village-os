/**
 * WHAT THE FIRE HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Fire opens:
 *
 *   View   Today (place.ts): what needs this person now, from the one read the plaques read (fireList.ts)
 *          and the review views it took from the Hall (6B step 4, Rye 29 Nov 2026: "the Fire weaves in everything
 *          that's in the Hall right now"): Waiting, Held, Decided, Batches, Approvals and Decisions, drawn exactly as
 *          the Hall drew them (hall/panel.tsx ReviewView) at the Fire's own address. Their old Hall addresses land here
 *          (shared/gardenHomes.ts). The one-list rethink is step 5.
 *          Fixes & features (docs/FIX_DESK_SPEC.md section 7): the board of every report, FixesView.tsx, in this same
 *          chunk, so it costs a member's page nothing and the Fire one fetch.
 *
 * No Rail of its own: the review views bring the Hall's rail inside their frame. No Dock: Today's one main act is the
 * Next card's door, drawn in the work.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { ReviewView } from "@/components/admin/hall/panel";
import { FireFrame } from "./frame";
import TodayView from "./TodayView";
import FixesView from "./FixesView";

/** The base every review link keeps while the review views live in the Fire. */
const FIRE_BASE = "/admin?place=fire";

export function View({ view, params, token, onOpenTab, onOpenView }: PlaceViewProps) {
  if (view === "fixes") {
    return (
      <FireFrame>
        <FixesView
          token={token}
          open={params.id ?? null}
          onOpen={(id) => onOpenView("fixes", id ? { id } : {})}
          show={params.show === "helpers" ? "helpers" : "board"}
          onShow={(show) => onOpenView("fixes", show === "helpers" ? { show } : {})}
        />
      </FireFrame>
    );
  }
  if (view !== "today") return <ReviewView view={view} params={params} onOpenView={onOpenView} base={FIRE_BASE} />;
  return (
    <FireFrame>
      <TodayView onOpenTab={onOpenTab} onOpenView={(v) => onOpenView(v)} />
    </FireFrame>
  );
}
