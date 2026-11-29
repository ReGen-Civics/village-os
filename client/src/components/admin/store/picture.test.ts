/**
 * THE PICTURE'S RULES (design/STORE.md, "Settled from the code by the Store's builder"), held on the answers the
 * seeded money village gave (scripts/qa/store-village.mjs, captured into __fixtures__/seededVillage.json): Gus's
 * approved invoice is cash owed, Eli's waits for its work approval.
 */
import { describe, expect, it } from "vitest";
import seeded from "./__fixtures__/seededVillage.json";
import { countedIds, storePicture, type Read, type StoreReads } from "./picture";

const at = 1_795_900_000_000;
const ok = <T,>(body: T): Read<T> => ({ phase: "ready", body, at });
const reads = (over: Partial<StoreReads> = {}): StoreReads => ({
  ledger: ok(seeded.ledger),
  tokens: ok(seeded.tokens),
  budget: ok(seeded.budget),
  cash: ok(seeded.cash),
  moon: ok(seeded.moon),
  board: ok(seeded.board),
  ...over,
});

describe("Owes and Promised never count the same money twice (the seeded village)", () => {
  it("the village is what the seed says: one approved invoice's cash owed, one invoice waiting", () => {
    const invoices = seeded.moon.rows.map((r) => r.invoice).filter(Boolean) as Array<{ status: string; lines: Array<{ cashOwedId: string | null }> }>;
    expect(invoices.map((i) => i.status).sort()).toEqual(["approved", "waiting"]);
    const owedByInvoice = invoices.flatMap((i) => i.lines.map((l) => l.cashOwedId)).filter(Boolean);
    expect(owedByInvoice).toHaveLength(1);
    expect(seeded.cash.unpaid.map((r) => r.id)).toContain(owedByInvoice[0]);
  });

  it("a cash owed row and the invoice that wrote it are counted once: under Owes, never under Promised", () => {
    const ids = countedIds(reads());
    const both = ids.promisedOwedIds.filter((id) => ids.owes.includes(id));
    expect(both).toEqual([]);
    const approved = seeded.moon.rows.find((r) => r.invoice?.status === "approved")!.invoice!;
    expect(ids.promisedInvoices).not.toContain(approved.id);
    const waiting = seeded.moon.rows.find((r) => r.invoice?.status === "waiting")!.invoice!;
    expect(ids.promisedInvoices).toEqual([waiting.id]);
  });

  it("Owes says how much of the cash owed came from approved Moon invoices, and Promised holds only the waiting one", () => {
    const p = storePicture(reads());
    const owed = p.owes[0].figures[0];
    const total = seeded.cash.unpaid.reduce((n, r) => n + r.amountMinor, 0);
    expect(owed.amounts).toEqual([{ kind: "money", minor: total, currency: "USD" }]);
    expect(owed.ofWhichInvoices).toEqual([{ kind: "money", minor: total, currency: "USD" }]);
    const waiting = seeded.moon.rows.find((r) => r.invoice?.status === "waiting")!.invoice!;
    const promised = p.promised.find((r) => r.key === "invoices-waiting")!.figures[0];
    expect(promised.amounts).toEqual([{ kind: "money", minor: waiting.totalMinor, currency: waiting.currency }]);
    // Owes plus Promised is the two invoices' cash, each once.
    expect(owed.amounts[0].kind === "money" && promised.amounts[0].kind === "money" ? owed.amounts[0].minor + promised.amounts[0].minor : NaN).toBe(total + (waiting.totalMinor as number));
  });

  it("an invoice that says waiting but already names a cash owed row is counted under Owes only", () => {
    const owedRow = seeded.cash.unpaid[0];
    const moon = { ...seeded.moon, rows: seeded.moon.rows.map((r) => (r.invoice?.status === "approved" ? { ...r, invoice: { ...r.invoice, status: "waiting" } } : r)) };
    const ids = countedIds(reads({ moon: ok(moon) }));
    expect(ids.promisedOwedIds).not.toContain(owedRow.id);
    expect(ids.promisedInvoices).toHaveLength(1);
  });
});

describe("a figure that cannot be read is never zero", () => {
  it("a failed cash read leaves Owes with no figure and says it could not be read", () => {
    const p = storePicture(reads({ cash: { phase: "failed", status: 500, message: null, at } }));
    expect(p.owes[0].figures).toEqual([]);
    expect(p.owes[0].source).toEqual({ state: "unknown", message: null });
  });

  it("a refused read names the power it needs", () => {
    const p = storePicture(reads({ cash: { phase: "failed", status: 403, message: "cash_pay_required", at }, moon: { phase: "failed", status: 403, message: null, at } }));
    expect(p.owes[0].source).toMatchObject({ state: "refused", power: "cash.pay" });
    expect(p.promised.find((r) => r.key === "invoices-waiting")!.source).toMatchObject({ state: "refused", power: "cash.pay" });
  });

  it("P4-B1: an invoice the server withheld from this reader (invoice: null, approvers named) is not shown to them, never 'none'", () => {
    const withheld = { ...seeded.moon, rows: (seeded.moon.rows ?? []).map((r: Record<string, unknown>) => ({ ...r, invoice: null, invoiceApprovers: ["Ada"] })) };
    const row = storePicture(reads({ moon: ok(withheld as unknown as typeof seeded.moon) })).promised.find((r) => r.key === "invoices-waiting")!;
    expect(row.source).toMatchObject({ state: "refused", power: "cash.pay" });
    expect(row.figures).toEqual([]);
  });

  it("without the token list the ledger's units are not turned into amounts, and the row says so", () => {
    const p = storePicture(reads({ tokens: { phase: "failed", status: 500, message: null, at } }));
    expect(p.holds[0].figures).toEqual([]);
    expect(p.holds[0].source.state).toBe("unknown");
  });
});

describe("nothing is added across currencies or tokens", () => {
  it("two currencies stay two figures", () => {
    const cash = { unpaid: [{ id: "a", userId: "u", workKind: "quest", amountMinor: 100, currency: "USD", state: "owed" }, { id: "b", userId: "u", workKind: "quest", amountMinor: 250, currency: "CHF", state: "owed" }] };
    const p = storePicture(reads({ cash: ok(cash) }));
    expect(p.owes[0].figures[0].amounts).toEqual([
      { kind: "money", minor: 250, currency: "CHF" },
      { kind: "money", minor: 100, currency: "USD" },
    ]);
  });

  it("token lines are one figure per token, in whole units, and say they issue at launch before it", () => {
    const board = { launched: false, members: [{ tokenTotals: [{ token: "credits", waiting: 5, approved: 2, issued: 9 }, { token: "equity", waiting: 1, approved: 0, issued: 0 }] }] };
    const p = storePicture(reads({ board: ok(board) }));
    const lines = p.promised.find((r) => r.key === "token-lines")!.figures;
    expect(lines.map((f) => f.amounts[0])).toMatchObject([{ kind: "token", amount: 7, token: "credits" }, { kind: "token", amount: 1, token: "equity" }]);
    expect(lines.every((f) => f.issuesAtLaunch)).toBe(true);
  });
});

describe("this moon's purses say when more is promised than planned (the seeded village)", () => {
  it("the seeded moon is promised over its plan, and the server shows Left as zero", () => {
    const f = seeded.budget.figure!;
    expect(f.committedMinor).toBeGreaterThan(f.plannedMinor);
    expect(f.leftMinor).toBe(0);
  });

  it("Left keeps the read's zero, and one more line says by how much the promises pass the plan, in the same currency", () => {
    const row = storePicture(reads()).holds.find((r) => r.key === "moon-cash")!;
    const f = seeded.budget.figure!;
    expect(row.figures.find((x) => x.key === "leftMinor")!.amounts).toEqual([{ kind: "money", minor: 0, currency: f.currency }]);
    expect(row.figures.find((x) => x.key === "overPlanMinor")!.amounts).toEqual([{ kind: "money", minor: f.committedMinor - f.plannedMinor, currency: f.currency }]);
  });

  it("a moon inside its plan has no such line", () => {
    const row = storePicture(reads({ budget: ok({ ...seeded.budget, figure: { plannedMinor: 500000, committedMinor: 214533, leftMinor: 285467, currency: "USD" } }) })).holds.find((r) => r.key === "moon-cash")!;
    expect(row.figures.map((x) => x.key)).toEqual(["plannedMinor", "committedMinor", "leftMinor"]);
  });
});

describe("a day is written as the site writes one", () => {
  it("a date-only answer reads as a day, never shifting across the date line", async () => {
    const { dayText } = await import("./storeWords");
    expect(dayText("2026-11-09")).toBe("Nov 9, 2026");
    expect(dayText("2026-12-08")).toBe("Dec 8, 2026");
  });
});
