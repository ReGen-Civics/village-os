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
  canonicalLockRef,
  moneyInRate,
  normalizeEarmark,
  moneyInDedupeKey,
  moneyInSource,
  type MoneyInIssuingFields,
} from "./moneyIn";
import { INVESTMENT_EQUITY_SOURCE, voiceSourceKind } from "./voiceFromMoney";
import { EARNED_EQUITY_TOKEN, carryRateKey, tokenUnitsFor } from "./crowdpool";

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

  it("takes the record's units and its carry key from the crowdpool contract, so FLOW and the record agree to the unit", () => {
    // $100 at 16.06 is 1,606 units, and its carry lives under the exact fraction 803/50 (v1.2.4).
    expect(tokenUnitsFor(100_00, 2, 16.06, 0)).toBe(1_606);
    expect(carryRateKey(16.06)).toBe("803/50");
    expect(carryRateKey(3)).toBe("3/1");
    expect(tokenUnitsFor(100_99, 2, 1, 0)).toBe(100);
    expect(tokenUnitsFor(100_00, 2, null, 0)).toBeNull();
    expect(carryRateKey(null)).toBeNull();
  });
});

describe("money in: one receipt, one record; one fingerprint per record", () => {
  it("keys a receipt by its channel, in one spelling (lead 2)", () => {
    expect(moneyInDedupeKey("bank", " TX-1 ")).toBe("bank:tx-1");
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

describe("money in: a lock reference has one stored form", () => {
  it("folds case, width and edge spaces", () => {
    expect(canonicalLockRef(" LEASE:AbC ")).toBe("lease:abc");
    expect(canonicalLockRef("\uFF4Cease:abc")).toBe("lease:abc");
  });
});
