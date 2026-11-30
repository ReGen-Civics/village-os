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
 *   store.investors    GET /api/admin/submissions?type=investor-interest, and the keys themselves at
 *                      GET /api/admin/investor-access     how many hold a key to the investor page (Rye, 30 Nov, the
 *                                                        Store's question 2: "yes"); the keys decide when they can be
 *                                                        read, the answers when they cannot (the Stage's own rule)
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
  /** How many people hold a key to the investor page, each once. */
  holders: number;
  /**
   * True when counted from the keys themselves (`GET /api/admin/investor-access`), so a closed key is not counted.
   * False when the keys could not be read (refused or failed) and the count is read from the accepted answers, as the
   * Stage's Investors view does in the same case.
   */
  fromKeys: boolean;
  /**
   * How many investor answers wait for a decision: every `investor-interest` answer neither accepted nor declined, each
   * answer once (the lead, 30 Nov 2026: the Store and the Watchtower count new investor interest). Read from the same
   * answers as the holders, so whoever may not read those answers (an agent account among them) gets no count at all.
   */
  waiting: number;
}

/** An answer still waiting for a decision: neither accepted nor declined. */
export const answerWaits = (row: Record<string, unknown>): boolean => row.status !== "accepted" && row.status !== "declined";

/** The person an accepted answer lets in, in the Stage's own words (`holderOf`, stage/investorList.ts); null for nobody. */
export function holderOfAnswer(row: Record<string, unknown>): string | null {
  if (row.status !== "accepted") return null;
  if (row.userId) return `account:${String(row.userId)}`;
  const d = obj(row.data) ? row.data : null;
  return d?.identity === "visitor" && typeof d.provenEmail === "string" && d.provenEmail !== "" ? `visitor:${d.provenEmail}` : null;
}

/** Whether an answer names a person who holds a key, read from the answers alone. */
export function holdsAKey(row: Record<string, unknown>): boolean {
  return holderOfAnswer(row) !== null;
}

/** The person a key lets in, in the Stage's own words (`keyHolder`, stage/investorList.ts); null for a row out of shape. */
export function holderOfKey(k: unknown): string | null {
  if (!obj(k)) return null;
  if (k.kind === "account" && typeof k.userId === "string" && k.userId) return `account:${k.userId}`;
  if (k.kind === "visitor" && typeof k.emailKey === "string" && k.emailKey) return `visitor:${k.emailKey}`;
  return null;
}

/** The open keys' holders from the keys' answer, or null when it is not that answer. */
export function keyHoldersOf(body: unknown): Set<string> | null {
  const keys = obj(body) ? body.keys : null;
  if (!Array.isArray(keys)) return null;
  const out = new Set<string>();
  for (const k of keys) {
    const h = holderOfKey(k);
    if (!h) return null;
    out.add(h);
  }
  return out;
}

/**
 * How many hold a key: from the keys when they were read (each open key's person once, a closed key gone), otherwise
 * from the accepted answers (each person once). The answers must be readable either way: they are the room's own read.
 */
export function investorsOf(answers: unknown, keys: unknown = null): InvestorsFact | null {
  if (!Array.isArray(answers)) return null;
  const fromAnswers = new Set<string>();
  let waiting = 0;
  for (const r of answers) {
    if (!obj(r)) return null;
    if (r.type !== "investor-interest") continue;
    const h = holderOfAnswer(r);
    if (h) fromAnswers.add(h);
    if (answerWaits(r)) waiting += 1;
  }
  const open = keyHoldersOf(keys);
  return open ? { holders: open.size, fromKeys: true, waiting } : { holders: fromAnswers.size, fromKeys: false, waiting };
}
