/**
 * THE RECORD: rows from what is already kept, in the shapes the seeded village's reads gave, newest first, and the
 * address's filters.
 */
import { describe, expect, it } from "vitest";
import { filterRecord, recordRows, type RecordInputs } from "./record";

const inputs = (over: Partial<RecordInputs> = {}): RecordInputs => ({
  paid: [{ id: "cash-1", userId: "u-eli", workKind: "role", amountMinor: 214533, currency: "USD", state: "paid", memberName: "Eli Keeper", workTitle: "Water Keeper, invoice ELI-0001", paidAt: "2026-11-28T12:30:00Z", paidByName: "Fay Treasurer", paidNote: "Bank transfer on 2026-11-28. Reference: FIXTURE-TX-ELI-1" }],
  board: { launched: true, members: [{ userId: "u-eli", name: "Eli Keeper", tokens: [{ key: "l1", title: "Water Keeper, invoice ELI-0001", token: "credits", units: 238, status: "issued", approvedBy: "Fay Treasurer", approvedAt: "2026-11-28T12:20:00Z" }, { key: "l2", title: "waiting", token: "credits", units: 9, status: "waiting", approvedBy: null, approvedAt: null }] }] },
  grants: { requests: [{ id: "amr-1", tokenSlug: "credits", tokenName: "Village Credits", amount: 500, status: "approved", toName: "Hal Member", toUserId: "u-hal", decidedAt: "2026-11-28T12:10:00Z", decidedByName: "Ada Founder" }, { id: "amr-2", tokenSlug: "credits", amount: 300, status: "pending" }] },
  audit: [
    { id: "e1", at: "2026-11-28T12:00:00Z", actorUserId: "u-fay", action: "mint:60:credits", targetType: "user", targetId: "u-gus" },
    { id: "e2", at: "2026-11-28T11:59:00Z", actorUserId: "u-gus", action: "redemption:opened:2000:credits", targetType: "redemption", targetId: "rdm-1" },
    { id: "e3", at: "2026-11-28T11:58:00Z", actorUserId: "u-ada", action: "PUT /api/admin/brand", targetType: null, targetId: null },
    { id: "e4", at: "2026-11-28T11:57:00Z", actorUserId: "u-ivy", action: "exit:opened:voluntary", targetType: "user", targetId: "u-ivy" },
  ],
  names: new Map([["u-fay", "Fay Treasurer"], ["u-gus", "Gus Keeper"], ["u-ivy", "Ivy Leaver"], ["u-ada", "Ada Founder"]]),
  tokenName: (s) => (s === "credits" ? "Village Credits" : s),
  decimals: (s) => (s === "credits" ? 2 : 0),
  ...over,
});

describe("the record", () => {
  it("lists what moved, newest first, each with who did it and for whom; other admin acts are left out", () => {
    const rows = recordRows(inputs());
    expect(rows.map((r) => r.act)).toEqual(["cash-sent", "line-issued", "grant-signed", "hand-mint", "redemption-asked", "departure"]);
    expect(rows[0]).toMatchObject({ by: "Fay Treasurer", for: "Eli Keeper", amounts: [{ kind: "money", minor: 214533, currency: "USD" }], door: "/governance/treasury#cash" });
    expect(rows.find((r) => r.act === "hand-mint")).toMatchObject({ by: "Fay Treasurer", for: "Gus Keeper", amounts: [{ kind: "token", amount: 60 }] });
    // A redemption is written in ledger units: 2000 at two decimals is 20 Credits.
    expect(rows.find((r) => r.act === "redemption-asked")!.amounts).toEqual([{ kind: "token", token: "credits", name: "Village Credits", amount: 20 }]);
  });

  it("a waiting grant and a waiting token line are not on the record", () => {
    const rows = recordRows(inputs());
    expect(rows.some((r) => r.id === "grant:amr-2" || r.id === "line:l2")).toBe(false);
  });

  it("the address's filters: a kind, a person, and anything else ignored", () => {
    const rows = recordRows(inputs());
    expect(filterRecord(rows, { kind: "tokens" }).map((r) => r.act)).toEqual(["line-issued", "hand-mint"]);
    expect(filterRecord(rows, { who: "u-eli" }).map((r) => r.act)).toEqual(["cash-sent", "line-issued"]);
    expect(filterRecord(rows, { kind: "nonsense" })).toHaveLength(rows.length);
  });

  it("a read that could not be made adds nothing; the view says it could not be read", () => {
    expect(recordRows(inputs({ paid: null, board: null, grants: null, audit: null }))).toEqual([]);
  });
});
