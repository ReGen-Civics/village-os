/**
 * THE PICTURE (design/STORE.md 2.4): what the village holds, owes and has promised, worked out from the answers of
 * reads that already exist, as the person. Pure: no React, no fetching, so the rules below are tested on their own.
 *
 * THE RULES, settled from the code (STORE.md, "Settled from the code by the Store's builder"):
 *  - Nothing is added across currencies or tokens. Every figure is one amount in one unit.
 *  - An approved Moon invoice's cash IS cash owed (oweApprovedRoleCash writes it in the approval's transaction), so it
 *    is shown once, under Owes, with "of which from approved Moon invoices". Promised holds only what is not yet
 *    owed: invoices still waiting for their approval, and token lines not yet issued. An invoice whose line already
 *    names a cash owed row is never counted under Promised, whatever its status says.
 *  - A figure that could not be read is UNKNOWN, never zero. A read the person may not make names the power it needs.
 */
import { moduleOffOf } from "@/lib/moduleOff";

/** One read, as the Store's hook leaves it. `at` is when the answer arrived. */
export type Read<T> =
  | { phase: "loading" }
  | { phase: "ready"; body: T; at: number }
  /**
   * `code` is the server's own `error` (`module_disabled`, `members_only`), `module` the module an off answer names, and
   * `fixAt` the address a refusal points to; each is left out when the answer carries none.
   */
  | { phase: "failed"; status: number; message: string | null; at: number; code?: string | null; module?: string | null; fixAt?: string | null };

// ── The shapes this file reads, as far as it reads them (the routes' own answers) ─────────────────────────────────

/** GET /api/admin/ledger/reconciliation (server/index.ts), admin. */
export interface LedgerRead {
  invariants?: { ok?: boolean };
  tokens?: Array<{ tokenType: string; heldByMembers: number; name?: string }>;
  // The route leaves issuedToDate out for an account that is not a faucet; a captured answer may say null.
  systemAccounts?: Array<{ id: string; faucet?: boolean; tokenType: string | null; issuedToDate?: number | null }>;
}
/** GET /api/admin/tokens, admin: the scale of each token, to show ledger units as the token's own amounts. */
export interface TokensRead {
  tokens?: Array<{ slug: string; name?: string; decimals?: number }>;
}
/** GET /api/budgets (server/routes/budgets.ts), a member. */
export interface BudgetRead {
  moon?: { id: string; startsOn: string; endsOn: string };
  figure?: { plannedMinor: number; committedMinor: number; leftMinor: number; currency: string } | null;
  villageCurrency?: string | null;
}
/** GET /api/cash-owed/queue (server/routes/cashOwed.ts), cash.pay. */
export interface CashOwedRow {
  id: string;
  userId: string;
  workKind: string;
  amountMinor: number;
  currency: string;
  state: string;
  workTitle?: string;
  paidNote?: string | null;
}
export interface CashQueueRead {
  unpaid?: CashOwedRow[];
}
/** GET /api/moon-review/queue (server/routes/moonReview.ts), a reviewer; amounts for cash.pay only. */
export interface MoonInvoice {
  id: string;
  status: string;
  totalMinor?: number | null;
  currency?: string | null;
  lines?: Array<{ cashOwedId?: string | null }>;
}
export interface MoonQueueRead {
  moon?: { periodWords?: string };
  rows?: Array<{ recapId: string; userId: string; name?: string; invoice?: MoonInvoice | null; invoiceApprovers?: string[] }>;
}
/** GET /api/moon-review/pay-board (server/routes/moonReview.ts), cash.pay or moon.approve_alone. Whole units. */
export interface PayBoardRead {
  launched?: boolean;
  members?: Array<{ tokenTotals?: Array<{ token: string; waiting: number; approved: number; issued: number }> }>;
}

export interface StoreReads {
  ledger: Read<LedgerRead>;
  tokens: Read<TokensRead>;
  budget: Read<BudgetRead>;
  cash: Read<CashQueueRead>;
  moon: Read<MoonQueueRead>;
  board: Read<PayBoardRead>;
}

// ── What the page draws ───────────────────────────────────────────────────────────────────────────────────────────

/** One amount in one unit: a currency (minor units) or a token (its own amount, already scaled). */
export type Amount = { kind: "money"; minor: number; currency: string } | { kind: "token"; amount: number; token: string; name: string };

/** Where a figure came from, and whether it could be read. */
export type Source =
  | { state: "read"; at: number }
  | { state: "loading" }
  /** Refused: the person may not make this read. `power` is the key it needs, or null when it needs an admin. */
  | { state: "refused"; power: string | null; message: string | null }
  | { state: "unknown"; message: string | null }
  /** The read's module is off (404 `module_disabled`): a state of the village, said with its door, never a failure. */
  | { state: "off"; module: string };

export interface Figure {
  key: string;
  amounts: Amount[];
  /** For a count beside the amounts: "lines", "invoices". */
  count?: number;
  /** Of which from approved Moon invoices (Owes only). */
  ofWhichInvoices?: Amount[];
  /** Token lines before launch issue at launch. */
  issuesAtLaunch?: boolean;
  /** Issued to date by the token's faucets, in the token's own amounts (Holds, a token). */
  issued?: number;
}

export interface Row {
  key: "tokens" | "moon-cash" | "cash-owed" | "invoices-waiting" | "token-lines";
  read: ReadName;
  source: Source;
  figures: Figure[];
}

export type ReadName = keyof StoreReads;

export interface Picture {
  holds: Row[];
  owes: Row[];
  promised: Row[];
  /** The ledger's own verdict: every token sums to zero. Null when it could not be read. */
  sumsToZero: boolean | null;
}

/** A power and who holds it, from GET /api/village/powers (server/lib/villagePowers.ts), for a refusal's line. */
export interface PowerRowLike {
  capability: string;
  title: string;
  heldBy: { roleName: string; people: string[] } | null;
  heldToday: string[];
}

/** The power each read needs, for the refusal line. Null: an admin. */
export const READ_POWER: Record<ReadName, string | null> = {
  ledger: null,
  tokens: null,
  budget: null,
  cash: "cash.pay",
  moon: "cash.pay",
  board: "cash.pay",
};

function sourceOf(read: Read<unknown>, name: ReadName): Source {
  if (read.phase === "loading") return { state: "loading" };
  if (read.phase === "ready") return { state: "read", at: read.at };
  if (read.status === 401 || read.status === 403) return { state: "refused", power: READ_POWER[name], message: read.message };
  const off = moduleOffOf(read.code ?? read.message, read.module);
  if (off !== null) return { state: "off", module: off };
  return { state: "unknown", message: read.message };
}

/** Sums by unit, never across units. */
function byUnit(items: Array<{ minor: number; currency: string }>): Amount[] {
  const out = new Map<string, number>();
  for (const i of items) out.set(i.currency, (out.get(i.currency) ?? 0) + i.minor);
  return Array.from(out.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ kind: "money", minor, currency }));
}

/** The cash owed rows that an approved Moon invoice wrote: named by the invoice's own lines. */
export function invoiceOwedIds(moon: MoonQueueRead | null): Set<string> {
  const ids = new Set<string>();
  for (const r of moon?.rows ?? []) for (const l of r.invoice?.lines ?? []) if (l.cashOwedId) ids.add(l.cashOwedId);
  return ids;
}

/**
 * This moon's purses, as the budget read gives them, and one more line the read supports: when what is already
 * promised is more than the plan, by how much. The server clamps Left at zero, so without this line a moon promised
 * over its plan reads as merely empty. Same read, same currency; nothing else is worked out.
 */
export function moonCashFigures(f: NonNullable<BudgetRead["figure"]>): Figure[] {
  const out: Figure[] = (["plannedMinor", "committedMinor", "leftMinor"] as const).map((k) => ({ key: k, amounts: [{ kind: "money", minor: f[k], currency: f.currency }] }));
  const over = f.committedMinor - f.plannedMinor;
  if (over > 0 && f.leftMinor === 0) out.push({ key: "overPlanMinor", amounts: [{ kind: "money", minor: over, currency: f.currency }] });
  return out;
}

export function storePicture(reads: StoreReads): Picture {
  const ready = <T,>(r: Read<T>): T | null => (r.phase === "ready" ? r.body : null);
  const ledger = ready(reads.ledger);
  const tokens = ready(reads.tokens);
  const budget = ready(reads.budget);
  const cash = ready(reads.cash);
  const moon = ready(reads.moon);
  const board = ready(reads.board);

  // ── Holds ──
  const scale = (slug: string) => 10 ** (tokens?.tokens?.find((t) => t.slug === slug)?.decimals ?? 0);
  const nameOf = (slug: string, fallback?: string) => tokens?.tokens?.find((t) => t.slug === slug)?.name ?? fallback ?? slug;
  // Ledger units become the token's own amounts only when the scale was read; otherwise the row is not known.
  const tokenSource = reads.tokens.phase === "ready" ? sourceOf(reads.ledger, "ledger") : reads.ledger.phase === "ready" ? sourceOf(reads.tokens, "tokens") : sourceOf(reads.ledger, "ledger");
  const tokenFigures: Figure[] =
    ledger && tokens
      ? (ledger.tokens ?? []).map((t) => {
          const issued = (ledger.systemAccounts ?? []).filter((s) => s.faucet && s.tokenType === t.tokenType && typeof s.issuedToDate === "number").reduce((n, s) => n + (s.issuedToDate ?? 0), 0);
          const figure: Figure = {
            key: `held:${t.tokenType}`,
            amounts: [{ kind: "token", amount: t.heldByMembers / scale(t.tokenType), token: t.tokenType, name: nameOf(t.tokenType, t.name) }],
            issued: issued / scale(t.tokenType),
          };
          return figure;
        })
      : [];
  const holds: Row[] = [
    { key: "tokens", read: "ledger", source: tokenSource, figures: tokenFigures },
    {
      key: "moon-cash",
      read: "budget",
      source: sourceOf(reads.budget, "budget"),
      figures: budget?.figure ? moonCashFigures(budget.figure) : [],
    },
  ];

  // ── Owes: cash owed, unpaid, by currency; of which from approved Moon invoices ──
  const fromInvoices = invoiceOwedIds(moon);
  const unpaid = cash?.unpaid ?? [];
  // Before the queue is read, the one writer of role cash is the invoice approval (server/lib/cashOwed.ts), so a role
  // row is an invoice's; once the queue is read its own lines name the rows.
  const isInvoiceRow = (r: CashOwedRow) => (moon ? fromInvoices.has(r.id) : r.workKind === "role");
  const owes: Row[] = [
    {
      key: "cash-owed",
      read: "cash",
      source: sourceOf(reads.cash, "cash"),
      figures: cash
        ? [{ key: "cash-owed", amounts: byUnit(unpaid.map((r) => ({ minor: r.amountMinor, currency: r.currency }))), count: unpaid.length, ofWhichInvoices: byUnit(unpaid.filter(isInvoiceRow).map((r) => ({ minor: r.amountMinor, currency: r.currency }))) }]
        : [],
    },
  ];

  // ── Promised: only what is not yet owed ──
  const owedIds = new Set(unpaid.map((r) => r.id));
  const waitingInvoices = (moon?.rows ?? [])
    .map((r) => r.invoice)
    .filter((i): i is MoonInvoice => !!i && i.status === "waiting")
    // Never twice: an invoice whose line already names a cash owed row is owed, whatever its status says.
    .filter((i) => !(i.lines ?? []).some((l) => l.cashOwedId && (owedIds.has(l.cashOwedId) || fromInvoices.has(l.cashOwedId))));
  // An invoice the server withheld from this reader (invoice: null on a row that names its approvers) is not shown to
  // them, and is never counted as none (QA P4-B1): the row says who may see it.
  const invoicesWithheld = (moon?.rows ?? []).some((r) => r.invoice === null && Array.isArray(r.invoiceApprovers) && r.invoiceApprovers.length > 0);
  const amountsHidden = invoicesWithheld || waitingInvoices.some((i) => typeof i.totalMinor !== "number" || !i.currency);
  const lineTotals = new Map<string, number>();
  for (const m of board?.members ?? []) for (const t of m.tokenTotals ?? []) lineTotals.set(t.token, (lineTotals.get(t.token) ?? 0) + t.waiting + t.approved);
  const promised: Row[] = [
    {
      key: "invoices-waiting",
      read: "moon",
      source: amountsHidden ? { state: "refused", power: "cash.pay", message: null } : sourceOf(reads.moon, "moon"),
      figures: moon && !amountsHidden ? [{ key: "invoices", amounts: byUnit(waitingInvoices.map((i) => ({ minor: i.totalMinor as number, currency: i.currency as string }))), count: waitingInvoices.length }] : [],
    },
    {
      key: "token-lines",
      read: "board",
      source: sourceOf(reads.board, "board"),
      figures: board
        ? Array.from(lineTotals.entries()).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b)).map(([token, n]) => ({ key: `lines:${token}`, amounts: [{ kind: "token", amount: n, token, name: nameOf(token) }], issuesAtLaunch: board.launched === false }))
        : [],
    },
  ];

  return { holds, owes, promised, sumsToZero: ledger ? ledger.invariants?.ok === true : null };
}

/** Every cash owed row and invoice the picture counts, for the never-twice check: the ids under Owes and Promised. */
export function countedIds(reads: StoreReads): { owes: string[]; promisedInvoices: string[]; promisedOwedIds: string[] } {
  const cash = reads.cash.phase === "ready" ? reads.cash.body : null;
  const moon = reads.moon.phase === "ready" ? reads.moon.body : null;
  const owedIds = new Set((cash?.unpaid ?? []).map((r) => r.id));
  const fromInvoices = invoiceOwedIds(moon);
  const promised = (moon?.rows ?? [])
    .map((r) => r.invoice)
    .filter((i): i is MoonInvoice => !!i && i.status === "waiting")
    .filter((i) => !(i.lines ?? []).some((l) => l.cashOwedId && (owedIds.has(l.cashOwedId) || fromInvoices.has(l.cashOwedId))));
  return {
    owes: Array.from(owedIds),
    promisedInvoices: promised.map((i) => i.id),
    promisedOwedIds: promised.flatMap((i) => (i.lines ?? []).map((l) => l.cashOwedId).filter((x): x is string => !!x)),
  };
}
