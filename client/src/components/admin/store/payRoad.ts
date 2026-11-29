/**
 * THE PAY ROAD FOR ONE MOON RECAP (design/STORE.md 2.7, corrected by the baseline walk): two people's moves, never
 * one. The invoice stage refuses whoever approved the work ("The work and the invoice are approved by two different
 * people", shared/moonRecap.ts), so the road is drawn as each person's moves, and a stone that is not the reader's
 * says whom it waits on. Pure: worked out from the moon review's queue row, the pay board and the cash owed list,
 * each read as the reader.
 *
 * Every move is an EXISTING route (the walk on the seeded village proved each one):
 *   work      POST /api/moon-review/:recap/work         { hash, items: [{ id, review: "approved" }] }
 *   invoice   POST /api/moon-review/invoices/approve    { invoices: [{ id, hash, expectedOn }] }
 *   tokens    POST /api/moon-review/rewards/approve     { keys }
 *   cash      POST /api/cash-owed/transfers             { userId, ids, transferDate, reference }   one notice per transfer
 */
import type { StoneState } from "@/components/kit/KitPieces";

export interface QueueRow {
  recapId: string;
  userId: string;
  name?: string;
  status?: string;
  waitingOn?: string | null;
  hash?: string;
  workApprovers?: string[];
  invoiceApprovers?: string[];
  items?: Array<{ id: string; review?: string }>;
  invoice?: { id: string; status: string; hash?: string; totalMinor?: number | null; currency?: string | null; memberNumber?: string; lines?: Array<{ cashOwedId?: string | null }> } | null;
}
export interface BoardLine {
  key: string;
  title: string;
  token: string;
  units: number;
  status: string;
  review?: string | null;
}
export interface CashLine {
  id: string;
  userId: string;
  amountMinor: number;
  currency: string;
  state: string;
  workTitle?: string;
}

export type StepKey = "work" | "invoice" | "tokens" | "cash" | "paid";

export interface RoadStep {
  key: StepKey;
  state: StoneState;
  /** Whose move it is, by name; empty when nobody named can make it. */
  movers: string[];
  /** True when the reader is one of the movers and the step is the current one. */
  mine: boolean;
}

export interface RoadInputs {
  reader: string | null;
  row: QueueRow;
  /** The member's token lines on the pay board, or null when the board could not be read. */
  lines: BoardLine[] | null;
  /** Whether the reader may approve token lines (the board's own `mayReview`). */
  mayReviewLines: boolean;
  /** The cash owed rows this recap's invoice wrote, or null when the list could not be read. */
  cash: CashLine[] | null;
  /** Whether the reader holds cash.pay (the cash owed list answered). */
  mayPayCash: boolean;
  /** Who holds cash.pay, by name, for the stones that wait on them. */
  cashHolders: string[];
}

/** The cash owed rows the invoice's own lines name. */
export function invoiceCashIds(row: QueueRow): string[] {
  return (row.invoice?.lines ?? []).map((l) => l.cashOwedId).filter((x): x is string => !!x);
}

export function payRoad(i: RoadInputs): RoadStep[] {
  const workDone = !!i.row.waitingOn && i.row.waitingOn !== "work" ? true : i.row.status === "approved" || i.row.invoice?.status === "approved" || i.row.invoice?.status === "paid";
  const invoiceDone = i.row.invoice?.status === "approved" || i.row.invoice?.status === "paid";
  const openLines = (i.lines ?? []).filter((l) => l.status === "waiting" || l.status === "approved");
  const linesDone = i.lines !== null && invoiceDone && (i.lines ?? []).every((l) => l.status === "issued");
  const ids = invoiceCashIds(i.row);
  const cashRows = (i.cash ?? []).filter((c) => ids.includes(c.id));
  const cashDone = invoiceDone && i.row.invoice?.status === "paid";
  const me = (names: string[]) => !!i.reader && names.includes(i.reader);

  const steps: Array<Omit<RoadStep, "state" | "mine"> & { done: boolean; open: boolean; mayMine: boolean }> = [
    { key: "work", movers: i.row.workApprovers ?? [], done: workDone, open: !workDone, mayMine: me(i.row.workApprovers ?? []) },
    // The queue hands the invoice (its id and hash) only to a holder of the invoice key; an approver by another key
    // (moon.approve_alone) is on the server's list and still cannot see what to approve, so it is not their move here.
    { key: "invoice", movers: i.row.invoiceApprovers ?? [], done: invoiceDone, open: workDone && !invoiceDone, mayMine: me(i.row.invoiceApprovers ?? []) && !!i.row.invoice },
    // Token lines exist once the invoice is approved; the board's own answer says whether this reader may approve.
    { key: "tokens", movers: i.mayReviewLines && i.reader ? [i.reader] : i.cashHolders, done: linesDone, open: invoiceDone && openLines.length > 0, mayMine: i.mayReviewLines },
    { key: "cash", movers: i.mayPayCash && i.reader ? [i.reader] : i.cashHolders, done: cashDone, open: invoiceDone && !cashDone, mayMine: i.mayPayCash && cashRows.some((c) => c.state !== "paid") },
    { key: "paid", movers: [], done: cashDone, open: false, mayMine: false },
  ];
  // The current stone is the first one not done; the token lines and the cash may both be open at once (either order).
  const firstOpen = steps.findIndex((s) => !s.done);
  return steps.map((s, n) => {
    const current = s.open && (n === firstOpen || (s.key === "cash" && steps[2].open) || (s.key === "tokens" && steps[3].open));
    const state: StoneState = s.done ? "walked" : current ? (s.mayMine ? "current" : "waiting") : "ahead";
    return { key: s.key, movers: s.movers, state, mine: current && s.mayMine };
  });
}
