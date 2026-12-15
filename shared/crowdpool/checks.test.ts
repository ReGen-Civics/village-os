/**
 * The minimum checks. Each block names its control in tasks.md (SPEC-C*): the control breaks one guarded line in
 * checks.ts and the named test must turn red.
 */
import { describe, expect, it } from "vitest";
import { acceptAll } from "./tally";
import { CASH_REFUSAL_WORDS, REFUSALS, TEST_MARK_VOTE_PATH, canPlace, checkOffer, holderReachable, holderVerified, isTestCampaign, needsAcknowledgement, personKeyOf, settingsProblems, shortlistCheck, testMarkChange, unverifiedHolders } from "./checks";
import { defaultCampaignSettings, emptyValueTable } from "./model";
import { EUR, cash, goods, lotOffer, lotSettings, offer, role, settings, table } from "./__fixtures__/campaign";

const codes = (c: ReturnType<typeof checkOffer>) => c.refusals.map((r) => r.code);

/** A role worth more than a seat: 3,000 a month at 100% for 5 years is 180,000, over the 50,000 seat. */
const fullRole = () => role({ commitmentPct: 100 });

describe("a campaign's settings [SPEC-C5]", () => {
  it("a fresh campaign is blank and takes no offers (white-label: every figure is the village's)", () => {
    expect(settingsProblems(defaultCampaignSettings())).toEqual(["currency", "valuePerSeat", "seats"]);
    expect(codes(checkOffer(offer([fullRole()]), defaultCampaignSettings(), table()))).toContain("SETTINGS_INCOMPLETE");
  });

  it("a filled campaign has no problems, by seats and by lots", () => {
    expect(settingsProblems(settings())).toEqual([]);
    expect(settingsProblems(lotSettings())).toEqual([]);
  });

  it("by lots, a campaign needs categories with minimums and lots that belong to them", () => {
    expect(settingsProblems(lotSettings({ categories: [] }))).toContain("categories");
    expect(settingsProblems(lotSettings({ lots: [{ id: "x", label: "X", categoryId: "missing", minimumMinor: null, placeRef: null, source: "csv", confirmed: true }] }))).toContain("lots");
    expect(settingsProblems(lotSettings({ lots: [] }))).toContain("lots");
  });

  it("a close date may be extended once, and only to a later day (clarify Q22)", () => {
    expect(settingsProblems(settings({ closesOn: "2027-06-30", extendedTo: "2027-09-30" }))).toEqual([]);
    expect(settingsProblems(settings({ closesOn: "2027-06-30", extendedTo: "2027-06-01" }))).toContain("closeDate");
    expect(settingsProblems(settings({ closesOn: null, extendedTo: "2027-06-01" }))).toContain("closeDate");
  });

  it("the ruled defaults: 7 years (R20), minimum cash 0 (R2), one year least (R8), 14 days (R12), first come (R27), two public tallies (R29)", () => {
    const d = defaultCampaignSettings();
    expect(d.maxYears).toBe(7);
    expect(d.lotAssignment).toBe("first-come");
    expect(d.publicTallies).toEqual({ offered: true, shortlisted: false, confirmed: true, delivered: false });
    expect(d.publicBasis).toBe("confirmed");
    expect(d.minCashPerPlaceMinor).toBe(0);
    expect(d.minRoleYears).toBe(1);
    expect(d.confirmWindowDays).toBe(14);
    expect(d.acceptFloors).toEqual({ valueMinor: null, cashMinor: null });
    expect(emptyValueTable().cashVoicePct).toBe(10);
  });
});

describe("a role is required to take a place (R5) [SPEC-C6]", () => {
  it("refuses cash alone and opens the door to the investor path", () => {
    const c = checkOffer(offer([cash(60_000)]), settings(), table());
    expect(c.ok).toBe(false);
    expect(codes(c)).toContain("CASH_ONLY");
    expect(c.investorDoor).toBe(true);
  });

  it("refuses a place with no role, without the investor door", () => {
    const c = checkOffer(offer([goods(80_000)]), settings(), table());
    expect(codes(c)).toContain("NO_ROLE");
    expect(c.investorDoor).toBe(false);
  });

  it("accepts a role alone when it reaches the place's minimum (a person doing just a role)", () => {
    const c = checkOffer(offer([fullRole()]), settings(), table());
    expect(c.refusals).toEqual([]);
    expect(c.ok).toBe(true);
  });

  it("a role waiting as an add-on is no role yet (research REC-18)", () => {
    expect(codes(checkOffer(offer([cash(60_000), role({ commitmentPct: 100, addOn: "pending" })]), settings(), table()))).toContain("CASH_ONLY");
  });

  it("accepts cash, roles and more together", () => {
    expect(checkOffer(offer([role(), cash(20_000), goods(5_000)]), settings(), table()).ok).toBe(true);
  });
});

describe("an offer that takes no place (clarify Q15) [SPEC-C7]", () => {
  const none = { place: { kind: "none" as const }, holders: [] };

  it("has no minimum and needs no role", () => {
    const c = checkOffer(offer([goods(500)], none), settings(), table());
    expect(c.ok).toBe(true);
    expect(c.needValueMinor).toBe(0);
  });

  it("is still never cash alone", () => {
    const c = checkOffer(offer([cash(100_000)], none), settings(), table());
    expect(codes(c)).toEqual(["CASH_ONLY"]);
    expect(c.investorDoor).toBe(true);
  });

  it("never brings cash beside other parts either: cash comes with a role (K7) [SPEC-C52]", () => {
    const c = checkOffer(offer([goods(5_000), cash(1_000)], none), settings(), table());
    expect(codes(c)).toEqual(["CASH_NEEDS_ROLE"]);
    expect(c.investorDoor).toBe(true);
    expect(CASH_REFUSAL_WORDS.CASH_NEEDS_ROLE).toContain("investor route");
  });

  it("takes goods, knowledge and connections from a supporter with no role", () => {
    const c = checkOffer(offer([goods(5_000), goods(1_000, { id: "g2", kind: "knowledge", mode: "give" })], none), settings(), table());
    expect(c.refusals).toEqual([]);
    expect(c.investorDoor).toBe(false);
  });

  it("refuses an empty offer", () => {
    expect(codes(checkOffer(offer([], none), settings(), table()))).toEqual(["EMPTY_OFFER"]);
  });
});

describe("households (R9, clarify Q14) [SPEC-C8]", () => {
  const household = { seatKind: "household" as const, holders: [{ ref: "a", accountRef: "acct-a" }, { ref: "b", verifiedEmail: true }, { ref: "c", accountRef: "acct-c" }] };

  it("meets one place's minimum as a whole, with one role in total", () => {
    const c = checkOffer(offer([role({ holderRef: "a", commitmentPct: 20 }), cash(20_000)], household), settings(), table());
    // 3,000 a month at 20% for 5 years is 36,000, plus 20,000 cash: 56,000 against one seat's 50,000.
    expect(c.refusals).toEqual([]);
  });

  it("may give every member a role, and still takes one place", () => {
    const parts = [role({ id: "ra", holderRef: "a" }), role({ id: "rb", holderRef: "b" }), role({ id: "rc", holderRef: "c" })];
    expect(checkOffer(offer(parts, household), settings(), table()).needValueMinor).toBe(EUR(50_000));
  });

  it("refuses a household with no role", () => {
    expect(codes(checkOffer(offer([cash(30_000), goods(30_000)], household), settings(), table()))).toContain("NO_ROLE");
  });

  it("refuses a role held by someone not on the offer, and a place naming nobody", () => {
    expect(codes(checkOffer(offer([role({ holderRef: "x", commitmentPct: 100 })]), settings(), table()))).toContain("ROLE_HOLDER_UNKNOWN");
    expect(codes(checkOffer(offer([fullRole()], { holders: [] }), settings(), table()))).toContain("NO_HOLDERS");
  });
});

describe("lots (R9, R10, clarify Q13) [SPEC-C9]", () => {
  it("asks the category's minimum before a lot is assigned", () => {
    const c = checkOffer(lotOffer([role({ commitmentPct: 100 }), cash(10_000)], "cat-b"), lotSettings(), table());
    // 180,000 + 10,000 = 190,000 against category B's 120,000.
    expect(c.ok).toBe(true);
    expect(checkOffer(lotOffer([role()], "cat-b"), lotSettings(), table()).gapMinor).toBe(EUR(30_000));
  });

  it("asks the assigned lot's own minimum once a steward assigns it", () => {
    // 3,000 a month at 30% for 5 years is 54,000: enough for category A's 50,000, short of lot A3's 60,000.
    const r = role({ commitmentPct: 30 });
    expect(checkOffer(lotOffer([r], "cat-a"), lotSettings(), table()).ok).toBe(true);
    const assigned = checkOffer(lotOffer([r], "cat-a", "a3"), lotSettings(), table());
    expect(codes(assigned)).toContain("VALUE_BELOW_MINIMUM");
    expect(assigned.gapMinor).toBe(EUR(6_000));
  });

  it("names preferred lots the offer cannot reach, without refusing it", () => {
    const o = lotOffer([role({ commitmentPct: 30 })], "cat-a");
    if (o.place.kind === "lot") o.place.preferredLotIds = ["a1", "a3"];
    const c = checkOffer(o, lotSettings(), table());
    expect(c.ok).toBe(true);
    expect(c.preferredLotsOutOfReach).toEqual(["a3"]);
  });

  it("takes at most three ranked lots, each once (research REC-16)", () => {
    const o = lotOffer([role({ commitmentPct: 100 })], "cat-a");
    if (o.place.kind === "lot") o.place.preferredLotIds = ["a1", "a2", "a3"];
    expect(codes(checkOffer(o, lotSettings(), table()))).not.toContain("TOO_MANY_PREFERENCES");
    const four = lotSettings();
    four.lots.push({ id: "a4", label: "A4", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "csv", confirmed: true });
    if (o.place.kind === "lot") o.place.preferredLotIds = ["a1", "a2", "a3", "a4"];
    expect(codes(checkOffer(o, four, table()))).toEqual(["TOO_MANY_PREFERENCES"]);
    if (o.place.kind === "lot") o.place.preferredLotIds = ["a1", "a1"];
    expect(codes(checkOffer(o, lotSettings(), table()))).toContain("TOO_MANY_PREFERENCES");
  });

  it("a draft lot takes no offer until a steward confirms it (R23) [SPEC-C32]", () => {
    const s = lotSettings();
    s.lots = s.lots.map((l) => (l.id === "a2" ? { ...l, confirmed: false } : l));
    expect(codes(checkOffer(lotOffer([role({ commitmentPct: 100 })], "cat-a", "a2"), s, table()))).toContain("UNKNOWN_LOT");
    expect(settingsProblems(lotSettings({ lots: lotSettings().lots.map((l) => ({ ...l, confirmed: false })) }))).toContain("lots");
  });

  it("refuses an unknown category, a lot outside the category, and a place of the wrong mode", () => {
    expect(codes(checkOffer(lotOffer([fullRole()], "cat-z"), lotSettings(), table()))).toContain("UNKNOWN_CATEGORY");
    expect(codes(checkOffer(lotOffer([fullRole()], "cat-a", "b1"), lotSettings(), table()))).toContain("UNKNOWN_LOT");
    expect(codes(checkOffer(offer([fullRole()]), lotSettings(), table()))).toContain("PLACE_WRONG_MODE");
    expect(codes(checkOffer(lotOffer([fullRole()], "cat-a"), settings(), table()))).toContain("PLACE_WRONG_MODE");
  });

  it("an organisation taking a lot meets its minimum like anyone (R10)", () => {
    const org = lotOffer([role({ commitmentPct: 10 })], "cat-a", null, { seatKind: "organisation" });
    expect(codes(checkOffer(org, lotSettings(), table()))).toContain("VALUE_BELOW_MINIMUM");
  });
});

describe("the size of a role (R8) [SPEC-C10]", () => {
  it("refuses a role held for less than the least years", () => {
    expect(codes(checkOffer(offer([role({ years: 0.5, commitmentPct: 100 }), cash(50_000)]), settings(), table()))).toContain("ROLE_TOO_SHORT");
  });

  it("refuses a role below its card's own minimum commitment", () => {
    expect(codes(checkOffer(offer([role({ commitmentPct: 30, commitmentMin: 40 }), cash(50_000)]), settings(), table()))).toContain("ROLE_BELOW_CARD_MINIMUM");
    expect(codes(checkOffer(offer([role({ commitmentPct: 40, commitmentMin: 40 }), cash(50_000)]), settings(), table()))).not.toContain("ROLE_BELOW_CARD_MINIMUM");
  });
});

describe("the most years, the least value and the least cash [SPEC-C11]", () => {
  it("refuses any part that takes longer than the most years (default 3, R7)", () => {
    const c = checkOffer(offer([role({ years: 6, commitmentPct: 100 })]), settings(), table());
    expect(c.refusals.find((r) => r.code === "PART_TOO_LONG")?.partId).toBe("r1");
    expect(codes(checkOffer(offer([role({ years: 4, commitmentPct: 100 })]), settings({ maxYears: 3 }), table()))).toContain("PART_TOO_LONG");
  });

  it("refuses an offer under its place's minimum, and says the gap", () => {
    // 3,000 a month at 10% for 5 years is 18,000, under 50,000.
    const c = checkOffer(offer([role({ commitmentPct: 10 })]), settings(), table());
    expect(codes(c)).toContain("VALUE_BELOW_MINIMUM");
    expect(c.needValueMinor).toBe(EUR(50_000));
    expect(c.gapMinor).toBe(EUR(32_000));
  });

  it("asks no cash by default (R2) and the village's minimum once it sets one", () => {
    expect(checkOffer(offer([fullRole()]), settings(), table()).cashMinor).toBe(0);
    const s = settings({ minCashPerPlaceMinor: EUR(10_000) });
    expect(codes(checkOffer(offer([fullRole()]), s, table()))).toContain("CASH_BELOW_MINIMUM");
    expect(checkOffer(offer([fullRole(), cash(10_000)]), s, table()).ok).toBe(true);
  });

  it("asks no minimum cash of an offer that takes no place", () => {
    const s = settings({ minCashPerPlaceMinor: EUR(10_000) });
    expect(checkOffer(offer([goods(100)], { place: { kind: "none" }, holders: [] }), s, table()).ok).toBe(true);
  });

  it("an unpriced part is listed, counts nothing, and is no refusal by itself", () => {
    const c = checkOffer(offer([fullRole(), role({ id: "r2", band: null })]), settings(), table());
    expect(c.ok).toBe(true);
    expect(c.unpriced).toEqual([{ partId: "r2", reason: "ROLE_UNPRICED" }]);
  });

  it("refuses a bad amount, and instalments that do not add up (clarify Q21), by the part", () => {
    expect(checkOffer(offer([fullRole(), cash(-5)]), settings(), table()).refusals.find((r) => r.code === "BAD_PART")?.partId).toBe("c1");
    const good = cash(10_000, { instalments: [{ dueOn: "2027-01-01", amountMinor: EUR(4_000) }, { dueOn: "2027-07-01", amountMinor: EUR(6_000) }] });
    expect(checkOffer(offer([fullRole(), good]), settings(), table(), "2026-12-01").ok).toBe(true);
    const short = cash(10_000, { instalments: [{ dueOn: "2027-01-01", amountMinor: EUR(4_000) }] });
    expect(codes(checkOffer(offer([fullRole(), short]), settings(), table(), "2026-12-01"))).toContain("BAD_PART");
  });
});

describe("every refusal names a vote that can change it (constitution 0.4) [SPEC-C12]", () => {
  it.each(Object.entries(REFUSALS))("%s", (_code, path) => {
    expect(["highest", "village"]).toContain(path.tier);
    expect(path.subject.trim()).not.toBe("");
    expect(path.where.trim()).not.toBe("");
  });

  it("every refusal returned carries its vote path", () => {
    for (const r of checkOffer(offer([cash(1)]), defaultCampaignSettings(), table()).refusals) expect(r.votePath).toEqual(REFUSALS[r.code]);
  });
});

describe("village equity already held counts toward the minimum (R25) [SPEC-C33]", () => {
  // 3,000 a month at 30% for 5 years is 54,000; lot A3 asks 60,000.
  const short = () => lotOffer([role({ commitmentPct: 30 })], "cat-a", "a3");
  // One token per whole unit, Earned Equity's real scale: whole units (decimals 0).
  const rate = { tokensPerUnit: 1 };

  it("fills the gap at the village's rate", () => {
    const o = { ...short(), heldUnits: [{ holderRef: "h1", units: 6_000, decimals: 0 }] };
    const c = checkOffer(o, lotSettings(), table(rate));
    expect(c.refusals).toEqual([]);
    expect(c.heldMinor).toBe(EUR(6_000));
    expect(c.valueMinor).toBe(EUR(54_000));
    expect(c.gapMinor).toBe(0);
  });

  it("counts nothing while the rate is blank (R13)", () => {
    const o = { ...short(), heldUnits: [{ holderRef: "h1", units: 6_000, decimals: 0 }] };
    expect(codes(checkOffer(o, lotSettings(), table()))).toContain("VALUE_BELOW_MINIMUM");
  });

  it("never counts toward the cash minimum", () => {
    const o = { ...offer([fullRole()]), heldUnits: [{ holderRef: "h1", units: 50_000, decimals: 0 }] };
    expect(codes(checkOffer(o, settings({ minCashPerPlaceMinor: EUR(1_000) }), table(rate)))).toContain("CASH_BELOW_MINIMUM");
  });

  it("refuses village equity held by someone not on the offer", () => {
    const o = { ...short(), heldUnits: [{ holderRef: "stranger", units: 6_000, decimals: 0 }] };
    expect(checkOffer(o, lotSettings(), table(rate)).refusals.find((r) => r.code === "BAD_PART")?.ref).toBe("stranger");
  });
});

describe("approvals open a campaign (R33) [SPEC-C21]", () => {
  it("an offer is refused while no approvals are recorded, and not once they are", () => {
    expect(codes(checkOffer(offer([fullRole()]), settings({ approvals: null }), table()))).toContain("APPROVALS_MISSING");
    expect(checkOffer(offer([fullRole()]), settings(), table()).ok).toBe(true);
  });

  it("a fresh campaign has none", () => {
    expect(defaultCampaignSettings().approvals).toBeNull();
  });
});

describe("the co-founder gate (R32) [SPEC-C43]", () => {
  const ack = { personRef: "p1", at: "2027-01-01T00:00:00.000Z", textVersion: "v2" };

  it("asks someone who never acknowledged, and not someone who did, for this version", () => {
    expect(needsAcknowledgement({ ref: "p1", acknowledgement: null }, "v2")).toBe(true);
    expect(needsAcknowledgement({ ref: "p1", acknowledgement: ack }, "v2")).toBe(false);
  });

  it("asks again when the words change, and never counts another person's acknowledgement", () => {
    expect(needsAcknowledgement({ ref: "p1", acknowledgement: ack }, "v3")).toBe(true);
    expect(needsAcknowledgement({ ref: "p2", acknowledgement: ack }, "v2")).toBe(true);
  });

  it("fails closed with no words written", () => {
    expect(needsAcknowledgement({ ref: "p1", acknowledgement: ack }, " ")).toBe(true);
  });
});

describe("parts under a member's name (research REC-17)", () => {
  it("refuses cash or goods named under someone not on the offer", () => {
    const c = checkOffer(offer([fullRole(), cash(1_000, { holderRef: "stranger" })]), settings(), table());
    expect(c.refusals.find((r) => r.code === "BAD_PART")).toMatchObject({ partId: "c1", ref: "stranger" });
    expect(checkOffer(offer([fullRole(), cash(1_000, { holderRef: "h1" })]), settings(), table()).ok).toBe(true);
  });

  it("a role may name the season it starts in, and no field counts hours", () => {
    expect(checkOffer(offer([role({ commitmentPct: 100, startSeasonId: "season-2027" })]), settings(), table()).ok).toBe(true);
  });
});

describe("ADV's contract findings, closed (K12) [SPEC-C60 to C64]", () => {
  it("a role commits at least 10% for at least a year, even when its card sets no minimum", () => {
    for (const pct of [0, 1, 9]) expect(codes(checkOffer(offer([role({ commitmentPct: pct, commitmentMin: null }), cash(60_000)]), settings(), table()))).toContain("ROLE_TOO_SMALL");
    expect(codes(checkOffer(offer([role({ commitmentPct: 100, years: 0.5 })]), settings({ minRoleYears: 0.25 }), table()))).toContain("ROLE_TOO_SHORT");
  });

  it("a holder's village equity listed twice is refused", () => {
    const o = { ...offer([fullRole()]), heldUnits: [{ holderRef: "h1", units: 30_000, decimals: 0 }, { holderRef: "h1", units: 30_000, decimals: 0 }] };
    expect(checkOffer(o, settings(), table({ tokensPerUnit: 1 })).refusals.find((r) => r.code === "BAD_PART")?.ref).toBe("h1");
  });

  it("every due date falls within the most years of the later of today and the close, never in the past, and never with no day to count from", () => {
    const far = cash(1_000, { instalments: [{ dueOn: "2045-01-01", amountMinor: EUR(1_000) }] });
    expect(codes(checkOffer(offer([fullRole(), far]), settings({ maxYears: 7 }), table(), "2027-01-01"))).toContain("PART_TOO_LONG");
    const near = cash(1_000, { instalments: [{ dueOn: "2030-01-01", amountMinor: EUR(1_000) }] });
    expect(checkOffer(offer([fullRole(), near]), settings({ maxYears: 7 }), table(), "2027-01-01").ok).toBe(true);
    expect(codes(checkOffer(offer([fullRole(), near]), settings({ maxYears: 7 }), table()))).toContain("PART_TOO_LONG");
    const past = cash(1_000, { instalments: [{ dueOn: "2026-06-01", amountMinor: EUR(1_000) }] });
    expect(codes(checkOffer(offer([fullRole(), past]), settings({ maxYears: 7 }), table(), "2027-01-01"))).toContain("PART_TOO_LONG");
  });

  it("an offer is refused unless its approvals are explicit", () => {
    for (const approvals of [{}, { recordedBy: "", recordedAt: "", approved: true, note: "" }, "no", { recordedBy: "s", recordedAt: "2027-01-01T00:00:00Z", approved: false, note: "x" }, { recordedBy: "s", recordedAt: "2027-01-01T00:00:00Z", approved: true, note: "\u200B" }]) {
      expect(codes(checkOffer(offer([fullRole()]), settings({ approvals: approvals as never }), table()))).toContain("APPROVALS_MISSING");
    }
  });
});

describe("a lot is given only to an offer that reaches it (K10) [SPEC-C65]", () => {
  // 3,000 a month at 30% for 5 years is 54,000: category A's 50,000 yes, lot A3's own 60,000 no.
  const o = lotOffer([role({ commitmentPct: 30 })], "cat-a");

  it("refuses a lot out of reach, one outside the category, and a draft lot", () => {
    expect(canPlace(o, "a1", lotSettings(), table())).toEqual({ ok: true });
    expect(canPlace(o, "a3", lotSettings(), table())).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
    expect(canPlace(o, "b1", lotSettings(), table())).toEqual({ ok: false, code: "UNKNOWN_LOT" });
    const s = lotSettings();
    s.lots = s.lots.map((l) => (l.id === "a2" ? { ...l, confirmed: false } : l));
    expect(canPlace(o, "a2", s, table())).toEqual({ ok: false, code: "UNKNOWN_LOT" });
  });

  it("counts village equity already held toward the reach (R25)", () => {
    const withHeld = { ...o, heldUnits: [{ holderRef: "h1", units: 6_000, decimals: 0 }] };
    expect(canPlace(withHeld, "a3", lotSettings(), table({ tokensPerUnit: 1 }))).toEqual({ ok: true });
  });
});

describe("every person named on an offer is a verified person (K16) [SPEC-C84, C85, C103]", () => {
  const hh = (holders: Array<{ ref: string; accountRef?: string | null; verifiedEmail?: boolean }>) => ({ seatKind: "household" as const, holders });
  const parts = () => [role({ holderRef: "a", commitmentPct: 20 }), cash(20_000)];

  it("a holder is verified by an account or a confirmed address, nothing else", () => {
    expect(holderVerified({ ref: "a", accountRef: "acct-a" })).toBe(true);
    expect(holderVerified({ ref: "a", verifiedEmail: true })).toBe(true);
    for (const h of [{ ref: "a" }, { ref: "a", accountRef: "" }, { ref: "a", accountRef: " \u200B" }, { ref: "a", accountRef: null, verifiedEmail: false }]) {
      expect(holderVerified(h)).toBe(false);
    }
  });

  it("never stops Send, since the confirmation link is mailed at Send (K16 timing)", () => {
    const o = offer(parts(), hh([{ ref: "a", accountRef: "acct-a" }, { ref: "b" }, { ref: "c", verifiedEmail: false }]));
    expect(unverifiedHolders(o)).toEqual(["b", "c"]);
    expect(checkOffer(o, settings(), table()).refusals).toEqual([]);
  });

  it("refuses every steward move while any holder is unverified, naming each one", () => {
    const o = offer(parts(), hh([{ ref: "a", accountRef: "acct-a" }, { ref: "b" }, { ref: "c", verifiedEmail: false }]));
    expect(shortlistCheck(o, settings(), table())).toEqual({ ok: false, code: "HOLDER_UNVERIFIED", refs: ["b", "c"] });
    const ok = offer(parts(), hh([{ ref: "a", accountRef: "acct-a" }, { ref: "b", verifiedEmail: true }]));
    expect(shortlistCheck(ok, settings(), table())).toEqual({ ok: true });
  });

  it("gives no lot to an offer with an unverified holder", () => {
    const o = lotOffer([role({ commitmentPct: 30 })], "cat-a", null, { holders: [{ ref: "h1" }] });
    expect(canPlace(o, "a1", lotSettings(), table())).toEqual({ ok: false, code: "HOLDER_UNVERIFIED" });
  });
});

describe("a person nobody can reach is refused at Send (K33) [SPEC-C192 to C196]", () => {
  type H = { ref: string; accountRef?: string | null; verifiedEmail?: boolean; hasAddress?: boolean };
  const hh = (holders: H[]) => ({ seatKind: "household" as const, holders });
  const parts = () => [role({ holderRef: "a", commitmentPct: 20 }), cash(20_000)];

  it("a holder is reachable by an account, a confirmed address, or an address on file", () => {
    for (const h of [{ ref: "a", accountRef: "acct-a", hasAddress: false }, { ref: "a", verifiedEmail: true, hasAddress: false }, { ref: "a", hasAddress: true }]) {
      expect(holderReachable(h)).toBe(true);
    }
    for (const h of [{ ref: "a", hasAddress: false }, { ref: "a", accountRef: "", verifiedEmail: false, hasAddress: false }, { ref: "a", accountRef: null, hasAddress: false }]) {
      expect(holderReachable(h)).toBe(false);
    }
  });

  it("a caller that does not say whether there is an address refuses nobody", () => {
    expect(holderReachable({ ref: "a" })).toBe(true);
    expect(holderReachable({ ref: "a", accountRef: null, verifiedEmail: false })).toBe(true);
    const o = offer(parts(), hh([{ ref: "a", accountRef: "acct-a" }, { ref: "b" }, { ref: "c", verifiedEmail: false }]));
    expect(checkOffer(o, settings(), table()).refusals).toEqual([]);
  });

  it("refuses Send for each holder with no account, no confirmed address and no address on file, naming them", () => {
    const o = offer(parts(), hh([{ ref: "a", accountRef: "acct-a", hasAddress: false }, { ref: "b", hasAddress: false }, { ref: "c", hasAddress: true }, { ref: "d", verifiedEmail: true, hasAddress: false }, { ref: "e", hasAddress: false }]));
    const r = checkOffer(o, settings(), table()).refusals;
    expect(r.map((x) => [x.code, x.ref])).toEqual([["HOLDER_UNREACHABLE", "b"], ["HOLDER_UNREACHABLE", "e"]]);
    expect(r[0]!.votePath).toEqual(REFUSALS.HOLDER_UNREACHABLE);
  });

  it("an address on file still sends before it is confirmed (K16 timing holds)", () => {
    const o = offer(parts(), hh([{ ref: "a", accountRef: "acct-a", hasAddress: true }, { ref: "b", verifiedEmail: false, hasAddress: true }]));
    expect(checkOffer(o, settings(), table()).refusals).toEqual([]);
  });
});

describe("a stated value counts for the person, an agreed value for the village (K19) [SPEC-C94 to C97]", () => {
  const tractor = (over: Record<string, unknown> = {}) => goods(0, { statedValueMinor: EUR(30_000), ...over });

  it("the person can still send on their stated value", () => {
    // A 20% role is 36,000; with a tractor stated at 30,000 the offer reaches one seat's 50,000.
    expect(checkOffer(offer([role({ commitmentPct: 20 }), tractor()]), settings(), table()).refusals).toEqual([]);
  });

  it("no lot is reached on a stated figure", () => {
    // A 30% role is 54,000, short of lot A3's own 60,000 until a steward values the tractor.
    expect(canPlace(lotOffer([role({ commitmentPct: 30 }), tractor()], "cat-a"), "a3", lotSettings(), table())).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
    const valued = lotOffer([role({ commitmentPct: 30 }), tractor({ agreedValueMinor: EUR(10_000), agreedBy: "s1" })], "cat-a");
    expect(canPlace(valued, "a3", lotSettings(), table())).toEqual({ ok: true });
  });

  it("shortlisting waits for every valuation, then re-checks the minimum on agreed values", () => {
    expect(shortlistCheck(offer([role({ commitmentPct: 20 }), tractor()]), settings(), table())).toEqual({ ok: false, code: "VALUE_NOT_AGREED", partIds: ["g1"] });
    expect(shortlistCheck(offer([role({ commitmentPct: 20 }), tractor({ agreedValueMinor: EUR(20_000), agreedBy: "s1" })]), settings(), table())).toEqual({ ok: true });
    expect(shortlistCheck(offer([role({ commitmentPct: 20 }), tractor({ agreedValueMinor: EUR(10_000), agreedBy: "s1" })]), settings(), table())).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
  });
});

describe("a day that does not exist is no day (ADV on v1.2.2) [SPEC-C116]", () => {
  it("refuses an instalment due on 2045-13-45, 2099-99-99 or 2027-02-30", () => {
    for (const dueOn of ["2045-13-45", "2099-99-99", "2027-02-30"]) {
      const part = cash(1_000, { instalments: [{ dueOn, amountMinor: EUR(1_000) }] });
      expect(codes(checkOffer(offer([fullRole(), part]), settings({ maxYears: 7 }), table(), "2027-01-01"))).toContain("BAD_PART");
    }
    const real = cash(1_000, { instalments: [{ dueOn: "2027-02-28", amountMinor: EUR(1_000) }] });
    expect(checkOffer(offer([fullRole(), real]), settings({ maxYears: 7 }), table(), "2027-01-01").ok).toBe(true);
  });

  it("a close date that does not exist is a settings problem", () => {
    expect(settingsProblems(settings({ closesOn: "2027-02-30" }))).toContain("closeDate");
  });
});

describe("a shortlist never holds a part over the cap or with a bad amount (ADV on v1.2.3) [SPEC-C123, C126]", () => {
  // A tractor valued at 800,000 sends while the village has raised the cap to 1,000,000; then the cap comes back down
  // to the formula, ten seats of 50,000.
  const tractor = () => goods(800_000, { agreedValueMinor: EUR(800_000), agreedBy: "s1" });

  it("refuses the part the cap no longer allows, as accept all would", () => {
    const o = offer([fullRole(), tractor()]);
    expect(shortlistCheck(o, settings({ partValueCapWhole: 1_000_000 }), table())).toEqual({ ok: true });
    expect(shortlistCheck(o, settings(), table())).toEqual({ ok: false, code: "VALUE_ABOVE_CAP", partIds: ["g1"] });
    expect(acceptAll([{ ...o, state: "shortlisted" }], settings(), table()).refused).toEqual([{ offerId: "o1", codes: ["VALUE_ABOVE_CAP"] }]);
  });

  it("refuses a part with a bad amount", () => {
    const o = offer([fullRole(), goods(1, { id: "g-bad", statedValueMinor: -5 })]);
    expect(shortlistCheck(o, settings(), table())).toEqual({ ok: false, code: "BAD_PART", partIds: ["g-bad"] });
  });
});

describe("one person key for every door (K26, ADV on v1.2.8) [SPEC-C178 to C181]", () => {
  const steward = personKeyOf("steward@village.example");

  it("folds ADV's forms to the same person", () => {
    for (const form of [
      "steward+cp@village.example",
      "steward+a+b@village.example",
      "steward\uFF0Bcp\uFF20village.example",
      "steward@village.example.",
      "Steward+Admin@Village.Example",
      "  steward@village.example  ",
    ]) expect(personKeyOf(form)).toBe(steward);
  });

  it("reads a domain's punycode and Unicode spellings as one", () => {
    expect(personKeyOf("steward@b\u00FCcher.example")).toBe("steward@xn--bcher-kva.example");
    expect(personKeyOf("steward@xn--bcher-kva.example")).toBe(personKeyOf("steward@b\u00FCcher.example"));
    expect(personKeyOf("steward@B\u00DCCHER.EXAMPLE..")).toBe("steward@xn--bcher-kva.example");
  });

  it("keeps an invalid or IP-literal domain as typed, lowercased, the same key everywhere", () => {
    expect(personKeyOf("Steward@Exa<mple.org")).toBe("steward@exa<mple.org");
    expect(personKeyOf("steward@192.168.0.1")).toBe("steward@192.168.0.1");
    expect(personKeyOf("steward@[192.168.0.1]")).toBe("steward@[192.168.0.1]");
    expect(personKeyOf("steward@[IPv6:2001:DB8::1]")).toBe("steward@[ipv6:2001:db8::1]");
  });

  it("leaves what the ruling does not cover apart, and has no key for no address", () => {
    expect(personKeyOf("ste.ward@village.example")).not.toBe(steward);
    expect(personKeyOf("steward-cp@village.example")).not.toBe(steward);
    expect(personKeyOf("+cp@village.example")).toBe("+cp@village.example");
    expect(personKeyOf(null)).toBeNull();
    expect(personKeyOf("   ")).toBeNull();
    expect(personKeyOf("not an address")).toBe("not an address");
  });
});


describe("a category's description, when there is one, passes the plain-text rule (K34) [SPEC-C208, C209]", () => {
  const withDescription = (description: unknown) => {
    const s = lotSettings();
    return lotSettings({ categories: s.categories.map((c, i) => (i === 1 ? { ...c, description: description as string } : c)) });
  };

  it("a good description, an absent one and a null one leave the campaign whole", () => {
    expect(settingsProblems(withDescription("Each comes with its condo built."))).toEqual([]);
    expect(settingsProblems(withDescription(undefined))).toEqual([]);
    expect(settingsProblems(withDescription(null))).toEqual([]);
  });

  it("a blank, hidden, contact or overlong description names the categories, and the campaign takes no offers", () => {
    for (const bad of ["", "   ", "Built\u200Bcondo", "Call 8888 1234", "a".repeat(281)]) {
      expect(settingsProblems(withDescription(bad)), JSON.stringify(bad)).toEqual(["categories"]);
    }
  });
});

describe("a TEST campaign, for testing on a live village (K46) [SPEC-C217 to C223]", () => {
  const real = {};
  const test = { test: true };

  it("only an explicit true makes a test; a campaign written before v1.2.14 is real [SPEC-C217]", () => {
    expect(isTestCampaign(defaultCampaignSettings())).toBe(false);
    expect(isTestCampaign(lotSettings())).toBe(false);
    expect(isTestCampaign({ test: true })).toBe(true);
    expect(isTestCampaign({ test: false })).toBe(false);
    for (const odd of ["true", "false", 1, null, {}]) expect(isTestCampaign({ test: odd as unknown as boolean }), JSON.stringify(odd)).toBe(false);
  });

  it("the mark is no settings problem: a test campaign takes offers like any other", () => {
    expect(settingsProblems(lotSettings({ test: true }))).toEqual([]);
    expect(settingsProblems(settings({ test: true }))).toEqual([]);
  });

  it("a write that leaves the mark as it was always passes, whatever the campaign holds [SPEC-C218]", () => {
    for (const held of [0, 1, 40, Number.NaN]) {
      expect(testMarkChange(real, real, held)).toEqual({ ok: true });
      expect(testMarkChange(test, test, held)).toEqual({ ok: true });
      expect(testMarkChange({ test: false }, real, held)).toEqual({ ok: true });
    }
  });

  it("with no offer at all, a campaign may become a test and a test may become real [SPEC-C220]", () => {
    expect(testMarkChange(real, test, 0)).toEqual({ ok: true });
    expect(testMarkChange(test, real, 0)).toEqual({ ok: true });
    expect(testMarkChange(test, { test: false }, 0)).toEqual({ ok: true });
  });

  it("once it holds an offer, a test never turns real [SPEC-C219]", () => {
    expect(testMarkChange(test, real, 1)).toEqual({ ok: false, code: "TEST_MARK_LOCKED", votePath: TEST_MARK_VOTE_PATH });
    expect(testMarkChange(test, { test: false }, 12)).toMatchObject({ ok: false, code: "TEST_MARK_LOCKED" });
  });

  it("once it holds an offer, a real campaign never turns into a test [SPEC-C221]", () => {
    expect(testMarkChange(real, test, 1)).toMatchObject({ ok: false, code: "TEST_MARK_LOCKED" });
    expect(testMarkChange({ test: false }, test, 3)).toMatchObject({ ok: false, code: "TEST_MARK_LOCKED" });
  });

  it("a count that is not a whole 0 counts as holding an offer (fail closed) [SPEC-C223]", () => {
    for (const held of [Number.NaN, -1, 0.5, Number.POSITIVE_INFINITY, undefined as unknown as number]) {
      expect(testMarkChange(test, real, held), String(held)).toMatchObject({ ok: false, code: "TEST_MARK_LOCKED" });
      expect(testMarkChange(real, test, held), String(held)).toMatchObject({ ok: false, code: "TEST_MARK_LOCKED" });
    }
  });

  it("the refusal names its vote, at the highest tier (constitution 0.4) [SPEC-C222]", () => {
    const v = testMarkChange(test, real, 1);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.votePath.tier).toBe("highest");
    expect(v.votePath.subject).toContain("K46");
    expect(v.votePath.where.length).toBeGreaterThan(0);
    v.votePath.subject = "changed";
    expect(TEST_MARK_VOTE_PATH.subject).toContain("K46");
  });
});
