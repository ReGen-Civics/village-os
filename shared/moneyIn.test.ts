import { describe, expect, it } from "vitest";
import {
  CROWDPOOL_CASH_SOURCE,
  CROWDPOOL_GOODS_SOURCE,
  MONEY_IN_SOURCES,
  MONEY_IN_STATUSES,
  MONEY_IN_TOKEN,
  canMove,
  fingerprintInput,
  holdsFor,
  isCampaignEarmark,
  asTokenRate,
  canonicalLockRef,
  moneyInRate,
  normalizeEarmark,
  moneyInDedupeKey,
  moneyInDeliveryKey,
  deliveryDiffers,
  type DeliveryFacts,
  moneyInSource,
  X6_BAND_PCT,
  X6_WINDOW_DAYS,
  frozenVoicePrice,
  x6Verdict,
  type MoneyInIssuingFields,
  personKeysOf,
  samePerson,
} from "./moneyIn";
import { INVESTMENT_EQUITY_SOURCE, voiceSourceKind } from "./voiceFromMoney";
import { EARNED_EQUITY_TOKEN, EMPTY_CARRY, carryRateKey, tokenUnitsFor, tokensWithCarry, type CarryState, type TokenRate } from "./crowdpool";
import { canonicalJson } from "./canonicalJson";

describe("money in: one token, the source behind the scenes (R18)", () => {
  it("issues the village's own equity token, the one the crowdpool engine posts, and never the Hypha mirror", () => {
    expect(MONEY_IN_TOKEN).toBe("earned-equity");
    expect(MONEY_IN_TOKEN).toBe(EARNED_EQUITY_TOKEN);
    expect(MONEY_IN_TOKEN).not.toBe("equity");
  });

  it("names the door the value came through on the ledger row", () => {
    expect(moneyInSource("investment", "cash")).toBe(INVESTMENT_EQUITY_SOURCE);
    expect(moneyInSource("investment", "goods")).toBe(INVESTMENT_EQUITY_SOURCE);
    expect(moneyInSource("contribution", "cash")).toBe(CROWDPOOL_CASH_SOURCE);
    expect(moneyInSource("contribution", "goods")).toBe(CROWDPOOL_GOODS_SOURCE);
    expect([...MONEY_IN_SOURCES].sort()).toEqual(["crowdpool_cash", "crowdpool_goods", "investment"]);
  });

  it("keeps a co-founder's crowdpool gift apart from an investment (R5: crowdpooling is not investing)", () => {
    expect(moneyInSource("contribution", "cash")).not.toBe(INVESTMENT_EQUITY_SOURCE);
    expect(moneyInSource("contribution", "goods")).not.toBe(INVESTMENT_EQUITY_SOURCE);
  });

  it("names no money-in source as work, so no work-only Voice count can ever read one", () => {
    for (const s of MONEY_IN_SOURCES) expect(voiceSourceKind(s)).not.toBe("work");
  });
});

describe("money in: the hold (R5) reads the earmark as well as the kind", () => {
  const off = { cashTokensOn: false };
  const on = { cashTokensOn: true };

  it("holds a co-founder's cash while the legal switch is off, and lets it go when it is on", () => {
    const cash = { kind: "contribution" as const, form: "cash" as const, earmark: "campaign:c1" };
    expect(holdsFor(cash, off)).toEqual(["legal-ruling"]);
    expect(holdsFor(cash, on)).toEqual([]);
  });

  it("holds campaign cash recorded under the investor path's kind, so the hold cannot be stepped around", () => {
    expect(holdsFor({ kind: "investment", form: "cash", earmark: "campaign:c1" }, off)).toEqual(["legal-ruling"]);
  });

  it("never holds goods, and never holds investor-path cash that names no campaign", () => {
    expect(holdsFor({ kind: "contribution", form: "goods", earmark: "campaign:c1" }, off)).toEqual([]);
    expect(holdsFor({ kind: "investment", form: "cash", earmark: "founding" }, off)).toEqual([]);
    expect(holdsFor({ kind: "investment", form: "cash", earmark: "" }, off)).toEqual([]);
  });

  it("holds campaign cash under any spelling of the earmark (lead L-3)", () => {
    for (const earmark of ["Campaign:c1", "CAMPAIGN:c1", " campaign: c1"]) {
      expect(holdsFor({ kind: "investment", form: "cash", earmark }, off), earmark).toEqual(["legal-ruling"]);
    }
  });

  it("reads a campaign earmark only when it names one", () => {
    expect(isCampaignEarmark("campaign:x")).toBe(true);
    expect(isCampaignEarmark(" campaign:x ")).toBe(true);
    expect(isCampaignEarmark("campaign:")).toBe(false);
    expect(isCampaignEarmark("campaigns:x")).toBe(false);
    expect(isCampaignEarmark("Campaign:x")).toBe(true);
    expect(normalizeEarmark("Campaign:x")).toEqual({ ok: true, earmark: "campaign:x" });
    expect(normalizeEarmark(" campaign : x ")).toEqual({ ok: true, earmark: "campaign:x" });
    expect(normalizeEarmark("\uFF43ampaign:x")).toEqual({ ok: true, earmark: "campaign:x" });
    expect(normalizeEarmark("campaign:AbC")).toEqual({ ok: true, earmark: "campaign:AbC" });
    expect(normalizeEarmark("campaign-x")).toEqual({ ok: false });
    expect(normalizeEarmark("founding")).toEqual({ ok: true, earmark: "founding" });
    expect(isCampaignEarmark("")).toBe(false);
  });
});

describe("money in: the life of a record", () => {
  it("issues only from signed_off, and signs off only after the person's yes", () => {
    for (const from of MONEY_IN_STATUSES) {
      expect(canMove(from, "issued")).toBe(from === "signed_off");
      expect(canMove(from, "awaiting_signoff")).toBe(from === "awaiting_holder_yes");
      expect(canMove(from, "signed_off")).toBe(from === "awaiting_signoff" || from === "held" || from === "in_notice");
      expect(canMove(from, "in_notice")).toBe(from === "awaiting_signoff");
    }
  });

  it("never comes back from an ending", () => {
    for (const ended of ["reversed", "disowned", "declined"] as const) {
      for (const to of MONEY_IN_STATUSES) expect(canMove(ended, to)).toBe(false);
    }
  });

  it("reverses what issued, and ends what has not issued yet (finding 5)", () => {
    for (const from of MONEY_IN_STATUSES) {
      expect(canMove(from, "reversed")).toBe(["issued", "in_notice", "held", "signed_off"].includes(from));
      expect(canMove(from, "declined")).toBe(["awaiting_signoff", "in_notice", "held", "signed_off"].includes(from));
    }
    expect(canMove("held", "disowned")).toBe(true);
  });
});

describe("money in: a record's rate, read back from its snapshot (K22)", () => {
  const snapshot = (o: Record<string, unknown>) => JSON.stringify(o);

  it("reads the rate and scales a record was frozen at, and nothing else", () => {
    expect(moneyInRate(snapshot({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 16.06 }))).toEqual({ tokensPerUnit: 16.06, currencyDigits: 2, tokenDecimals: 0 });
    expect(moneyInRate(snapshot({ currencyDigits: 0, tokenDecimals: 2, tokensPerUnit: 0.002 }))).toEqual({ tokensPerUnit: 0.002, currencyDigits: 0, tokenDecimals: 2 });
    // A fraction stays a fraction, cleaned to its own two fields.
    expect(moneyInRate(snapshot({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: { numerator: 2, denominator: 3, note: "x" } }))).toEqual({ tokensPerUnit: { numerator: 2, denominator: 3 }, currencyDigits: 2, tokenDecimals: 0 });
    expect(asTokenRate({ numerator: 2, denominator: 0 })).toBeNull();
    expect(asTokenRate({ numerator: 2.5, denominator: 3 })).toBeNull();
    expect(asTokenRate("3")).toBeNull();
    for (const bad of [
      "",
      "{",
      "null",
      snapshot({ currencyDigits: 2, tokenDecimals: 0 }),
      snapshot({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 0 }),
      snapshot({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: -1 }),
      snapshot({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: "3" }),
      snapshot({ currencyDigits: 1.5, tokenDecimals: 0, tokensPerUnit: 3 }),
      snapshot({ currencyDigits: 2, tokenDecimals: -1, tokensPerUnit: 3 }),
    ]) {
      expect(moneyInRate(bad), bad).toBeNull();
    }
  });

  it("issues the floor of all the value at the exact rate, posting by posting, against an independent oracle (K22)", () => {
    // The oracle knows nothing of the contract: a number is its shortest decimal, a fraction is itself, in BigInt.
    const exact = (rate: TokenRate): { num: bigint; den: bigint } => {
      if (typeof rate !== "number") return { num: BigInt(rate.numerator), den: BigInt(rate.denominator) };
      const [whole, frac = ""] = String(rate).split(".");
      return { num: BigInt(whole + frac), den: BigInt("1" + "0".repeat(frac.length)) };
    };
    const oracle = (paidMinor: number, rate: TokenRate, digits: number) => {
      const r = exact(rate);
      return Number((BigInt(paidMinor) * r.num) / (r.den * BigInt("1" + "0".repeat(digits))));
    };
    /** money_in's own path: the rate frozen in a snapshot, read back, then the contract's carry. */
    const issuedAfter = (value: number, rate: TokenRate, digits: number, postings: number): number[] => {
      const frozen = moneyInRate(canonicalJson({ currencyDigits: digits, tokenDecimals: 0, tokensPerUnit: rate }));
      expect(frozen, JSON.stringify(rate)).not.toBeNull();
      let carry: CarryState = EMPTY_CARRY;
      const out: number[] = [];
      for (let i = 0; i < postings; i++) {
        carry = tokensWithCarry(value, carry, frozen!.currencyDigits, frozen!.tokensPerUnit, frozen!.tokenDecimals)!.carry;
        out.push(carry.issuedUnits);
      }
      return out;
    };
    const rates: TokenRate[] = [
      2 / 3, { numerator: 2, denominator: 3 }, 1 / 7, { numerator: 1, denominator: 7 }, 5 / 7, { numerator: 5, denominator: 7 },
      16.06, 16.08, 3, 7, 1, 0.002, 2380.95, { numerator: 11, denominator: 13 },
    ];
    for (const digits of [2, 0]) {
      for (const rate of rates) {
        for (const value of [1, 34, 300, 700, 10_000, 238_095]) {
          const got = issuedAfter(value, rate, digits, 120);
          got.forEach((units, i) => expect(units, `${JSON.stringify(rate)} x ${value} at ${digits} digits, posting ${i + 1}`).toBe(oracle(value * (i + 1), rate, digits)));
        }
      }
    }
    // The cases that found the defects, by name.
    expect(issuedAfter(300, 5 / 7, 2, 7)[6], "seven $3.00 at 5/7: 15, never 14").toBe(15);
    expect(issuedAfter(300, 2 / 3, 2, 1)[0], "$3.00 at 2/3 as the number").toBe(1);
    expect(issuedAfter(300, { numerator: 2, denominator: 3 }, 2, 1)[0], "$3.00 at 2/3 as the fraction").toBe(2);
    expect(issuedAfter(10_000, 16.06, 2, 1)[0], "$100 at 16.06").toBe(1_606);
    expect(issuedAfter(34, 3, 2, 100)[99], "100 x $0.34 at 3").toBe(102);
    expect(issuedAfter(34, 7, 2, 100)[99], "100 x $0.34 at 7").toBe(238);
  });

  it("takes the record's units and its carry key from the crowdpool contract, so FLOW and the record agree to the unit", () => {
    // $100 at 16.06 is 1,606 units, and its carry lives under the exact fraction 803/50 (v1.2.4).
    expect(tokenUnitsFor(100_00, 2, 16.06, 0)).toBe(1_606);
    expect(carryRateKey(16.06)).toBe("803/50");
    expect(carryRateKey(3)).toBe("3/1");
    expect(carryRateKey({ numerator: 2, denominator: 3 })).toBe("2/3");
    expect(tokenUnitsFor(100_99, 2, 1, 0)).toBe(100);
    expect(tokenUnitsFor(100_00, 2, null, 0)).toBeNull();
    expect(carryRateKey(null)).toBeNull();
  });
});

describe("money in: X6's bound and the frozen Voice price (K25)", () => {
  const verdict = (basisMinor: number, referenceRate: number, amountMinor = 1_000_00) => x6Verdict({ amountMinor, cashDigits: 2, basisMinor, voiceDigits: 2, referenceRate });

  it("accepts a named value within ten percent of the reference rate, and nothing further", () => {
    // $1,000 named as CHF 900 against a reference of 0.88 CHF per dollar: 2.3% off.
    expect(verdict(900_00, 0.88).ok).toBe(true);
    // A bank's 5% spread either way passes; 11% does not.
    expect(verdict(1_050_00, 1).ok).toBe(true);
    expect(verdict(950_00, 1).ok).toBe(true);
    expect(verdict(1_110_00, 1).ok).toBe(false);
    expect(verdict(890_00, 1).ok).toBe(false);
    expect([X6_BAND_PCT, X6_WINDOW_DAYS]).toEqual([10, 7]);
  });

  it("never lets a basis multiply the cash: ADV's EUR 0.01 named as $9,999,999,999 is refused", () => {
    const adv = verdict(999_999_999_900, 1.08, 1);
    expect(adv.ok).toBe(false);
    expect(adv.deviationPct).toBeGreaterThan(1e9);
    expect(verdict(0, 1).ok).toBe(false);
    expect(verdict(1_000_00, 0).ok).toBe(false);
  });

  it("reads a frozen Voice price back only when it is whole", () => {
    expect(frozenVoicePrice(JSON.stringify({ cashPct: 10, modelVersion: 2, voicePerUnit: 1 }))).toEqual({ cashPct: 10, modelVersion: 2, voicePerUnit: 1 });
    for (const bad of [null, "", "{", JSON.stringify({ cashPct: 10, modelVersion: 0, voicePerUnit: 1 }), JSON.stringify({ cashPct: -1, modelVersion: 2, voicePerUnit: 1 }), JSON.stringify({ cashPct: 10, modelVersion: 2 })]) {
      expect(frozenVoicePrice(bad), String(bad)).toBeNull();
    }
  });
});

describe("money in: one receipt, one record; one fingerprint per record", () => {
  it("keys a receipt by its channel, in one spelling (lead 2)", () => {
    expect(moneyInDedupeKey("bank", " TX-1 ")).toBe("bank:tx-1");
    // A delivery's key names no channel, so one delivery is one record on any channel (ADV round 2, A1 and A2).
    expect(moneyInDeliveryKey(" DLV-1 ")).toBe("delivery:dlv-1");
    expect(moneyInDeliveryKey("dlv-1")).toBe(moneyInDeliveryKey("\uFF44\uFF4C\uFF56-1"));
    expect(moneyInDeliveryKey("dlv-1")).not.toBe(moneyInDedupeKey("bank", "dlv-1"));
    expect(moneyInDedupeKey("bank", "tx-1")).toBe(moneyInDedupeKey("bank", "\uFF34\uFF38-1"));
    expect(moneyInDedupeKey("bank", "TX  1")).toBe(moneyInDedupeKey("bank", "tx 1"));
    expect(moneyInDedupeKey("bank", "TX-1")).not.toBe(moneyInDedupeKey("zeffy", "TX-1"));
  });

  const base: MoneyInIssuingFields = {
    id: "r1",
    kind: "contribution",
    form: "cash",
    userId: "u1",
    amountMinor: 500_00,
    currency: "USD",
    channel: "bank",
    receiptRef: "TX-1",
    agreementRef: null,
    earmark: "campaign:c1",
    commitmentId: null,
    receivedOn: "2026-12-01",
    tokenSlug: "earned-equity",
    units: 500,
    voiceBasisMinor: null,
    voiceCurrency: null,
    rateSnapshot: "{}",
  };

  it("changes when any issuing field changes", () => {
    const one = fingerprintInput(base);
    for (const [k, v] of Object.entries({ amountMinor: 501_00, units: 501, userId: "u2", receivedOn: "2026-12-02", form: "goods", earmark: "campaign:c2" })) {
      expect(fingerprintInput({ ...base, [k]: v } as MoneyInIssuingFields)).not.toBe(one);
    }
  });

  it("does not depend on the order the fields were written in", () => {
    const reordered = Object.fromEntries(Object.entries(base).reverse()) as unknown as MoneyInIssuingFields;
    expect(fingerprintInput(reordered)).toBe(fingerprintInput(base));
  });

  it("names what a second ask for a delivery says differently, and the rate only when the rate itself differs (integration round 3)", () => {
    const rate = canonicalJson({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 1 });
    const first: DeliveryFacts = { kind: "contribution", form: "cash", userId: "u1", amountMinor: 500_00, currency: "USD", earmark: "campaign:c1", receivedOn: "2026-12-01", rateSnapshot: rate };
    expect(deliveryDiffers(first, { ...first })).toEqual([]);
    // Units follow from the amount, so a different amount at the same rate is named once, as the amount.
    expect(deliveryDiffers(first, { ...first, amountMinor: 2_000_00 })).toEqual(["amountMinor"]);
    expect(deliveryDiffers(first, { ...first, amountMinor: 2_000_00, receivedOn: "2026-12-02" })).toEqual(["amountMinor", "receivedOn"]);
    // The rate itself: tokens per unit, or either digit count.
    expect(deliveryDiffers(first, { ...first, rateSnapshot: canonicalJson({ currencyDigits: 2, tokenDecimals: 0, tokensPerUnit: 2 }) })).toEqual(["rate"]);
    expect(deliveryDiffers(first, { ...first, rateSnapshot: canonicalJson({ currencyDigits: 2, tokenDecimals: 2, tokensPerUnit: 1 }) })).toEqual(["rate"]);
    // Every fact, in one fixed order.
    const other: DeliveryFacts = { kind: "investment", form: "goods", userId: "u2", amountMinor: 1, currency: "CRC", earmark: "campaign:c2", receivedOn: "2026-12-03", rateSnapshot: "{}" };
    expect(deliveryDiffers(first, other)).toEqual(["kind", "form", "userId", "amountMinor", "currency", "earmark", "receivedOn", "rate"]);
  });
});

describe("money in: a lock reference has one stored form", () => {
  it("folds case, width and edge spaces", () => {
    expect(canonicalLockRef(" LEASE:AbC ")).toBe("lease:abc");
    expect(canonicalLockRef("\uFF4Cease:abc")).toBe("lease:abc");
  });
});

describe("one person, by K26's key (the stewards' routes)", () => {
  it("keys every address the contract's way, and drops what names nobody", () => {
    expect(personKeysOf(["Steward+cp@Example.COM", "steward@example.com", null, "", "  "])).toEqual(["steward@example.com"]);
  });

  it("is the same person by account, or by any address naming the same person", () => {
    const a = { id: "u-1", keys: personKeysOf(["a@example.com"]) };
    expect(samePerson(a, { id: "u-1", keys: [] })).toBe(true);
    expect(samePerson(a, { id: "u-2", keys: personKeysOf(["A+phone@EXAMPLE.com"]) })).toBe(true);
    expect(samePerson(a, { id: "u-2", keys: personKeysOf(["b@example.com"]) })).toBe(false);
    // An empty account id never matches another empty one.
    expect(samePerson({ id: "", keys: [] }, { id: "", keys: [] })).toBe(false);
  });
});
