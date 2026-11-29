/**
 * WHAT THE STORE HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Store opens:
 *
 *   View   draws one of the Store's own pages (place.ts names them): Now
 *   Rail   This moon and Needs you, on the work's left (design/STORE.md 2.3, 2.5)
 *
 * The Store has no `Dock` yet: Now moves nothing, so it has no main act for the thumb. Today `frame.tsx` hands the
 * Rail to the kit's page skeleton itself; when the shell mounts the skeleton, that import goes and the shell reads
 * `Rail` from here.
 */
import { useCallback } from "react";
import { authToken } from "@/lib/gameApi";
import { EYEBROW, HINT, TILE } from "@/components/journey/look";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { gardenNeeds } from "@/components/admin/gardenMount/needs";
import { useLanterns } from "@/components/admin/gardenMount/useLanterns";
import { StoreFrame } from "./frame";
import NowView from "./NowView";
import StoreNeeds, { storeNeedRows } from "./StoreNeeds";
import { storeView } from "./place";
import { moonCashFigures, type BudgetRead } from "./picture";
import { STORE_ROUTES, useStoreRead } from "./storeReads";
import { useStoreWords } from "./storeWords";

/** One of the Store's own pages. */
export function View({ view, token }: PlaceViewProps) {
  storeView(view);
  return (
    <StoreFrame>
      <NowView token={token} />
    </StoreFrame>
  );
}

/** Open an address: inside Admin through its own back-and-forward handling, anywhere else as a page. */
function openAddress(address: string): void {
  if (address.startsWith("/admin?")) {
    window.history.pushState({}, "", address);
    window.dispatchEvent(new PopStateEvent("popstate"));
    return;
  }
  window.location.assign(address);
}

/** The Store's rail: This moon (the cash budget's moon and what is left in it), then Needs you. */
export function Rail() {
  const words = useStoreWords();
  const token = authToken() ?? "";
  const budget = useStoreRead<BudgetRead>(STORE_ROUTES.budget, token);
  const lanterns = useLanterns(true);
  const open = useCallback((address: string) => openAddress(address), []);
  const b = budget.phase === "ready" ? budget.body : null;
  const left = b?.figure ? words.amount({ kind: "money", minor: b.figure.leftMinor, currency: b.figure.currency }) : null;
  const overFig = b?.figure ? moonCashFigures(b.figure).find((f) => f.key === "overPlanMinor") : undefined;
  const over = overFig ? overFig.amounts.map(words.amount).join(", ") : null;
  return (
    <div className="space-y-4" data-store-rail="">
      <section aria-labelledby="store-moon" className={`${TILE} space-y-1`} data-store-moon={budget.phase}>
        <h2 id="store-moon" className={EYEBROW}>{words.thisMoon}</h2>
        {b?.moon ? <p className="text-sm text-foreground">{words.moonDays(words.day(b.moon.startsOn), words.day(b.moon.endsOn))}</p> : null}
        {budget.phase === "loading" ? (
          <p className={HINT} role="status">{words.loading}</p>
        ) : budget.phase === "failed" ? (
          <p className={HINT}>{budget.message && !/^[a-z_]+$/.test(budget.message) ? words.refusedServer(budget.message) : words.unknown("budget", null)}</p>
        ) : left ? (
          <>
            <p className="text-sm text-muted-foreground">{words.left}</p>
            <p className="store-amount font-semibold text-foreground">{left}</p>
            {over ? <p className="text-sm text-destructive">{words.overPlan(over)}</p> : null}
            <p className={HINT}>{words.readFrom("budget", budget.at)}</p>
          </>
        ) : (
          <p className={HINT}>{words.noBudgetFigure}</p>
        )}
      </section>
      <StoreNeeds rows={lanterns.phase === "ready" ? storeNeedRows(gardenNeeds(lanterns).waits.store) : null} loading={lanterns.phase === "loading"} open={open} />
    </div>
  );
}
