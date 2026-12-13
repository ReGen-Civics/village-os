/**
 * The tally, the cash per open place, accept all and the public view. Controls in tasks.md (SPEC-C15 to C20).
 */
import { describe, expect, it } from "vitest";
import { acceptAll, assignLotsFirstCome, cashPerOpenPlace, floorOf, lotConflicts, needFill, preferenceQueue, publicCashPerOpenPlace, publicTally, tallyOf, tallyReconciles, toTallyRow, waitlistOrder, type TallyRow } from "./tally";
import type { Offer } from "./model";
import { EUR, cash, goods, lotOffer, lotSettings, offer, role, settings, table } from "./__fixtures__/campaign";

const full = () => role({ commitmentPct: 100 }); // 180,000

function rows(offers: Offer[], s = settings()): TallyRow[] {
  return offers.map((o) => toTallyRow(o, s, table()));
}

describe("four numbers, never summed (R29 item 7) [SPEC-C15]", () => {
  const offers = [
    offer([full(), cash(20_000)], { id: "a", state: "shortlisted" }),
    offer([full(), cash(10_000, { deliveredMinor: EUR(10_000) })], { id: "b", state: "confirmed" }),
    offer([full()], { id: "c", state: "submitted" }),
    offer([full(), cash(5_000, { deliveredMinor: EUR(5_000) })], { id: "d", state: "withdrawn" }),
  ];
  const t = tallyOf(rows(offers));

  it("shortlisted holds every offer that reached it and has not ended; confirmed nests inside it", () => {
    expect(t.shortlisted).toMatchObject({ offers: 2, places: 2, valueMinor: EUR(390_000), cashMinor: EUR(30_000) });
    expect(t.confirmed).toMatchObject({ offers: 1, places: 1, valueMinor: EUR(190_000), cashMinor: EUR(10_000) });
  });

  it("delivered reads delivery records whatever the state, so a withdrawal keeps what it delivered", () => {
    expect(t.delivered).toEqual({ offers: 2, valueMinor: EUR(15_000), cashMinor: EUR(15_000) });
  });

  it("returns the tiers apart and no total across them", () => {
    expect(Object.keys(t).sort()).toEqual(["confirmed", "delivered", "offered", "shortlisted", "takenLots", "waitingOnPerson"]);
  });

  it("offered holds every live offer sent, the waitlist too, and never a draft or an ending", () => {
    const more = tallyOf(rows([...offers, offer([full()], { id: "w", state: "waitlisted" }), offer([full()], { id: "dr", state: "draft" }), offer([full()], { id: "x", state: "declined" })]));
    expect(more.offered.offers).toBe(4);
    expect(more.offered.offers).toBeGreaterThanOrEqual(more.shortlisted.offers);
  });

  it("counts the places waiting on the person, and reconciles (research REC-39)", () => {
    const withAccepted = tallyOf(rows([...offers, offer([full()], { id: "e", state: "accepted" })]));
    expect(withAccepted.waitingOnPerson).toBe(1);
    // An accepted place is shortlisted and not yet confirmed: it moves the first number and never the second.
    expect(withAccepted.shortlisted.offers).toBe(3);
    expect(withAccepted.confirmed).toMatchObject({ offers: 1, valueMinor: EUR(190_000) });
    expect(tallyReconciles(withAccepted)).toBe(true);
    expect(tallyReconciles({ ...withAccepted, confirmed: { ...withAccepted.confirmed, valueMinor: withAccepted.shortlisted.valueMinor + 1 } })).toBe(false);
  });
});

describe("cash per open place (R2, C6) [SPEC-C16]", () => {
  it("by seats: the cash still needed over the open seats, rounded up", () => {
    const t = tallyOf(rows([offer([full(), cash(100_000)], { state: "shortlisted" })]));
    const c = cashPerOpenPlace(settings(), t, "shortlisted");
    expect(c.openPlaces).toBe(39);
    expect(c.cashStillNeededMinor).toBe(EUR(800_000));
    expect(c.perSeatMinor).toBe(Math.ceil(EUR(800_000) / 39));
    expect(c.perLot).toEqual([]);
  });

  it("by lots: each open lot's share is in proportion to its minimum", () => {
    const s = lotSettings();
    const t = tallyOf(rows([lotOffer([full(), cash(45_000)], "cat-c", "c1", { state: "shortlisted" })], s));
    const c = cashPerOpenPlace(s, t, "shortlisted");
    // Still needed 255,000 across open minimums 50+50+60+120+120+100+100 = 600 thousand.
    expect(c.cashStillNeededMinor).toBe(EUR(255_000));
    expect(c.openPlaces).toBe(7);
    expect(c.perLot.find((l) => l.lotId === "c1")).toBeUndefined();
    expect(c.perLot.find((l) => l.lotId === "a1")?.shareMinor).toBe(Math.ceil((EUR(255_000) * EUR(50_000)) / EUR(600_000)));
    expect(c.perLot.find((l) => l.lotId === "b1")?.shareMinor).toBe(EUR(51_000));
    expect(c.perLot.find((l) => l.lotId === "a3")?.shareMinor).toBe(EUR(25_500));
  });

  it("no open seat: no figure; enough cash: nothing still needed", () => {
    const s = settings({ targets: { valueMinor: null, cashMinor: EUR(10), seats: 1 } });
    const c = cashPerOpenPlace(s, tallyOf(rows([offer([full(), cash(50)], { state: "shortlisted" })], s)), "shortlisted");
    expect(c).toMatchObject({ openPlaces: 0, cashStillNeededMinor: 0, perSeatMinor: null });
  });
});

describe("what each need lacks [SPEC-C17]", () => {
  it("counts places, hours and quantities by tier and the lack against the basis", () => {
    const needs = [
      { id: "n-role", kind: "role" as const, label: "Gardener", wanted: 3 },
      { id: "n-tractor", kind: "equipment" as const, label: "Tractor", wanted: 1 },
    ];
    const offers = [
      offer([role({ needId: "n-role" }), goods(10_000, { needId: "n-tractor", deliveredMinor: EUR(10_000) })], { state: "confirmed" }),
      offer([role({ needId: "n-role" })], { state: "shortlisted" }),
      offer([role({ needId: "n-role" })], { state: "declined" }),
    ];
    expect(needFill(needs, offers, "shortlisted")).toEqual([
      { needId: "n-role", wanted: 3, offered: 2, shortlisted: 2, confirmed: 1, delivered: 0, lacking: 1 },
      { needId: "n-tractor", wanted: 1, offered: 1, shortlisted: 1, confirmed: 1, delivered: 1, lacking: 0 },
    ]);
    expect(needFill(needs, offers, "confirmed")[0]!.lacking).toBe(2);
  });
});

describe("accept all (R4, R11, C7) [SPEC-C18]", () => {
  const s = settings({ targets: { valueMinor: null, cashMinor: EUR(40_000), seats: 2 } });
  // Value target: 2 seats x 50,000 = 100,000.

  it("opens when shortlisted value and cash each reach their floor", () => {
    const offers = [offer([full(), cash(25_000)], { id: "a", state: "shortlisted" }), offer([full(), cash(15_000)], { id: "b", state: "shortlisted" })];
    const v = acceptAll(offers, s, table());
    expect(v.codes).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.toAccept).toEqual(["a", "b"]);
    expect(v.ifAllConfirm).toMatchObject({ offers: 2, places: 2, cashMinor: EUR(40_000) });
  });

  it("stays shut below the cash floor, and opens once the village sets a lower floor", () => {
    const offers = [offer([full(), cash(10_000)], { id: "a", state: "shortlisted" })];
    expect(acceptAll(offers, s, table()).codes).toEqual(["CASH_FLOOR_NOT_MET"]);
    expect(acceptAll(offers, { ...s, acceptFloors: { valueMinor: null, cashMinor: EUR(10_000) } }, table()).ok).toBe(true);
  });

  it("stays shut below the value floor", () => {
    const low = role({ commitmentPct: 30 }); // 54,000
    const offers = [offer([low, cash(40_000)], { id: "a", state: "shortlisted" })];
    expect(acceptAll(offers, s, table()).codes).toContain("VALUE_FLOOR_NOT_MET");
  });

  it("stays shut with nothing shortlisted, or with a shortlisted offer that fails its own checks", () => {
    expect(acceptAll([], s, table()).codes).toContain("NOTHING_SHORTLISTED");
    const bad = [offer([full(), cash(40_000)], { id: "a", state: "shortlisted" }), offer([cash(60_000)], { id: "b", state: "shortlisted" })];
    const v = acceptAll(bad, s, table());
    expect(v.codes).toContain("SHORTLISTED_OFFER_REFUSED");
    expect(v.refused).toEqual([{ offerId: "b", codes: ["CASH_ONLY"] }]);
  });

  it("stays shut while no approvals are recorded (R33)", () => {
    const offers = [offer([full(), cash(25_000)], { id: "a", state: "shortlisted" }), offer([full(), cash(15_000)], { id: "b", state: "shortlisted" })];
    expect(acceptAll(offers, { ...s, approvals: null }, table()).codes).toContain("APPROVALS_MISSING");
  });

  it("waits while the village's comment window is open (research REC-45)", () => {
    const offers = [offer([full(), cash(25_000)], { id: "a", state: "shortlisted" }), offer([full(), cash(15_000)], { id: "b", state: "shortlisted" })];
    expect(acceptAll(offers, s, table(), { commentWindowOpen: true }).codes).toEqual(["COMMENT_WINDOW_OPEN"]);
  });

  it("by lots, first come: the press gives each shortlisted offer its highest free lot in reach, earliest first (R27)", () => {
    const ls = lotSettings({ targets: { valueMinor: EUR(100_000), cashMinor: 0, seats: 0 } });
    const want = (id: string, at: string, lots: string[], o = full()) => {
      const x = lotOffer([o], "cat-a", null, { id, state: "shortlisted", committedAt: at });
      if (x.place.kind === "lot") x.place.preferredLotIds = lots;
      return x;
    };
    const v = acceptAll([want("late", "2027-02-01T00:00:00Z", ["a1", "a2"]), want("early", "2027-01-01T00:00:00Z", ["a1"])], ls, table());
    expect(v.plannedLots).toEqual([{ offerId: "early", lotId: "a1", rank: 1 }, { offerId: "late", lotId: "a2", rank: 2 }]);
    expect(v.codes).toEqual([]);
  });

  it("by lots, every shortlisted offer holds its own lot (clarify Q13)", () => {
    const ls = lotSettings({ targets: { valueMinor: EUR(100_000), cashMinor: 0, seats: 0 } });
    // Ranking no lot takes the category's first free one (K33); with none of them free, nothing is left to give.
    const unassigned = [lotOffer([full()], "cat-a", null, { id: "a", state: "shortlisted" })];
    expect(acceptAll(unassigned, ls, table(), { takenElsewhere: ["a1", "a2", "a3"] }).codes).toContain("LOT_UNASSIGNED");
    const twice = [lotOffer([full()], "cat-a", "a1", { id: "a", state: "shortlisted" }), lotOffer([full()], "cat-a", "a1", { id: "b", state: "confirmed" })];
    const v = acceptAll(twice, ls, table());
    expect(v.codes).toContain("LOT_TWICE");
    expect(v.doubled).toEqual(["a1"]);
  });
});

describe("lot preferences (research REC-16, REC-43; clarify Q13, Q26) [SPEC-C27]", () => {
  const ranked = (id: string, lots: string[], state: Offer["state"] = "submitted") => {
    const o = lotOffer([full()], "cat-a", null, { id, state });
    if (o.place.kind === "lot") o.place.preferredLotIds = lots;
    return o;
  };

  it("shows a conflict where two live offers rank one lot first", () => {
    const offers = [ranked("x", ["a1", "a2"]), ranked("y", ["a1"], "shortlisted"), ranked("z", ["a2", "a1"]), ranked("w", ["a1"], "declined")];
    expect(lotConflicts(offers)).toEqual([{ lotId: "a1", offerIds: ["x", "y"] }]);
  });

  it("orders a lot's wanters first come by default, and by rank then first come under a steward (R27)", () => {
    // The ids sort against the dates on purpose, so only the dates can put "z-early" first.
    const entries = [
      { offerId: "a-late", rank: 1, committedAt: "2027-02-01T00:00:00Z" },
      { offerId: "second", rank: 2, committedAt: "2027-01-01T00:00:00Z" },
      { offerId: "z-early", rank: 1, committedAt: "2027-01-15T00:00:00Z" },
      { offerId: "m-uncommitted", rank: 1, committedAt: null },
    ];
    expect(preferenceQueue(entries, "first-come")).toEqual(["second", "z-early", "a-late", "m-uncommitted"]);
    expect(preferenceQueue(entries, "steward")).toEqual(["z-early", "a-late", "m-uncommitted", "second"]);
  });
});

describe("the waitlist order (R12)", () => {
  it("by position, then by when, then by id", () => {
    expect(
      waitlistOrder([
        { offerId: "c", position: 2, waitlistedAt: "2027-01-01T00:00:00Z" },
        { offerId: "b", position: 1, waitlistedAt: "2027-01-03T00:00:00Z" },
        { offerId: "a", position: 1, waitlistedAt: "2027-01-02T00:00:00Z" },
      ]),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("the public view holds a floor (R15) [SPEC-C19]", () => {
  const two = [offer([full(), cash(7_000)], { id: "a", state: "confirmed" }), offer([full(), cash(3_000)], { id: "b", state: "confirmed" })];

  it("below the floor a tier shows its count and places, never its totals", () => {
    const p = publicTally(tallyOf(rows(two)), settings());
    expect(p.confirmed).toEqual({ offers: 2, places: 2, placesByCategory: {}, valueMinor: null, cashMinor: null });
    expect(p.floor).toBe(3);
  });

  it("from the floor up the totals show", () => {
    const three = [...two, offer([full()], { id: "c", state: "confirmed" })];
    expect(publicTally(tallyOf(rows(three)), settings()).confirmed?.cashMinor).toBe(EUR(10_000));
  });

  it("below the floor the public cash per place is worked from the target alone [SPEC-C20]", () => {
    const s = settings({ publicBasis: "shortlisted", publicTallies: { offered: true, shortlisted: true, confirmed: true, delivered: false } });
    const one = [offer([full(), cash(123_000)], { id: "a", state: "shortlisted" })];
    const c = publicCashPerOpenPlace(s, tallyOf(rows(one, s)));
    expect(c.cashStillNeededMinor).toBe(EUR(900_000));
    expect(c.perSeatMinor).toBe(Math.ceil(EUR(900_000) / 39));
  });
});

describe("two tallies public, two in admin, by default (R29 item 7) [SPEC-C34]", () => {
  const five = ["a", "b", "c", "d", "e"].map((id) => offer([full(), cash(10_000)], { id, state: "shortlisted" }));

  it("offered and confirmed show; shortlisted, delivered and the waiting count read null", () => {
    const p = publicTally(tallyOf(rows(five)), settings());
    expect(p.offered?.offers).toBe(5);
    expect(p.confirmed?.offers).toBe(0);
    expect(p.shortlisted).toBeNull();
    expect(p.delivered).toBeNull();
    expect(p.waitingOnPerson).toBeNull();
  });

  it("a village may make shortlisted and delivered public, one setting each", () => {
    const s = settings({ publicTallies: { offered: true, shortlisted: true, confirmed: true, delivered: true } });
    const p = publicTally(tallyOf(rows(five, s)), s);
    expect(p.shortlisted?.cashMinor).toBe(EUR(50_000));
    expect(p.delivered).toEqual({ offers: 0, valueMinor: null, cashMinor: null });
    expect(p.waitingOnPerson).toBe(0);
  });

  it("a private shortlist never shows through the public cash figures", () => {
    const c = publicCashPerOpenPlace(settings({ publicBasis: "shortlisted" }), tallyOf(rows(five)));
    expect(c.cashStillNeededMinor).toBe(EUR(900_000));
    expect(c.openPlaces).toBe(40);
  });
});

describe("first come, first served (R27, R29 item 2) [SPEC-C35]", () => {
  const s = lotSettings();
  const c = (offerId: string, committedAt: string | null, preferredLotIds: string[], reachWhole = 180_000) =>
    ({ offerId, categoryId: "cat-a", preferredLotIds, committedAt, reachMinor: EUR(reachWhole) });

  it("the earliest to commit gets its highest preference still free", () => {
    const plan = assignLotsFirstCome([c("b", "2027-01-02T00:00:00Z", ["a1", "a2"]), c("a", "2027-01-01T00:00:00Z", ["a1"])], s, []);
    expect(plan.assigned).toEqual([{ offerId: "a", lotId: "a1", rank: 1 }, { offerId: "b", lotId: "a2", rank: 2 }]);
  });

  it("passes over a lot held elsewhere or out of reach, and leaves an offer with nothing free to the steward", () => {
    const plan = assignLotsFirstCome([c("a", "2027-01-01T00:00:00Z", ["a3", "a1"], 55_000), c("b", "2027-01-02T00:00:00Z", ["a1"])], s, ["a2"]);
    expect(plan.assigned).toEqual([{ offerId: "a", lotId: "a1", rank: 2 }]);
    expect(plan.unassigned).toEqual(["b"]);
  });

  it("an offer that never committed comes after every one that did", () => {
    const plan = assignLotsFirstCome([c("a", null, ["a1"]), c("z", "2027-03-01T00:00:00Z", ["a1"])], s, []);
    expect(plan.assigned).toEqual([{ offerId: "z", lotId: "a1", rank: 1 }]);
  });
});

describe("an offer that ranks no lot gets its category's first free lot in reach (K33) [SPEC-C186 to C191]", () => {
  const s = lotSettings();
  const c = (offerId: string, committedAt: string | null, preferredLotIds: string[], reachWhole = 180_000, categoryId = "cat-a") =>
    ({ offerId, categoryId, preferredLotIds, committedAt, reachMinor: EUR(reachWhole) });

  it("is placed after every ranked offer, however early it committed, at rank 0", () => {
    const plan = assignLotsFirstCome([c("u", "2027-01-01T00:00:00Z", []), c("r", "2027-02-01T00:00:00Z", ["a1"])], s, []);
    expect(plan.assigned).toEqual([{ offerId: "r", lotId: "a1", rank: 1 }, { offerId: "u", lotId: "a2", rank: 0 }]);
    expect(plan.unassigned).toEqual([]);
  });

  it("takes the lots in the campaign's own order, earliest commitment first", () => {
    const plan = assignLotsFirstCome([c("u2", "2027-01-02T00:00:00Z", []), c("u1", "2027-01-01T00:00:00Z", [])], s, []);
    expect(plan.assigned).toEqual([{ offerId: "u1", lotId: "a1", rank: 0 }, { offerId: "u2", lotId: "a2", rank: 0 }]);
    expect(assignLotsFirstCome([c("u", "2027-01-01T00:00:00Z", [])], s, ["a1"]).assigned).toEqual([{ offerId: "u", lotId: "a2", rank: 0 }]);
  });

  it("never gives a lot out of reach, held elsewhere, or in another category", () => {
    // A3 asks 60,000 and this offer brings 55,000: with A1 and A2 held, nothing is left to give it.
    const short = assignLotsFirstCome([c("u", "2027-01-01T00:00:00Z", [], 55_000)], s, ["a1", "a2"]);
    expect(short).toEqual({ assigned: [], unassigned: ["u"] });
    const reach = assignLotsFirstCome([c("u", "2027-01-01T00:00:00Z", [], 60_000)], s, ["a1", "a2"]);
    expect(reach.assigned).toEqual([{ offerId: "u", lotId: "a3", rank: 0 }]);
    // Category B asks 120,000; A1 is free and cheaper, and still not this offer's.
    expect(assignLotsFirstCome([c("b", "2027-01-01T00:00:00Z", [], 180_000, "cat-b")], s, []).assigned).toEqual([{ offerId: "b", lotId: "b1", rank: 0 }]);
  });

  it("accept all opens on it: the press gives the lot, and nothing is left unassigned", () => {
    const ls = lotSettings({ targets: { valueMinor: EUR(100_000), cashMinor: 0, seats: 0 } });
    const v = acceptAll([lotOffer([full()], "cat-a", null, { id: "u", state: "shortlisted", committedAt: "2027-01-01T00:00:00Z" })], ls, table());
    expect(v.plannedLots).toEqual([{ offerId: "u", lotId: "a1", rank: 0 }]);
    expect(v.unassigned).toEqual([]);
    expect(v.codes).toEqual([]);
  });
});

describe("the public floor is never below 3 (K12) [SPEC-C76]", () => {
  const two = [offer([full(), cash(10_000)], { id: "a", state: "confirmed" }), offer([full(), cash(10_000)], { id: "b", state: "confirmed" })];

  it("a village's floor of 1, 0 or nonsense reads as 3", () => {
    for (const publicFloor of [1, 0, -1, Number.NaN, 2.9]) {
      const s = settings({ publicFloor });
      const p = publicTally(tallyOf(rows(two, s)), s);
      expect(p.floor).toBe(3);
      expect(p.confirmed).toMatchObject({ offers: 2, valueMinor: null, cashMinor: null });
    }
    expect(floorOf(settings({ publicFloor: 5 }))).toBe(5);
  });
});

describe("public money is exact and live from the floor up (R45) [SPEC-C119]", () => {
  const three = [
    offer([full(), cash(7_000)], { id: "a", state: "confirmed" }),
    offer([full(), cash(3_000)], { id: "b", state: "confirmed" }),
    offer([full(), cash(5_500)], { id: "c", state: "confirmed" }),
  ];

  it("shows the exact figures, never a rounded one", () => {
    const p = publicTally(tallyOf(rows(three)), settings());
    // 3 x 180,000 of roles and 15,500 of cash.
    expect(p.confirmed).toMatchObject({ offers: 3, places: 3, cashMinor: EUR(15_500), valueMinor: EUR(555_500) });
    expect(p).not.toHaveProperty("publicRoundingWhole");
  });

  it("the public cash still needed is worked from the exact cash", () => {
    expect(publicCashPerOpenPlace(settings(), tallyOf(rows(three))).cashStillNeededMinor).toBe(EUR(900_000) - EUR(15_500));
  });
});

describe("first come compares instants, never text (K12) [SPEC-C80, C81]", () => {
  const s = lotSettings();
  const c = (offerId: string, committedAt: string) => ({ offerId, categoryId: "cat-a", preferredLotIds: ["a1"], committedAt, reachMinor: EUR(180_000) });

  it("an offset or a fraction of a second never jumps the line", () => {
    // 10:15Z is earlier than 05:30-05:00 (10:30Z), though the text sorts the other way.
    expect(assignLotsFirstCome([c("late", "2027-01-01T05:30:00-05:00"), c("early", "2027-01-01T10:15:00Z")], s, []).assigned).toEqual([{ offerId: "early", lotId: "a1", rank: 1 }]);
    // 10:00:00Z is earlier than 10:00:00.500Z, though "." sorts before "Z".
    expect(assignLotsFirstCome([c("late", "2027-01-01T10:00:00.500Z"), c("early", "2027-01-01T10:00:00Z")], s, []).assigned).toEqual([{ offerId: "early", lotId: "a1", rank: 1 }]);
  });

  it("the waitlist reads the same instants", () => {
    expect(waitlistOrder([
      { offerId: "late", position: 1, waitlistedAt: "2027-01-01T05:30:00-05:00" },
      { offerId: "early", position: 1, waitlistedAt: "2027-01-01T10:15:00Z" },
    ])).toEqual(["early", "late"]);
  });
});

describe("accept all needs the same explicit approvals (K12) [SPEC-C82]", () => {
  it("an empty or unapproved record holds the press", () => {
    const five = ["a", "b", "c", "d", "e"].map((id) => offer([full(), cash(100_000)], { id, state: "shortlisted" }));
    for (const approvals of [{}, { recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: false, note: "x" }]) {
      expect(acceptAll(five, settings({ approvals: approvals as never }), table()).codes).toContain("APPROVALS_MISSING");
    }
    expect(acceptAll(five, settings(), table()).codes).not.toContain("APPROVALS_MISSING");
  });
});

describe("the tallies, accept all and first come read agreed values only (K19) [SPEC-C98 to C100]", () => {
  const tractor = (whole: number, over: Record<string, unknown> = {}) => goods(0, { statedValueMinor: EUR(whole), ...over });

  it("an unvalued tractor carries no tier; admin sees it awaiting; the public never", () => {
    const three = ["a", "b", "c"].map((id) => offer([full(), tractor(400_000)], { id, state: "confirmed" }));
    const t = tallyOf(rows(three));
    expect(t.confirmed.valueMinor).toBe(3 * EUR(180_000));
    expect(t.confirmed.awaitingMinor).toBe(3 * EUR(400_000));
    const p = publicTally(t, settings());
    expect(p.confirmed?.valueMinor).toBe(EUR(540_000));
    expect(p.confirmed).not.toHaveProperty("awaitingMinor");
  });

  it("a part awaiting valuation holds the press, and its stated value meets no floor", () => {
    const s = settings({ acceptFloors: { valueMinor: EUR(100_000), cashMinor: 0 } });
    const waiting = acceptAll([offer([role({ commitmentPct: 20 }), tractor(400_000)], { id: "a", state: "shortlisted" })], s, table());
    expect(waiting.refused).toEqual([{ offerId: "a", codes: ["VALUE_NOT_AGREED"] }]);
    expect(waiting.codes).toEqual(expect.arrayContaining(["SHORTLISTED_OFFER_REFUSED", "VALUE_FLOOR_NOT_MET"]));
    const valued = acceptAll([offer([role({ commitmentPct: 20 }), tractor(400_000, { agreedValueMinor: EUR(70_000), agreedBy: "s1" })], { id: "a", state: "shortlisted" })], s, table());
    expect(valued.refused).toEqual([]);
    expect(valued.codes).not.toContain("VALUE_FLOOR_NOT_MET");
  });

  it("first come gives no lot on a stated figure", () => {
    const place = { kind: "lot" as const, categoryId: "cat-a", preferredLotIds: ["a3"], assignedLotId: null };
    const o = offer([role({ commitmentPct: 30 }), tractor(30_000)], { id: "a", state: "shortlisted", place, committedAt: "2027-01-01T00:00:00Z" });
    const plan = acceptAll([o], lotSettings(), table());
    expect(plan.plannedLots).toEqual([]);
    expect(plan.unassigned).toEqual(["a"]);
  });
});
