/**
 * THE STORE'S VITALS: what each one knows, worked out from a route the Store already reads (the Admin Garden's 6D, the
 * Store's command centre; design: docs/admin-garden/designs/STORE-COMMAND-CENTRE.md). Declared with every other vital in
 * shared/gardenVitals.ts and answered by its one read. Pure.
 *
 * The truth rules are gardenVitals.ts's: an answer out of shape is null here, which the one read says as "unknown",
 * never 0. Two currencies are never added; two tokens are never added.
 *
 *   store.owed         GET /api/cash-owed/queue          cash owed and unpaid: people, lines, an amount per currency
 *   store.invoices     GET /api/moon-review/queue        Moon invoices waiting for approval
 *   store.outstanding  GET /api/moon-review/pay-board    token lines approved or waiting and not yet issued, per token
 *   store.flow         GET /api/admin/store/moon-flow    this moon's money in and out, per currency (Rye: "yes", 30 Nov)
 *   store.investors    GET /api/admin/submissions?type=investor-interest   how many hold a key to the investor page
 *                                                        (Rye, 30 Nov, the Store's question 2: "yes")
 */
import { isMoonFlow, type FlowRow } from "./storeMoonFlow";

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const amount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export interface Money {
  currency: string;
  minor: number;
}

/** Amounts per currency, never added across currencies, sorted by currency. */
function byCurrency(items: ReadonlyArray<Money>): Money[] {
  const out = new Map<string, number>();
  for (const i of items) out.set(i.currency, (out.get(i.currency) ?? 0) + i.minor);
  return Array.from(out.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([currency, minor]) => ({ currency, minor }));
}

export interface OwedFact {
  people: number;
  lines: number;
  amounts: Money[];
}

/** Cash owed and not yet paid, from the cash queue's `unpaid`. A line out of shape makes the whole answer unknown. */
export function owedOf(body: unknown): OwedFact | null {
  if (!obj(body) || !Array.isArray(body.unpaid)) return null;
  const rows: Array<{ userId: string } & Money> = [];
  for (const r of body.unpaid) {
    if (!obj(r) || typeof r.userId !== "string" || !whole(r.amountMinor) || typeof r.currency !== "string" || !r.currency) return null;
    rows.push({ userId: r.userId, minor: r.amountMinor, currency: r.currency.toUpperCase() });
  }
  return { people: new Set(rows.map((r) => r.userId)).size, lines: rows.length, amounts: byCurrency(rows) };
}

export interface InvoicesFact {
  count: number;
  /** True when the queue withheld an invoice from this reader, so the count is a floor. */
  atLeast: boolean;
}

/** Moon invoices waiting for approval, from the moon review's queue (the Store's own test: `status === "waiting"`). */
export function invoicesOf(body: unknown): InvoicesFact | null {
  if (!obj(body) || !Array.isArray(body.rows)) return null;
  let count = 0;
  let atLeast = false;
  for (const r of body.rows) {
    if (!obj(r)) return null;
    if (obj(r.invoice) && r.invoice.status === "waiting") count += 1;
    // An invoice the server withheld from this reader: it may be waiting, so the count is a floor.
    if (r.invoice === null && Array.isArray(r.invoiceApprovers) && r.invoiceApprovers.length > 0) atLeast = true;
  }
  return { count, atLeast };
}

export interface OutstandingFact {
  /** Each token with lines approved or waiting and not yet issued, in whole units. */
  tokens: Array<{ token: string; amount: number }>;
  /** Before the Game starts, approved lines issue at launch. */
  issuesAtLaunch: boolean;
}

/** Token lines promised and not yet issued, per token, from the pay board (waiting plus approved, as the Store's Promised panel). */
export function outstandingOf(body: unknown): OutstandingFact | null {
  if (!obj(body) || !Array.isArray(body.members)) return null;
  const totals = new Map<string, number>();
  for (const m of body.members) {
    if (!obj(m)) return null;
    const lines = m.tokenTotals ?? [];
    if (!Array.isArray(lines)) return null;
    for (const t of lines) {
      if (!obj(t) || typeof t.token !== "string" || !amount(t.waiting) || !amount(t.approved)) return null;
      totals.set(t.token, (totals.get(t.token) ?? 0) + t.waiting + t.approved);
    }
  }
  const tokens = Array.from(totals.entries()).filter(([, n]) => n > 0).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([token, n]) => ({ token, amount: n }));
  return { tokens, issuesAtLaunch: body.launched === false };
}

export interface FlowFact {
  in: FlowRow[];
  returned: FlowRow[];
  out: FlowRow[];
}

export function flowOf(body: unknown): FlowFact | null {
  return isMoonFlow(body) ? { in: body.in, returned: body.returned, out: body.out } : null;
}

export interface InvestorsFact {
  /** How many hold a key to the investor page. */
  holders: number;
}

/**
 * Who holds a key: an accepted investor-interest answer whose sender had an account, or an address the entrance proved.
 * The server's own test (`decided`, server/routes/investorAccess.ts) and the Stage's (`namesAHolder`,
 * client/src/components/admin/stage/investorList.ts); a test holds the three equal.
 */
export function holdsAKey(row: Record<string, unknown>): boolean {
  if (row.status !== "accepted") return false;
  if (row.userId) return true;
  const d = obj(row.data) ? row.data : null;
  return d?.identity === "visitor" && typeof d.provenEmail === "string" && d.provenEmail !== "";
}

export function investorsOf(body: unknown): InvestorsFact | null {
  if (!Array.isArray(body)) return null;
  let holders = 0;
  for (const r of body) {
    if (!obj(r)) return null;
    if (r.type === "investor-interest" && holdsAKey(r)) holders += 1;
  }
  return { holders };
}
