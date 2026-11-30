/**
 * THE HALL'S VIEWS (loaded only when the Hall opens: gardenMount/placeKit.ts reads this file lazily).
 *
 * Every list view is drawn in the Hall's frame (frame.tsx, the kit's page skeleton) with its rail (HallRail.tsx).
 * Waiting, Held, Decided and Batches are the review list itself (pages/AdminReview.tsx) drawn in place, at the Hall's
 * own address so every view and tag it links to stays in the Hall; Waiting carries the Hall's count line, the
 * plaque's own number. Approvals and Decisions are those pages beside Admin, whole; `page` is any other page beside
 * Admin that belongs to the Hall.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { AdminReviewBody } from "@/pages/AdminReview";
import { OutsidePageView } from "@/components/admin/gardenOutside/OutsidePageView";
import { GARDEN_OUTSIDE_PAGES } from "@shared/gardenOutsidePages";
import { HallFrame } from "./frame";
import HallRail from "./HallRail";
import HallCountLine from "./HallCountLine";
import { useHallArrangement } from "./HallArrangement";

/** The review list in the Hall: arranged in the Hall's groups, with its Next card, on the Waiting view. */
function HallList({ view, base }: { view: string; base: string }) {
  const arrange = useHallArrangement();
  return <AdminReviewBody base={base} inPlace arrange={view === "waiting" ? arrange : undefined} />;
}

/** The Hall's views that are a page beside Admin, whole, as the outside pages' table names them. */
const PAGE_OF_VIEW: Readonly<Record<string, string>> = Object.fromEntries(
  GARDEN_OUTSIDE_PAGES.filter((m) => m.place === "hall").flatMap((m) => m.pages.filter((p) => p.view).map((p) => [p.view!, p.path])),
);

/** The base every review link keeps: the Hall's own address (the view and the rest ride beside it). */
const HALL_BASE = "/admin?place=hall";

export function Rail({ view, onOpenView }: { view: string | null; onOpenView: PlaceViewProps["onOpenView"] }) {
  return <HallRail view={view} onOpenView={onOpenView} />;
}

/**
 * The review views, drawn at `base`: the Hall's own address, or the Fire's once it holds them (6B step 4, Rye 29 Nov
 * 2026: "the Fire weaves in everything that's in the Hall right now"). The same list, rail and pages in both, so the
 * weave changes where they live and nothing of what they do.
 */
export function ReviewView({ view, params, onOpenView, base }: Pick<PlaceViewProps, "view" | "params" | "onOpenView"> & { base: string }) {
  if (view === "page") return <OutsidePageView params={params} />;
  if (PAGE_OF_VIEW[view]) return <OutsidePageView page={PAGE_OF_VIEW[view]} />;
  return (
    <HallFrame rail={<Rail view={view} onOpenView={onOpenView} />}>
      {view === "waiting" ? <HallCountLine /> : null}
      <HallList view={view} base={base} />
    </HallFrame>
  );
}

export function View({ view, params, onOpenView }: PlaceViewProps) {
  return <ReviewView view={view} params={params} onOpenView={onOpenView} base={HALL_BASE} />;
}
