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
  isCanonicalCampaignEarmark,
  moneyInDedupeKey,
  moneyInSource,
  moneyInUnits,
  type MoneyInIssuingFields,
} from "./moneyIn";
import { INVESTMENT_EQUITY_SOURCE, voiceSourceKind } from "./voiceFromMoney";
import { EARNED_EQUITY_TOKEN, tokenUnitsFor } from "./crowdpool";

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
    expect(isCanonicalCampaignEarmark("campaign:x")).toBe(true);
    expect(isCanonicalCampaignEarmark("Campaign:x")).toBe(false);
    expect(isCanonicalCampaignEarmark("campaign: x")).toBe(false);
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

  it("reverses only what was issued", () => {
    for (const from of MONEY_IN_STATUSES) expect(canMove(from, "reversed")).toBe(from === "issued");
  });
});

describe("money in: units", () => {
  it("is the crowdpool contract's own arithmetic, so FLOW and the record agree to the unit", () => {
    for (const [value, digits, rate, decimals] of [
      [20_000_000, 2, 1, 0],
      [1_000_050, 2, 1, 0],
      [10_000_00, 2, 0.002, 2],
      [7, 0, 3, 0],
      [1, 2, 1, 0],
    ] as const) {
      expect(moneyInUnits(value, digits, rate, decimals)).toBe(tokenUnitsFor(value, digits, rate, decimals));
    }
  });

  it("is blank until the village writes a rate (R13), and floors what the member receives", () => {
    expect(moneyInUnits(100_00, 2, null, 0)).toBeNull();
    expect(moneyInUnits(100_00, 2, 0, 0)).toBeNull();
    expect(moneyInUnits(100_99, 2, 1, 0)).toBe(100);
    expect(moneyInUnits(0, 2, 1, 0)).toBe(0);
  });
});

describe("money in: one receipt, one record; one fingerprint per record", () => {
  it("keys a receipt by its channel", () => {
    expect(moneyInDedupeKey("bank", " TX-1 ")).toBe("bank:TX-1");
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
});
