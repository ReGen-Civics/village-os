/**
 * WHAT THE STORE HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Store opens:
 *
 *   View   draws one of the Store's own pages (place.ts names them): the command centre (no rail), Held, owed,
 *          promised, The record, Capital plans
 *   Rail   Find a person, This moon and Needs you, on the work's left (design/STORE.md 2.3, 2.5); nothing on the
 *          command centre, which carries all three itself (the shell hands every view the Rail, with the view's key)
 *
 * The Store has no `Dock` yet: Now moves nothing, so it has no main act for the thumb. Today `frame.tsx` hands the
 * Rail to the kit's page skeleton itself; when the shell mounts the skeleton, that import goes and the shell reads
 * `Rail` from here.
 */
import { useCallback } from "react";
import { authToken } from "@/lib/gameApi";
import { EYEBROW, FIELD, HINT, LINK_DOOR, TILE } from "@/components/journey/look";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { gardenNeeds } from "@/components/admin/gardenMount/needs";
import { useLanterns } from "@/components/admin/gardenMount/useLanterns";
import { StoreFrame } from "./frame";
import CapitalPlansView from "./CapitalPlansView";
import FixThanksView from "./FixThanksView";
import CommandCentre from "./CommandCentre";
import CrowdpoolRoom from "./CrowdpoolRoom";
import InvestorsRoom from "./InvestorsRoom";
import NowView from "./NowView";
import PayView from "./PayView";
import PersonView from "./PersonView";
import RecordView, { peopleToFind, type RosterRead } from "./RecordView";
import StoreNeeds, { storeNeedRows } from "./StoreNeeds";
import { storeView } from "./place";
import { moonCashFigures, type BudgetRead } from "./picture";
import { STORE_ROUTES, useStoreRead } from "./storeReads";
import { openAddress } from "./openAddress";
import { useStoreWords } from "./storeWords";

/** One of the Store's own pages. */
export function View({ view, token, params, onOpenView, onOpenTab }: PlaceViewProps) {
  const v = storeView(view);
  // The command centre carries its own Needs you and the moon's purse as a vital, so it has no rail.
  if (v === "now") return <StoreFrame rail={null}><CommandCentre token={token} onOpenView={onOpenView} onOpenTab={onOpenTab} /></StoreFrame>;
  return (
    <StoreFrame rail={<Rail onOpenView={onOpenView} />}>
      {v === "record" ? <RecordView token={token} params={params} onOpenView={onOpenView} /> : v === "person" ? <PersonView token={token} params={params} /> : v === "pay" ? <PayView token={token} params={params} /> : v === "investors" ? <InvestorsRoom token={token} /> : v === "plans" ? <CapitalPlansView token={token} /> : v === "fix-thanks" ? <FixThanksView token={token} /> : v === "crowdpool" ? <CrowdpoolRoom token={token} params={params} onOpenTab={onOpenTab} /> : <NowView token={token} onOpenView={onOpenView} />}
    </StoreFrame>
  );
}


/**
 * Whether the rail draws for this view. The shell passes the open view's key (null for the place's first page, the
 * command centre); the Store's own frame passes none and has already chosen. PURE.
 */
export function railDraws(view: string | null | undefined): boolean {
  return view === undefined || storeView(view ?? "now") !== "now";
}

/** The Store's rail: Find a person, This moon (the cash budget's moon and what is left in it), then Needs you. */
export function Rail(props: { view?: string | null; onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void } = {}) {
  // The command centre says Find a person and Needs you itself, and its purse is a vital: a rail beside it says them twice.
  if (!railDraws(props.view)) return null;
  return <RailBody onOpenView={props.onOpenView} />;
}

function RailBody({ onOpenView }: { onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const words = useStoreWords();
  const token = authToken() ?? "";
  const roster = useStoreRead<RosterRead>("/treasury/mint-options", token);
  const openPerson = (id: string) => (onOpenView ? onOpenView("person", { id }) : openAddress(`/admin?place=store&view=person&id=${encodeURIComponent(id)}`));
  const budget = useStoreRead<BudgetRead>(STORE_ROUTES.budget, token);
  const lanterns = useLanterns(true);
  const open = useCallback((address: string) => openAddress(address), []);
  const b = budget.phase === "ready" ? budget.body : null;
  const left = b?.figure ? words.amount({ kind: "money", minor: b.figure.leftMinor, currency: b.figure.currency }) : null;
  const overFig = b?.figure ? moonCashFigures(b.figure).find((f) => f.key === "overPlanMinor") : undefined;
  const over = overFig ? overFig.amounts.map(words.amount).join(", ") : null;
  return (
    <div className="space-y-4" data-store-rail="">
      {roster.phase === "ready" && peopleToFind(roster.body).length ? (
        <label className={`${TILE} block space-y-2`} data-store-find="">
          <span className={EYEBROW}>{words.findPerson}</span>
          <select className={FIELD} value="" onChange={(e) => e.target.value && openPerson(e.target.value)}>
            <option value="">{words.pickPerson}</option>
            {peopleToFind(roster.body).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <section aria-labelledby="store-moon" className={`${TILE} space-y-1`} data-store-moon={budget.phase}>
        <h2 id="store-moon" className={EYEBROW}>{words.thisMoon}</h2>
        {b?.moon ? <p className="text-sm text-foreground">{words.moonDays(words.day(b.moon.startsOn), words.day(b.moon.endsOn))}</p> : null}
        {budget.phase === "loading" ? (
          <p className={HINT} role="status">{words.loading}</p>
        ) : budget.phase === "failed" ? (
          // One line here: the whole refusal is said once, on Held, owed, promised, beside the figure it closes.
          budget.status === 401 || budget.status === 403 ? (
            <>
              <p className={HINT} data-store-moon-refused="">{words.moonMembersOnly}</p>
              {budget.fixAt ? (
                <a href={budget.fixAt} className={LINK_DOOR} data-store-moon-sign="">
                  {words.moonSign}
                </a>
              ) : null}
            </>
          ) : (
            <p className={HINT}>{words.unknown("budget", null)}</p>
          )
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
