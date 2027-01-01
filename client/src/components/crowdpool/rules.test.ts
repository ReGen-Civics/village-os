/**
 * THE MEMBER LANE'S PURE RULES: the builder's moves, the doors, the words and the formats. Each `it` names the rule
 * it holds; MEMBER-controls.mjs (the lane's notes) breaks each rule and watches its test here turn red.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@shared/brandTokens";
import { i18n, setupI18n } from "@lingui/core";
import { formatter } from "@lingui/format-po";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";
import { PREFERRED_LOTS_MAX, REFUSALS, lotMinimumMinor, type Lot, type RefusalCode } from "@shared/crowdpool";
import { lotSettings } from "@shared/crowdpool/__fixtures__/campaign";
import { addHolder, askedCategory, categoryHref, emptyDraft, moveLot, newRolePart, rankLot, removeHolder, roleUnchosen, chooseCategory, addPart, setSeatKind, MAKER_REF } from "./offerDraft";
import { crowdpoolIsOn, portalDestination } from "./doors";
import { ROUTE_CODES } from "./routeCodes";
import { confirmCheckFromEngine, offerBody, toCampaignRead } from "./api";
import { TEST_BANNER_STYLE, testBannerFontSize } from "./TestBanner";
import { PLATFORM_DISCLAIMER_TEXTS, disclaimerIn, categoryAsksMore, confirmWaitOf, confirmWaitOfRefusal, confirmWaitWords, lotOwnMinimumMinor, refusalWords, offerStateWords, rankWord, routeCodeOf, routeCodeWords, routeWordsFor, type ConfirmWait, type RefusalFacts } from "./words";
import { minorFromTyped, moneyMinor, moneyNeeded, moneyRate, villageToday, zonePlace } from "./format";
import { ENGINE_DISCLAIMER, FIXTURE_ROLES, CAT_A, fixtureEngineCampaign, fixtureSettings } from "./api.fixtures";
import { OFFER_STATES } from "@shared/crowdpool";

const lots = lotSettings();

describe("ranked lots (research REC-16)", () => {
  it(`ranks at most ${PREFERRED_LOTS_MAX} lots: a fourth changes nothing`, () => {
    let d = chooseCategory(emptyDraft(lots), CAT_A);
    for (const id of ["a1", "a2", "a3", "a4"]) d = rankLot(d, id);
    expect(d.place.kind === "lot" && d.place.preferredLotIds).toEqual(["a1", "a2", "a3"]);
  });

  it("ranks a lot once", () => {
    let d = chooseCategory(emptyDraft(lots), CAT_A);
    d = rankLot(rankLot(d, "a1"), "a1");
    expect(d.place.kind === "lot" && d.place.preferredLotIds).toEqual(["a1"]);
  });

  it("moves a ranked lot up and down", () => {
    let d = chooseCategory(emptyDraft(lots), CAT_A);
    d = rankLot(rankLot(rankLot(d, "a1"), "a2"), "a3");
    d = moveLot(d, "a3", -1);
    expect(d.place.kind === "lot" && d.place.preferredLotIds).toEqual(["a1", "a3", "a2"]);
  });

  it("a new category clears the ranked lots: a lot is ranked inside its own category", () => {
    let d = rankLot(chooseCategory(emptyDraft(lots), CAT_A), "a1");
    d = chooseCategory(d, "cat-b");
    expect(d.place.kind === "lot" && d.place.preferredLotIds).toEqual([]);
  });
});

describe("the offer's people (R1, R9)", () => {
  it("removing a person removes the roles they hold, never the maker", () => {
    let d = setSeatKind(emptyDraft(lots), "household");
    d = addHolder(d, "Sam");
    const other = d.holders[1].ref;
    d = addPart(d, newRolePart(FIXTURE_ROLES[0], other, lots));
    d = addPart(d, newRolePart(FIXTURE_ROLES[1], MAKER_REF, lots));
    d = removeHolder(d, other);
    expect(d.holders.map((h) => h.ref)).toEqual([MAKER_REF]);
    expect(d.parts.map((p) => p.kind === "role" && p.holderRef)).toEqual([MAKER_REF]);
    expect(removeHolder(d, MAKER_REF)).toBe(d);
  });

  it("the name tick starts unticked (R15, research REC-40)", () => {
    expect(emptyDraft(lots).showName).toBe(false);
  });
});

describe("a new role part (R8, R20)", () => {
  it("starts at the card's least commitment and the campaign's most years, copying the band", () => {
    const p = newRolePart(FIXTURE_ROLES[0], MAKER_REF, { maxYears: 7 });
    expect(p.commitmentPct).toBe(30);
    expect(p.years).toBe(7);
    expect(p.band).toEqual(FIXTURE_ROLES[0].band);
    expect(p.commitmentMin).toBe(30);
  });
});

describe("the doors (MEMBER-9, Q25)", () => {
  it("a living-here reason at the front door leads to crowdpooling while it is on", () => {
    expect(portalDestination("/", "seeder", true)).toBe("/crowdpool");
    expect(portalDestination("/", "home", true)).toBe("/crowdpool");
  });
  it("with the module off, or another reason, or a page asked for, nothing changes", () => {
    expect(portalDestination("/", "seeder", false)).toBe("/");
    expect(portalDestination("/", "visit", true)).toBe("/");
    expect(portalDestination("/", null, true)).toBe("/");
    expect(portalDestination("/roles", "home", true)).toBe("/roles");
  });
  it("on means present and not off", () => {
    expect(crowdpoolIsOn(undefined)).toBe(false);
    expect(crowdpoolIsOn({ lifecycle: "off" })).toBe(false);
    expect(crowdpoolIsOn({ lifecycle: "members" })).toBe(true);
  });
});

describe("the words (plan.md section 8: a code with no words fails)", () => {
  const facts: RefusalFacts = { mode: "lots", gap: "€1", minimum: "€2", minCash: "€3", cashGap: "€4", maxYears: 7, minRoleYears: 1, roleMin: 30 };
  it("every refusal code has a sentence and a next step", () => {
    for (const code of Object.keys(REFUSALS) as RefusalCode[]) {
      const w = refusalWords(code, facts);
      expect(i18n._(w.says).trim().length, code).toBeGreaterThan(10);
      expect(i18n._(w.next).trim().length, code).toBeGreaterThan(5);
    }
  });
  it("the gap sentence names the gap and the minimum in money", () => {
    expect(i18n._(refusalWords("VALUE_BELOW_MINIMUM", facts).says)).toBe("Your offer is €1 short of your lot's minimum of €2.");
  });
  it("every offer state has a title and a next step (research REC-27)", () => {
    for (const s of OFFER_STATES) {
      const w = offerStateWords(i18n, s);
      expect(w.title.length, s).toBeGreaterThan(3);
      expect(w.next.length, s).toBeGreaterThan(10);
    }
  });
  it("names which choice a person got (research REC-28)", () => {
    expect(rankWord(i18n, 1)).toBe("First choice");
    expect(rankWord(i18n, 2)).toBe("Second choice");
    expect(rankWord(i18n, 3)).toBe("Third choice");
  });
});

describe("formats", () => {
  it("writes minor units as money in whole units, never with cents (walk 4 W29)", () => {
    expect(moneyMinor(5_000_000, "EUR")).toMatch(/50,000(?!\.)/);
    expect(moneyMinor(5_000_050, "EUR")).toMatch(/50,000(?!\.)/);
  });
  it("reads typed whole units into minor units, refusing what is not an amount", () => {
    expect(minorFromTyped("1,200.5", "EUR")).toBe(120_050);
    expect(minorFromTyped("12.345", "EUR")).toBeNull();
    expect(minorFromTyped("abc", "EUR")).toBeNull();
  });
  it("a comma or a space counts only where it parts thousands, so a decimal comma is never read as more (live QA, 23 Dec 2026)", () => {
    expect(minorFromTyped("1,250,000", "USD")).toBe(125_000_000);
    expect(minorFromTyped(" 40 000 ", "USD")).toBe(4_000_000);
    for (const text of ["1,25", "12,5", "1250,50", "1,2500", "1,250,00", "1 25", ",500", "1,,250"]) expect(minorFromTyped(text, "USD"), text).toBeNull();
  });
  it("names a zone by its place, and reads today in it", () => {
    expect(zonePlace("America/Costa_Rica")).toBe("Costa Rica");
    expect(villageToday("Pacific/Kiritimati", new Date("2026-12-12T12:00:00Z"))).toBe("2026-12-13");
    expect(villageToday("Pacific/Pago_Pago", new Date("2026-12-12T08:00:00Z"))).toBe("2026-12-11");
  });
});

describe("the adapter to ENGINE's routes (api.ts)", () => {
  it("hands the builder the village's own settings and table as the server sent them, by lots and by places", () => {
    for (const seats of [false, true]) {
      const over = { seats, settings: { minRoleYears: 2, minCashPerPlaceMinor: 500_000 }, table: { tokensPerUnit: 2 } };
      const read = toCampaignRead(fixtureEngineCampaign(over));
      expect({ settings: read.settings, table: read.table }, `seats=${seats}`).toEqual(fixtureSettings(over));
    }
  });

  it("reads a blank disclaimer as the platform's words, and the preference a lot was given", async () => {
    const { toCampaignRead, preferenceRankOf, offerBody } = await import("./api");
    const { fixtureEngineCampaign } = await import("./api.fixtures");
    const raw = fixtureEngineCampaign();
    expect(toCampaignRead({ ...raw, disclaimer: { text: "  ", investorUrl: null } }).campaign.disclaimer.text).toBeNull();
    expect(toCampaignRead({ ...raw, timezone: "Pacific/Auckland" }).campaign.timezone).toBe("Pacific/Auckland");
    expect(preferenceRankOf({ kind: "lot", categoryId: CAT_A, preferredLotIds: ["a1", "a2"], assignedLotId: "a2" })).toBe(2);
    expect(preferenceRankOf({ kind: "lot", categoryId: CAT_A, preferredLotIds: ["a1"], assignedLotId: "a3" })).toBeNull();
    const d = addHolder(setSeatKind(emptyDraft(lots), "household"), "Sam");
    expect(offerBody(d).holders).toEqual([{ ref: "self", name: null }, { ref: "h2", name: "Sam", email: null }]);
  });
});

describe("the cash refusals say the contract's own words (K7, R40)", () => {
  it("CASH_ONLY and CASH_NEEDS_ROLE read exactly as CASH_REFUSAL_WORDS", async () => {
    const { CASH_REFUSAL_WORDS } = await import("@shared/crowdpool");
    const facts: RefusalFacts = { mode: "lots", gap: "", minimum: "", minCash: "", cashGap: "", maxYears: 7, minRoleYears: 1, roleMin: null };
    for (const code of ["CASH_ONLY", "CASH_NEEDS_ROLE"] as const) expect(i18n._(refusalWords(code, facts).says)).toBe(CASH_REFUSAL_WORDS[code]);
  });
});

describe("everyone named on an offer confirms their address (K16)", () => {
  it("sends a well-formed address for each person beside the maker, none for the maker, and nothing malformed", async () => {
    const { offerBody, sendableEmail } = await import("./api");
    let d = addHolder(setSeatKind(emptyDraft(lots), "household"), "Sam", "sam@example.org");
    d = addHolder(d, "Kit", "kit@example");
    expect(offerBody(d).holders).toEqual([
      { ref: "self", name: null },
      { ref: "h2", name: "Sam", email: "sam@example.org" },
      { ref: "h3", name: "Kit", email: null },
    ]);
    expect(sendableEmail(" a@b.co ")).toBe("a@b.co");
    expect(sendableEmail("a b@c.d")).toBeNull();
  });

  it("says what to fix when ENGINE refuses the people named, and keeps the plain sentence for any other field", () => {
    expect(routeWordsFor(i18n, "BAD_BODY", "holders")).toBe("One of the people you named could not be saved. Check each email is whole, and give each person their own address, not yours.");
    expect(routeWordsFor(i18n, "BAD_BODY", "place")).toBe(routeCodeWords(i18n, "BAD_BODY"));
    expect(routeWordsFor(i18n, "SLOW_DOWN", "holders")).toBe(routeCodeWords(i18n, "SLOW_DOWN"));
  });

  it("reads each person's address and confirmation back from the maker's view", async () => {
    const { draftFromEngine } = await import("./api");
    const { fixtureEngineOffer } = await import("./api.fixtures");
    const v = fixtureEngineOffer("submitted", { holders: [{ ref: "self", name: null, self: true }, { ref: "h2", name: "Sam", self: false, email: "sam@example.org", verified: false }, { ref: "h3", name: "Kit", self: false, email: "kit@example.org", verified: true }] });
    const d = draftFromEngine(v);
    expect(d.holderEmails).toEqual({ h2: "sam@example.org", h3: "kit@example.org" });
    expect(d.holderVerified).toEqual({ h2: false, h3: true });
  });
});

describe("the draft as the contract reads it (K16, v1.2.2)", () => {
  it("the maker is known by their account and each other person by their confirmation, as the server last said", async () => {
    const { asContractOffer } = await import("./offerDraft");
    const { unverifiedHolders } = await import("@shared/crowdpool");
    let d = addHolder(setSeatKind(emptyDraft(lots), "household"), "Sam", "sam@example.org");
    expect(asContractOffer(d).holders).toEqual([{ ref: "self", accountRef: "self" }, { ref: "h2", verifiedEmail: false, hasAddress: true }]);
    expect(unverifiedHolders(asContractOffer(d))).toEqual(["h2"]);
    d = { ...d, holderVerified: { h2: true } };
    expect(unverifiedHolders(asContractOffer(d))).toEqual([]);
  });

  it("takes the server's word on who has confirmed, only for the people still on the draft", async () => {
    const { withConfirmations } = await import("./offerDraft");
    const d = addHolder(setSeatKind(emptyDraft(lots), "household"), "Sam", "sam@example.org");
    const next = withConfirmations(d, { h2: true, h9: true, self: true });
    expect(next.holderVerified).toEqual({ h2: true });
    expect(withConfirmations(next, { h2: true })).toBe(next);
  });

  it("reads who has confirmed off the maker view's holders", async () => {
    const { holderVerifiedOf } = await import("./api");
    expect(holderVerifiedOf({ holders: [{ ref: "self", name: null, self: true }, { ref: "h2", name: "Sam", self: false, verified: false }, { ref: "h3", name: "Kit", self: false, verified: true }] })).toEqual({ h2: false, h3: true });
  });
});

describe("why the name rule refuses a name (nameVerdict's reasons, v1.2.9)", () => {
  it("words each reason as relayed, one sentence each", async () => {
    const { NAME_REFUSAL_WORDS } = await import("./words");
    expect(Object.fromEntries(Object.entries(NAME_REFUSAL_WORDS).map(([k, m]) => [k, i18n._(m)]))).toEqual({
      HIDDEN_CHARACTER: "Your name has hidden characters, often from copying and pasting. Please type it in.",
      CONTACT_DETAIL: "This name cannot be shown. Use a name with letters and spaces, and leave out phone numbers and email or web addresses.",
      MIXED_SCRIPT: "One word in your name mixes letters from different alphabets. Please type each word in one alphabet.",
    });
  });
});

describe("who can never be reached (K33, contract v1.2.12)", () => {
  it("says for each person beside the maker whether an address is on file, never the address, and the contract refuses the ones with none", async () => {
    const { asContractOffer } = await import("./offerDraft");
    const { checkOffer } = await import("@shared/crowdpool");
    const { table } = await import("@shared/crowdpool/__fixtures__/campaign");
    let d = addHolder(addHolder(setSeatKind(emptyDraft(lots), "household"), "Sam"), "Kit", "kit@example");
    const holders = () => asContractOffer(d).holders;
    expect(holders()).toEqual([
      { ref: MAKER_REF, accountRef: MAKER_REF },
      { ref: "h2", verifiedEmail: false, hasAddress: false },
      { ref: "h3", verifiedEmail: false, hasAddress: false },
    ]);
    const unreachable = () => checkOffer(asContractOffer(d), lots, table(), "2026-12-13").refusals.filter((r) => r.code === "HOLDER_UNREACHABLE").map((r) => r.ref);
    expect(unreachable()).toEqual(["h2", "h3"]);
    d = { ...d, holderEmails: { ...d.holderEmails, h3: "kit@example.org" } };
    expect(holders()[2]).toEqual({ ref: "h3", verifiedEmail: false, hasAddress: true });
    expect(JSON.stringify(holders())).not.toContain("kit@example.org");
    expect(unreachable()).toEqual(["h2"]);
    d = { ...d, holderVerified: { h2: true } };
    expect(unreachable()).toEqual([]);
  });

  it("says nothing about addresses when the caller holds none, which refuses nobody (the status page only shortlists)", async () => {
    const { asContractOffer } = await import("./offerDraft");
    const d = addHolder(setSeatKind(emptyDraft(lots), "household"), "Sam");
    const { holderEmails: _dropped, ...withoutEmails } = d;
    expect(asContractOffer(withoutEmails).holders[1]).toEqual({ ref: "h2", verifiedEmail: false });
  });
});

describe("a computed share in whole units (walk W2), rounded up since walk 4 W29", () => {
  it("rounds a share's cents up, and keeps a whole amount as it is", () => {
    expect(moneyNeeded(4_096_835, "USD")).toBe("$40,969");
    expect(moneyNeeded(4_096_801, "USD")).toBe("$40,969");
    expect(moneyNeeded(4_096_850, "USD")).toBe("$40,969");
    expect(moneyNeeded(4_000_000, "USD")).toBe("$40,000");
  });
});

describe("walk 4 W29: whole units in every figure for people", () => {
  it("writes a role's value worked out to the cent in whole units, down: never more than counts", () => {
    expect(moneyMinor(20_779_131, "USD")).toBe("$207,791");
    expect(moneyMinor(20_779_199, "USD")).toBe("$207,791");
    expect(moneyMinor(20_779_100, "USD")).toBe("$207,791");
  });
  it("rounds what is still needed up, so a shortfall above zero never reads zero", () => {
    expect(moneyNeeded(140, "USD")).toBe("$2");
    expect(moneyNeeded(101, "USD")).toBe("$2");
    // Under one whole unit it keeps its cents since K44 b (W29 alone read "$1").
    expect(moneyNeeded(40, "USD")).toBe("$0.40");
    expect(moneyNeeded(1, "USD")).toBe("$0.01");
    expect(moneyNeeded(0, "USD")).toBe("$0");
    expect(moneyNeeded(6_183_498, "USD")).toBe("$61,835");
  });
  it("keeps the comparison on screen the same as the exact one against a whole minimum", () => {
    const minimum = 12_000_000;
    const whole = (text: string) => Number(text.replace(/[^0-9]/g, ""));
    for (const short of [1, 40, 50, 60, 99, 100, 101, 140, 12_345]) {
      expect(whole(moneyMinor(minimum - short, "USD"))).toBeLessThan(whole(moneyNeeded(minimum, "USD")));
    }
    // A shortfall of one whole unit or more adds up exactly; one under a unit is said with its cents (K44 b).
    for (const short of [100, 101, 140, 199, 12_345]) {
      expect(whole(moneyMinor(minimum - short, "USD")) + whole(moneyNeeded(short, "USD"))).toBe(whole(moneyNeeded(minimum, "USD")));
    }
    expect(moneyMinor(minimum, "USD")).toBe(moneyNeeded(minimum, "USD"));
  });
  it("keeps a price per unit exact: a rounded rate is wrong on every unit", () => {
    expect(moneyRate(250, "USD")).toBe("$2.50");
    expect(moneyRate(1_800_000, "USD")).toBe("$18,000");
  });
  it("writes a currency with no minor unit as it is", () => {
    expect(moneyMinor(1_234, "JPY")).toBe(moneyNeeded(1_234, "JPY"));
    expect(moneyMinor(1_234, "JPY")).toMatch(/1,234(?!\d)/);
  });
});

describe("the gate's platform words in the reader's language (walk W7)", () => {
  it("each line is keyed by ENGINE's English verbatim, and other words read as served", async () => {
    const { PLATFORM_GATE_TEXTS, gateTextIn } = await import("./words");
    for (const [english, message] of Object.entries(PLATFORM_GATE_TEXTS)) expect(i18n._(message)).toBe(english);
    expect(Object.keys(PLATFORM_GATE_TEXTS).some((k) => k.includes("part of the mission of making it succeed") && k.includes("share in the benefits of its success"))).toBe(true);
    expect(gateTextIn(i18n, "  Our village's own words.  ")).toBe("Our village's own words.");
  });
});

describe("a category's description through the read (K34, contract v1.2.13)", () => {
  it("carries the description the settings hold to the pages, and none where the village wrote none", () => {
    const line = "A line of the village's own.";
    const { categories } = toCampaignRead(fixtureEngineCampaign({ settings: { categories: lots.categories.map((c, i) => (i === 0 ? { ...c, description: line } : c)) } })).settings;
    expect(categories[0]?.description).toBe(line);
    expect(categories[1] && "description" in categories[1]).toBe(false);
  });
});

describe("a category's minimum and a lot's own (walk 2, W9 and W10)", () => {
  const category = (id: string) => lots.categories.find((c) => c.id === id)!;
  const lot = (id: string) => lots.lots.find((l) => l.id === id)!;

  it("a category says \"from\" only when a live lot in it asks more than the category's minimum", () => {
    // The fixture prices A3 on its own above its category (R9); category B's lots ask the category's.
    expect(lotMinimumMinor(lot("a3"), lots.categories)).toBeGreaterThan(category(CAT_A).minimumMinor);
    expect(categoryAsksMore(category(CAT_A), lots)).toBe(true);
    expect(categoryAsksMore(category("cat-b"), lots)).toBe(false);
    // A lot priced below its category, or at the category's own figure, asks no more.
    const b = category("cat-b").minimumMinor;
    const lower = { ...lots, lots: lots.lots.map((l) => (l.id === "b1" ? { ...l, minimumMinor: b - 100 } : l.id === "b2" ? { ...l, minimumMinor: b } : l)) };
    expect(categoryAsksMore(category("cat-b"), lower)).toBe(false);
    // A draft lot never counts: the public never sees it (R23).
    const draft: Lot = { id: "b9", label: "B9", categoryId: "cat-b", minimumMinor: b * 2, placeRef: null, source: "hand", confirmed: false };
    expect(categoryAsksMore(category("cat-b"), { ...lots, lots: [...lots.lots, draft] })).toBe(false);
    expect(categoryAsksMore(category("cat-b"), { ...lots, lots: [...lots.lots, { ...draft, confirmed: true }] })).toBe(true);
  });

  it("a lot's own minimum is the contract's figure where it differs from its category's, and null where it does not", () => {
    expect(lotOwnMinimumMinor(lot("a3"), lots.categories)).toBe(lotMinimumMinor(lot("a3"), lots.categories));
    expect(lotOwnMinimumMinor(lot("a1"), lots.categories)).toBeNull();
    expect(lotOwnMinimumMinor({ ...lot("a1"), minimumMinor: category(CAT_A).minimumMinor }, lots.categories)).toBeNull();
    expect(lotOwnMinimumMinor({ ...lot("a1"), minimumMinor: 100 }, lots.categories)).toBe(100);
    expect(lotOwnMinimumMinor({ ...lot("a1"), categoryId: "no-such-category" }, lots.categories)).toBeNull();
  });
});

describe("why the confirm waits (K36 a)", () => {
  it("takes the contract's verdict: what it names, and nothing when the offer passes", () => {
    expect(confirmWaitOf({ ok: true })).toBeNull();
    expect(confirmWaitOf({ ok: false, code: "VALUE_NOT_AGREED", partIds: ["g1", "g2"] })).toEqual({ code: "VALUE_NOT_AGREED", count: 2, ids: ["g1", "g2"] });
    expect(confirmWaitOf({ ok: false, code: "HOLDER_UNVERIFIED", refs: ["h2"] })).toEqual({ code: "HOLDER_UNVERIFIED", count: 1, ids: ["h2"] });
    expect(confirmWaitOf({ ok: false, code: "VALUE_ABOVE_CAP", partIds: ["g1"] })).toEqual({ code: "VALUE_ABOVE_CAP", count: 1, ids: ["g1"] });
    expect(confirmWaitOf({ ok: false, code: "BAD_PART", partIds: ["g1"] })).toEqual({ code: "BAD_PART", count: 1, ids: ["g1"] });
    expect(confirmWaitOf({ ok: false, code: "VALUE_BELOW_MINIMUM" })).toEqual({ code: "VALUE_BELOW_MINIMUM", count: null, ids: [] });
  });

  it("reads a refused confirm as ENGINE answers it (9546d8fe): the code, and only the list that code names", () => {
    expect(confirmWaitOfRefusal({ error: "VALUE_NOT_AGREED", parts: ["g1"] })).toEqual({ code: "VALUE_NOT_AGREED", count: 1, ids: ["g1"] });
    expect(confirmWaitOfRefusal({ error: "HOLDER_UNVERIFIED", holders: ["h2", "h3"], parts: ["g1"] })).toEqual({ code: "HOLDER_UNVERIFIED", count: 2, ids: ["h2", "h3"] });
    expect(confirmWaitOfRefusal({ error: "VALUE_BELOW_MINIMUM", parts: ["g1"] })).toEqual({ code: "VALUE_BELOW_MINIMUM", count: null, ids: [] });
    expect(confirmWaitOfRefusal({ error: "BAD_PART" })).toEqual({ code: "BAD_PART", count: null, ids: [] });
    expect(confirmWaitOfRefusal({ error: "VALUE_ABOVE_CAP", parts: ["g1", 7] })).toEqual({ code: "VALUE_ABOVE_CAP", count: 1, ids: ["g1"] });
    for (const other of [null, {}, { error: "OFFER_CHANGED" }, { error: "NO_ROLE" }, { error: "LOT_OUT_OF_REACH" }, { error: "OFFER_REFUSED", codes: ["VALUE_NOT_AGREED"] }, { error: 7 }, { error: "toString" }]) expect(confirmWaitOfRefusal(other)).toBeNull();
  });

  it("the five codes sit in ENGINE's place in the route codes (9546d8fe), each with the wait's own sentence", () => {
    const at = ROUTE_CODES.indexOf("OFFER_CHANGED");
    // K44 a (ENGINE 077ca67c) puts CASH_AMOUNT_ZERO between the five and WINDOW_PASSED; K47 (6957d758) the two "gone".
    expect(ROUTE_CODES.slice(at, at + 10)).toEqual(["OFFER_CHANGED", "HOLDER_UNVERIFIED", "VALUE_ABOVE_CAP", "BAD_PART", "VALUE_NOT_AGREED", "VALUE_BELOW_MINIMUM", "CASH_AMOUNT_ZERO", "CAMPAIGN_GONE", "OFFER_GONE", "WINDOW_PASSED"]);
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    for (const code of ["HOLDER_UNVERIFIED", "VALUE_ABOVE_CAP", "BAD_PART", "VALUE_NOT_AGREED", "VALUE_BELOW_MINIMUM"] as const) {
      expect(routeCodeWords(en, code), code).toBe(confirmWaitWords(en, { code, count: null, ids: [] }, "lots", null).says);
    }
  });

  it("reads ENGINE's confirmCheck in the contract's own shape, and anything else as no verdict", () => {
    expect(confirmCheckFromEngine({ ok: true })).toEqual({ ok: true });
    expect(confirmCheckFromEngine({ ok: false, code: "HOLDER_UNVERIFIED", holders: ["h2"] })).toEqual({ ok: false, code: "HOLDER_UNVERIFIED", refs: ["h2"] });
    expect(confirmCheckFromEngine({ ok: false, code: "VALUE_NOT_AGREED", parts: ["g1"] })).toEqual({ ok: false, code: "VALUE_NOT_AGREED", partIds: ["g1"] });
    expect(confirmCheckFromEngine({ ok: false, code: "VALUE_ABOVE_CAP", parts: ["g1"] })).toEqual({ ok: false, code: "VALUE_ABOVE_CAP", partIds: ["g1"] });
    expect(confirmCheckFromEngine({ ok: false, code: "BAD_PART", parts: [] })).toEqual({ ok: false, code: "BAD_PART", partIds: [] });
    expect(confirmCheckFromEngine({ ok: false, code: "VALUE_BELOW_MINIMUM" })).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
    for (const other of [null, undefined, "ok", {}, { ok: "true" }, { ok: false }, { ok: false, code: "NO_ROLE" }, { ok: false, code: "VALUE_NOT_AGREED" }, { ok: false, code: "VALUE_NOT_AGREED", parts: [1] }, { ok: false, code: "HOLDER_UNVERIFIED", parts: ["h2"] }]) {
      expect(confirmCheckFromEngine(other), JSON.stringify(other)).toBeNull();
    }
  });

  /** Every sentence the wait can say, with the figures it names: one part, two, none listed, and both kinds of place. */
  const cases: Array<[ConfirmWait, "lots" | "seats", string | null]> = [
    [{ code: "VALUE_NOT_AGREED", count: 1, ids: [] }, "lots", null],
    [{ code: "VALUE_NOT_AGREED", count: 2, ids: [] }, "lots", null],
    [{ code: "VALUE_NOT_AGREED", count: null, ids: [] }, "lots", null],
    [{ code: "VALUE_ABOVE_CAP", count: 1, ids: [] }, "lots", null],
    [{ code: "BAD_PART", count: 1, ids: [] }, "lots", null],
    [{ code: "HOLDER_UNVERIFIED", count: 1, ids: [] }, "lots", null],
    [{ code: "HOLDER_UNVERIFIED", count: 3, ids: [] }, "lots", null],
    [{ code: "HOLDER_UNVERIFIED", count: null, ids: [] }, "lots", null],
    [{ code: "VALUE_BELOW_MINIMUM", count: null, ids: [] }, "lots", "€50,000.00"],
    [{ code: "VALUE_BELOW_MINIMUM", count: null, ids: [] }, "seats", "€100,000.00"],
    [{ code: "VALUE_BELOW_MINIMUM", count: null, ids: [] }, "lots", null],
  ];

  it("says what is missing and what happens next, in plain words", () => {
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    expect(cases.map(([w, mode, min]) => confirmWaitWords(en, w, mode, min))).toEqual([
      { says: "A steward still needs to value one part before you can confirm.", next: "There is nothing for you to do yet. Confirm opens on this page once every part is valued." },
      { says: "A steward still needs to value 2 parts before you can confirm.", next: "There is nothing for you to do yet. Confirm opens on this page once every part is valued." },
      { says: "A steward still needs to value a part of your offer before you can confirm.", next: "There is nothing for you to do yet. Confirm opens on this page once every part is valued." },
      { says: "A part of your offer is valued above the most one part can be recorded at, so you cannot confirm yet.", next: "A steward needs to correct it first. Confirm opens on this page once they have." },
      { says: "One of the amounts or dates in your offer is not one we can read, so you cannot confirm yet.", next: "A steward needs to correct it first. Confirm opens on this page once they have." },
      { says: "One person named on your offer still needs to confirm their address before you can confirm.", next: "Ask them to open the email we sent them. The list of the people on this offer, below, shows who is still waiting." },
      { says: "3 people named on your offer still need to confirm their address before you can confirm.", next: "Ask them to open the email we sent them. The list of the people on this offer, below, shows who is still waiting." },
      { says: "Someone named on your offer still needs to confirm their address before you can confirm.", next: "Ask them to open the email we sent them. The list of the people on this offer, below, shows who is still waiting." },
      { says: "The values agreed for your offer do not reach your lot's minimum of €50,000.00, so you cannot confirm yet.", next: "A steward needs to look at it with you first. Confirm opens on this page once your offer reaches it." },
      { says: "The values agreed for your offer do not reach the minimum of €100,000.00 for a place, so you cannot confirm yet.", next: "A steward needs to look at it with you first. Confirm opens on this page once your offer reaches it." },
      { says: "The values agreed for your offer do not reach your place's minimum, so you cannot confirm yet.", next: "A steward needs to look at it with you first. Confirm opens on this page once your offer reaches it." },
    ]);
  });

  it("says every sentence in Spanish, read from the catalog with the fragments folded in as the build reads it", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const es = setupI18n({ locale: "es", messages: { es: Object.fromEntries(Object.entries(catalog).filter(([, m]) => m.translation).map(([id, m]) => [id, compileMessage(m.translation as string)])) } });
    const said = cases.map(([w, mode, min]) => confirmWaitWords(es, w, mode, min));
    expect(said[0]).toEqual({ says: "Un custodio todavía tiene que valorar una parte antes de que usted pueda confirmar.", next: "Por ahora no tiene que hacer nada. Podrá confirmar en esta página cuando todas las partes estén valoradas." });
    expect(said[1]?.says).toBe("Un custodio todavía tiene que valorar 2 partes antes de que usted pueda confirmar.");
    expect(said[6]?.says).toBe("3 personas nombradas en su oferta todavía tienen que confirmar su dirección antes de que usted pueda confirmar.");
    expect(said[8]?.says).toBe("Los valores acordados para su oferta no alcanzan el mínimo de su lote, €50,000.00, así que todavía no puede confirmar.");
    expect(said[9]?.says).toBe("Los valores acordados para su oferta no alcanzan el mínimo de €100,000.00 para un lugar, así que todavía no puede confirmar.");
    // No sentence or next step falls back to its English.
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    cases.forEach(([w, mode, min], i) => {
      const english = confirmWaitWords(en, w, mode, min);
      expect(said[i]?.says).not.toBe(english.says);
      expect(said[i]?.next).not.toBe(english.next);
    });
  });
});

describe("walk 3, fix wave 5: the rules beside the pages (W12, W27)", () => {
  it("W12: a role part can start with no role chosen, and it is not saved until one is", () => {
    const none = newRolePart(null, MAKER_REF, { maxYears: 7 });
    expect(none).toMatchObject({ kind: "role", roleId: "", band: null, commitmentMin: null, commitmentPct: 50, years: 7 });
    expect(roleUnchosen(none)).toBe(true);
    const chosen = newRolePart(FIXTURE_ROLES[0], MAKER_REF, { maxYears: 7 });
    expect(roleUnchosen(chosen)).toBe(false);
    const d = addPart(addPart(chooseCategory(emptyDraft(lotSettings()), CAT_A), chosen), none);
    expect(offerBody(d).parts.map((p) => p.id)).toEqual([chosen.id]);
  });

  it("W27: the Spanish lot count agrees with each number, one lot open or confirmed in the singular", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const both = generateMessageId("{0, plural, one {# lot} other {# lots}}: {openHere} open, {confirmedHere} confirmed", "crowdpool lot table: lots in a category, open and confirmed");
    const openOnly = generateMessageId("{0, plural, one {# lot} other {# lots}}: {openHere} open", "crowdpool lot table: lots in a category and open, the confirmed tally private");
    const es = setupI18n({ locale: "es", messages: { es: { [both]: compileMessage(catalog[both]?.translation as string), [openOnly]: compileMessage(catalog[openOnly]?.translation as string) } } });
    expect(es._(both, { 0: 15, openHere: 14, confirmedHere: 1 })).toBe("15 lotes: 14 abiertos, 1 confirmado");
    expect(es._(both, { 0: 2, openHere: 1, confirmedHere: 1 })).toBe("2 lotes: 1 abierto, 1 confirmado");
    expect(es._(both, { 0: 9, openHere: 0, confirmedHere: 9 })).toBe("9 lotes: 0 abiertos, 9 confirmados");
    expect(es._(openOnly, { 0: 1, openHere: 1 })).toBe("1 lote: 1 abierto");
  });
});

describe("walk 3 W28: ENGINE's platform co-founder line in the reader's language", () => {
  it("reads either platform line in Spanish from the catalog, and a village's own line as served", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const es = setupI18n({ locale: "es", messages: { es: Object.fromEntries(Object.entries(catalog).filter(([, m]) => m.translation).map(([id, m]) => [id, compileMessage(m.translation as string)])) } });
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    // ENGINE's English written out (9546d8fe and the line before it), never read off the table under test.
    const served = ["Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route.", ENGINE_DISCLAIMER]; // i18n-ok: ENGINE's served English, test data
    expect(Object.keys(PLATFORM_DISCLAIMER_TEXTS)).toHaveLength(2);
    for (const line of served) {
      expect(disclaimerIn(en, line)).toBe(line);
      expect(disclaimerIn(en, `  ${line}\n`)).toBe(line);
      expect(disclaimerIn(es, line)).toMatch(/^El fondo colectivo es para quienes se unen como cofundadores/);
    }
    expect(disclaimerIn(es, served[0] as string)).toContain("Usted aporta todo tipo de valor");
    expect(disclaimerIn(es, "Our village takes co-founders only.")).toBe("Our village takes co-founders only.");
  });
});

describe("K37 b: the floor sentence in Spanish", () => {
  it("reads from the catalog, counted", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const id = (tier: "confirmed" | "shortlisted") =>
      generateMessageId(
        `{floor, plural, one {Until # offer is ${tier}, the shares are worked from the whole cash target, so a share can rise as lots are taken.} other {Until # offers are ${tier}, the shares are worked from the whole cash target, so a share can rise as lots are taken.}}`,
        `crowdpool cash line: shares worked from the whole target below the public floor, by ${tier} offers, K37 b`,
      );
    const es = setupI18n({ locale: "es", messages: { es: Object.fromEntries((["confirmed", "shortlisted"] as const).map((tier) => [id(tier), compileMessage(catalog[id(tier)]?.translation as string)])) } });
    expect(es._(id("confirmed"), { floor: 3 })).toBe("Hasta que se confirmen 3 ofertas, las partes se calculan sobre toda la meta de efectivo, así que una parte puede subir a medida que se toman lotes.");
    expect(es._(id("confirmed"), { floor: 1 })).toBe("Hasta que se confirme 1 oferta, las partes se calculan sobre toda la meta de efectivo, así que una parte puede subir a medida que se toman lotes.");
    expect(es._(id("shortlisted"), { floor: 5 })).toBe("Hasta que se preseleccionen 5 ofertas, las partes se calculan sobre toda la meta de efectivo, así que una parte puede subir a medida que se toman lotes.");
  });
});

describe("walk 4: W30 and W31 in Spanish", () => {
  it("reads both lines from the catalog fragment", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const said = (message: string, context: string) => catalog[generateMessageId(message, context)]?.translation;
    expect(said("Choose a role to see what it counts toward your place.", "crowdpool builder: a role part with no role chosen yet, walk W30")).toBe("Elija un rol para ver cuánto cuenta para su lugar.");
    expect(said("Show my name on the public list of co-founders. Amounts are never shown beside a name.", "crowdpool status: the name tick once the offer is confirmed, walk W31")).toBe("Mostrar mi nombre en la lista pública de cofundadores. Los montos nunca aparecen junto a un nombre.");
  });
});

describe("K41 d: the not-mine door in Spanish", () => {
  it("reads the door, its question and each refusal from the catalog fragment", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const said = (message: string, context: string) => catalog[generateMessageId(message, context)]?.translation;
    expect(said("This is not my payment", "crowdpool not mine: the door beside the yes, K41 d")).toBe("Este no es mi pago");
    expect(said("Tell the stewards it is not mine", "crowdpool not mine: send, K41 d")).toBe("Decir a los custodios que no es mío");
    expect(said("This payment is already confirmed, so only a steward can decline it now. Reply to the stewards' email to tell them it is not yours.", "crowdpool not mine: refused, already confirmed, K41 d")).toBe(
      "Este pago ya está confirmado, así que ahora solo un custodio puede rechazarlo. Responda al correo de los custodios para decirles que no es suyo.",
    );
    expect(said("You told the stewards this payment record is not yours, so it does not count. If you did pay, a steward can record your payment again.", "crowdpool not mine: a delivery whose record was disowned, K39 e and K41 c")).toBe(
      "Usted dijo a los custodios que este registro de pago no es suyo, así que no cuenta. Si usted sí pagó, un custodio puede registrar su pago de nuevo.",
    );
  });
});

describe("K44 b: nothing that counts reads 0", () => {
  it("writes a figure above 0 and under one whole unit with its cents, down or up", () => {
    expect(moneyMinor(50, "USD")).toBe("$0.50");
    expect(moneyMinor(1, "USD")).toBe("$0.01");
    expect(moneyMinor(99, "USD")).toBe("$0.99");
    expect(moneyNeeded(50, "USD")).toBe("$0.50");
  });
  it("leaves 0, one whole unit and more as W29 writes them", () => {
    expect(moneyMinor(0, "USD")).toBe("$0");
    expect(moneyMinor(100, "USD")).toBe("$1");
    expect(moneyMinor(150, "USD")).toBe("$1");
    expect(moneyNeeded(150, "USD")).toBe("$2");
  });
  it("a currency with no minor unit has nothing under one unit", () => {
    expect(moneyMinor(1, "JPY")).toBe(moneyNeeded(1, "JPY"));
    expect(moneyMinor(1, "JPY")).not.toMatch(/\./);
  });
  it("the hold on cash of 0 reads in Spanish (K44 a)", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    expect(catalog[generateMessageId("Write an amount above 0, or remove cash.", "crowdpool builder: Send waits while cash is 0, K44 a")]?.translation).toBe("Escriba un monto mayor que 0, o quite el efectivo.");
  });
});

describe("K44 a: ENGINE's CASH_AMOUNT_ZERO (077ca67c)", () => {
  it("is one of ENGINE's codes, said with the builder's own next step", () => {
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    en.activate("en");
    expect(routeCodeOf("CASH_AMOUNT_ZERO")).toBe("CASH_AMOUNT_ZERO");
    expect(routeWordsFor(en, "CASH_AMOUNT_ZERO")).toBe("Cash of 0 cannot be sent, so nothing changed. Write an amount above 0, or remove cash.");
  });
  it("reads in Spanish from the catalog fragment", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    expect(catalog[generateMessageId("Cash of 0 cannot be sent, so nothing changed. Write an amount above 0, or remove cash.", "crowdpool: server answer, cash of 0, K44 a")]?.translation).toBe(
      "El efectivo de 0 no se puede enviar, así que nada cambió. Escriba un monto mayor que 0, o quite el efectivo.",
    );
  });
});

describe("R51: choosing a lot from the campaign page", () => {
  it("the builder's address asks for a category, and only one the campaign lists, by lots, is taken", () => {
    expect(categoryHref("/crowdpool/v/offer", "cat a/1")).toBe("/crowdpool/v/offer?category=cat%20a%2F1");
    expect(askedCategory("?category=cat-b", lots)).toBe("cat-b");
    expect(askedCategory("?category=cat-nowhere", lots)).toBeNull();
    expect(askedCategory("", lots)).toBeNull();
    expect(askedCategory("?category=cat-b", { ...lots, mode: "seats" })).toBeNull();
  });
  it("reads in Spanish from the catalog fragment", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const said = (message: string, context: string) => catalog[generateMessageId(message, context)]?.translation;
    expect(said("Choose your lot", "crowdpool campaign: the ask by lots, each category a choice, R51")).toBe("Elija su lote");
    expect(said("Choose {0}, {figure}", "crowdpool campaign: a category card's name, opens the builder with it chosen, R51")).toBe("Elija {0}, {figure}");
  });
});

describe("K46: the TEST mark and its words", () => {
  it("is the contract's isTestCampaign on the settings the page runs on, and only true marks it (v1.2.14, ENGINE 93e3faff)", () => {
    const read = (r: ReturnType<typeof fixtureEngineCampaign>) => toCampaignRead(r);
    // As ENGINE serves them (b5f21686): a marked campaign's settings carry test: true beside a top-level true; a real
    // campaign's settings carry no mark at all, beside a top-level false.
    const marked = fixtureEngineCampaign({ settings: { test: true } });
    expect(marked.test).toBe(true);
    expect(read(marked).campaign.test).toBe(true);
    const real = fixtureEngineCampaign();
    expect(real.settings && "test" in real.settings).toBe(false);
    expect(real.test).toBe(false);
    expect(read(real).campaign.test).toBe(false);
    for (const v of [false, "true", 1, null, undefined]) expect(read(fixtureEngineCampaign({ settings: { test: v as never } })).campaign.test).toBe(false);
  });
  it("sizes the word by its length so it stays whole once turned: TEST at 30vw, PRUEBA at 22vw, never over 16rem", () => {
    expect(testBannerFontSize("TEST")).toBe("min(30vw, 16rem)");
    expect(testBannerFontSize("PRUEBA")).toBe("min(22vw, 16rem)");
    expect(testBannerFontSize("")).toBe("min(30vw, 16rem)");
  });
  it("is faint enough to read through and plain enough to read: 0.14, at weight 800 (the lead, 27 Dec 2026: 'a little less obnoxious')", () => {
    expect(TEST_BANNER_STYLE).toEqual({ fontWeight: 800, transform: "rotate(-30deg)", opacity: 0.14, whiteSpace: "nowrap" });
    // The word is drawn ON TOP of the page in the accent, so its opacity tints the text it crosses and the ground under
    // that text alike. Measured on the platform's two palettes (index.css, THE MODE PALETTES), as WCAG measures a pair.
    const css = readFileSync(path.resolve(__dirname, "../../index.css"), "utf8");
    const from = css.indexOf(":root {", css.indexOf("THE MODE PALETTES"));
    const pal: Record<string, string> = {};
    for (const line of css.slice(from, css.indexOf("\n}", from)).split("\n")) {
      const m = /^\s*--pal-([a-z-]+):\s*(#[0-9a-f]{6})\s*;/i.exec(line);
      if (m) pal[m[1]] = m[2].toLowerCase();
    }
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const under = (word: string, hex: string, a: number) => `#${channels(hex).map((v, i) => Math.round(channels(word)[i] * a + v * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
    const surfaces = ["ground", "panel", "panel-raised"];
    /** The lowest ratio the word leaves a line of text, and the lowest ratio the word itself has against a surface. */
    const measured = (mode: "day" | "night", a: number, inks: string[]) => {
      const c = (role: string) => {
        if (!pal[`${mode}-${role}`]) throw new Error(`index.css's palette has no --pal-${mode}-${role}`);
        return pal[`${mode}-${role}`];
      };
      const word = c("accent");
      return {
        text: Math.min(...surfaces.flatMap((s) => inks.map((ink) => contrastRatio(under(word, c(ink), a), under(word, c(s), a))))),
        word: Math.min(...surfaces.map((s) => contrastRatio(under(word, c(s), a), c(s)))),
      };
    };
    const INKS = ["ink", "ink-dim", "accent"]; // the title, the body, the chip, a lot's name and its price, a link
    for (const mode of ["day", "night"] as const) {
      const now = measured(mode, TEST_BANNER_STYLE.opacity, INKS);
      // Quiet: every one of those lines keeps the 4.5 to 1 a line of text wants, under the word, on every surface.
      expect(now.text, `${mode}: text under the word`).toBeGreaterThanOrEqual(4.5);
      // Plain: the word still stands off every surface. 1.2 is a judgment from the page at 390px and 1440px, where
      // 0.14 is read at a glance and 0.10 loses its first letters on a dark panel; it is not a standard's number.
      expect(now.word, `${mode}: the word against its ground`).toBeGreaterThanOrEqual(1.2);
    }
    // On the palettes of 27 Dec 2026 the two halves bound the number from both sides: at 0.16 quiet text on a light
    // tile reads 4.45, and at 0.10 the word stands 1.15 off a light page. At 0.3, where it was, those lines read 3.6.
    // Stated, so nobody reads the 4.5 above as every pair: held green and an error on a dark tile sit a little under
    // it (4.3 and 4.2 on those palettes, from 3.1 and 3.0 at 0.3), and they are held here to 4.
    for (const mode of ["day", "night"] as const) expect(measured(mode, TEST_BANNER_STYLE.opacity, ["living", "warn"]).text, `${mode}: held green and an error under the word`).toBeGreaterThanOrEqual(4);
  });
  it("reads in Spanish from the catalog fragment: PRUEBA, and the line for screen readers", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const said = (message: string, context: string) => catalog[generateMessageId(message, context)]?.translation;
    expect(said("TEST", "crowdpool: the word across a TEST campaign's pages, K46")).toBe("PRUEBA");
    expect(said("TEST", "crowdpool list: the mark beside a TEST campaign, K46")).toBe("PRUEBA");
    expect(said("This is a test campaign.", "crowdpool: said once to screen readers on a TEST campaign's pages, K46")).toBe("Esta es una campaña de prueba.");
  });
});

describe("K47: ENGINE's CAMPAIGN_GONE and OFFER_GONE (6957d758)", () => {
  it("are ENGINE's codes, each with its sentence and where to go next", () => {
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    en.activate("en");
    expect(routeCodeOf("CAMPAIGN_GONE")).toBe("CAMPAIGN_GONE");
    expect(routeCodeOf("OFFER_GONE")).toBe("OFFER_GONE");
    expect(routeWordsFor(en, "CAMPAIGN_GONE")).toBe("This campaign is no longer here, so nothing was saved. Go back to the campaigns to see what is open.");
    expect(routeWordsFor(en, "OFFER_GONE")).toBe("This offer is no longer here, so nothing was saved. Go back to the campaign to make a new one.");
  });
  it("read in Spanish from the catalog fragment", async () => {
    const dir = path.resolve(__dirname, "../../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const said = (message: string, context: string) => catalog[generateMessageId(message, context)]?.translation;
    expect(said("This campaign is no longer here, so nothing was saved. Go back to the campaigns to see what is open.", "crowdpool: server answer, the campaign was removed while the press waited, K47")).toBe(
      "Esta campaña ya no está aquí, así que no se guardó nada. Vuelva a las campañas para ver cuáles están abiertas.",
    );
    expect(said("This offer is no longer here, so nothing was saved. Go back to the campaign to make a new one.", "crowdpool: server answer, the offer was removed while the press waited, K47")).toBe(
      "Esta oferta ya no está aquí, así que no se guardó nada. Vuelva a la campaña para hacer una nueva.",
    );
    expect(said("See the campaigns", "crowdpool builder: after the campaign was removed, K47")).toBe("Ver las campañas");
  });
});
