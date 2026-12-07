/**
 * THE STORE'S SIX TILES, WORKED OUT (the command centre, docs/admin-garden/designs/STORE-COMMAND-CENTRE.md section 2).
 * Pure: a vital's answer from the one read (shared/gardenVitals.ts) in, what its tile writes out. The words come in as
 * functions, so the same rules hold in every language and a test reads them in English.
 *
 * The rules (D2): a failed read is "Not known" with Try again; a closed room is "Closed to you" and never the number; a
 * read still on its way says so; currencies and tokens are never added together. Every tile is a door, to the room its
 * declaration names. A tile whose read failed because its module is off says so calmly ("Off", "This opens when ... is
 * on.") with no Try again, and its door goes to the module's leaf instead (the caller swaps the address).
 */
import type { ServerVitalId, VitalFacts } from "@shared/gardenVitals";
import type { ClientVital } from "@/components/admin/vitals/useGardenVitals";
import type { KitTileState } from "@/components/kit/KitTile";
import type { Money } from "@shared/storeVitals";

/** The six, in the order the command centre draws them. */
export const STORE_TILES = ["store.purse", "store.owed", "store.invoices", "store.outstanding", "store.flow", "store.investors"] as const;
export type StoreTileId = (typeof STORE_TILES)[number];

/**
 * The module each tile's routes sit behind, where one does: `/api/moon-review/queue` and `/api/moon-review/pay-board`
 * are mounted behind `requireModule("moon-review")` (server/routes/moonRecaps.ts). The rest read routes no module gates.
 */
export const TILE_MODULE: Partial<Record<StoreTileId, string>> = {
  "store.invoices": "moon-review",
  "store.outstanding": "moon-review",
};

/** The module that is off for this tile, when the Store's own reads say its module is off; null otherwise. PURE. */
export function tileOffModule(id: StoreTileId, off: ReadonlySet<string>): string | null {
  const m = TILE_MODULE[id];
  return m && off.has(m) ? m : null;
}

export interface TileWords {
  money: (m: Money) => string;
  token: (amount: number, slug: string) => string;
  notKnown: string;
  closed: string;
  /** The value of a tile whose module is off, and its line. */
  moduleOff: string;
  opensWhenOn: (module: string) => string;
  reading: string;
  readAt: (iso: string) => string;
  purseLine: (planned: string, promised: string) => string;
  noMoon: string;
  owedLine: (people: number, lines: number) => string;
  nothingOwed: string;
  invoicesValue: (n: number, atLeast: boolean) => string;
  invoicesLine: string;
  outstandingValue: (first: string, more: number) => string;
  outstandingLine: (launch: boolean) => string;
  nothingOutstanding: string;
  /** What went out this moon; null when nothing went out. */
  flowValue: (out: string | null) => string;
  flowLine: (inn: string, returned: string | null) => string;
  nothingMoved: string;
  investorsValue: (n: number) => string;
  investorsLine: string;
  /** The line when investor answers wait for a decision: how many. */
  investorsWaiting: (n: number) => string;
  andMore: (first: string, more: number) => string;
}

export interface TileOut {
  state: KitTileState;
  value: string;
  line?: string;
  fresh?: string;
  meter?: { value: number; max: number };
  /** The module that is off, when the tile says so: its door goes to that module's leaf. */
  off?: string;
}

/** Amounts per currency in words: the first written out, the rest counted ("USD 10.00 and 1 more"). */
function amounts(list: readonly Money[], w: TileWords): string | null {
  if (list.length === 0) return null;
  const first = w.money(list[0]);
  return list.length === 1 ? first : w.andMore(first, list.length - 1);
}

/** What one tile writes, from the vital's answer. PURE. */
export function tileOf<K extends StoreTileId>(id: K, v: ClientVital<K>, w: TileWords, offModule: string | null = null): TileOut {
  if (v.state === "loading") return { state: "loading", value: w.reading };
  // A module that is off is a state of the village, never a failed read: no dashed edge, no Try again.
  if (v.state === "unknown" && offModule) return { state: "known", value: w.moduleOff, line: w.opensWhenOn(offModule), off: offModule };
  if (v.state === "unknown") return { state: "unknown", value: w.notKnown };
  if (v.state === "refused") return { state: "refused", value: w.closed };
  const fresh = v.at ? w.readAt(v.at) : undefined;
  const fact = v.fact as VitalFacts[StoreTileId];
  switch (id) {
    case "store.purse": {
      const f = fact as VitalFacts["store.purse"];
      if (!f.moon) return { state: "known", value: w.noMoon, fresh };
      const promised = Math.max(0, f.plannedMinor - f.leftMinor);
      return {
        state: "known",
        value: w.money({ currency: f.currency, minor: f.leftMinor }),
        line: w.purseLine(w.money({ currency: f.currency, minor: f.plannedMinor }), w.money({ currency: f.currency, minor: promised })),
        fresh,
        meter: { value: f.leftMinor, max: f.plannedMinor },
      };
    }
    case "store.owed": {
      const f = fact as VitalFacts["store.owed"];
      if (f.lines === 0) return { state: "known", value: w.nothingOwed, fresh };
      return { state: "known", value: amounts(f.amounts, w) ?? w.nothingOwed, line: w.owedLine(f.people, f.lines), fresh };
    }
    case "store.invoices": {
      const f = fact as VitalFacts["store.invoices"];
      return { state: "known", value: w.invoicesValue(f.count, f.atLeast), line: w.invoicesLine, fresh };
    }
    case "store.outstanding": {
      const f = fact as VitalFacts["store.outstanding"];
      if (f.tokens.length === 0) return { state: "known", value: w.nothingOutstanding, fresh };
      return { state: "known", value: w.outstandingValue(w.token(f.tokens[0].amount, f.tokens[0].token), f.tokens.length - 1), line: w.outstandingLine(f.issuesAtLaunch), fresh };
    }
    case "store.flow": {
      const f = fact as VitalFacts["store.flow"];
      const out = amounts(f.out.map((r) => ({ currency: r.currency, minor: r.minor })), w);
      const inn = amounts(f.in.map((r) => ({ currency: r.currency, minor: r.minor })), w);
      const returned = amounts(f.returned.map((r) => ({ currency: r.currency, minor: r.minor })), w);
      if (!out && !inn && !returned) return { state: "known", value: w.nothingMoved, fresh };
      return { state: "known", value: w.flowValue(out), line: w.flowLine(inn ?? w.nothingMoved, returned), fresh };
    }
    case "store.investors": {
      const f = fact as VitalFacts["store.investors"];
      return { state: "known", value: w.investorsValue(f.holders), line: f.waiting > 0 ? w.investorsWaiting(f.waiting) : w.investorsLine, fresh };
    }
  }
  return { state: "unknown", value: w.notKnown };
}
