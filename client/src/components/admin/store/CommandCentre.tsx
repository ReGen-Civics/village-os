/**
 * THE STORE'S COMMAND CENTRE (the Admin Garden's 6D, D1; Rye, 30 Nov 2026: "That's an acceptable v1"; the design is
 * docs/admin-garden/designs/STORE-COMMAND-CENTRE.md section 2). Top to bottom:
 *
 *   1. Vitals      six tiles from the garden's one vitals read, each a door to the room behind it
 *   2. Needs you   the Store's slice of what waits on this person, each with its door
 *   3. The picture money in, the village's purse, money out, and the payouts waiting as cards, with the same in words
 *   4. Rooms       in the order the work goes, each with one line
 *   5. Lately      the record's newest rows
 *
 * It moves nothing. A card's press opens the desk where the act is said before it is pressed. Figures are exact, with
 * their currency; two currencies are never added. A vital this person may not read says so and never shows a number.
 */
import { useCallback } from "react";
import { KitTile, KitTiles } from "@/components/kit/KitTile";
import { BTN_SECONDARY, CARD, EYEBROW, FIELD, H2, HINT, TILE } from "@/components/journey/look";
import { gardenNeeds } from "@/components/admin/gardenMount/needs";
import { useLanterns } from "@/components/admin/gardenMount/useLanterns";
import { useGardenVitals } from "@/components/admin/vitals/useGardenVitals";
import { VITAL_OF } from "@shared/gardenVitals";
import type { Money } from "@shared/storeVitals";
import StoreNeeds, { storeNeedRows } from "./StoreNeeds";
import { peopleToFind, RecordRows, useRecordReads } from "./RecordView";
import { openAddress } from "./openAddress";
import { useStoreWords } from "./storeWords";
import { useCommandWords, type CommandWords } from "./commandWords";
import { STORE_TILES, tileOf, type StoreTileId } from "./vitalTiles";
import type { CashOwedRow } from "./picture";

type Open = (view: string, params?: Readonly<Record<string, string>>) => void;

/** One payout card: a person, what they are owed in each currency, and how many lines. PURE. */
export interface PayoutCard {
  userId: string;
  name: string;
  amounts: Money[];
  lines: number;
}

/** The unpaid cash lines as one card per person, the most owed lines first, then by name. PURE. */
export function payoutCards(unpaid: ReadonlyArray<CashOwedRow & { memberName?: string }>, nameOf: (id: string) => string | undefined): PayoutCard[] {
  const by = new Map<string, { name: string; sums: Map<string, number>; lines: number }>();
  for (const r of unpaid) {
    const c = by.get(r.userId) ?? { name: r.memberName ?? nameOf(r.userId) ?? r.userId, sums: new Map(), lines: 0 };
    const cur = r.currency.toUpperCase();
    c.sums.set(cur, (c.sums.get(cur) ?? 0) + r.amountMinor);
    c.lines += 1;
    by.set(r.userId, c);
  }
  return Array.from(by.entries())
    .map(([userId, c]) => ({ userId, name: c.name, lines: c.lines, amounts: Array.from(c.sums.entries()).sort(([a], [b]) => (a < b ? -1 : 1)).map(([currency, minor]) => ({ currency, minor })) }))
    .sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name));
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

/** The address a vital's door opens, from its declaration. */
function doorOf(id: StoreTileId): { href: string; view: string; params: Record<string, string>; place: string } {
  const d = VITAL_OF[id].door;
  const params = { ...(d.params ?? {}) };
  const q = new URLSearchParams({ place: d.place, view: d.view, ...params });
  return { href: `/admin?${q.toString()}`, view: d.view, params, place: d.place };
}

export default function CommandCentre({ token, onOpenView, onOpenTab }: { token: string; onOpenView: Open; onOpenTab: (tab: string) => void }) {
  const storeWords = useStoreWords();
  const record = useRecordReads(token);
  const w = useCommandWords(record.tokenName);
  const vitals = useGardenVitals(token, "building", STORE_TILES);
  const lanterns = useLanterns(true);
  const open = useCallback((address: string) => openAddress(address), []);

  const openDoor = (id: StoreTileId) => {
    const d = doorOf(id);
    if (d.place === "store") onOpenView(d.view, d.params);
    else openAddress(d.href);
  };

  return (
    <div className="space-y-6" data-store-view="now">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className={H2}>{w.heading}</h2>
        {record.roster.phase === "ready" && peopleToFind(record.roster.body).length ? (
          <label className="flex flex-wrap items-center gap-2 text-sm text-foreground" data-store-find="">
            {storeWords.findPerson}
            <select className={FIELD} value="" onChange={(e) => e.target.value && onOpenView("person", { id: e.target.value })}>
              <option value="">{storeWords.pickPerson}</option>
              {peopleToFind(record.roster.body).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <KitTiles label={w.vitals} id="store-vitals">
        {STORE_TILES.map((id) => {
          const out = tileOf(id, vitals.of(id), w.tiles);
          const d = doorOf(id);
          return (
            <KitTile
              key={id}
              id={id}
              name={w.names[id]}
              value={out.value}
              line={out.line}
              state={out.state}
              fresh={out.fresh}
              meter={out.meter}
              href={d.href}
              onOpen={() => openDoor(id)}
              where={w.where[id]}
              again={{ label: w.again, onAgain: () => vitals.again(id) }}
            />
          );
        })}
      </KitTiles>

      <section className={`${CARD} space-y-3`} aria-label={w.needs}>
        <StoreNeeds rows={lanterns.phase === "ready" ? storeNeedRows(gardenNeeds(lanterns).waits.store) : null} loading={lanterns.phase === "loading"} open={open} />
      </section>

      <FlowPicture w={w} vitals={vitals} cash={record.cash} names={record.names} onOpenTab={onOpenTab} />

      <section className="space-y-3" aria-labelledby="store-rooms">
        <h3 id="store-rooms" className="font-display text-xl text-card-foreground">{w.rooms}</h3>
        <ul className="store-doors" data-store-rooms="">
          {ROOMS.map((r) => (
            <li key={r.key}>
              <button type="button" className={`${TILE} store-door`} onClick={() => (r.tab ? onOpenTab(r.tab) : onOpenView(r.view!))} data-store-room={r.key}>
                <span className="font-display font-semibold text-foreground">{w.roomName[r.key]}</span>
                <span className={HINT}>{w.roomLine[r.key]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${CARD} space-y-3`} aria-labelledby="store-lately">
        <h3 id="store-lately" className="font-display text-xl text-card-foreground">{w.lately}</h3>
        {Object.values(record.reads).some((r) => r.phase === "loading") ? (
          <p className={HINT} role="status">{storeWords.loading}</p>
        ) : (
          <>
            {Object.entries(record.reads)
              .filter(([, r]) => r.phase === "failed")
              .map(([name, r]) => (
                <p key={name} className="text-sm text-destructive">{r.phase === "failed" ? storeWords.unknown(name as "audit" | "grants" | "cash" | "board", r.message) : null}</p>
              ))}
            {record.rows.length === 0 ? <p className={HINT}>{w.latelyNone}</p> : <RecordRows rows={record.rows.slice(0, 5)} words={storeWords} />}
          </>
        )}
        <button type="button" className={BTN_SECONDARY} onClick={() => onOpenView("record")}>
          {w.openRecord}
        </button>
      </section>
    </div>
  );
}

/** The rooms, in the order the work goes: pay, then what is held and owed, the mint, the record, investors, and the capital plans. */
export const ROOMS: ReadonlyArray<{ key: "pay" | "books" | "mint" | "record" | "investors" | "plans"; view?: string; tab?: string }> = [
  { key: "pay", tab: "cash-payouts" },
  { key: "books", view: "books" },
  { key: "mint", tab: "tokens" },
  { key: "record", view: "record" },
  { key: "investors", view: "investors" },
  { key: "plans", view: "plans" },
];

function FlowPicture({
  w,
  vitals,
  cash,
  names,
  onOpenTab,
}: {
  w: CommandWords;
  vitals: ReturnType<typeof useGardenVitals>;
  cash: ReturnType<typeof useRecordReads>["cash"];
  names: Map<string, string>;
  onOpenTab: (tab: string) => void;
}) {
  const flow = vitals.of("store.flow");
  const purse = vitals.of("store.purse");
  const owed = vitals.of("store.owed");
  const said = (list: readonly Money[]) => (list.length ? list.map(w.money).join(", ") : null);
  const inn = flow.state === "known" ? said(flow.fact.in) : null;
  const out = flow.state === "known" ? said(flow.fact.out) : null;
  const left = purse.state === "known" && purse.fact.moon ? w.money({ currency: purse.fact.currency, minor: purse.fact.leftMinor }) : null;
  const promisedShare = purse.state === "known" && purse.fact.moon && purse.fact.plannedMinor > 0 ? Math.min(100, Math.max(0, Math.round(((purse.fact.plannedMinor - purse.fact.leftMinor) / purse.fact.plannedMinor) * 100))) : null;
  const owedSaid = owed.state === "known" ? said(owed.fact.amounts) : null;
  const cards = cash.phase === "ready" ? payoutCards(cash.body.unpaid ?? [], (id) => names.get(id)) : [];
  const nodeState = (v: { state: string }) => (v.state === "known" ? "known" : v.state === "loading" ? "loading" : "unknown");
  const unknownWord = (v: { state: string }) => (v.state === "refused" ? w.tiles.closed : v.state === "loading" ? w.tiles.reading : w.tiles.notKnown);
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="store-flow" data-store-flow="">
      <h3 id="store-flow" className="font-display text-xl text-card-foreground">{w.flow}</h3>
      <div className="store-flow">
        <div className="store-node" data-state={nodeState(flow)}>
          <p className={EYEBROW}>{w.inn}</p>
          <p className="store-amount font-semibold text-foreground">{flow.state === "known" ? inn ?? w.tiles.nothingMoved : unknownWord(flow)}</p>
          {flow.state === "known" && flow.fact.in.length ? <p className={HINT}>{w.payments(flow.fact.in.reduce((n, r) => n + r.count, 0))}</p> : null}
        </div>
        <svg className="store-arrow" viewBox="0 0 36 20" aria-hidden="true" focusable="false">
          <path d="M3 10h27m-7-7 7 7-7 7" />
        </svg>
        <div className="store-node" data-state={nodeState(purse)}>
          <p className={EYEBROW}>{w.purse}</p>
          <p className="store-amount font-semibold text-foreground">{left ? w.leftOf(left) : purse.state === "known" ? w.tiles.noMoon : unknownWord(purse)}</p>
          {promisedShare !== null ? (
            <svg className="store-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false" data-store-promised={promisedShare}>
              <rect className="store-bar-track" x="0" y="0" width="100" height="6" rx="3" />
              <rect className="store-bar-fill" x="0" y="0" width={promisedShare} height="6" rx="3" />
            </svg>
          ) : null}
          <p className={HINT}>{w.bank}</p>
        </div>
        <svg className="store-arrow" viewBox="0 0 36 20" aria-hidden="true" focusable="false">
          <path d="M3 10h27m-7-7 7 7-7 7" />
        </svg>
        <div className="store-node" data-state={nodeState(flow)}>
          <p className={EYEBROW}>{w.out}</p>
          <p className="store-amount font-semibold text-foreground">{flow.state === "known" ? out ?? w.tiles.nothingMoved : unknownWord(flow)}</p>
          {flow.state === "known" && flow.fact.out.length ? <p className={HINT}>{w.payments(flow.fact.out.reduce((n, r) => n + r.count, 0))}</p> : null}
        </div>
      </div>
      {cards.length ? (
        <>
          <p className={EYEBROW}>{w.waiting}</p>
          <ul className="store-cards" data-store-payouts={cards.length}>
            {cards.slice(0, 6).map((c) => (
              <li key={c.userId} className={`${TILE} store-card space-y-2`} data-store-payout={c.userId}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className="store-initials" aria-hidden="true">{initials(c.name)}</span>
                  <span className="font-semibold text-foreground">{c.name}</span>
                </p>
                <p className="store-amount font-semibold text-foreground">{c.amounts.map(w.money).join(", ")}</p>
                <p className={HINT}>{w.owedFor(c.lines)}</p>
                <button type="button" className={BTN_SECONDARY} onClick={() => onOpenTab("cash-payouts")}>
                  {w.toPay}
                </button>
              </li>
            ))}
          </ul>
          {cards.length > 6 ? <p className={HINT}>{w.moreWaiting(cards.length - 6)}</p> : null}
        </>
      ) : null}
      {out !== null || left !== null || owedSaid !== null ? (
        <p className={HINT} data-store-flow-words="">
          {w.inWords(out ?? w.tiles.nothingMoved, left ?? w.tiles.notKnown, owedSaid ?? (owed.state === "known" ? w.tiles.nothingOwed : w.tiles.notKnown))}
        </p>
      ) : null}
    </section>
  );
}
