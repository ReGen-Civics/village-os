/**
 * K55 point 1, without a database: one mark for an offer as a steward's page shows it (`stewardMark`). It moves with the
 * offer's state, the lot it holds, what its person wrote (#2554's `offerBodyMark`), and each part's agreed value,
 * proposed value and add-on answer; with nothing else.
 */
import { describe, expect, it } from "vitest";
import { stewardMark } from "./crowdpoolAdmin";
import { goods, lotOffer, lotSettings, role, table } from "../../shared/crowdpool/__fixtures__/campaign";
import type { OfferRecord } from "../repos/crowdpoolOffers";

/** An offer as the store reads it: what the mark looks at, and the rest left as a read would leave it. */
function record(over: { state?: OfferRecord["offer"]["state"]; lot?: string | null; agreed?: number | null; pending?: number | null; addOn?: "pending" | "accepted" | null; stated?: number; name?: string; pay?: number } = {}): OfferRecord {
  const parts = [role(over.pay === undefined ? {} : { band: { amount: over.pay, currency: "EUR", per: "month" } }), goods(over.stated ?? 8_000, { id: "g1", agreedValueMinor: over.agreed ?? null, ...(over.addOn ? { addOn: over.addOn } : {}) })];
  const offer = { ...lotOffer(parts, "cat-a", over.lot === undefined ? "a1" : over.lot), id: "co-1", state: over.state ?? "submitted" };
  return {
    offer,
    holders: [{ ref: "self", name: over.name ?? "Wren", emailKey: "wren@example.test" }],
    partLinks: over.pending === undefined || over.pending === null ? {} : { g1: { pendingValueMinor: over.pending, pendingBy: "u-steward" } },
    waitlistPosition: null,
    updatedAt: "2026-12-12T15:00:00.000Z",
  } as unknown as OfferRecord;
}

/** The campaign the offer is counted under (K57 C6): its settings and its value guides. */
const camp = { settings: lotSettings(), table: table() };
const mark = (rec: OfferRecord, c: Pick<typeof camp, "settings" | "table"> = camp) => stewardMark(rec, c);

describe("K55 point 1: the mark a steward's page holds for an offer", () => {
  it("is opaque, 32 hex characters, and the same for the same offer", () => {
    expect(mark(record())).toMatch(/^[0-9a-f]{32}$/);
    expect(mark(record())).toBe(mark(record()));
  });

  it("moves with the state, the lot held, what the person wrote, and each part's agreed value, proposed value and add-on answer", () => {
    const base = mark(record());
    const moved: Array<[string, OfferRecord]> = [
      ["the state", record({ state: "shortlisted" })],
      ["the lot held", record({ lot: "a2" })],
      ["no lot held", record({ lot: null })],
      ["what the person stated", record({ stated: 7_000 })],
      ["who is named", record({ name: "Wren H." })],
      ["an agreed value", record({ agreed: 6_000_00 })],
      ["a proposed value", record({ pending: 6_000_00 })],
      ["an add-on's answer", record({ addOn: "accepted" })],
    ];
    for (const [what, rec] of moved) expect(mark(rec), what).not.toBe(base);
  });

  it("stays when nothing it names moved: a waitlist position or the time of the last write", () => {
    const rec = record();
    expect(mark({ ...rec, waitlistPosition: 3, updatedAt: "2026-12-13T00:00:00.000Z" } as OfferRecord)).toBe(mark(rec));
  });
});

describe("K57 C6: the mark holds each part's counted value", () => {
  it("moves when a role's pay, copied in by the person's save, moves the figure the page shows", () => {
    expect(mark(record({ pay: 1_200 }))).not.toBe(mark(record()));
  });
  it("a value guide is shown beside a stated value and counts toward nothing, so it leaves the mark as it was", () => {
    expect(mark(record(), { ...camp, table: table({ guides: { equipment: { unit: "tractor", valuePerUnitMinor: 500_000 } } }) })).toBe(mark(record()));
  });
});
