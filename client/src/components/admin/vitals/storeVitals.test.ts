/**
 * THE STORE'S VITALS AGAINST THE STORE'S OWN PAGES: the key holder test is one test in three places (the server's
 * `decided`, the Stage's `namesAHolder`, the vital's `holdsAKey`), so the Store's count and the Stage's list never
 * disagree; and each vital's answer out of shape is unknown, never zero.
 */
import { describe, expect, it } from "vitest";
import { flowOf, holdsAKey, investorsOf, invoicesOf, outstandingOf, owedOf } from "@shared/storeVitals";
import { investorGroups, keyHolder, type AccessKeyRow, type InterestRow } from "../stage/investorList";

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
    // From the answers alone (the keys unread): the Stage's holders, each person once.
    expect(investorsOf(ROWS)).toEqual({ holders: investorGroups(ROWS).holding.length, fromKeys: false, waiting: 1 });
    for (const r of ROWS) expect(holdsAKey(r as never)).toBe(investorGroups([r]).holding.length === 1);
  });
});

describe("new interest waiting (the lead, 30 Nov 2026: the Store and the Watchtower count it)", () => {
  it("counts each investor answer neither accepted nor declined, and nothing else", () => {
    const rows = [
      { id: "n1", type: "investor-interest", status: "new" },
      { id: "n2", type: "investor-interest", status: "reviewing" },
      { id: "n3", type: "investor-interest", status: "in-conversation" },
      { id: "a1", type: "investor-interest", status: "accepted", userId: "u1" },
      { id: "d1", type: "investor-interest", status: "declined" },
      { id: "r1", type: "resident", status: "new" },
    ];
    expect(investorsOf(rows)).toMatchObject({ waiting: 3, holders: 1 });
    // A decision takes it out of the count; the keys never change it.
    expect(investorsOf(rows.map((r) => (r.id === "n1" ? { ...r, status: "declined" } : r)))?.waiting).toBe(2);
    expect(investorsOf(rows, { keys: [] })?.waiting).toBe(3);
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
    expect(investorsOf([])).toEqual({ holders: 0, fromKeys: false, waiting: 0 });
  });
});

describe("the keys decide (#2029), as on the Stage", () => {
  const KEYS: AccessKeyRow[] = [
    { key: "user:u7", kind: "account" as const, userId: "u7", emailKey: null, submissionId: "a", grantedAt: "2026-11-10", name: "A" },
    { key: "visitor:b@x.test", kind: "visitor" as const, userId: null, emailKey: "b@x.test", submissionId: "b", grantedAt: "2026-11-11", name: "B" },
  ];
  /** The Stage's holders with the keys read: the answers whose key is open, and the keys no answer names, each person once. */
  const stageCount = (keys: AccessKeyRow[]) => {
    const g = investorGroups(ROWS, keys);
    return new Set([...g.holding.map((h) => h.holder), ...g.keysAlone.map((k) => keyHolder(k))]).size;
  };
  it("counts the open keys, as many as the Stage lists", () => {
    expect(investorsOf(ROWS, { keys: KEYS })).toEqual({ holders: stageCount(KEYS), fromKeys: true, waiting: 1 });
  });
  it("a closed key drops out of both", () => {
    const one = [KEYS[0]];
    expect(investorsOf(ROWS, { keys: one })).toEqual({ holders: 1, fromKeys: true, waiting: 1 });
    expect(stageCount(one)).toBe(1);
    expect(investorGroups(ROWS, one).keyClosed.map((k) => k.id)).toEqual(["b"]);
  });
  it("a key no answer names still counts, as the Stage lists it", () => {
    const more: AccessKeyRow[] = [...KEYS, { key: "user:u99", kind: "account" as const, userId: "u99", emailKey: null, submissionId: null, grantedAt: "2026-11-12", name: "Z" }];
    expect(investorsOf(ROWS, { keys: more })).toEqual({ holders: stageCount(more), fromKeys: true, waiting: 1 });
    expect(stageCount(more)).toBe(3);
  });
  it("keys out of shape are not read: the answers decide", () => {
    expect(investorsOf(ROWS, { keys: [{ kind: "account" }] })).toEqual({ holders: 2, fromKeys: false, waiting: 1 });
    expect(investorsOf(ROWS, null)).toEqual({ holders: 2, fromKeys: false, waiting: 1 });
  });
});
