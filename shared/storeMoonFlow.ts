/**
 * THE STORE'S MONEY IN AND OUT THIS MOON: the answer's shape, shared by the route (server/routes/storeMoonFlow.ts) and
 * the Store's page. Pure.
 *
 * One row per currency. Two currencies are never added together, and an amount is always whole minor units.
 */

export const STORE_MOON_FLOW_ROUTE = "/api/admin/store/moon-flow";

export interface FlowRow {
  /** Three letters, upper case. */
  currency: string;
  /** Whole minor units (cents). */
  minor: number;
  /** How many payments make it up. */
  count: number;
}

export interface MoonFlow {
  moon: { id: string; startsAt: string; endsAt: string };
  in: FlowRow[];
  returned: FlowRow[];
  out: FlowRow[];
  readAt: string;
}

/**
 * Database rows (`currency`, `minor`, `n`) to flow rows: one per currency, summed when a currency arrives twice, sorted
 * by currency. A row whose amount or count is not a whole number is refused, so a bad row can never pass as a figure.
 */
export function flowRows(rows: ReadonlyArray<{ currency?: unknown; minor?: unknown; n?: unknown }>): FlowRow[] {
  const by = new Map<string, FlowRow>();
  for (const r of rows) {
    const currency = String(r.currency ?? "").trim().toUpperCase();
    const minor = Number(r.minor);
    const count = Number(r.n);
    if (!/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(count)) {
      throw new Error("flow row out of shape");
    }
    const had = by.get(currency);
    by.set(currency, had ? { currency, minor: had.minor + minor, count: had.count + count } : { currency, minor, count });
  }
  return Array.from(by.values()).sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
}

/** Whether an answer has the shape above, for the page: anything else is "not known", never zero. */
export function isMoonFlow(body: unknown): body is MoonFlow {
  const b = body as Partial<MoonFlow> | null;
  const rows = (x: unknown) =>
    Array.isArray(x) && x.every((r) => r && typeof r.currency === "string" && Number.isSafeInteger(r.minor) && Number.isSafeInteger(r.count));
  return !!b && typeof b === "object" && !!b.moon && typeof b.moon.id === "string" && rows(b.in) && rows(b.returned) && rows(b.out) && typeof b.readAt === "string";
}
