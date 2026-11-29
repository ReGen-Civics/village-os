/**
 * THE PAY ROAD IS TWO PEOPLE'S MOVES (the baseline walk, round one): the invoice stage refuses whoever approved the
 * work. The approvers' lists below are the moon review's own answers on the seeded village, before and after Ada
 * approved Eli's work.
 */
import { describe, expect, it } from "vitest";
import { payRoad, type QueueRow, type RoadInputs } from "./payRoad";

const before: QueueRow = { recapId: "mr-eli", userId: "u-eli", name: "Eli Keeper", status: "waiting", waitingOn: "work", workApprovers: ["Fay Treasurer", "Ada Founder", "Dee Steward"], invoiceApprovers: ["Fay Treasurer", "Ada Founder", "Dee Steward"], invoice: { id: "mv-eli", status: "waiting", lines: [{ cashOwedId: null }] } };
const afterWork: QueueRow = { ...before, waitingOn: "invoice", invoiceApprovers: ["Fay Treasurer", "Dee Steward"] };
const afterInvoice: QueueRow = { ...afterWork, status: "approved", waitingOn: null, invoice: { id: "mv-eli", status: "approved", lines: [{ cashOwedId: "cash-eli" }] } };
const inputs = (over: Partial<RoadInputs>): RoadInputs => ({ reader: "Ada Founder", row: before, lines: [], mayReviewLines: true, cash: [], mayPayCash: true, cashHolders: ["Ada", "Fay"], ...over });
const at = (steps: ReturnType<typeof payRoad>, key: string) => steps.find((s) => s.key === key)!;

describe("the pay road, as two people's moves", () => {
  it("Ada's move first: the work is hers to approve", () => {
    const s = payRoad(inputs({}));
    expect(at(s, "work")).toMatchObject({ state: "current", mine: true });
    expect(at(s, "invoice").state).toBe("ahead");
  });

  it("once Ada approved the work, the invoice waits on someone else: Fay or Dee, never Ada", () => {
    const s = payRoad(inputs({ row: afterWork }));
    expect(at(s, "work").state).toBe("walked");
    expect(at(s, "invoice")).toMatchObject({ state: "waiting", mine: false, movers: ["Fay Treasurer", "Dee Steward"] });
  });

  it("for Fay the same stone is her move", () => {
    expect(at(payRoad(inputs({ reader: "Fay Treasurer", row: afterWork })), "invoice")).toMatchObject({ state: "current", mine: true });
  });

  it("an approver the queue does not hand the invoice to (no invoice key) waits too", () => {
    expect(at(payRoad(inputs({ reader: "Dee Steward", row: { ...afterWork, invoice: null } })), "invoice")).toMatchObject({ state: "waiting", mine: false });
  });

  it("after the invoice, the token lines and the cash are both open, in either order; paid comes last", () => {
    const s = payRoad(inputs({ reader: "Fay Treasurer", row: afterInvoice, lines: [{ key: "k", title: "t", token: "credits", units: 238, status: "waiting" }], cash: [{ id: "cash-eli", userId: "u-eli", amountMinor: 214533, currency: "USD", state: "claimed" }] }));
    expect(at(s, "tokens")).toMatchObject({ state: "current", mine: true });
    expect(at(s, "cash")).toMatchObject({ state: "current", mine: true });
    expect(at(s, "paid").state).toBe("ahead");
  });

  it("a reader without cash pay sees the cash stone wait on its holders", () => {
    const s = payRoad(inputs({ reader: "Dee Steward", row: afterInvoice, mayPayCash: false, cash: null, mayReviewLines: false }));
    expect(at(s, "cash")).toMatchObject({ state: "waiting", mine: false, movers: ["Ada", "Fay"] });
  });

  it("a paid invoice walks every stone", () => {
    const paid: QueueRow = { ...afterInvoice, invoice: { id: "mv-eli", status: "paid", lines: [{ cashOwedId: "cash-eli" }] } };
    const s = payRoad(inputs({ row: paid, lines: [{ key: "k", title: "t", token: "credits", units: 238, status: "issued" }] }));
    expect(s.map((x) => x.state)).toEqual(["walked", "walked", "walked", "walked", "walked"]);
  });
});
