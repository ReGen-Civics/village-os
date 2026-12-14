/**
 * K38 (from ROOM's note, K36 c): a delivery whose money_in record was reversed stays confirmed in the contract's terms,
 * but it leaves the Delivered tally and every delivered figure, admin and public. Lane FLOW marks it by writing the hold
 * `reversed` into the row's `holds_json` (`recordReversed`); the store reads the confirmed rows and leaves a row so marked
 * out of the part's `deliveredMinor`, which every tally and value is built on.
 *
 * Held without a database: `deliveryCounts` alone, and the store's own `offerById` on a stand-in connection that serves
 * the rows a schema would, so the real loader runs and the contract's tally is read off what it loads. That the SELECT
 * keeps only confirmed rows is crowdpool.test.ts's ("delivered is the sum of confirmed"), against a real schema.
 */
import { describe, expect, it } from "vitest";
import { offerValue, tallyOf, toTallyRow } from "../../shared/crowdpool";
import { settings as seatSettings, table as valueTable } from "../../shared/crowdpool/__fixtures__/campaign";
import { DECLINED_HOLD, deliveryCounts, DISOWNED_HOLD, offerById, REVERSED_HOLD } from "./crowdpoolOffers";

describe("K38: deliveryCounts", () => {
  it("counts a confirmed delivery with no hold, or holds other than reversed", () => {
    for (const holds of [null, undefined, [], ["legal-ruling"], "[]", '["awaiting-money-in"]', '["differs:rate"]']) expect(deliveryCounts(holds), JSON.stringify(holds)).toBe(true);
  });

  it("sets aside one FLOW marked reversed, as JSON (MySQL) or as its text (MariaDB), beside what money_in differed in", () => {
    expect(REVERSED_HOLD).toBe("reversed");
    for (const holds of [["reversed"], '["reversed"]', '["reversed","differs:rate"]', ["differs:amountMinor", "reversed"]]) expect(deliveryCounts(holds), JSON.stringify(holds)).toBe(false);
  });

  it("K39 e: sets aside one whose money_in record was DECLINED, K38's twin, in either form", () => {
    expect(DECLINED_HOLD).toBe("declined");
    for (const holds of [["declined"], '["declined"]', '["differs:rate","declined"]']) expect(deliveryCounts(holds), JSON.stringify(holds)).toBe(false);
  });

  it("K39 e widened: sets aside one whose money_in record the person DISOWNED, in either form", () => {
    expect(DISOWNED_HOLD).toBe("disowned");
    for (const holds of [["disowned"], '["disowned"]', '["differs:amountMinor","disowned"]']) expect(deliveryCounts(holds), JSON.stringify(holds)).toBe(false);
  });

  it("reads anything unreadable as holding nothing, so a damaged row never silently leaves the count", () => {
    for (const holds of ["not json", "{", '{"reversed":true}', 42, '"reversed"']) expect(deliveryCounts(holds), JSON.stringify(holds)).toBe(true);
  });
});

/** A connection that serves one offer, a goods part and a cash part, and the confirmed delivery rows given. */
function standIn(deliveries: Array<{ part_id: string; value_minor: number | string; holds_json: unknown }>) {
  const asked: string[] = [];
  const db = {
    async query(sql: string) {
      asked.push(sql);
      if (/FROM `crowdpool_offers`/.test(sql)) {
        return [[{ id: "off-1", campaign_id: "camp", user_id: "u-wren", email_key: null, seat_kind: "person", place_kind: "seat", state: "delivering", held_json: null, show_name: 0, created_at: null, updated_at: null }], []];
      }
      if (/FROM `crowdpool_offer_holders`/.test(sql)) return [[{ offer_id: "off-1", ref: "self", user_id: "u-wren", name: "Wren", email_key: null, verified_at: null }], []];
      if (/FROM `crowdpool_offer_parts`/.test(sql)) {
        return [
          [
            { offer_id: "off-1", id: "g1", kind: "equipment", years: 1, goods_mode: "give", quantity: 1, unit: "tractor", stated_value_minor: 1000000, agreed_value_minor: 800000, agreed_by: "u-steward", add_on: null },
            { offer_id: "off-1", id: "c1", kind: "cash", years: 1, amount_minor: 500000, add_on: null },
          ],
          [],
        ];
      }
      if (/FROM `crowdpool_deliveries`/.test(sql)) return [deliveries.map((d) => ({ offer_id: "off-1", ...d })), []];
      throw new Error(`the stand-in was not told about: ${sql}`);
    },
  };
  return { db: db as any, asked };
}

describe("K38: the store leaves a reversed delivery out of every delivered figure", () => {
  const S = seatSettings();
  const T = valueTable();

  it("sums the confirmed rows that count, part by part, and a reversed one counts for nothing", async () => {
    const { db, asked } = standIn([
      { part_id: "g1", value_minor: 400000, holds_json: null },
      { part_id: "g1", value_minor: "400000", holds_json: '["reversed","differs:rate"]' },
      { part_id: "c1", value_minor: 250000, holds_json: [] },
      { part_id: "c1", value_minor: 250000, holds_json: ["reversed"] },
      { part_id: "c1", value_minor: 100000, holds_json: '["declined"]' },
      { part_id: "g1", value_minor: 70000, holds_json: ["disowned"] },
    ]);
    const rec = (await offerById(db, "off-1"))!;
    expect(rec.offer.parts.map((p) => [p.id, p.deliveredMinor])).toEqual([
      ["g1", 400000],
      ["c1", 250000],
    ]);
    // The rows are read one by one, never summed by the database, so the mark is seen.
    expect(asked.find((s) => /crowdpool_deliveries/.test(s))).toMatch(/`holds_json`/);
    // The contract's figures, admin and public, are built on those: the value and the Delivered tally.
    const v = offerValue(rec.offer, S, T);
    expect([v.deliveredMinor, v.deliveredCashMinor]).toEqual([650000, 250000]);
    expect(tallyOf([toTallyRow(rec.offer, S, T)]).delivered).toEqual({ offers: 1, valueMinor: 650000, cashMinor: 250000 });
  });

  it("an offer whose every delivery was reversed has delivered nothing and leaves the Delivered tally", async () => {
    const { db } = standIn([
      { part_id: "g1", value_minor: 400000, holds_json: '["reversed"]' },
      { part_id: "c1", value_minor: 250000, holds_json: ["reversed"] },
    ]);
    const rec = (await offerById(db, "off-1"))!;
    expect(rec.offer.parts.map((p) => p.deliveredMinor)).toEqual([0, 0]);
    expect(tallyOf([toTallyRow(rec.offer, S, T)]).delivered).toEqual({ offers: 0, valueMinor: 0, cashMinor: 0 });
  });
});
