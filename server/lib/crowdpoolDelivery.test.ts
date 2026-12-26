/**
 * Deliveries and tokens (tasks.md ENGINE-10). Each law in crowdpoolDelivery.ts's header has a case here, named by
 * its number, and every database assertion reads the LEDGER itself (`token_ledger`), never only a return value.
 *
 * The delivery store is an in-memory stand-in for ENGINE's repo, and `money_in` a stand-in for the economics lane's
 * seam that keeps its two load-bearing rules (one record per receipt; the sign-off is never the person and not the
 * recorder). The ledger, the token registry, the launch gate and `postOwedOn` are the real ones on a scratch schema.
 * Exactly-once does not lean on the store: it is the ledger's unique key under `deliveryKey`, which is why L1's case
 * presses the same delivery three ways.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asIfBeforeLaunch, provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { balanceOf, loadTokenRegistry, memberAccount, tokenDef } from "./ledger";
import { EARNED_EQUITY, faucetFor, villageId } from "./economy";
import { seedEconomy } from "./economySeed";
import {
  MONEY_IN_BUSY,
  MONEY_IN_KINDS,
  CASH_CHANNELS,
  MONEY_IN_DECLINED,
  MONEY_IN_DISOWNED,
  MONEY_IN_RACE_TRIES,
  MONEY_IN_REVERSED,
  ROLE_PERIOD_SOURCE,
  assertPostable,
  confirmStep,
  mayRecordAgain,
  issueConfirmedDelivery,
  healMoneyInIssued,
  issuePlan,
  moneyInIssued,
  moneyInReversed,
  moneyInSeamFrom,
  personSaysYes,
  pressDeliveryKey,
  saySaidDelivered,
  secondKeyWaits,
  setDeliveryPaused,
  signOffDelivery,
  throughMoneyIn,
  type DeliveryDeps,
  type DeliveryFacts,
  type DeliveryOutcome,
  type DeliveryStore,
  type IssueContext,
  type MoneyInRecordInput,
  type MoneyInSeam,
  type IssuedFor,
  type SecondKeyCandidate,
  type SecondKeyRecord,
} from "./crowdpoolDelivery";
import { TEST_CAMPAIGN, TEST_REFUSAL } from "./crowdpoolTestMark";
import { DELIVERY_SOURCE, EARNED_EQUITY_TOKEN, carryRateKey, deliveryKey, deliveryState, type CarryState, type PartKind } from "../../shared/crowdpool";

const facts = (over: Partial<DeliveryFacts> = {}): DeliveryFacts => ({
  id: "dl-1",
  partId: "pt-1",
  offerId: "of-1",
  campaignId: "camp-1",
  kind: "role",
  dueOn: "2027-01-31",
  valueMinor: 150_000,
  recipientUserId: "u-maker",
  offerPeople: ["u-maker"],
  offerEmailKeys: ["maker@examples.invalid"],
  offerConfirmed: true,
  offerHasRole: true,
  confirmedBy: null,
  confirmedAt: null,
  secondKeyBy: null,
  receivedOn: null,
  saidAt: null,
  pausedAt: null,
  issuedAt: null,
  moneyInId: null,
  ...over,
});

const CTX: IssueContext = { campaignId: "camp-1", currency: "USD", tokensPerUnit: 1, moneyInBuilt: false };
const TODAY = "2027-02-10";
const WORK: PartKind[] = ["role", "knowledge", "connections", "other"];

describe("the first key (L5, L7, L11)", () => {
  it("one key settles every kind; cash and goods are the ones that go through money_in", () => {
    expect([...MONEY_IN_KINDS].sort()).toEqual(["cash", "equipment", "land", "materials"]);
    for (const kind of WORK) expect(throughMoneyIn(kind), kind).toBe(false);
    for (const kind of [...WORK, ...MONEY_IN_KINDS]) {
      expect(confirmStep(facts({ kind }), "u-steward", { today: TODAY, receivedOn: "2027-02-01", channel: "bank" }), kind).toEqual({ ok: true });
    }
  });

  it("K58 point 5 (F23): cash names how it arrived, one money_in records cash on, or nothing is confirmed; goods and work need none", () => {
    const cash = facts({ kind: "cash" });
    for (const channel of [undefined, null, "", "other", "carrier-pigeon"]) {
      expect(confirmStep(cash, "u-a", { today: TODAY, receivedOn: TODAY, channel }), String(channel)).toEqual({ ok: false, code: "CHANNEL_INVALID" });
    }
    for (const channel of CASH_CHANNELS) expect(confirmStep(cash, "u-a", { today: TODAY, receivedOn: TODAY, channel }), channel).toEqual({ ok: true });
    expect([...CASH_CHANNELS].sort()).toEqual(["bank", "card", "cash", "zeffy"]);
    for (const kind of [...WORK, "equipment", "land", "materials"] as PartKind[]) expect(confirmStep(facts({ kind }), "u-a", { today: TODAY, receivedOn: TODAY }), kind).toEqual({ ok: true });
  });

  it("L7: nobody gives a key on their own offer, holder, maker or anybody it names, and a press names who pressed", () => {
    expect(confirmStep(facts(), "u-maker", { today: TODAY })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    // A household: the part is held by one member; the maker and the other member are refused too (K6).
    const household = facts({ recipientUserId: "u-holder", offerPeople: ["u-maker", "u-holder", "u-partner"] });
    for (const who of ["u-holder", "u-maker", "u-partner"]) expect(confirmStep(household, who, { today: TODAY }), who).toEqual({ ok: false, code: "OWN_DELIVERY" });
    expect(confirmStep(household, "u-steward", { today: TODAY })).toEqual({ ok: true });
    expect(confirmStep(facts(), "", { today: TODAY })).toEqual({ ok: false, code: "NO_ACTOR" });
  });

  it("L5: cash is confirmed only with the day it arrived, a real day, never after the village's today", () => {
    const cash = facts({ kind: "cash" });
    expect(confirmStep(cash, "u-a", { today: TODAY })).toEqual({ ok: false, code: "RECEIVED_ON_REQUIRED" });
    expect(confirmStep(cash, "u-a", { today: TODAY, receivedOn: "2027-02-11" })).toEqual({ ok: false, code: "RECEIVED_ON_INVALID" });
    expect(confirmStep(cash, "u-a", { today: TODAY, receivedOn: "2027-02-30" })).toEqual({ ok: false, code: "RECEIVED_ON_INVALID" });
    expect(confirmStep(cash, "u-a", { today: TODAY, receivedOn: TODAY, channel: "bank" })).toEqual({ ok: true });
  });

  it("K6's fallback: with no other holder off the offer, the act takes the member notice, never a refusal for ever", () => {
    const household = facts({ recipientUserId: "u-holder", offerPeople: ["u-maker", "u-holder"] });
    // The village's only steward is the maker: the notice.
    expect(confirmStep(household, "u-maker", { today: TODAY, holders: ["u-maker"] })).toEqual({ ok: false, code: "NOTICE_REQUIRED" });
    // Every holder is on the offer: still the notice.
    expect(confirmStep(household, "u-maker", { today: TODAY, holders: ["u-maker", "u-holder"] })).toEqual({ ok: false, code: "NOTICE_REQUIRED" });
    // Another holder exists off the offer: they act, so this press is refused.
    expect(confirmStep(household, "u-maker", { today: TODAY, holders: ["u-maker", "u-steward"] })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    // Nobody said who else could act: refused, the safe answer.
    expect(confirmStep(household, "u-maker", { today: TODAY })).toEqual({ ok: false, code: "OWN_DELIVERY" });
  });

  it("K6, K10: a steward whose verified address is the offer's own is refused, whatever the case, with or without an account link", () => {
    const f = facts({ recipientUserId: null, offerPeople: [] });
    expect(confirmStep(f, "u-steward", { today: TODAY, byEmailKeys: [" Maker@Examples.Invalid "] })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    expect(confirmStep(f, "u-steward", { today: TODAY, byEmailKeys: ["other@examples.invalid"] })).toEqual({ ok: true });
    // ADV at 13c27d1b: EVERY address the presser holds counts, a second proved address never hides the account's own.
    expect(confirmStep(f, "u-steward", { today: TODAY, byEmailKeys: ["second@examples.invalid", "maker@examples.invalid"] })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    expect(confirmStep(f, "u-steward", { today: TODAY, byEmailKeys: [null, ""] })).toEqual({ ok: true });
    expect(confirmStep(f, "u-steward", { today: TODAY })).toEqual({ ok: true });
  });

  it("K26: an address names its person, so no covered spelling of the steward's own address lets them press their own offer (ADV 908e04f)", () => {
    const own = (offerAddress: string, presserAddress: string) =>
      confirmStep(facts({ recipientUserId: null, offerPeople: [], offerEmailKeys: [offerAddress] }), "u-steward", { today: TODAY, byEmailKeys: [presserAddress] });
    const refused = { ok: false, code: "OWN_DELIVERY" };
    // The offer made from a form of the steward's address, the steward pressing with their own.
    expect(own("sam+cp@examples.invalid", "sam@examples.invalid")).toEqual(refused);
    expect(own("sam+a+b@examples.invalid", "sam@examples.invalid")).toEqual(refused);
    expect(own("sam\uFF0Bcp\uFF20examples.invalid", "sam@examples.invalid")).toEqual(refused);
    expect(own("sam@examples.invalid.", "sam@examples.invalid")).toEqual(refused);
    expect(own("sam@b\u00fccher.example", "sam@xn--bcher-kva.example")).toEqual(refused);
    // The steward's own address carrying the +tag.
    expect(own("sam@examples.invalid", "sam+cp@examples.invalid")).toEqual(refused);
    // Somebody else is still somebody else.
    expect(own("sam+cp@examples.invalid", "samuel@examples.invalid")).toEqual({ ok: true });
    expect(own("sam@examples.invalid", "sam@other.invalid")).toEqual({ ok: true });
  });

  it("L13: tokens only for an offer its person confirmed", () => {
    expect(confirmStep(facts({ offerConfirmed: false }), "u-steward", { today: TODAY })).toEqual({ ok: false, code: "OFFER_NOT_CONFIRMED" });
  });

  it("K61: a role period is confirmed from its due day, which is its end; anything else may arrive early", () => {
    const next = { dueOn: "2027-12-31" };
    expect(confirmStep(facts({ kind: "role", ...next }), "u-steward", { today: TODAY })).toEqual({ ok: false, code: "NOT_DUE" });
    expect(confirmStep(facts({ kind: "role", dueOn: TODAY }), "u-steward", { today: TODAY })).toEqual({ ok: true });
    for (const kind of ["cash", "equipment", "land", "materials", "knowledge", "connections", "other"] as PartKind[]) expect(confirmStep(facts({ kind, ...next }), "u-steward", { today: TODAY, receivedOn: TODAY, channel: "bank" }), kind).toEqual({ ok: true });
    // Its own refusals come first, so nobody learns a date from a press that was never theirs.
    expect(confirmStep(facts({ kind: "role", ...next }), "u-maker", { today: TODAY })).toEqual({ ok: false, code: "OWN_DELIVERY" });
  });

  it("J2: on an offer withdrawn after it was confirmed, nothing new is confirmed and no ended record is made afresh; what stood is already confirmed", () => {
    const cash = facts({ kind: "cash", offerStands: false });
    const press = { today: TODAY, receivedOn: TODAY, channel: "bank" };
    expect(confirmStep(cash, "u-steward", press)).toEqual({ ok: false, code: "OFFER_NOT_CONFIRMED" });
    for (const endedRecord of ["declined", "disowned", "reversed"] as const) {
      const ended = { ...cash, confirmedAt: new Date(), moneyInId: "mi-1", endedRecord };
      expect(confirmStep(ended, "u-steward", press), endedRecord).toEqual({ ok: false, code: "OFFER_NOT_CONFIRMED" });
      expect(confirmStep({ ...ended, offerStands: true }, "u-steward", press), endedRecord).toEqual({ ok: true });
    }
    expect(confirmStep({ ...cash, confirmedAt: new Date() }, "u-steward", press)).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
  });

  it("L11: a confirmed delivery cannot be confirmed again, and a paused one waits until it is resumed", () => {
    expect(confirmStep(facts({ confirmedAt: new Date() }), "u-a", { today: TODAY })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    expect(confirmStep(facts({ pausedAt: new Date() }), "u-a", { today: TODAY })).toEqual({ ok: false, code: "PAUSED" });
    expect(deliveryState({ dueOn: "2026-01-01", saidDelivered: false, confirmed: false, paused: true }, TODAY, 30)).toBe("paused");
    expect(deliveryState({ dueOn: "2026-01-01", saidDelivered: false, confirmed: false, paused: false }, TODAY, 30)).toBe("behind");
  });
});

describe("what a confirmed delivery earns (L1 to L4, L8, L10)", () => {
  it("L1, L2: work posts Earned Equity from its own faucet under the delivery's one key", () => {
    for (const kind of WORK) {
      const plan = issuePlan(facts({ kind }), CTX, 2);
      expect(plan.kind, kind).toBe("post");
      if (plan.kind !== "post") continue;
      expect(plan.posting.tokenSlug).toBe(EARNED_EQUITY_TOKEN);
      expect(plan.posting.idempotencyKey).toBe(deliveryKey("of-1", "pt-1", "dl-1"));
      // K5: a role period is work under its own source; other help keeps the contract's delivery source.
      expect(plan.posting.source).toBe(kind === "role" ? ROLE_PERIOD_SOURCE : DELIVERY_SOURCE);
      // $1,500.00 at 1 token per $1, at two decimals here: 150000 minor units.
      expect(plan.posting.units).toBe(150_000);
      expect(() => assertPostable(plan.posting)).not.toThrow();
    }
    // At the registry's real scale for a fresh village (0 decimals), the same delivery is 1500 units.
    const whole = issuePlan(facts(), CTX, 0);
    expect(whole.kind === "post" && whole.posting.units).toBe(1500);
  });

  it("L2: refuses any posting that is not Earned Equity from its faucet, before the ledger is asked", () => {
    const plan = issuePlan(facts(), CTX, 2);
    if (plan.kind !== "post") throw new Error("expected a post");
    for (const tokenSlug of ["equity", "gratitude", "village-voice", "invested-equity", "credits"]) {
      expect(() => assertPostable({ ...plan.posting, tokenSlug }), tokenSlug).toThrow();
    }
    expect(() => assertPostable({ ...plan.posting, from: "sys:mint" })).toThrow();
    expect(() => assertPostable({ ...plan.posting, source: "investment" })).toThrow();
    expect(() => assertPostable({ ...plan.posting, units: 0 })).toThrow();
    expect(EARNED_EQUITY).toBe(EARNED_EQUITY_TOKEN);
  });

  it("L3, L4: while money_in is not wired, cash and goods are owed under money-in-unbuilt alone, never a legal hold, and never posted", () => {
    expect(issuePlan(facts({ kind: "cash", receivedOn: "2027-02-03" }), CTX, 2)).toEqual({ kind: "owe", units: 150_000, reasons: ["money-in-unbuilt"], countsFrom: "2027-02-03" });
    for (const kind of ["equipment", "land", "materials"] as PartKind[]) {
      expect(issuePlan(facts({ kind, confirmedAt: new Date("2027-02-04T10:00:00Z") }), CTX, 2), kind).toEqual({ kind: "owe", units: 150_000, reasons: ["money-in-unbuilt"], countsFrom: "2027-02-04" });
    }
  });

  it("L3, L5: once money_in is wired, cash and goods go to it with the campaign's earmark, dated by the day they arrived", () => {
    const wired = { ...CTX, moneyInBuilt: true };
    expect(issuePlan(facts({ kind: "cash", receivedOn: "2027-01-20", confirmedAt: new Date("2027-02-09T15:00:00Z") }), wired, 2)).toEqual({
      kind: "money-in", recordKind: "contribution", form: "cash", earmark: "campaign:camp-1", units: 150_000, countsFrom: "2027-01-20",
    });
    expect(issuePlan(facts({ kind: "land", confirmedAt: new Date("2027-02-09T15:00:00Z") }), wired, 2)).toMatchObject({ kind: "money-in", form: "goods", countsFrom: "2027-02-09" });
    // money_in records nothing with a blank rate or for someone with no account: owed, and says which.
    expect(issuePlan(facts({ kind: "land" }), { ...wired, tokensPerUnit: null }, 2)).toMatchObject({ kind: "owe", reasons: ["rate-unset"] });
    expect(issuePlan(facts({ kind: "land", recipientUserId: null }), wired, 2)).toMatchObject({ kind: "owe", reasons: ["no-account"] });
  });

  it("L8, L10: a blank rate and a person with no account leave work owed, and say which", () => {
    expect(issuePlan(facts(), { ...CTX, tokensPerUnit: null }, 2)).toMatchObject({ kind: "owe", units: null, reasons: ["rate-unset"] });
    expect(issuePlan(facts({ recipientUserId: null }), CTX, 2)).toMatchObject({ kind: "owe", units: 150_000, reasons: ["no-account"] });
  });

  it("a value the floor takes to nothing issues nothing now, and carries all of it", () => {
    expect(issuePlan(facts({ valueMinor: 0 }), CTX, 2)).toEqual({ kind: "nothing", carryOut: { paidMinor: 0, issuedUnits: 0 } });
    // $0.50 at 1 token per $1, whole units: nothing now, the 50 cents counted as paid for the next posting.
    expect(issuePlan(facts({ valueMinor: 50 }), CTX, 0)).toEqual({ kind: "nothing", carryOut: { paidMinor: 50, issuedUnits: 0 } });
  });

  it("the carry: two running totals, so each posting issues what the whole is worth less what was issued, and none is ever lost", () => {
    const first = issuePlan(facts({ valueMinor: 1550 }), CTX, 0);
    expect(first.kind === "post" && [first.posting.units, first.carryOut]).toEqual([15, { paidMinor: 1550, issuedUnits: 15 }]);
    const second = issuePlan(facts({ valueMinor: 1550 }), CTX, 0, first.kind === "post" ? first.carryOut : undefined);
    expect(second.kind === "post" && [second.posting.units, second.carryOut]).toEqual([16, { paidMinor: 3100, issuedUnits: 31 }]);
  });

  it("the carry is exact at any rate (ADV's contract report 1): 100 periods of $0.34 at 3 per $1 issue 102 units, not 100", () => {
    let carry = { paidMinor: 0, issuedUnits: 0 };
    let issued = 0;
    for (let i = 0; i < 100; i += 1) {
      const p = issuePlan(facts({ valueMinor: 34 }), { ...CTX, tokensPerUnit: 3 }, 0, carry);
      if (p.kind === "post") issued += p.posting.units;
      if (p.kind !== "post" && p.kind !== "nothing") throw new Error(`unexpected ${p.kind}`);
      carry = p.carryOut;
    }
    expect(issued).toBe(102);
    expect(carry).toEqual({ paidMinor: 3400, issuedUnits: 102 });
  });

  it("the carry is exact at a rate only a fraction holds (v1.2.4): seven periods of $1.00 at 5 tokens per 7 units issue 5, never 4 or 6", () => {
    let carry = { paidMinor: 0, issuedUnits: 0 };
    let issued = 0;
    for (let i = 0; i < 7; i += 1) {
      const p = issuePlan(facts({ valueMinor: 100 }), { ...CTX, tokensPerUnit: { numerator: 5, denominator: 7 } }, 0, carry);
      if (p.kind !== "post" && p.kind !== "nothing") throw new Error(`unexpected ${p.kind}`);
      if (p.kind === "post") issued += p.posting.units;
      carry = p.carryOut;
    }
    expect(issued).toBe(5);
    expect(carry).toEqual({ paidMinor: 700, issuedUnits: 5 });
    expect(carryRateKey({ numerator: 10, denominator: 14 })).toBe("5/7");
  });

  it("$100.00 at 16.06 per $1 issues 1,606, never 1,605 (ADV at cc962a62, closed by the exact rate of v1.2.4)", () => {
    // A role period: Earned Equity posted by FLOW, through its carry, keyed by the exact rate 803/50.
    const role = issuePlan(facts({ valueMinor: 10_000 }), { ...CTX, tokensPerUnit: 16.06 }, 0);
    expect(role.kind === "post" && [role.posting.units, role.carryOut]).toEqual([1606, { paidMinor: 10_000, issuedUnits: 1606 }]);
    expect(carryRateKey(16.06)).toBe("803/50");
    // Cash: what FLOW hands money_in for the same $100.00 at the same rate.
    const cash = issuePlan({ ...facts({ valueMinor: 10_000 }), kind: "cash", receivedOn: "2027-02-01" }, { ...CTX, moneyInBuilt: true, tokensPerUnit: 16.06 }, 0);
    expect(cash).toMatchObject({ kind: "money-in", units: 1606 });
  });

  it("work past a safe integer (v1.2.5): the refusal is read first, the value stays owed with its reason, never planned as 'nothing'", () => {
    // A carry so large the next total would pass 2^53: the contract refuses, and the plan never reads its 0 units as done.
    const huge = { paidMinor: Number.MAX_SAFE_INTEGER, issuedUnits: 0 };
    const plan = issuePlan(facts({ valueMinor: 100 }), CTX, 0, huge);
    expect(plan).toEqual({ kind: "owe", units: null, reasons: ["past-safe-integer"], countsFrom: null });
    expect(plan.kind).not.toBe("nothing");
  });

  it("cash past a safe integer (v1.2.5): owed with its reason, units null, never the contract's string in a units field", () => {
    // A value whose units at six token decimals pass 2^53. Never confused with a blank rate.
    const cash = { ...facts(), kind: "cash" as const, receivedOn: "2027-02-01", valueMinor: 9_000_000_000_000_000 };
    const plan = issuePlan(cash, { ...CTX, moneyInBuilt: true }, 6);
    expect(plan).toMatchObject({ kind: "owe", units: null, reasons: ["past-safe-integer"] });
    expect(plan.kind === "owe" && typeof plan.units).not.toBe("string");
    expect(issuePlan(cash, { ...CTX, moneyInBuilt: true, tokensPerUnit: null }, 6)).toMatchObject({ kind: "owe", reasons: ["rate-unset"] });
  });

  it("K7: cash on an offer with no role earns nothing here and says why; goods from one go to money_in as an investment", () => {
    const noRole = facts({ offerHasRole: false });
    expect(issuePlan({ ...noRole, kind: "cash", receivedOn: "2027-02-01" }, { ...CTX, moneyInBuilt: true }, 0)).toMatchObject({ kind: "owe", reasons: ["refused"], refusal: "CASH_NEEDS_ROLE" });
    const day = new Date("2027-02-05T10:00:00Z");
    expect(issuePlan({ ...noRole, kind: "land", confirmedAt: day }, { ...CTX, moneyInBuilt: true }, 0)).toMatchObject({ kind: "money-in", recordKind: "investment", form: "goods" });
    expect(issuePlan({ ...facts(), kind: "land", confirmedAt: day }, { ...CTX, moneyInBuilt: true }, 0)).toMatchObject({ kind: "money-in", recordKind: "contribution" });
  });

  it("L3, R31: the adapter tells money_in a co-founder's money is a contribution, its receipt the delivery itself", async () => {
    const seen: any[] = [];
    const seam = moneyInSeamFrom({} as any, {
      async recordMoneyIn(_p, input) { seen.push(input); return { ok: true, record: { id: "mi-1" } }; },
      async confirmMoneyIn(_p, input) { seen.push(input); return { ok: true }; },
      async signOffMoneyIn(_p, input) { seen.push(input); return { ok: true, issued: true }; },
      async issueMoneyIn(_p, id) { seen.push({ issue: id }); return { ok: false, code: "wrong_state", error: "not signed off" }; },
    });
    const input: MoneyInRecordInput = { kind: "contribution", deliveryId: "dl-9", offerId: "of-9", campaignId: "camp-1", earmark: "campaign:camp-1", form: "cash", amountMinor: 500, currency: "USD", channel: "bank", receivedOn: "2027-02-01", tokensPerUnit: 1, userId: "u-1", recordedBy: "u-a" };
    expect(await seam.record(input)).toEqual({ ok: true, moneyInId: "mi-1" });
    expect(seen[0]).toMatchObject({ kind: "contribution", form: "cash", receiptRef: "crowdpool:delivery:dl-9", earmark: "campaign:camp-1", receivedOn: "2027-02-01", recordedBy: "u-a" });
    // ADV round 2, finding 3: the delivery travels as money_in's deliveryRef (ECON's field), so money_in holds one record
    // per delivery on any channel.
    expect(seen[0].deliveryRef).toBe("dl-9");
    expect(await seam.signOff({ moneyInId: "mi-1", signerId: "u-b", signoffHolders: ["u-a", "u-b"] })).toEqual({ ok: true, issued: true });
    expect(seen[1]).toEqual({ id: "mi-1", signerId: "u-b", signoffHolders: ["u-a", "u-b"] });
    // The kind is passed through, never defaulted: an investment would arrive as one, and nothing makes one up.
    await seam.record({ ...input, kind: "investment" });
    expect(seen[2]).toMatchObject({ kind: "investment" });
    expect(await seam.personYes({ moneyInId: "mi-1", userId: "u-1", fingerprint: "fp" })).toEqual({ ok: true });
    expect(seen[3]).toEqual({ id: "mi-1", userId: "u-1", fingerprint: "fp" });
    // money_in reads a TokenRate (ECON's K22): an exact fraction reaches it as the fraction, never rounded into a decimal.
    expect(await seam.record({ ...input, tokensPerUnit: { numerator: 5, denominator: 7 } })).toEqual({ ok: true, moneyInId: "mi-1" });
    expect(seen[seen.length - 1]).toMatchObject({ tokensPerUnit: { numerator: 5, denominator: 7 } });
  });
});

describe("the person's own \"I've delivered this\" (L14)", () => {
  // The press opens a transaction and the store stands in for ENGINE's table, so a connection that does nothing is all
  // it needs: what this proves is who may say it and what saying it changes, never the SQL.
  const quietPool = { getConnection: async () => ({ beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {}, query: async () => [{ affectedRows: 0 }, []] }) } as unknown as mysql.Pool;
  const at = new Date("2027-02-10T15:00:00Z");
  const said = (store: DeliveryStore): DeliveryDeps => ({ pool: quietPool, store, context: async () => ({ currency: "USD", tokensPerUnit: 1 }), moneyIn: null, now: () => at, today: () => TODAY });

  it("only the person the delivery pays says it, and anybody else meets the yes's NOT_YOURS", async () => {
    const store = memoryStore([facts({ id: "dl-s", kind: "cash" }), facts({ id: "dl-h", recipientUserId: null })]);
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-s", userId: "u-steward" })).toEqual({ ok: false, code: "NOT_YOURS" });
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-h", userId: "u-maker" })).toEqual({ ok: false, code: "NOT_YOURS" });
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-none", userId: "u-maker" })).toEqual({ ok: false, code: "NOT_FOUND" });
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-s", userId: "" })).toEqual({ ok: false, code: "NO_ACTOR" });
    expect(store.rows.get("dl-s")!.saidAt).toBeNull();
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-s", userId: "u-maker" })).toEqual({ ok: true, fresh: true });
    expect(store.rows.get("dl-s")!.saidAt).toEqual(at);
  });

  it("says it once, never after a steward's key, never on an offer its person did not confirm, and moves nothing else", async () => {
    const store = memoryStore([facts({ id: "dl-s" }), facts({ id: "dl-c", confirmedAt: at, confirmedBy: "u-steward" }), facts({ id: "dl-u", offerConfirmed: false })]);
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-s", userId: "u-maker" })).toEqual({ ok: true, fresh: true });
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-s", userId: "u-maker" })).toEqual({ ok: true, fresh: false });
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-c", userId: "u-maker" })).toEqual({ ok: true, fresh: false });
    expect(store.rows.get("dl-c")!.saidAt).toBeNull();
    expect(await saySaidDelivered(said(store), { deliveryId: "dl-u", userId: "u-maker" })).toEqual({ ok: false, code: "OFFER_NOT_CONFIRMED" });
    expect(store.rows.get("dl-u")!.saidAt).toBeNull();
    // Saying it is no key: nothing is confirmed, issued, owed or recorded in money_in.
    const r = store.rows.get("dl-s")!;
    expect([r.confirmedAt, r.confirmedBy, r.issuedAt, r.moneyInId]).toEqual([null, null, null, null]);
    expect(store.outcomes.size).toBe(0);
    expect(deliveryState({ dueOn: r.dueOn, saidDelivered: r.saidAt !== null, confirmed: r.confirmedAt !== null, paused: r.pausedAt !== null }, "2027-06-01", 30)).toBe("delivered");
  });
});

describe("the step after an issue (R19): after the commit, never inside it, and never the press's business", () => {
  // The sign-off needs no token registry, so its order is proved here with no database: a connection that writes
  // down what it was asked, and a money_in whose sign-off issues or waits on its notice.
  const log: string[] = [];
  const loggingPool = {
    getConnection: async () => ({ beginTransaction: async () => void log.push("begin"), commit: async () => void log.push("commit"), rollback: async () => void log.push("rollback"), release: () => {}, query: async () => [{ affectedRows: 0 }, []] }),
  } as unknown as mysql.Pool;
  const at = new Date("2027-02-10T15:00:00Z");
  const cash = (over: Partial<DeliveryFacts> = {}) => facts({ id: "dl-k2", kind: "cash", moneyInId: "mi-1", confirmedAt: at, confirmedBy: "u-steward", receivedOn: "2027-02-01", ...over });
  const signer = { deliveryId: "dl-k2", by: "u-signer", signoffHolders: ["u-signer", "u-other"] };
  const withStep = (store: DeliveryStore, issued: boolean, step: (e: IssuedFor) => Promise<unknown>): DeliveryDeps => ({
    pool: loggingPool,
    store,
    context: async () => ({ currency: "USD", tokensPerUnit: 1 }),
    moneyIn: { ...fakeMoneyIn().seam, signOff: async () => ({ ok: true, issued }) },
    now: () => at,
    today: () => TODAY,
    afterIssue: step,
  });

  it("a sign-off that issues hands the offer and its person to the step, once the transaction has committed", async () => {
    log.length = 0;
    const seen: IssuedFor[] = [];
    const r = await signOffDelivery(withStep(memoryStore([cash()]), true, async (e) => { log.push("step"); seen.push(e); }), signer);
    expect(r).toEqual({ ok: true, issued: true });
    // The checks commit, money_in is asked with nothing held, the delivery says so, and only then the step.
    expect(log).toEqual(["begin", "commit", "begin", "commit", "step"]);
    expect(seen).toEqual([{ offerId: "of-1", userId: "u-maker" }]);
  });

  it("nothing issued, nobody with an account, or a refusal: the step is never asked", async () => {
    const seen: IssuedFor[] = [];
    const step = async (e: IssuedFor) => void seen.push(e);
    // money_in signed it off into its notice window: no units yet, so no lease to try.
    expect(await signOffDelivery(withStep(memoryStore([cash()]), false, step), signer)).toEqual({ ok: true, issued: false });
    // The person has no account: nobody holds the units a lease would lock.
    expect(await signOffDelivery(withStep(memoryStore([cash({ recipientUserId: null })]), true, step), signer)).toEqual({ ok: true, issued: true });
    // Already signed off and issued: the press rolls back and nothing follows it.
    log.length = 0;
    expect(await signOffDelivery(withStep(memoryStore([cash({ secondKeyBy: "u-other", issuedAt: at })]), true, step), signer)).toEqual({ ok: false, code: "ALREADY_SIGNED_OFF" });
    expect(log).toEqual(["begin", "rollback"]);
    expect(seen).toEqual([]);
  });

  it("a step that fails never reaches the press: its units stand and the press answers as it would have", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const store = memoryStore([cash()]);
      const r = await signOffDelivery(withStep(store, true, async () => { throw new Error("the lease could not be read"); }), signer);
      expect(r).toEqual({ ok: true, issued: true });
      expect(store.rows.get("dl-k2")!.secondKeyBy).toBe("u-signer");
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("ADV round 3, fix wave 4: money_in's answer is the delivery's truth (K35 d), and a sign-off that stood issues on the next press (F3)", () => {
  const log: string[] = [];
  const loggingPool = {
    getConnection: async () => ({ beginTransaction: async () => void log.push("begin"), commit: async () => void log.push("commit"), rollback: async () => void log.push("rollback"), release: () => {}, query: async () => [{ affectedRows: 0 }, []] }),
  } as unknown as mysql.Pool;
  const at = new Date("2027-02-10T15:00:00Z");
  /** Earned Equity registered as a fresh village holds it (scale 0), without a database: the pure presses below need its scale. */
  const registerEarnedEquity = () =>
    loadTokenRegistry({ query: async () => [[{ slug: EARNED_EQUITY_TOKEN, name: "Earned Equity", description: null, kind: "equity", governance: "platform", transferable: 0, decimals: 0, active: 1, is_example: 0, expiry_policy: null }], []] } as unknown as mysql.Pool);
  const seamWith = (over: Partial<MoneyInSeam>): MoneyInSeam => ({ ...fakeMoneyIn().seam, ...over });
  const depsFor = (store: DeliveryStore, moneyIn: MoneyInSeam, tokensPerUnit = 2, step?: (e: IssuedFor) => Promise<unknown>): DeliveryDeps => ({
    pool: loggingPool, store, context: async () => ({ currency: "USD", tokensPerUnit }), moneyIn, now: () => at, today: () => TODAY, ...(step ? { afterIssue: step } : {}),
  });
  // $100.00 of cash: 200 units at the campaign's rate now (2 a dollar), 100 at the rate its first record was made with.
  const cashDue = (over: Partial<DeliveryFacts> = {}) => facts({ id: "dl-r3", kind: "cash", valueMinor: 10_000, ...over });

  it("finding 4: a repeat ask money_in answers with the first record and `differs`: the record's units stand, and the stewards see what differed", async () => {
    await registerEarnedEquity();
    const store = memoryStore([cashDue()]);
    const asked: MoneyInRecordInput[] = [];
    const seam = seamWith({ async record(i) { asked.push(i); return { ok: true, moneyInId: "mi-first", units: 100, differs: ["rate"] }; } });
    const r = await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" });
    expect(r).toMatchObject({ ok: true, outcome: { moneyInId: "mi-first", tokenUnits: 100, moneyInDiffers: ["rate"], holds: ["awaiting-money-in"] } });
    // FLOW asked at the rate as it is now, and kept money_in's answer, never its own 200.
    expect(asked).toHaveLength(1);
    expect(store.outcomes.get("dl-r3")).toMatchObject({ moneyInId: "mi-first", tokenUnits: 100, moneyInDiffers: ["rate"] });
  });

  it("finding 4, the control: a fresh record that differs in nothing carries money_in's units and no `differs`", async () => {
    await registerEarnedEquity();
    const store = memoryStore([cashDue()]);
    const seam = seamWith({ async record() { return { ok: true, moneyInId: "mi-fresh", units: 200 }; } });
    const r = await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" });
    expect(r).toMatchObject({ ok: true, outcome: { moneyInId: "mi-fresh", tokenUnits: 200 } });
    expect(store.outcomes.get("dl-r3")!.moneyInDiffers ?? []).toEqual([]);
  });

  it("K35 d: the adapter carries money_in's units and `differs` (plain words only), the sign-off's status, and the issue door", async () => {
    const seam = moneyInSeamFrom({} as any, {
      async recordMoneyIn() { return { ok: true, record: { id: "mi-1", units: 100 }, differs: ["rate", "rate", "amountMinor", "<b>x</b>", 7 as any] }; },
      async confirmMoneyIn() { return { ok: true }; },
      async signOffMoneyIn() { return { ok: true, issued: false, record: { status: "signed_off", issuedAt: null } }; },
      async issueMoneyIn(_p, id) { return id === "mi-1" ? { ok: true, record: { status: "issued", issuedAt: "2027-02-10T16:00:00.000Z", signedBy: "u-first" } } : { ok: false, code: "not_found", error: "no such money-in record" }; },
    });
    const input: MoneyInRecordInput = { kind: "contribution", deliveryId: "dl-9", offerId: "of-9", campaignId: "camp-1", earmark: "campaign:camp-1", form: "cash", amountMinor: 10_000, currency: "USD", channel: "bank", receivedOn: "2027-02-01", tokensPerUnit: 2, userId: "u-1", recordedBy: "u-a" };
    expect(await seam.record(input)).toEqual({ ok: true, moneyInId: "mi-1", units: 100, differs: ["rate", "amountMinor"] });
    expect(await seam.signOff({ moneyInId: "mi-1", signerId: "u-b", signoffHolders: ["u-b"] })).toEqual({ ok: true, issued: false, status: "signed_off" });
    expect(await seam.issue({ moneyInId: "mi-1" })).toEqual({ ok: true, issued: true, issuedAt: "2027-02-10T16:00:00.000Z", signedBy: "u-first" });
    expect(await seam.issue({ moneyInId: "mi-x" })).toEqual({ ok: false, code: "not_found", error: "no such money-in record" });
  });

  const recorded = (over: Partial<DeliveryFacts> = {}) => cashDue({ moneyInId: "mi-1", confirmedAt: at, confirmedBy: "u-steward", receivedOn: "2027-02-01", ...over });
  const signer = { deliveryId: "dl-r3", by: "u-signer", signoffHolders: ["u-signer", "u-other"] };

  it("F3: the sign-off stood and its issue failed: pressed again, money_in is asked to issue, and the units issue now, dated by money_in", async () => {
    const store = memoryStore([recorded()]);
    const issues: string[] = [];
    const steps: IssuedFor[] = [];
    const seam = seamWith({
      async signOff() { return { ok: true, issued: false, status: "signed_off" }; }, // money_in's duplicate: signed off, nothing issued
      async issue({ moneyInId }) { issues.push(moneyInId); return { ok: true, issued: true, issuedAt: "2027-02-10T16:00:00.000Z", signedBy: "u-signer" }; },
    });
    expect(await signOffDelivery(depsFor(store, seam, 2, async (e) => void steps.push(e)), signer)).toEqual({ ok: true, issued: true });
    expect(issues).toEqual(["mi-1"]);
    expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-signer", issuedAt: new Date("2027-02-10T16:00:00.000Z") });
    expect(steps).toEqual([{ offerId: "of-1", userId: "u-maker" }]);
  });

  it("F3, the control: a record money_in lawfully holds (the cash switch, a member notice) is never asked to issue, and the answer stays issued: false", async () => {
    for (const status of ["held", "in_notice"]) {
      const store = memoryStore([recorded()]);
      const issues: string[] = [];
      const seam = seamWith({ async signOff() { return { ok: true, issued: false, status }; }, async issue({ moneyInId }) { issues.push(moneyInId); return { ok: true, issued: true, issuedAt: null, signedBy: "u-signer" }; } });
      expect(await signOffDelivery(depsFor(store, seam), signer)).toEqual({ ok: true, issued: false });
      expect(issues).toEqual([]);
      expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-signer", issuedAt: null });
    }
  });

  it("F3: the delivery's own second key stands and nothing issued: the next press asks money_in to issue and stamps it once", async () => {
    const store = memoryStore([recorded({ secondKeyBy: "u-signer" })]);
    const steps: IssuedFor[] = [];
    let issued = false;
    const seam = seamWith({
      async signOff() { throw new Error("a press after the delivery's own second key never signs again"); },
      async issue() { issued = true; return { ok: true, issued: true, issuedAt: "2027-02-10T16:00:00.000Z", signedBy: "u-signer" }; },
    });
    const d = depsFor(store, seam, 2, async (e) => void steps.push(e));
    expect(await signOffDelivery(d, { ...signer, by: "u-other" })).toEqual({ ok: true, issued: true });
    expect(issued).toBe(true);
    expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-signer", issuedAt: new Date("2027-02-10T16:00:00.000Z") });
    expect(steps).toHaveLength(1);
    // Issued now: pressed once more, nothing is left to do, and nothing is asked.
    issued = false;
    expect(await signOffDelivery(d, signer)).toEqual({ ok: false, code: "ALREADY_SIGNED_OFF" });
    expect(issued).toBe(false);
  });

  it("F3: while money_in still holds it, the press after the delivery's own second key answers as before and stamps nothing", async () => {
    const store = memoryStore([recorded({ secondKeyBy: "u-signer" })]);
    const seam = seamWith({ async issue() { return { ok: false, code: "held", error: "cash for a campaign waits for the village's legal switch" }; } });
    expect(await signOffDelivery(depsFor(store, seam), signer)).toEqual({ ok: false, code: "ALREADY_SIGNED_OFF" });
    expect(store.rows.get("dl-r3")!.issuedAt).toBeNull();
    // money_in lost every race it allows itself (ECON's `busy`): the steward is told to press again, never "already signed off".
    const busy = seamWith({ async issue() { return { ok: false, code: MONEY_IN_BUSY, error: "the issue lost a race eight times; press again" }; } });
    expect(await signOffDelivery(depsFor(store, busy), signer)).toMatchObject({ ok: false, code: "MONEY_IN_REFUSED", moneyInCode: "busy" });
    expect(store.rows.get("dl-r3")!.issuedAt).toBeNull();
  });

  it("F3: the sign-off deadlocked after money_in signed it: the same press asks money_in to issue, and the delivery mirrors who signed", async () => {
    const store = memoryStore([recorded()]);
    const deadlock = Object.assign(new Error("Deadlock found when trying to get lock"), { code: "ER_LOCK_DEADLOCK" });
    const seam = seamWith({ async signOff() { throw deadlock; }, async issue() { return { ok: true, issued: true, issuedAt: "2027-02-10T16:00:00.000Z", signedBy: "u-signer" }; } });
    expect(await signOffDelivery(depsFor(store, seam), signer)).toEqual({ ok: true, issued: true });
    expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-signer", issuedAt: new Date("2027-02-10T16:00:00.000Z") });
    // When money_in cannot issue it (the sign-off never committed), the error stands and the delivery says nothing.
    const none = memoryStore([recorded()]);
    const unsigned = seamWith({ async signOff() { throw deadlock; }, async issue() { return { ok: false, code: "wrong_state", error: "it issues once it is signed off" }; } });
    await expect(signOffDelivery(depsFor(none, unsigned), signer)).rejects.toBe(deadlock);
    expect(none.rows.get("dl-r3")).toMatchObject({ secondKeyBy: null, issuedAt: null });
  });

  it("F3: a sign-off that loses a race (a deadlock) is asked again, and the press answers as it would have, never an error", async () => {
    const store = memoryStore([recorded()]);
    let asks = 0;
    const seam = seamWith({
      async signOff() {
        asks += 1;
        if (asks === 1) throw Object.assign(new Error("Deadlock found when trying to get lock"), { code: "ER_LOCK_DEADLOCK" });
        return { ok: true, issued: true, status: "issued" };
      },
    });
    expect(await signOffDelivery(depsFor(store, seam), signer)).toEqual({ ok: true, issued: true });
    expect(asks).toBe(2);
    expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-signer" });
    // A lost race every time is asked a bounded number of times before the press says so.
    asks = 0;
    const always = seamWith({ async signOff() { asks += 1; throw Object.assign(new Error("Deadlock found"), { code: "ER_LOCK_DEADLOCK" }); }, async issue() { return { ok: false, code: "wrong_state", error: "it issues once it is signed off" }; } });
    await expect(signOffDelivery(depsFor(memoryStore([recorded()]), always), signer)).rejects.toMatchObject({ code: "ER_LOCK_DEADLOCK" });
    expect(asks).toBe(MONEY_IN_RACE_TRIES);
  });

  it("the step after an issue runs once: when money_in's issued listener stamped the delivery first, the press stamps nothing and asks nothing", async () => {
    const store = memoryStore([recorded()]);
    const steps: IssuedFor[] = [];
    const seam = seamWith({
      async signOff() {
        // ECON tells the crowdpool inside its issue, before the sign-off answers: the listener stamps the row and runs the step.
        store.rows.get("dl-r3")!.issuedAt = new Date("2027-02-10T15:30:00Z");
        steps.push({ offerId: "listener", userId: "listener" });
        return { ok: true, issued: true, status: "issued" };
      },
    });
    expect(await signOffDelivery(depsFor(store, seam, 2, async (e) => void steps.push(e)), signer)).toEqual({ ok: true, issued: true });
    expect(steps).toEqual([{ offerId: "listener", userId: "listener" }]);
    expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-signer", issuedAt: new Date("2027-02-10T15:30:00Z") });
  });

  it("F3: another steward pressing after a sign-off that stood (money_in refuses a second signer) gets the issue, with the first signer mirrored", async () => {
    const store = memoryStore([recorded()]);
    const seam = seamWith({
      async signOff() { return { ok: false, code: "wrong_state", error: "money-in record mi-1 is signed_off: a sign-off follows the person's own yes" }; },
      async issue() { return { ok: true, issued: true, issuedAt: "2027-02-10T16:00:00.000Z", signedBy: "u-first" }; },
    });
    expect(await signOffDelivery(depsFor(store, seam), signer)).toEqual({ ok: true, issued: true });
    expect(store.rows.get("dl-r3")).toMatchObject({ secondKeyBy: "u-first", issuedAt: new Date("2027-02-10T16:00:00.000Z") });
    // The control: a record still waiting on the person's yes cannot issue, so money_in's refusal stands and nothing is mirrored.
    const waiting = memoryStore([recorded()]);
    const early = seamWith({ async signOff() { return { ok: false, code: "wrong_state", error: "a sign-off follows the person's own yes" }; }, async issue() { return { ok: false, code: "wrong_state", error: "it issues once it is signed off" }; } });
    expect(await signOffDelivery(depsFor(waiting, early), signer)).toMatchObject({ ok: false, code: "MONEY_IN_REFUSED", moneyInCode: "wrong_state" });
    expect(waiting.rows.get("dl-r3")!.secondKeyBy).toBeNull();
  });

  it("L5: the press answers and dates money_in by the arrival day it was handed, even when the row read back does not hold it", async () => {
    await registerEarnedEquity();
    const store = memoryStore([cashDue()]);
    // A row that keeps no arrival day on the first key's write: only the settled outcome carries the day handed.
    const confirm = store.recordConfirm.bind(store);
    store.recordConfirm = (c, id, change) => confirm(c, id, { ...change, receivedOn: null });
    const asked: MoneyInRecordInput[] = [];
    const seam = seamWith({ async record(i) { asked.push(i); return { ok: true, moneyInId: "mi-l5" }; } });
    const r = await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" });
    expect(r).toMatchObject({ ok: true, outcome: { moneyInId: "mi-l5", countsFrom: "2027-02-01" } });
    expect(asked[0]).toMatchObject({ receivedOn: "2027-02-01" });
    expect(store.rows.get("dl-r3")!.receivedOn).toBeNull();
  });

  it("K41 c: only a confirmed delivery whose record was declined or disowned, never issued, takes a new first key", () => {
    const ended = { confirmedAt: at, issuedAt: null, moneyInId: "mi-old" };
    expect(mayRecordAgain({ ...ended, endedRecord: "declined" })).toBe(true);
    expect(mayRecordAgain({ ...ended, endedRecord: "disowned" })).toBe(true);
    expect(mayRecordAgain({ ...ended, endedRecord: null })).toBe(false);
    // K44 c: a reversed record too, before it issued or after (its units were taken back).
    expect(mayRecordAgain({ ...ended, endedRecord: "reversed" })).toBe(true);
    expect(mayRecordAgain({ ...ended, issuedAt: at, endedRecord: "reversed" })).toBe(true);
    expect(mayRecordAgain({ ...ended, issuedAt: at, endedRecord: "declined" })).toBe(false);
    expect(mayRecordAgain({ ...ended, moneyInId: null, endedRecord: "declined" })).toBe(false);
    const f = cashDue({ ...ended, endedRecord: "declined" });
    expect(confirmStep(f, "u-steward", { receivedOn: "2027-02-01", channel: "bank", today: TODAY })).toEqual({ ok: true });
    expect(confirmStep({ ...f, endedRecord: null }, "u-steward", { receivedOn: "2027-02-01", today: TODAY })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
  });

  it("K41 c: a declined delivery is recorded again: back to waiting for money, money_in asked again for the same delivery, the old one in the history", async () => {
    await registerEarnedEquity();
    const store = memoryStore([cashDue({ confirmedAt: at, confirmedBy: "u-first", secondKeyBy: "u-signer", receivedOn: "2027-01-20", moneyInId: "mi-old" })]);
    store.marks.set("dl-r3", "declined"); // as the heal's set-aside leaves it
    const asked: MoneyInRecordInput[] = [];
    const seam = seamWith({ async record(i) { asked.push(i); return { ok: true, moneyInId: "mi-new", units: 200 }; } });
    const press = () => pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" });
    expect(await press()).toMatchObject({ ok: true, outcome: { moneyInId: "mi-new", holds: ["awaiting-money-in"] } });
    expect(asked).toHaveLength(1);
    // The same delivery: money_in freed its key when the old record ended (ECON), so the ask gives a new record.
    expect(asked[0]).toMatchObject({ deliveryId: "dl-r3", receivedOn: "2027-02-01" });
    expect(store.reopened).toEqual([{ id: "dl-r3", offerId: "of-1", partId: "pt-1", previousMoneyInId: "mi-old", ending: "declined", at }]);
    // The new first key stands, the old second key is gone, and the new record is the delivery's.
    expect(store.rows.get("dl-r3")).toMatchObject({ confirmedBy: "u-steward", secondKeyBy: null, moneyInId: "mi-new", receivedOn: "2027-02-01" });
    // Pressed again: an ordinary confirmed delivery waiting on its new record.
    expect(await press()).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    expect(asked).toHaveLength(1);
  });

  it("K41 c: as money_in keys it, an ended record frees its delivery, so asking again gives a new record; a standing one is the duplicate", async () => {
    const m = fakeMoneyIn();
    const input: MoneyInRecordInput = { kind: "contribution", deliveryId: "dl-9", offerId: "of-9", campaignId: "camp-1", earmark: "campaign:camp-1", form: "cash", amountMinor: 10_000, currency: "USD", channel: "bank", receivedOn: "2027-02-01", tokensPerUnit: 2, userId: "u-1", recordedBy: "u-a" };
    const first = await m.seam.record(input);
    expect(await m.seam.record(input)).toEqual(first);
    m.ended.add((first as { moneyInId: string }).moneyInId);
    const again = await m.seam.record({ ...input, amountMinor: 12_000 });
    expect(again).toMatchObject({ ok: true });
    expect((again as { moneyInId: string }).moneyInId).not.toBe((first as { moneyInId: string }).moneyInId);
  });

  it("K41 c: a record money_in ended before the heal set the delivery aside: the press asks money_in, sets it aside, records it again; a waiting record stands", async () => {
    await registerEarnedEquity();
    const statuses = new Map([["mi-own", "disowned"], ["mi-wait", "awaiting_signoff"]]);
    const asked: MoneyInRecordInput[] = [];
    const seam = seamWith({ async status({ moneyInId }) { return statuses.get(moneyInId) ?? null; }, async record(i) { asked.push(i); return { ok: true, moneyInId: "mi-again" }; } });
    const store = memoryStore([cashDue({ confirmedAt: at, confirmedBy: "u-first", moneyInId: "mi-own" }), cashDue({ id: "dl-wait", confirmedAt: at, confirmedBy: "u-first", moneyInId: "mi-wait" })]);
    expect(await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toMatchObject({ ok: true, outcome: { moneyInId: "mi-again" } });
    expect(store.setAside.has("dl-r3")).toBe(true);
    expect(store.reopened).toMatchObject([{ id: "dl-r3", previousMoneyInId: "mi-own", ending: "disowned" }]);
    expect(asked[0]).toMatchObject({ deliveryId: "dl-r3" });
    // A record still waiting on its sign-off has not ended: the delivery stays confirmed and nothing is recorded.
    expect(await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-wait", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    expect(store.setAside.has("dl-wait")).toBe(false);
    expect(asked).toHaveLength(1);
    // Without money_in's status reader: the delivery takes a new first key once the morning's heal has set it aside.
    const noReader = memoryStore([cashDue({ confirmedAt: at, confirmedBy: "u-first", moneyInId: "mi-own" })]);
    const { status: _s, ...withoutStatus } = seam;
    expect(await pressDeliveryKey(depsFor(noReader, withoutStatus as MoneyInSeam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    // An issued delivery is never recorded again, whatever its mark.
    const issued = memoryStore([cashDue({ confirmedAt: at, confirmedBy: "u-first", moneyInId: "mi-own", issuedAt: at })]);
    issued.marks.set("dl-r3", "declined");
    expect(await pressDeliveryKey(depsFor(issued, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
  });

  it("K44 c: a delivery whose record was reversed after it issued is recorded again: its issue stamp goes, the new record stamps it", async () => {
    await registerEarnedEquity();
    const store = memoryStore([cashDue({ confirmedAt: at, confirmedBy: "u-first", secondKeyBy: "u-signer", moneyInId: "mi-rev", issuedAt: at })]);
    store.marks.set("dl-r3", "reversed"); // as K38's heal leaves it, the stamp kept
    const seam = seamWith({ async record() { return { ok: true, moneyInId: "mi-after-rev" }; } });
    const r = await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" });
    expect(r).toMatchObject({ ok: true, outcome: { moneyInId: "mi-after-rev", holds: ["awaiting-money-in"], issuedAt: null } });
    expect(store.reopened).toMatchObject([{ id: "dl-r3", previousMoneyInId: "mi-rev", ending: "reversed" }]);
    expect(store.rows.get("dl-r3")).toMatchObject({ issuedAt: null, secondKeyBy: null, moneyInId: "mi-after-rev" });
  });

  it("K44 d: the record-again press locks the delivery by its own id, never a lookup by its record first", async () => {
    await registerEarnedEquity();
    const store = memoryStore([cashDue({ confirmedAt: at, confirmedBy: "u-first", moneyInId: "mi-own" })]);
    // A plain lookup by the record before the lock is what MariaDB refuses when another press records it in between.
    store.deliveryOfMoneyIn = async () => { throw new Error("looked up by its record before locking it"); };
    const seam = seamWith({ async status() { return "declined"; }, async record() { return { ok: true, moneyInId: "mi-again" }; } });
    expect(await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toMatchObject({ ok: true, outcome: { moneyInId: "mi-again" } });
    expect(store.setAside.has("dl-r3")).toBe(true);
  });

  it("K44 d: a press that loses a race is asked again; one that loses every time gets the plain answer, never a database error", async () => {
    await registerEarnedEquity();
    const checkread = () => Object.assign(new Error("Record has changed since last read in table 'crowdpool_deliveries'"), { code: "ER_CHECKREAD", errno: 1020 });
    const store = memoryStore([cashDue()]);
    const lock = store.lockForUpdate.bind(store);
    let lost = 1;
    store.lockForUpdate = async (c, id) => {
      if (lost-- > 0) throw checkread();
      return lock(c, id);
    };
    const seam = seamWith({ async record() { return { ok: true, moneyInId: "mi-raced" } ; } });
    expect(await pressDeliveryKey(depsFor(store, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toMatchObject({ ok: true, outcome: { moneyInId: "mi-raced" } });
    // Lost every time: the plain answer.
    const always = memoryStore([cashDue()]);
    always.lockForUpdate = async () => { throw checkread(); };
    expect(await pressDeliveryKey(depsFor(always, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    // Anything else is still an error, never hidden as an answer.
    const broken = memoryStore([cashDue()]);
    broken.lockForUpdate = async () => { throw new Error("the store is gone"); };
    await expect(pressDeliveryKey(depsFor(broken, seam), { deliveryId: "dl-r3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" })).rejects.toThrow("the store is gone");
  });

  it("K41 c: the adapter asks money_in again for the same delivery, and reads a record's status through money_in's own record", async () => {
    const recorded: any[] = [];
    const seam = moneyInSeamFrom({} as any, {
      async recordMoneyIn(_p, input) { recorded.push(input); return { ok: true, record: { id: "mi-2" } }; },
      async confirmMoneyIn() { return { ok: true }; },
      async signOffMoneyIn() { return { ok: true, issued: false }; },
      async issueMoneyIn() { return { ok: false, code: "not_found", error: "no such money-in record" }; },
      async moneyInRecord(_p, id) { return id === "mi-1" ? { status: "declined" } : null; },
    });
    const input: MoneyInRecordInput = { kind: "contribution", deliveryId: "dl-9", offerId: "of-9", campaignId: "camp-1", earmark: "campaign:camp-1", form: "cash", amountMinor: 10_000, currency: "USD", channel: "bank", receivedOn: "2027-02-01", tokensPerUnit: 2, userId: "u-1", recordedBy: "u-a" };
    await seam.record(input);
    await seam.record({ ...input, amountMinor: 12_000 });
    // Asked again after an ending: the same delivery reference, which money_in has freed (ECON), with the facts as now.
    expect(recorded.map((r) => [r.deliveryRef, r.receiptRef, r.amountMinor])).toEqual([
      ["dl-9", "crowdpool:delivery:dl-9", 10_000],
      ["dl-9", "crowdpool:delivery:dl-9", 12_000],
    ]);
    expect(await seam.status!({ moneyInId: "mi-1" })).toBe("declined");
    expect(await seam.status!({ moneyInId: "mi-x" })).toBeNull();
    // A line without money_in's record reader builds a seam with no status reader.
    expect(moneyInSeamFrom({} as any, { recordMoneyIn: async () => ({ ok: true, record: { id: "x" } }), confirmMoneyIn: async () => ({ ok: true }), signOffMoneyIn: async () => ({ ok: true, issued: false }), issueMoneyIn: async () => ({ ok: false, code: "x", error: "x" }) }).status).toBeUndefined();
  });
});

// ── Against a real ledger ───────────────────────────────────────────────────

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
/**
 * Earned Equity's scale as the registry holds it. MEASURED, never assumed: drizzle 0266 seeds the token with the
 * column default `decimals` 0 (its trailing 2 is `sort_order`), so $1,500 at 1 per $1 is 1500 units here. The code
 * reads the same registry, so a village that rescales the token is still posted at its own scale.
 */
let units = (whole: number) => whole;

/** ENGINE's repo, stood in by a map. Ignores the connection: atomicity with the ledger is not what it proves. */
function memoryStore(rows: DeliveryFacts[]): DeliveryStore & { rows: Map<string, DeliveryFacts>; outcomes: Map<string, DeliveryOutcome>; carry: Map<string, CarryState>; setAside: Set<string>; marks: Map<string, string>; reopened: unknown[] } {
  const map = new Map(rows.map((r) => [r.id, { ...r }]));
  const outcomes = new Map<string, DeliveryOutcome>();
  const carry = new Map<string, CarryState>();
  const setAside = new Set<string>();
  const marks = new Map<string, string>();
  const reopened: unknown[] = [];
  return {
    rows: map,
    outcomes,
    setAside,
    marks,
    reopened,
    // K41 (c): as the real store reads it, how its record ended, from the hold the heal left.
    async reopenDelivery(_c, id, h) {
      const r = map.get(id)!;
      if ((r.issuedAt !== null && h.ending !== "reversed") || r.moneyInId !== h.previousMoneyInId) return false;
      Object.assign(r, { confirmedAt: null, confirmedBy: null, secondKeyBy: null, receivedOn: null, issuedAt: null });
      reopened.push({ id, ...h });
      return true;
    },
    carry,
    async lockCarry(_c, campaignId, userId, rateKey) {
      return carry.get(`${campaignId}|${userId}|${rateKey}`) ?? { paidMinor: 0, issuedUnits: 0 };
    },
    async saveCarry(_c, campaignId, userId, rateKey, state) {
      carry.set(`${campaignId}|${userId}|${rateKey}`, { ...state });
    },
    async lockForUpdate(_c, id) {
      const r = map.get(id);
      const mark = marks.get(id);
      return r ? { ...r, endedRecord: mark === "declined" || mark === "disowned" || mark === "reversed" ? mark : (r.endedRecord ?? null) } : null;
    },
    async recordConfirm(_c, id, change) {
      Object.assign(map.get(id)!, change);
    },
    async recordSignOff(_c, id, change) {
      const r = map.get(id)!;
      r.secondKeyBy = change.secondKeyBy;
      if (change.issuedAt) r.issuedAt = change.issuedAt;
    },
    async recordOutcome(_c, id, o) {
      outcomes.set(id, o);
      // The real store rewrites the row's holds, so a mark the heal left goes with them.
      marks.delete(id);
      const r = map.get(id)!;
      r.issuedAt = o.issuedAt;
      r.moneyInId = o.moneyInId;
    },
    async setPaused(_c, id, at) {
      map.get(id)!.pausedAt = at;
    },
    async recordSaid(_c, id, at) {
      const r = map.get(id)!;
      if (r.saidAt === null && r.confirmedAt === null) r.saidAt = at;
    },
    async deliveryOfMoneyIn(_c, moneyInId) {
      return Array.from(map.values()).find((r) => r.moneyInId === moneyInId)?.id ?? null;
    },
    async recordReceivedOn(_c, id, day) {
      const r = map.get(id)!;
      if (r.receivedOn === null) r.receivedOn = day;
    },
    async recordIssued(_c, id, at) {
      const r = map.get(id)!;
      if (r.issuedAt !== null) return false;
      r.issuedAt = at;
      return true;
    },
    // Sets aside issued or not, as the real store does (K38), by the mark it is given; it never touches the stamp.
    async recordSetAside(_c, id, mark) {
      if (marks.get(id) === mark) return false;
      setAside.add(id);
      marks.set(id, mark);
      return true;
    },
  };
}

describe("K43 a: what a cash key holder reads before the second key", () => {
  const cand = (over: Partial<SecondKeyCandidate> = {}): SecondKeyCandidate => ({
    deliveryId: "dl-a", moneyInId: "mi-a", campaignId: "camp-1", campaignTitle: "Founding", currency: "USD", kind: "cash", unit: null, valueMinor: 50_000,
    receivedOn: "2027-02-01", confirmedBy: "u-recorder", recipientUserId: "u-person", offerPeople: ["u-person"], offerEmailKeys: ["person@examples.invalid"], ...over,
  });
  const waiting = (over: Partial<SecondKeyRecord> = {}): SecondKeyRecord => ({ status: "awaiting_signoff", userId: "u-person", recordedBy: "u-recorder", amountMinor: 50_000, currency: "USD", receivedOn: "2027-02-01", ...over });
  const names = new Map([["u-person", "Mira"], ["u-recorder", "Sol"]]);
  const nameOf = (id: string) => names.get(id) ?? null;
  const tess = { id: "tess", emailKeys: ["tess@examples.invalid"] };

  it("only records waiting for their sign-off, with money_in's own figures and only what the signer needs, oldest arrival first", () => {
    const rows = secondKeyWaits(
      [
        cand({ deliveryId: "dl-b", moneyInId: "mi-b", receivedOn: "2027-02-05", kind: "materials", unit: "tractor", valueMinor: 1_800_000 }),
        cand(),
        cand({ deliveryId: "dl-c", moneyInId: "mi-c" }),
        cand({ deliveryId: "dl-d", moneyInId: "mi-d" }),
      ],
      new Map([
        ["mi-a", waiting({ amountMinor: 49_999, receivedOn: "2027-01-31" })],
        ["mi-b", waiting({ amountMinor: 1_800_000, receivedOn: "2027-02-05" })],
        ["mi-c", waiting({ status: "awaiting_holder_yes" })],
        ["mi-d", waiting({ status: "declined" })],
      ]),
      tess,
      nameOf,
    );
    expect(rows).toEqual([
      { deliveryId: "dl-a", moneyInId: "mi-a", campaignId: "camp-1", campaignTitle: "Founding", person: "Mira", kind: "cash", unit: null, amountMinor: 49_999, currency: "USD", receivedOn: "2027-01-31", recordedByName: "Sol" },
      { deliveryId: "dl-b", moneyInId: "mi-b", campaignId: "camp-1", campaignTitle: "Founding", person: "Mira", kind: "materials", unit: "tractor", amountMinor: 1_800_000, currency: "USD", receivedOn: "2027-02-05", recordedByName: "Sol" },
    ]);
    // The person's fingerprint is never in it (E1).
    expect(JSON.stringify(rows)).not.toContain("fingerprint");
    // No record money_in knows, or no reader: nothing waits.
    expect(secondKeyWaits([cand()], new Map(), tess, nameOf)).toEqual([]);
  });

  it("never the caller's own: one they recorded, one that pays them, one on an offer naming them by account or address", () => {
    const all = new Map([["mi-a", waiting()]]);
    expect(secondKeyWaits([cand()], all, { id: "u-recorder" }, nameOf)).toEqual([]);
    expect(secondKeyWaits([cand()], all, { id: "u-person" }, nameOf)).toEqual([]);
    expect(secondKeyWaits([cand({ offerPeople: ["u-person", "u-partner"] })], all, { id: "u-partner" }, nameOf)).toEqual([]);
    expect(secondKeyWaits([cand()], all, { id: "u-other", emailKeys: ["Person@Examples.invalid"] }, nameOf)).toEqual([]);
    // money_in's own record names the recorder and the person, whatever the delivery row says.
    expect(secondKeyWaits([cand({ confirmedBy: null })], new Map([["mi-a", waiting({ recordedBy: "tess" })]]), tess, nameOf)).toEqual([]);
    // Someone else entirely reads it.
    expect(secondKeyWaits([cand()], all, tess, nameOf)).toHaveLength(1);
  });
});

describe("K30 (c): money_in is never asked while a press holds a connection (ADV at the integration head)", () => {
  /** A pool of `limit` connections that waits for a free one, as mysql2's does with no acquire timeout. */
  function limitedPool(limit: number) {
    let free = limit;
    const waiting: Array<() => void> = [];
    const take = () => new Promise<void>((resolve) => (free > 0 ? (free -= 1, resolve()) : waiting.push(() => (free -= 1, resolve()))));
    const give = () => {
      free += 1;
      waiting.shift()?.();
    };
    const conn = () => ({ beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: give, query: async () => [[], []] });
    return {
      async getConnection() {
        await take();
        return conn();
      },
      async query() {
        await take();
        give();
        return [[], []];
      },
    } as unknown as mysql.Pool;
  }
  const at = new Date("2027-02-10T15:00:00Z");
  const twelve = () => memoryStore(Array.from({ length: 12 }, (_, i) => facts({ id: `dl-f${i}`, kind: "cash", moneyInId: `mi-${i}`, confirmedAt: at, confirmedBy: "u-steward", receivedOn: "2027-02-01" })));
  /** Settles within the deadline, or says it froze. */
  const within = <T,>(work: Promise<T>, ms = 3_000) => Promise.race([work, new Promise<"frozen">((r) => setTimeout(() => r("frozen"), ms))]);
  const deps = (pool: mysql.Pool, store: DeliveryStore): DeliveryDeps => ({
    pool,
    store,
    context: async () => ({ currency: "USD", tokensPerUnit: 1 }),
    // money_in reaches the same pool for every answer, as ECON's does.
    moneyIn: {
      ...fakeMoneyIn().seam,
      async personYes() { await pool.query("SELECT 1"); return { ok: true }; }, // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
      async signOff() { await pool.query("SELECT 1"); return { ok: true, issued: true }; }, // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
    },
    now: () => at,
    today: () => TODAY,
  });

  it("twelve yeses at once on a pool of eight all settle", async () => {
    const pool = limitedPool(8);
    const d = deps(pool, twelve());
    const got = await within(Promise.all(Array.from({ length: 12 }, (_, i) => personSaysYes(d, { deliveryId: `dl-f${i}`, userId: "u-maker", fingerprint: "fp" }))));
    expect(got).not.toBe("frozen");
    expect((got as Array<{ ok: boolean }>).every((r) => r.ok)).toBe(true);
  });

  it("twelve second keys at once on a pool of eight all settle, each delivery saying who signed and that it issued", async () => {
    const pool = limitedPool(8);
    const store = twelve();
    const d = deps(pool, store);
    const got = await within(Promise.all(Array.from({ length: 12 }, (_, i) => signOffDelivery(d, { deliveryId: `dl-f${i}`, by: "u-signer", signoffHolders: ["u-signer", "u-other"] }))));
    expect(got).not.toBe("frozen");
    expect((got as Array<{ ok: boolean }>).every((r) => r.ok)).toBe(true);
    expect(Array.from(store.rows.values()).every((r) => r.secondKeyBy === "u-signer" && r.issuedAt !== null)).toBe(true);
  });
});

describe("issued by money_in's own job (ADV at the integration head, finding 4)", () => {
  const log: string[] = [];
  const loggingPool = {
    getConnection: async () => ({ beginTransaction: async () => void log.push("begin"), commit: async () => void log.push("commit"), rollback: async () => void log.push("rollback"), release: () => {}, query: async () => [{ affectedRows: 0 }, []] }),
  } as unknown as mysql.Pool;
  const now = new Date("2027-03-02T09:00:00Z");

  it("the delivery says it issued, once, on the day money_in issued, and the step after an issue follows the commit", async () => {
    log.length = 0;
    const store = memoryStore([facts({ id: "dl-held", kind: "cash", moneyInId: "mi-9", confirmedAt: now, secondKeyBy: "u-signer" })]);
    const seen: IssuedFor[] = [];
    const d = { pool: loggingPool, store, now: () => now, afterIssue: async (e: IssuedFor) => void (log.push("step"), seen.push(e)) };
    expect(await moneyInIssued(d, { moneyInId: "mi-9", issuedAt: "2027-03-01T06:00:00Z" })).toEqual({ stamped: true });
    expect(store.rows.get("dl-held")!.issuedAt).toEqual(new Date("2027-03-01T06:00:00Z"));
    expect(log).toEqual(["begin", "commit", "step"]);
    expect(seen).toEqual([{ offerId: "of-1", userId: "u-maker" }]);
    // Told again (the job re-runs, or the listener fires twice): nothing more.
    expect(await moneyInIssued(d, { moneyInId: "mi-9" })).toEqual({ stamped: false });
    expect(seen).toHaveLength(1);
    expect(store.rows.get("dl-held")!.issuedAt).toEqual(new Date("2027-03-01T06:00:00Z"));
  });

  it("ADV round 2, L3: the daily heal stamps a delivery money_in says issued, with money_in's own time, once, and runs the step", async () => {
    log.length = 0;
    const store = memoryStore([facts({ id: "dl-lost", kind: "cash", moneyInId: "mi-lost", confirmedAt: now, secondKeyBy: "u-signer" }), facts({ id: "dl-held2", kind: "cash", moneyInId: "mi-held" })]);
    const seen: IssuedFor[] = [];
    const states = new Map([["mi-lost", { status: "issued", issuedAt: "2027-03-01T06:00:00.000Z" }], ["mi-held", { status: "held", issuedAt: null }]]);
    const d = { pool: loggingPool, store, now: () => now, afterIssue: async (e: IssuedFor) => void (log.push("step"), seen.push(e)), moneyInOf: async (ids: string[]) => new Map(ids.filter((id) => states.has(id)).map((id) => [id, states.get(id)!])) };
    expect(await healMoneyInIssued(d, "mi-lost")).toEqual({ stamped: true });
    expect(store.rows.get("dl-lost")!.issuedAt).toEqual(new Date("2027-03-01T06:00:00Z"));
    expect(seen).toEqual([{ offerId: "of-1", userId: "u-maker" }]);
    // The next morning: stamped already, so nothing.
    expect(await healMoneyInIssued(d, "mi-lost")).toEqual({ stamped: false });
    // Held (the switch still off), or a record money_in does not know: the row keeps saying it has not issued.
    expect(await healMoneyInIssued(d, "mi-held")).toEqual({ stamped: false });
    expect(await healMoneyInIssued(d, "mi-nobody")).toEqual({ stamped: false });
    expect(store.rows.get("dl-held2")!.issuedAt).toBeNull();
    expect(seen).toHaveLength(1);
  });

  it("K36 c and K38: a record money_in reversed sets its delivery aside, once, issued or not; an issued one keeps its stamp; nothing is stamped and no step runs", async () => {
    log.length = 0;
    const store = memoryStore([
      facts({ id: "dl-rev", kind: "cash", moneyInId: "mi-rev", confirmedAt: now, secondKeyBy: "u-signer" }),
      facts({ id: "dl-held3", kind: "cash", moneyInId: "mi-held3" }),
      facts({ id: "dl-done", kind: "cash", moneyInId: "mi-done", issuedAt: new Date("2027-02-01T06:00:00Z") }),
    ]);
    const seen: IssuedFor[] = [];
    const states = new Map([["mi-rev", { status: MONEY_IN_REVERSED, issuedAt: null }], ["mi-held3", { status: "held", issuedAt: null }], ["mi-done", { status: MONEY_IN_REVERSED, issuedAt: "2027-02-01T06:00:00.000Z" }]]);
    const d = { pool: loggingPool, store, now: () => now, afterIssue: async (e: IssuedFor) => void (log.push("step"), seen.push(e)), moneyInOf: async (ids: string[]) => new Map(ids.filter((id) => states.has(id)).map((id) => [id, states.get(id)!])) };
    expect(await healMoneyInIssued(d, "mi-rev")).toEqual({ stamped: false, reversed: true });
    expect([...store.setAside]).toEqual(["dl-rev"]);
    expect(store.rows.get("dl-rev")!.issuedAt).toBeNull();
    // The next morning (were it still offered): already set aside, so nothing more.
    expect(await healMoneyInIssued(d, "mi-rev")).toEqual({ stamped: false });
    // A record that still waits is never set aside. K38: a delivery that issued before its record was reversed is set
    // aside too, so it leaves every delivered figure, and keeps its stamp.
    expect(await healMoneyInIssued(d, "mi-held3")).toEqual({ stamped: false });
    expect(await healMoneyInIssued(d, "mi-done")).toEqual({ stamped: false, reversed: true });
    expect(await moneyInReversed(d, { moneyInId: "mi-nobody" })).toEqual({ reversed: false });
    expect([...store.setAside]).toEqual(["dl-rev", "dl-done"]);
    expect(store.rows.get("dl-done")!.issuedAt).toEqual(new Date("2027-02-01T06:00:00Z"));
    expect(seen).toEqual([]);
    expect(log).not.toContain("step");
  });

  it("K39 e (ADV round 6): a record money_in declined sets its delivery aside as declined, once; nothing is stamped and no step runs", async () => {
    log.length = 0;
    const store = memoryStore([facts({ id: "dl-dec", kind: "cash", moneyInId: "mi-dec", confirmedAt: now, secondKeyBy: "u-signer" }), facts({ id: "dl-wait", kind: "cash", moneyInId: "mi-wait" }), facts({ id: "dl-own", kind: "cash", moneyInId: "mi-own" })]);
    const seen: IssuedFor[] = [];
    const states = new Map([["mi-dec", { status: MONEY_IN_DECLINED, issuedAt: null }], ["mi-wait", { status: "awaiting_signoff", issuedAt: null }], ["mi-own", { status: MONEY_IN_DISOWNED, issuedAt: null }]]);
    const d = { pool: loggingPool, store, now: () => now, afterIssue: async (e: IssuedFor) => void (log.push("step"), seen.push(e)), moneyInOf: async (ids: string[]) => new Map(ids.filter((id) => states.has(id)).map((id) => [id, states.get(id)!])) };
    expect(await healMoneyInIssued(d, "mi-dec")).toEqual({ stamped: false, declined: true });
    expect(store.marks.get("dl-dec")).toBe("declined");
    expect(store.rows.get("dl-dec")!.issuedAt).toBeNull();
    expect(await healMoneyInIssued(d, "mi-dec")).toEqual({ stamped: false });
    // A record still waiting on its sign-off is neither: it stays a candidate.
    expect(await healMoneyInIssued(d, "mi-wait")).toEqual({ stamped: false });
    // Disowned by its person ("it never left my bank"): set aside the same way, as disowned.
    expect(await healMoneyInIssued(d, "mi-own")).toEqual({ stamped: false, disowned: true });
    expect(store.marks.get("dl-own")).toBe("disowned");
    expect([...store.setAside]).toEqual(["dl-dec", "dl-own"]);
    expect(seen).toEqual([]);
    expect(log).not.toContain("step");
  });

  it("a record no delivery made changes nothing; a person with no account gets the stamp and no step", async () => {
    const store = memoryStore([facts({ id: "dl-x", kind: "cash", moneyInId: "mi-x", recipientUserId: null })]);
    const seen: IssuedFor[] = [];
    const d = { pool: loggingPool, store, now: () => now, afterIssue: async (e: IssuedFor) => void seen.push(e) };
    expect(await moneyInIssued(d, { moneyInId: "mi-nobody" })).toEqual({ stamped: false });
    expect(await moneyInIssued(d, { moneyInId: "mi-x" })).toEqual({ stamped: true });
    expect(store.rows.get("dl-x")!.issuedAt).toEqual(now);
    expect(seen).toEqual([]);
  });
});

/** money_in as the economics lane builds it, by its two rules: one record per receipt, and who may sign off. */
function fakeMoneyIn() {
  const records = new Map<string, MoneyInRecordInput & { id: string }>();
  /** Records a steward declined or the person disowned: their delivery's key is free again (ECON's `ended:<id>`). */
  const ended = new Set<string>();
  const signed = new Map<string, string>();
  const calls = { record: 0, signOff: 0, issue: 0 };
  const seam: MoneyInSeam = {
    async record(i) {
      calls.record += 1;
      // money_in keys a record on its delivery; an ending frees that key (K41 c, ECON), so the next ask makes a new one.
      const existing = Array.from(records.values()).find((r) => r.deliveryId === i.deliveryId && !ended.has(r.id));
      if (existing) return { ok: true, moneyInId: existing.id };
      const id = `mi-${records.size + 1}`;
      records.set(id, { ...i, id });
      return { ok: true, moneyInId: id };
    },
    async signOff({ moneyInId, signerId, signoffHolders }) {
      calls.signOff += 1;
      const r = records.get(moneyInId);
      if (!r) return { ok: false, code: "not_found", error: "no such money-in record" };
      if (signerId === r.userId) return { ok: false, code: "signoff_self", error: "the person a record pays never signs it off" };
      if (signerId === r.recordedBy && signoffHolders.some((h) => h !== signerId && h !== r.userId)) return { ok: false, code: "signoff_recorder", error: "the recorder does not sign it off while another holder can" };
      signed.set(moneyInId, signerId);
      return { ok: true, issued: true };
    },
    async issue({ moneyInId }) {
      calls.issue += 1;
      if (!records.has(moneyInId)) return { ok: false, code: "not_found", error: "no such money-in record" };
      const by = signed.get(moneyInId);
      return by ? { ok: true, issued: true, issuedAt: null, signedBy: by } : { ok: false, code: "wrong_state", error: "it issues once it is signed off" };
    },
    async personYes({ moneyInId, userId, fingerprint }) {
      const r = records.get(moneyInId);
      if (!r) return { ok: false, code: "not_found", error: "no such money-in record" };
      if (userId !== r.userId) return { ok: false, code: "not_yours", error: "only the person a record pays confirms it" };
      return fingerprint === `fp-${moneyInId}` ? { ok: true } : { ok: false, code: "fingerprint_mismatch", error: "the record changed since it was shown" };
    },
  };
  return { seam, records, calls, ended };
}

let rate: number | null = 1;
const deps = (store: DeliveryStore, moneyIn: MoneyInSeam | null = null): DeliveryDeps => ({
  pool,
  store,
  context: async () => ({ currency: "USD", tokensPerUnit: rate }),
  moneyIn,
  now: () => new Date("2027-02-10T15:00:00Z"),
  today: () => TODAY,
});

async function member(id: string): Promise<string> {
  await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)",
    [id, id, `${id}@examples.invalid`],
  );
  return id;
}

async function rowsUnder(key: string): Promise<Array<{ amount: number; token: string; source: string }>> {
  const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "SELECT `amount`, `token_type`, `source` FROM `token_ledger` WHERE `idempotency_key` = ?",
    [key],
  );
  return rows.map((r) => ({ amount: Number(r.amount), token: String(r.token_type), source: String(r.source) }));
}

async function rowsOf(token: string): Promise<number> {
  const [[r]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `token_type` = ?", [token]); // module-review-ok: fixture SQL against the S5 scratch schema
  return Number(r?.n ?? 0);
}

async function crowdpoolRows(): Promise<number> {
  const [[r]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `source` IN (?, ?)", [DELIVERY_SOURCE, ROLE_PERIOD_SOURCE]); // module-review-ok: fixture SQL against the S5 scratch schema
  return Number(r?.n ?? 0);
}

describe.skipIf(!configured)("a delivery against a real ledger", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 10 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals;
    expect(dec, "Earned Equity is registered").toBeTypeOf("number");
    units = (whole: number) => whole * 10 ** (dec as number);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("L1: a confirmed role delivery posts Earned Equity once, and a double press, a retry and an issue press add nothing", async () => {
    rate = 1;
    const u = await member("cp-role-holder");
    const store = memoryStore([facts({ id: "dl-role", partId: "pt-role", offerId: "of-role", recipientUserId: u })]);
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-role", by: "u-steward" });
    expect(r).toMatchObject({ ok: true, outcome: { tokenUnits: units(1500), holds: [] } });
    const key = deliveryKey("of-role", "pt-role", "dl-role");
    expect(await rowsUnder(key)).toEqual([{ amount: units(1500), token: EARNED_EQUITY_TOKEN, source: ROLE_PERIOD_SOURCE }]);
    expect(await balanceOf(pool, memberAccount(u), EARNED_EQUITY_TOKEN)).toBe(units(1500));

    // The same press again is refused, the issue press finds it issued, and a stale copy of the facts posting
    // again meets the ledger's own key: one row, one balance.
    expect(await pressDeliveryKey(deps(store), { deliveryId: "dl-role", by: "u-steward" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    expect(await issueConfirmedDelivery(deps(store), "dl-role")).toEqual({ ok: true, outcome: null });
    const stale = memoryStore([facts({ id: "dl-role", partId: "pt-role", offerId: "of-role", recipientUserId: u })]);
    const again = await pressDeliveryKey(deps(stale), { deliveryId: "dl-role", by: "u-other" });
    expect(again).toMatchObject({ ok: true, outcome: { postingKey: key } });
    expect(await rowsUnder(key)).toHaveLength(1);
    expect(await balanceOf(pool, memberAccount(u), EARNED_EQUITY_TOKEN)).toBe(units(1500));
  });

  it("R19: a press that issues hands the step its offer and person after the commit, which already reads the units; an owed press hands nothing", async () => {
    rate = 1;
    const u = await member("cp-lease-step");
    const store = memoryStore([
      facts({ id: "dl-step", partId: "pt-step", offerId: "of-step", recipientUserId: u }),
      facts({ id: "dl-step-blank", partId: "pt-step-2", offerId: "of-step", recipientUserId: u }),
      facts({ id: "dl-step-nobody", partId: "pt-step-3", offerId: "of-step", recipientUserId: null }),
    ]);
    // The step reads the balance on its own connection: inside the press's transaction it would read nothing yet.
    const seen: Array<IssuedFor & { balance: number }> = [];
    const d: DeliveryDeps = { ...deps(store), afterIssue: async (e) => void seen.push({ ...e, balance: await balanceOf(pool, memberAccount(e.userId), EARNED_EQUITY_TOKEN) }) };
    expect(await pressDeliveryKey(d, { deliveryId: "dl-step", by: "u-steward" })).toMatchObject({ ok: true, outcome: { tokenUnits: units(1500) } });
    expect(seen).toEqual([{ offerId: "of-step", userId: u, balance: units(1500) }]);
    // Owed (a blank rate, or nobody with an account): nothing issued, nothing handed.
    rate = null;
    expect(await pressDeliveryKey(d, { deliveryId: "dl-step-blank", by: "u-steward" })).toMatchObject({ ok: true, outcome: { issuedAt: null } });
    expect(await pressDeliveryKey(d, { deliveryId: "dl-step-nobody", by: "u-steward" })).toMatchObject({ ok: true, outcome: { issuedAt: null } });
    expect(seen).toHaveLength(1);
    // The village writes its rate and the issue press posts the owed one: the step hears it, after its commit too.
    rate = 1;
    expect(await issueConfirmedDelivery(d, "dl-step-blank")).toMatchObject({ ok: true, outcome: { tokenUnits: units(1500) } });
    expect(seen).toEqual([{ offerId: "of-step", userId: u, balance: units(1500) }, { offerId: "of-step", userId: u, balance: units(3000) }]);
    // Pressed again on what already issued: no outcome, and the step is not asked again.
    expect(await issueConfirmedDelivery(d, "dl-step")).toEqual({ ok: true, outcome: null });
    expect(seen).toHaveLength(2);
  });

  it("L3, L4, L6: with money_in unwired, cash is owed under money-in-unbuilt alone, cannot be signed off yet, and reaches no ledger", async () => {
    const u = await member("cp-cash-giver");
    const before = await crowdpoolRows();
    const store = memoryStore([facts({ id: "dl-cash", partId: "pt-cash", offerId: "of-cash", kind: "cash", recipientUserId: u })]);
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-cash", by: "u-a", receivedOn: "2027-02-02", channel: "bank" });
    expect(r).toMatchObject({ ok: true, outcome: { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: units(1500), holds: ["money-in-unbuilt"], issuedAt: null, countsFrom: "2027-02-02" } });
    expect(await signOffDelivery(deps(store), { deliveryId: "dl-cash", by: "u-b", signoffHolders: ["u-b"] })).toEqual({ ok: false, code: "NOT_RECORDED_IN_MONEY_IN" });
    expect(await crowdpoolRows()).toBe(before);
    expect(await rowsOf("invested-equity")).toBe(0);
  });

  it("L3, L6: once wired, the first key records once into money_in, the sign-off is money_in's own, and this file posts nothing", async () => {
    const u = await member("cp-money-in");
    const before = await crowdpoolRows();
    const mi = fakeMoneyIn();
    const store = memoryStore([
      facts({ id: "dl-mi-cash", partId: "p1", offerId: "of-mi", kind: "cash", recipientUserId: u }),
      facts({ id: "dl-mi-tool", partId: "p2", offerId: "of-mi", kind: "equipment", recipientUserId: u }),
      facts({ id: "dl-mi-role", partId: "p3", offerId: "of-mi", kind: "role", recipientUserId: u }),
    ]);
    const d = deps(store, mi.seam);
    expect(await pressDeliveryKey(d, { deliveryId: "dl-mi-cash", by: "u-a", receivedOn: "2027-02-05", channel: "bank" })).toMatchObject({ ok: true, outcome: { moneyInId: "mi-1", holds: ["awaiting-money-in"], issuedAt: null } });
    expect(await pressDeliveryKey(d, { deliveryId: "dl-mi-tool", by: "u-a" })).toMatchObject({ ok: true, outcome: { moneyInId: "mi-2" } });
    // Pressed again, nothing is recorded twice.
    expect(await issueConfirmedDelivery(d, "dl-mi-cash")).toEqual({ ok: true, outcome: null });
    expect(mi.calls.record).toBe(2);
    expect(mi.records.get("mi-1")).toMatchObject({ kind: "contribution", form: "cash", channel: "bank", receivedOn: "2027-02-05", earmark: "campaign:camp-1", recordedBy: "u-a", userId: u, amountMinor: 150_000 });
    // E1: the person's own yes, by the fingerprint they were shown; nobody else's.
    expect(await personSaysYes(d, { deliveryId: "dl-mi-cash", userId: "u-a", fingerprint: "fp-mi-1" })).toEqual({ ok: false, code: "NOT_YOURS" });
    expect(await personSaysYes(d, { deliveryId: "dl-mi-cash", userId: u, fingerprint: "stale" })).toMatchObject({ ok: false, code: "MONEY_IN_REFUSED", moneyInCode: "fingerprint_mismatch" });
    expect(await personSaysYes(d, { deliveryId: "dl-mi-cash", userId: u, fingerprint: "fp-mi-1" })).toEqual({ ok: true });
    expect(await personSaysYes(d, { deliveryId: "dl-mi-role", userId: u, fingerprint: "x" })).toEqual({ ok: false, code: "NOT_RECORDED_IN_MONEY_IN" });
    expect(mi.records.get("mi-2")).toMatchObject({ form: "goods", channel: "other" });

    // The sign-off: the person never; the recorder not while another holder exists; then once.
    expect(await signOffDelivery(d, { deliveryId: "dl-mi-cash", by: u, signoffHolders: ["u-a", "u-b"] })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    // The offer's maker, when another member holds the part, may not sign it off either (K6).
    store.rows.get("dl-mi-cash")!.offerPeople = [u, "u-maker-of-it"];
    expect(await signOffDelivery(d, { deliveryId: "dl-mi-cash", by: "u-maker-of-it", signoffHolders: ["u-a", "u-b", "u-maker-of-it"] })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    expect(await signOffDelivery(d, { deliveryId: "dl-mi-cash", by: "u-a", signoffHolders: ["u-a", "u-b"] })).toMatchObject({ ok: false, code: "MONEY_IN_REFUSED", moneyInCode: "signoff_recorder" });
    expect(store.rows.get("dl-mi-cash")?.secondKeyBy).toBeNull();
    expect(await signOffDelivery(d, { deliveryId: "dl-mi-cash", by: "u-b", signoffHolders: ["u-a", "u-b"] })).toEqual({ ok: true, issued: true });
    expect(store.rows.get("dl-mi-cash")?.secondKeyBy).toBe("u-b");
    expect(await signOffDelivery(d, { deliveryId: "dl-mi-cash", by: "u-c", signoffHolders: ["u-a", "u-b", "u-c"] })).toEqual({ ok: false, code: "ALREADY_SIGNED_OFF" });
    // Work has no second key.
    expect(await signOffDelivery(d, { deliveryId: "dl-mi-role", by: "u-b", signoffHolders: ["u-b"] })).toEqual({ ok: false, code: "NOT_THROUGH_MONEY_IN" });
    expect(await crowdpoolRows()).toBe(before);
  });

  it("L3: a delivery owed while money_in was unwired is recorded into it by the issue press once it is wired", async () => {
    const u = await member("cp-later-money-in");
    const store = memoryStore([facts({ id: "dl-later", partId: "pl", offerId: "of-later", kind: "materials", recipientUserId: u })]);
    await pressDeliveryKey(deps(store), { deliveryId: "dl-later", by: "u-a" });
    expect(store.outcomes.get("dl-later")?.holds).toEqual(["money-in-unbuilt"]);
    const mi = fakeMoneyIn();
    expect(await issueConfirmedDelivery(deps(store, mi.seam), "dl-later")).toMatchObject({ ok: true, outcome: { moneyInId: "mi-1" } });
    expect(await issueConfirmedDelivery(deps(store, mi.seam), "dl-later")).toEqual({ ok: true, outcome: null });
    expect(mi.calls.record).toBe(1);
  });

  it("L5: a later press on cash whose arrival day the store lost must be given it, and money_in is dated by it", async () => {
    const u = await member("cp-cash-later");
    const store = memoryStore([facts({ id: "dl-cash-later", partId: "pc", offerId: "of-cash-later", kind: "cash", recipientUserId: u, confirmedBy: "u-a", confirmedAt: new Date("2027-02-09T10:00:00Z"), receivedOn: null })]);
    const mi = fakeMoneyIn();
    expect(await issueConfirmedDelivery(deps(store, mi.seam), "dl-cash-later")).toEqual({ ok: false, code: "RECEIVED_ON_REQUIRED" });
    expect(await issueConfirmedDelivery(deps(store, mi.seam), "dl-cash-later", { receivedOn: "2027-03-01" })).toEqual({ ok: false, code: "RECEIVED_ON_INVALID" });
    expect(mi.calls.record).toBe(0);
    expect(await issueConfirmedDelivery(deps(store, mi.seam), "dl-cash-later", { receivedOn: "2027-01-28", channel: "bank" })).toMatchObject({ ok: true, outcome: { moneyInId: "mi-1", countsFrom: "2027-01-28" } });
    expect(mi.records.get("mi-1")).toMatchObject({ receivedOn: "2027-01-28", channel: "bank" });
    // The row says the day it arrived too, once (K8's "Arrived"); a later press cannot move it.
    expect(store.rows.get("dl-cash-later")!.receivedOn).toBe("2027-01-28");
    expect(await issueConfirmedDelivery(deps(store, mi.seam), "dl-cash-later", { receivedOn: "2027-01-20" })).toEqual({ ok: true, outcome: null });
    expect(store.rows.get("dl-cash-later")!.receivedOn).toBe("2027-01-28");
  });

  it("the carry against the ledger: two role periods of $15.50 post 15 then 16 units, and nothing is lost", async () => {
    const u = await member("cp-carry");
    const store = memoryStore([
      facts({ id: "dl-c1", partId: "pc", offerId: "of-carry", valueMinor: 1550, recipientUserId: u }),
      facts({ id: "dl-c2", partId: "pc", offerId: "of-carry", valueMinor: 1550, recipientUserId: u }),
    ]);
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals as number;
    await pressDeliveryKey(deps(store), { deliveryId: "dl-c1", by: "u-a" });
    expect(await rowsUnder(deliveryKey("of-carry", "pc", "dl-c1"))).toEqual([{ amount: 15 * 10 ** dec + (dec > 0 ? 50 * 10 ** (dec - 2) : 0), token: EARNED_EQUITY_TOKEN, source: ROLE_PERIOD_SOURCE }]);
    if (dec === 0) {
      // The carry is kept under the rate it was earned at: a new rate is a new carry (contract v1.2.2).
      const key = `camp-1|${u}|${carryRateKey(1)}`;
      expect(store.carry.get(key)).toEqual({ paidMinor: 1550, issuedUnits: 15 });
      await pressDeliveryKey(deps(store), { deliveryId: "dl-c2", by: "u-a" });
      expect(await rowsUnder(deliveryKey("of-carry", "pc", "dl-c2"))).toEqual([{ amount: 16, token: EARNED_EQUITY_TOKEN, source: ROLE_PERIOD_SOURCE }]);
      expect(store.carry.get(key)).toEqual({ paidMinor: 3100, issuedUnits: 31 });
      // Every cent of $31.00 is in the ledger: 31 whole units at 1 per $1, nothing carried, nothing lost.
      expect(await balanceOf(pool, memberAccount(u), EARNED_EQUITY_TOKEN)).toBe(31);
    }
  });

  it("L8: a blank rate leaves a confirmed delivery owed, and the issue press posts it once the village writes the rate", async () => {
    const u = await member("cp-rate-later");
    const store = memoryStore([facts({ id: "dl-rate", partId: "pt-rate", offerId: "of-rate", kind: "knowledge", recipientUserId: u })]);
    rate = null;
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-rate", by: "u-a" });
    expect(r).toMatchObject({ ok: true, outcome: { tokenUnits: null, holds: ["rate-unset"], issuedAt: null } });
    const key = deliveryKey("of-rate", "pt-rate", "dl-rate");
    expect(await rowsUnder(key)).toHaveLength(0);
    rate = 2;
    expect(await issueConfirmedDelivery(deps(store), "dl-rate")).toMatchObject({ ok: true, outcome: { tokenUnits: units(3000), postingKey: key } });
    expect(await issueConfirmedDelivery(deps(store), "dl-rate")).toEqual({ ok: true, outcome: null });
    expect(await rowsUnder(key)).toEqual([{ amount: units(3000), token: EARNED_EQUITY_TOKEN, source: DELIVERY_SOURCE }]);
    rate = 1;
  });

  it("L9: before launch the confirmation is kept and the value waits as owed; after launch it posts once", async () => {
    const u = await member("cp-prelaunch");
    const store = memoryStore([facts({ id: "dl-pre", partId: "pt-pre", offerId: "of-pre", recipientUserId: u })]);
    const key = deliveryKey("of-pre", "pt-pre", "dl-pre");
    const r = await asIfBeforeLaunch(pool, () => pressDeliveryKey(deps(store), { deliveryId: "dl-pre", by: "u-a" }));
    expect(r).toMatchObject({ ok: true, outcome: { holds: ["not-launched"], issuedAt: null } });
    expect(store.rows.get("dl-pre")?.confirmedBy).toBe("u-a");
    expect(await rowsUnder(key)).toHaveLength(0);
    expect(await issueConfirmedDelivery(deps(store), "dl-pre")).toMatchObject({ ok: true, outcome: { postingKey: key } });
    expect(await rowsUnder(key)).toHaveLength(1);
  });

  it("L10: someone with no account yet is owed, and nothing posts", async () => {
    const store = memoryStore([facts({ id: "dl-noacct", partId: "pt-na", offerId: "of-na", recipientUserId: null })]);
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-noacct", by: "u-a" });
    expect(r).toMatchObject({ ok: true, outcome: { holds: ["no-account"], issuedAt: null } });
    expect(await rowsUnder(deliveryKey("of-na", "pt-na", "dl-noacct"))).toHaveLength(0);
    expect(await issueConfirmedDelivery(deps(store), "missing")).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("L11: a confirmed delivery cannot be paused; a pause changes nothing in the ledger", async () => {
    const u = await member("cp-pause");
    const store = memoryStore([facts({ id: "dl-pause", partId: "pt-pause", offerId: "of-pause", recipientUserId: u })]);
    const before = await crowdpoolRows();
    expect(await setDeliveryPaused(deps(store), { deliveryId: "dl-pause", paused: true })).toEqual({ ok: true });
    expect(store.rows.get("dl-pause")?.pausedAt).not.toBeNull();
    expect(await pressDeliveryKey(deps(store), { deliveryId: "dl-pause", by: "u-a" })).toEqual({ ok: false, code: "PAUSED" });
    expect(await crowdpoolRows()).toBe(before);
    await setDeliveryPaused(deps(store), { deliveryId: "dl-pause", paused: false });
    await pressDeliveryKey(deps(store), { deliveryId: "dl-pause", by: "u-a" });
    expect(await setDeliveryPaused(deps(store), { deliveryId: "dl-pause", paused: true })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
  });

  it("L2: after every case above, the equity mirror holds no ledger row and every crowdpool row is Earned Equity from its faucet", async () => {
    expect(await rowsOf("equity")).toBe(0);
    const [rows] = await pool.query<any[]>("SELECT DISTINCT `token_type`, `from_account` FROM `token_ledger` WHERE `source` IN (?, ?)", [DELIVERY_SOURCE, ROLE_PERIOD_SOURCE]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(String(r.token_type)).toBe(EARNED_EQUITY_TOKEN);
      expect(String(r.from_account)).toBe(faucetFor(EARNED_EQUITY));
    }
  });
});

describe("K46 c: a TEST campaign's delivery issues nothing, and its second key is refused before money_in is asked", () => {
  // A connection that answers only the transaction's own lock wait (K56 point 5): a posting, a carry read or any other SQL
  // on it throws, so a press that settles here provably wrote nothing to any ledger.
  const bareQuery = async (q: string) => {
    if (/innodb_lock_wait_timeout/.test(q)) return [{ affectedRows: 0 }, []];
    throw new Error("this bare connection runs no SQL");
  };
  const bare = { getConnection: async () => ({ beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {}, query: bareQuery }) } as unknown as mysql.Pool;
  const at = new Date("2027-02-10T15:00:00Z");
  const registerEarnedEquity = () =>
    loadTokenRegistry({ query: async () => [[{ slug: EARNED_EQUITY_TOKEN, name: "Earned Equity", description: null, kind: "equity", governance: "platform", transferable: 0, decimals: 0, active: 1, is_example: 0, expiry_policy: null }], []] } as unknown as mysql.Pool);
  /** `mark`: the campaign is marked TEST, is marked ordinary, or its context says nothing (every campaign before K46). */
  const testDeps = (store: DeliveryStore, moneyIn: MoneyInSeam | null, mark: "test" | "ordinary" | "unsaid" = "test"): DeliveryDeps => ({
    pool: bare, store, context: async () => ({ currency: "USD", tokensPerUnit: 1, ...(mark === "unsaid" ? {} : { test: mark === "test" }) }), moneyIn, now: () => at, today: () => TODAY,
  });

  it("a role's first key settles nothing: no posting, no carry, nothing issued; the confirmation stands and the stewards read why", async () => {
    await registerEarnedEquity();
    const store = memoryStore([facts({ id: "dl-t1", kind: "role" })]);
    const r = await pressDeliveryKey(testDeps(store, null), { deliveryId: "dl-t1", by: "u-steward" });
    expect(r).toMatchObject({ ok: true, outcome: { holds: ["refused"], refusal: TEST_REFUSAL, issuedAt: null, postingKey: null, tokenUnits: null } });
    expect(store.carry.size).toBe(0);
    expect(store.outcomes.get("dl-t1")).toMatchObject({ holds: ["refused"], refusal: TEST_REFUSAL, issuedAt: null });
    // The issue press settles nothing either, however often it is pressed.
    const again = await issueConfirmedDelivery(testDeps(store, null), "dl-t1", { by: "u-steward" });
    expect(again).toMatchObject({ ok: true, outcome: { holds: ["refused"], refusal: TEST_REFUSAL, issuedAt: null } });
    expect(store.carry.size).toBe(0);
  });

  it("the control: the same press on an ordinary campaign goes on to post (and this bare connection cannot)", async () => {
    await registerEarnedEquity();
    for (const mark of ["ordinary", "unsaid"] as const) {
      const store = memoryStore([facts({ id: "dl-t2", kind: "role" })]);
      await expect(pressDeliveryKey(testDeps(store, null, mark), { deliveryId: "dl-t2", by: "u-steward" }), mark).rejects.toThrow();
    }
  });

  it("cash goes to money_in for its record, which issues nothing; the second key is refused and money_in is never asked to sign or issue", async () => {
    await registerEarnedEquity();
    const m = fakeMoneyIn();
    const store = memoryStore([facts({ id: "dl-t3", kind: "cash", valueMinor: 10_000 })]);
    const first = await pressDeliveryKey(testDeps(store, m.seam), { deliveryId: "dl-t3", by: "u-steward", receivedOn: "2027-02-01", channel: "bank" });
    expect(first).toMatchObject({ ok: true, outcome: { holds: ["awaiting-money-in"], issuedAt: null } });
    expect(m.calls.record).toBe(1);
    const second = await signOffDelivery(testDeps(store, m.seam), { deliveryId: "dl-t3", by: "u-signer", signoffHolders: ["u-signer"] });
    expect(second).toEqual({ ok: false, code: TEST_CAMPAIGN });
    // A sign-off already mirrored (a press after money_in's own) asks money_in to issue on an ordinary campaign: never here.
    store.rows.get("dl-t3")!.secondKeyBy = "u-signer";
    expect(await signOffDelivery(testDeps(store, m.seam), { deliveryId: "dl-t3", by: "u-signer-2", signoffHolders: ["u-signer-2"] })).toEqual({ ok: false, code: TEST_CAMPAIGN });
    expect(m.calls.signOff).toBe(0);
    expect(m.calls.issue).toBe(0);
    expect(store.rows.get("dl-t3")!.issuedAt).toBeNull();
  });
});
