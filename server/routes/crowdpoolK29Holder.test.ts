/**
 * K29 and REC-17, held without a database: the pure rules behind the role cards (only roles marked for the crowdpool),
 * the library's bands (a crowdpool-listed role's band is published past the gate), and the holder view (a household
 * partner reads the offers they are named on, with only their own parts). The routes that serve them are held in
 * crowdpoolVillage.test.ts.
 */
import { describe, expect, it } from "vitest";
import type { OfferRecord, DeliveryRow } from "../repos/crowdpoolOffers";
import { checkOffer, type Offer } from "../../shared/crowdpool";
import { settings as seatSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import { crowdpoolRolesAmong, holderViewOf, namedHolderRefs, readOfferBody, withCrowdpoolBands, type RoleCardTerms } from "./crowdpoolVillage";

describe("K29: an offer names only a role marked for the crowdpool", () => {
  const roles = [
    { id: "r-marked", listed: true },
    { id: "r-unmarked", listed: true },
    { id: "r-unlisted", listed: false },
    { id: "r-soon", listed: true, comingSoon: true },
    { id: "r-venture", listed: true, futureVenture: true },
    { id: "r-default", listed: null },
  ];
  const wanted = new Set(roles.map((r) => r.id));

  it("keeps a listed, open role the village marked, and nothing else", () => {
    const marked = new Set(["r-marked", "r-unlisted", "r-soon", "r-venture", "r-default"]);
    expect(crowdpoolRolesAmong(roles, wanted, marked).map((r) => r.id)).toEqual(["r-marked", "r-default"]);
  });

  it("fails closed while the mark is unknown", () => {
    expect(crowdpoolRolesAmong(roles, wanted, null)).toEqual([]);
  });

  it("never returns a role nobody asked for", () => {
    expect(crowdpoolRolesAmong(roles, new Set(["r-marked"]), new Set(["r-marked", "r-default"])).map((r) => r.id)).toEqual(["r-marked"]);
  });
});

describe("K29: a crowdpool-listed role's band is shown past the gate", () => {
  const band = { amount: 3000, currency: "EUR", per: "month" as const };
  const cards = new Map<string, RoleCardTerms>([["role-a", { band, commitmentMin: 30 }]]);

  it("serves the card's band where the village hides pay ranges site-wide", () => {
    const [a] = withCrowdpoolBands([{ roleId: "role-a", name: "Host", band: null, bandHidden: true }], cards);
    expect(a).toEqual({ roleId: "role-a", name: "Host", band, bandHidden: false });
  });

  it("W5: leaves out a role the cards do not offer (opening soon, a future venture, unmarked), as Send does", () => {
    const soon = { roleId: "role-soon", name: "Advisor", band: null, bandHidden: true, comingSoon: true };
    const [only] = withCrowdpoolBands([soon, { roleId: "role-a", name: "Host", band: null, bandHidden: true }], cards);
    expect(withCrowdpoolBands([soon], cards)).toEqual([]);
    expect(only.roleId).toBe("role-a");
  });
});

describe("REC-17: a named holder's view of somebody else's offer", () => {
  const holder = (ref: string, over: Record<string, unknown> = {}) => ({ ref, userId: null, name: null, emailKey: null, verifiedAt: null, ...over });
  const rec = {
    userId: "u-wren",
    emailKey: "wren@example.test",
    holders: [
      holder("self", { userId: "u-wren", name: "Wren", emailKey: "wren@example.test", verifiedAt: "2026-12-12T00:00:00.000Z" }),
      holder("h2", { name: "Partner", emailKey: "partner@example.test", verifiedAt: "2026-12-12T00:00:00.000Z" }),
      holder("h3", { name: "Unconfirmed", emailKey: "third@example.test" }),
      holder("h4", { userId: "u-ana", name: "Ana" }),
    ],
    offer: {
      id: "co-1",
      state: "accepted",
      seatKind: "household",
      parts: [
        { id: "r1", kind: "role", holderRef: "self" },
        { id: "c1", kind: "cash", holderRef: "h2", amountMinor: 500_00 },
        { id: "g1", kind: "equipment", holderRef: "h4" },
      ],
    },
  } as unknown as OfferRecord;

  it("names a holder by account, or by a confirmed address that is exactly theirs, never self or an unconfirmed one", () => {
    expect(namedHolderRefs(rec, { userId: "u-ana", emailKey: null })).toEqual(["h4"]);
    expect(namedHolderRefs(rec, { userId: null, emailKey: "PARTNER@example.test" })).toEqual(["h2"]);
    for (const other of ["third@example.test", "partner+home@example.test", "ｐartner@example.test", "pártner@example.test"])
      expect(namedHolderRefs(rec, { userId: null, emailKey: other }), other).toEqual([]);
    expect(namedHolderRefs(rec, { userId: "u-wren", emailKey: "wren@example.test" })).toEqual([]);
  });

  it("carries only the holder's own parts and their deliveries, and nothing of anybody else", () => {
    const rows: DeliveryRow[] = [
      { id: "d1", partId: "c1", dueOn: "2027-01-01", saidDelivered: false, confirmed: false, paused: false },
      { id: "d2", partId: "r1", dueOn: "2027-01-01", saidDelivered: false, confirmed: false, paused: false },
    ];
    const view = holderViewOf({ id: "cp-1", slug: "seats", title: "Seats", test: false }, rec, ["h2"], rows);
    expect(view.parts.map((p) => p.id)).toEqual(["c1"]);
    expect(view.deliveries.map((d) => d.id)).toEqual(["d1"]);
    expect(view.holders).toEqual([{ ref: "h2", name: "Partner", verified: true }]);
    expect(view.namedBy).toBe("Wren");
    const text = JSON.stringify(view);
    for (const leak of ["wren@example.test", "partner+home@example.test", "Unconfirmed", "Ana", "r1", "g1"]) expect(text, leak).not.toContain(leak);
  });
});

describe("REC-17: a cash or goods part may be named under a holder of the offer", () => {
  const maker = { userId: "u-wren", emailKey: "wren@example.test" };
  const noCards = async () => new Map<string, RoleCardTerms>();
  const body = (part: Record<string, unknown>) => ({
    seatKind: "household",
    holders: [{ ref: "self", name: "Wren" }, { ref: "h2", name: "Partner", email: "partner@example.test" }],
    place: { kind: "seat" },
    parts: [part],
  });

  it("keeps the household partner's own cash under their ref, and goods likewise", async () => {
    const cash = await readOfferBody(body({ id: "c1", kind: "cash", amountMinor: 500_00, years: 1, holderRef: "h2" }), maker as any, noCards);
    expect(cash.ok && cash.body.parts[0]).toMatchObject({ id: "c1", kind: "cash", holderRef: "h2" });
    const goods = await readOfferBody(body({ id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 100_00, years: 1, holderRef: "h2" }), maker as any, noCards);
    expect(goods.ok && goods.body.parts[0]).toMatchObject({ id: "g1", holderRef: "h2" });
    const none = await readOfferBody(body({ id: "c1", kind: "cash", amountMinor: 500_00, years: 1 }), maker as any, noCards);
    expect(none.ok && "holderRef" in none.body.parts[0]).toBe(false);
  });

  it("refuses a ref of the wrong shape, and the contract refuses one the offer does not name", async () => {
    expect(await readOfferBody(body({ id: "c1", kind: "cash", amountMinor: 500_00, years: 1, holderRef: "not a ref!" }), maker as any, noCards)).toEqual({ ok: false, code: "BAD_BODY", field: "parts.c1.holderRef" });
    const stray = await readOfferBody(body({ id: "c1", kind: "cash", amountMinor: 500_00, years: 1, holderRef: "h9" }), maker as any, noCards);
    expect(stray.ok).toBe(true);
    if (!stray.ok) return;
    const offer = { ...stray.body, holders: stray.body.holders.map((h) => ({ ref: h.ref })) } as unknown as Offer;
    expect(checkOffer(offer, seatSettings(), { tokensPerUnit: 1, guides: {} } as any).refusals.map((r) => r.code)).toContain("BAD_PART");
  });
});
