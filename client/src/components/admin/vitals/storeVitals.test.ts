/**
 * THE STORE'S VITALS AGAINST THE STORE'S OWN PAGES: the key holder test is one test in three places (the server's
 * `decided`, the Stage's `namesAHolder`, the vital's `holdsAKey`), so the Store's count and the Stage's list never
 * disagree; and each vital's answer out of shape is unknown, never zero.
 */
import { describe, expect, it } from "vitest";
import { flowOf, holdsAKey, investorsOf, invoicesOf, outstandingOf, owedOf } from "@shared/storeVitals";
import { investorGroups, type InterestRow } from "../stage/investorList";

const ROWS: InterestRow[] = [
  { id: "a", type: "investor-interest", status: "accepted", submittedAt: "2026-11-10", userId: "u7", data: { name: "A" } },
  { id: "b", type: "investor-interest", status: "accepted", submittedAt: "2026-11-11", data: { name: "B", identity: "visitor", provenEmail: "b@x.test" } },
  { id: "c", type: "investor-interest", status: "accepted", submittedAt: "2026-11-12", data: { name: "C", identity: "unverified" } },
  { id: "d", type: "investor-interest", status: "accepted", submittedAt: "2026-11-13", data: { name: "D", identity: "visitor", provenEmail: "" } },
  { id: "e", type: "investor-interest", status: "new", submittedAt: "2026-11-14", userId: "u8", data: { name: "E" } },
  { id: "f", type: "investor-interest", status: "declined", submittedAt: "2026-11-15", userId: "u9", data: { name: "F" } },
];

describe("who holds a key", () => {
  it("the vital counts exactly the Stage's holders", () => {
    expect(investorsOf(ROWS)).toEqual({ holders: investorGroups(ROWS).holding.length });
    for (const r of ROWS) expect(holdsAKey(r as never)).toBe(investorGroups([r]).holding.length === 1);
  });
});

describe("an answer out of shape is unknown, never zero", () => {
  it.each([
    ["owed", owedOf, [null, {}, { unpaid: [{ userId: "u", amountMinor: 1.5, currency: "USD" }] }]],
    ["invoices", invoicesOf, [null, { rows: "x" }, { rows: [1] }]],
    ["outstanding", outstandingOf, [null, { members: [{ tokenTotals: [{ token: "s", waiting: -1, approved: 0 }] }] }]],
    ["flow", flowOf, [null, { in: [] }]],
    ["investors", investorsOf, [null, {}, [1]]],
  ] as const)("%s", (_name, of, bad) => {
    for (const b of bad) expect((of as (x: unknown) => unknown)(b)).toBeNull();
  });
  it("an empty queue is a true nothing", () => {
    expect(owedOf({ unpaid: [] })).toEqual({ people: 0, lines: 0, amounts: [] });
    expect(invoicesOf({ rows: [] })).toEqual({ count: 0, atLeast: false });
    expect(outstandingOf({ members: [] })).toEqual({ tokens: [], issuesAtLaunch: false });
    expect(investorsOf([])).toEqual({ holders: 0 });
  });
});
