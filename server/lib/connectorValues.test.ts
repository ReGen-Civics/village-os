/**
 * MONEY INSIDE A STRING (the coordinator, 9 Dec 2026; server/lib/connectorValues.ts), read through `redactToolResult`,
 * the one door every connector answer passes.
 *
 *   planted      an amount, an account number and a pay link, in nested strings and in a JSON body serialized into
 *                a string, never reach the agent
 *   ordinary     dates, times, timestamps, counts, versions, phone numbers and ids pass untouched
 *   shapes       each shape on the list is caught on its own, by name
 */
import { describe, expect, it } from "vitest";
import { redactToolResult } from "./agentMcp";
import { HIDDEN, MONEY_SHAPES, hideMoneyInText, moneyShapesIn } from "./connectorValues";

const PLANTED = {
  amount: "Pay on offer is $1,200 a moon, or ₡600.000 in colones.",
  account: "Deposit to CR05 0152 0200 1026 2840 66 before Friday.",
  link: "Send it through https://paypal.me/villagekeeper/40 today.",
};

describe("a connector answer never carries money inside a string", () => {
  it("hides an amount, an account number and a pay link in nested strings", () => {
    const out = redactToolResult({ role: { name: "Water Steward", sections: [{ text: PLANTED.amount }, { notes: [PLANTED.account, PLANTED.link] }] } }) as any;
    const text = JSON.stringify(out);
    for (const leak of ["1,200", "600.000", "0152", "2840", "paypal.me"]) expect(text, leak).not.toContain(leak);
    expect(out.role.name).toBe("Water Steward");
    expect(out.role.sections[0].text).toBe(`Pay on offer is ${HIDDEN} a moon, or ${HIDDEN} in colones.`);
    expect(out.role.sections[1].notes[0]).toBe(`Deposit to ${HIDDEN} before Friday.`);
    expect(out.role.sections[1].notes[1]).toBe(`Send it through ${HIDDEN} today.`);
  });

  it("reads a JSON body serialized into a string, so its money keys and values go too", () => {
    const serialized = JSON.stringify({ name: "Seed Keeper", payAmount: 500, terms: { note: "Paid 40 USD each moon", iban: "CR05015202001026284066" } });
    const out = redactToolResult({ change: { payload: serialized } }) as any;
    expect(typeof out.change.payload).toBe("string");
    const inner = JSON.parse(out.change.payload);
    expect(inner).toEqual({ name: "Seed Keeper", terms: { note: `Paid ${HIDDEN} each moon` } });
  });

  it("leaves ordinary values alone: dates, times, timestamps, counts, versions, phones and ids", () => {
    const ordinary = {
      at: "2026-12-09T14:05:57.000Z",
      day: "2026-12-09",
      line: "12 tasks waiting, 3 done, moon 3 of 13, 50% through the season.",
      stamp: "1733760000000",
      version: "1.3.27",
      phone: "+506 8888 8888",
      ids: ["cp1a2b3c4d5e6f708192a3b4", "awc_12", "draft-water-steward", "0b9e2f6a-4c1d-4e2b-9a7f-3c5d6e7f8a9b"],
      path: "/api/admin/org/drafts/d1/changes",
      sentence: "The circle meets on the 14th at 5 pm, about 20 people.",
      plainNumber: 1200,
    };
    expect(redactToolResult(ordinary)).toEqual(ordinary);
  });

  it("catches each shape on the list on its own, by name", () => {
    const samples: Record<string, string> = {
      "amount: a currency sign before a number": "costs €3,50",
      "amount: a number before a currency code or name": "about 40 dólares",
      "amount: a currency code before a number": "budget CRC 25000",
      "account: an IBAN": "GB29NWBK60161331926819",
      "account: four groups of four digits": "card 4111 1111 1111 1111",
      "account: a run of 14 to 19 digits": "cuenta 15201001026284066",
      "pay route: a link to a payment host": "buy.stripe.com/abc123",
      "pay route: a web link whose path names a payment": "https://example.org/village/checkout/xyz",
      "pay route: a SINPE number": "SINPE Móvil 8888-8888",
    };
    expect(Object.keys(samples).sort()).toEqual(MONEY_SHAPES.map((s) => s.name).sort());
    for (const [name, sample] of Object.entries(samples)) {
      expect(moneyShapesIn(sample), sample).toContain(name);
      expect(hideMoneyInText(sample), sample).toContain(HIDDEN);
    }
  });
});
