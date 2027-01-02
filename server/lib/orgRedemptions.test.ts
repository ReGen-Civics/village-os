/**
 * A VENTURE REDEEMS ITS CREDITS (0420, credits lane 2), against a scratch
 * schema, and the pure decisions with no database at all.
 *
 * What this file holds the ledger to:
 *
 *   1. The door ships shut, and only the people seated in the venture's role
 *      can ask.
 *   2. Asking moves the credits from the venture to the hold in the same
 *      transaction as the row, priced at the peg, with the rate written down.
 *   3. Confirming burns from the hold to `sys:redeemed`; nobody who runs the
 *      venture or asked can confirm; a reference is required; a second
 *      decision is refused.
 *   4. Refusing and cancelling return the credits, once.
 *   5. The per-cycle cap is counted across every venture, waiting plus
 *      confirmed, and 0 means zero; two ventures racing cannot both pass it.
 *   6. A venture's payout is never "paid by the village" for the person who ran it.
 *
 * Every database case ends on `checkLedgerInvariants` (sum-zero per token,
 * cache equals recomputation, no non-faucet account negative) and on the hold
 * reconciling with the waiting rows.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import {
  CYCLE_POOL_FAUCET,
  balanceOf,
  checkLedgerInvariants,
  contributionTokens,
  hasBeenPaidByVillage,
  loadTokenRegistry,
  memberAccount,
  postTransfer,
  tokenDef,
} from "./ledger";
import { toLedgerUnits } from "./economy";
import { setVariable } from "./variables";
import { openOrgAccount, orgBalance } from "./orgAccounts";
import { REDEEMED } from "./redemption";
import { orgRedemptionRow } from "../repos/orgRedemptions";
import { orgAccountRow } from "../repos/orgAccounts";
import { register as registerRoutes } from "../routes/orgRedemptions";
import { VARIABLES } from "../../shared/gameVariables";
import { formatMoney } from "../../shared/money";
import {
  REMIND_AFTER_MS,
  decideOrgRedemption,
  openPayTo,
  orgHoldReconciliation,
  orgRedemptionTerms,
  orgRedemptionView,
  redeemedMoney,
  remindWaitingOrgRedemptions,
  requestOrgRedemption,
} from "./orgRedemptions";
import {
  ORG_REDEMPTION_CAP_KEY,
  ORG_REDEMPTION_CURRENCIES_KEY,
  ORG_REDEMPTION_FEE_KEY,
  ORG_REDEMPTION_HOLD,
  ORG_REDEMPTION_OPEN_KEY,
  orgDecideRefusal,
  lastFour,
  paidFigures,
  orgRedemptionMoveRefusal,
  parseOrgRedemptionCurrencies,
  quoteOrgRedemption,
  feeBpsOf,
  orgRedemptionNet,
} from "../../shared/orgRedemptions";

describe("the pure decisions", () => {
  it("prices at the peg, and converts through the daily table with the rate kept", () => {
    const usd = quoteOrgRedemption({ wholeCredits: 25, currency: "USD", pegCurrency: "USD", pegRate: 1, rates: {}, asOf: null });
    expect(usd).toMatchObject({ rateMinor: 100, grossMinor: 2500, fxRate: null, fxAsOf: null });
    // EUR-based table: 1 EUR = 1.1 USD = 550 CRC, so 1 USD = 500 CRC.
    const crc = quoteOrgRedemption({ wholeCredits: 3, currency: "CRC", pegCurrency: "USD", pegRate: 1, rates: { USD: 1.1, CRC: 550 }, asOf: "2026-11-23" });
    expect(crc?.fxRate).toBeCloseTo(500, 6);
    expect(crc?.fxAsOf).toBe("2026-11-23");
    expect(crc?.grossMinor).toBe(3 * (crc?.rateMinor ?? 0));
    expect(quoteOrgRedemption({ wholeCredits: 3, currency: "CRC", pegCurrency: "USD", pegRate: 1, rates: {}, asOf: null }), "no daily rate, no price").toBeNull();
    expect(quoteOrgRedemption({ wholeCredits: 3, currency: "USD", pegCurrency: "USD", pegRate: 0, rates: {}, asOf: null }), "a rate of 0 is no rate").toBeNull();
  });

  it("reads the currency list, never empty", () => {
    expect(parseOrgRedemptionCurrencies("usd, crc,USD")).toEqual(["USD", "CRC"]);
    expect(parseOrgRedemptionCurrencies("")).toEqual(["USD"]);
  });

  it("refuses a confirmer who runs the venture or asked, and one with no reference", () => {
    const base = { to: "confirmed" as const, actorHoldsKey: true, paidValid: true, actorRunsIt: false, actorAsked: false, paymentRef: "TX-1", note: "" };
    expect(orgDecideRefusal(base)).toBeNull();
    expect(orgDecideRefusal({ ...base, actorHoldsKey: false }), "no admin stands in for a key holder").toMatch(/Only someone the village has given the redemption key/);
    expect(orgDecideRefusal({ ...base, paidValid: false })).toMatch(/what was paid/);
    expect(orgDecideRefusal({ ...base, actorRunsIt: true })).toMatch(/You run this venture/);
    expect(orgDecideRefusal({ ...base, actorAsked: true })).toMatch(/You asked for this redemption/);
    expect(orgDecideRefusal({ ...base, paymentRef: " " })).toMatch(/reference/);
    expect(orgDecideRefusal({ ...base, to: "refused", note: "" })).toMatch(/Say why/);
  });

  it("works out the rate actually paid from what went out", () => {
    expect(paidFigures({ paidMinor: 1000, paidCurrency: "USD", credits: 10, pegCurrency: "USD", pegRate: 1, feeBps: null })).toEqual({ rateMinor: 100, fxRate: null });
    const crc = paidFigures({ paidMinor: 512000, paidCurrency: "CRC", credits: 10, pegCurrency: "USD", pegRate: 1, feeBps: null });
    expect(crc.rateMinor).toBe(51200);
    expect(crc.fxRate).toBeCloseTo(512, 6);
    expect(lastFour("Bank account 0001 2345 6789")).toBe("6789");
  });

  it("takes the cash-out fee from the payment, rounds it, and has none on an old row", () => {
    expect(feeBpsOf(2)).toBe(200);
    expect(feeBpsOf(2.5)).toBe(250);
    expect(feeBpsOf(0)).toBe(0);
    expect(feeBpsOf(-3)).toBe(0);
    expect(feeBpsOf(Number.NaN)).toBe(0);
    expect(feeBpsOf(250)).toBe(10000);
    expect(orgRedemptionNet(1000, 200)).toEqual({ feeMinor: 20, netMinor: 980 });
    expect(orgRedemptionNet(1000, null), "a row from before the fee has none").toEqual({ feeMinor: 0, netMinor: 1000 });
    expect(orgRedemptionNet(33, 250)).toEqual({ feeMinor: 1, netMinor: 32 });
    expect(orgRedemptionNet(500, 99999), "never more than the payment").toEqual({ feeMinor: 500, netMinor: 0 });
  });

  it("reads the rate paid with the fee added back, so the fee is never recorded as a worse exchange rate", () => {
    const paid = { paidMinor: 490000, paidCurrency: "CRC", credits: 10, pegCurrency: "USD", pegRate: 1 };
    // Worth 5,000 colones at 500 to the dollar, 4,900 sent after a fee of 2%.
    expect(paidFigures({ ...paid, feeBps: 200 })).toEqual({ rateMinor: 50000, fxRate: 500 });
    expect(paidFigures({ ...paid, paidMinor: 980, paidCurrency: "USD", feeBps: 200 })).toEqual({ rateMinor: 100, fxRate: null });
    // No fee, and a row from before it: the amount as it stands.
    for (const feeBps of [0, null]) expect(paidFigures({ ...paid, feeBps })).toEqual({ rateMinor: 49000, fxRate: 490 });
    expect(paidFigures({ ...paid, feeBps: 10000 }), "a fee of everything leaves no rate to read").toEqual({ rateMinor: 0, fxRate: null });
  });

  it("never moves a settled redemption", () => {
    expect(orgRedemptionMoveRefusal("confirmed", "refused")).toMatch(/gone/);
    expect(orgRedemptionMoveRefusal("cancelled", "confirmed")).toMatch(/already cancelled/);
    expect(orgRedemptionMoveRefusal("requested", "confirmed")).toBeNull();
  });
});

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[orgRedemptions.test] TEST_DATABASE_URL not set. Venture redemption is UNCHECKED here.");
}

const TOKEN = "credits";
const units = (human: number) => toLedgerUnits(TOKEN, human);
const FX = { rates: {} as Record<string, number>, asOf: null };
const since = () => new Date(Date.now() - 24 * 60 * 60 * 1000);

describe.skipIf(!configured)("a venture redeems its credits", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;

  const conserves = async () => {
    const inv = await checkLedgerInvariants(pool);
    expect(inv.problems).toEqual([]);
    for (const r of await orgHoldReconciliation(pool)) expect(r.driftUnits, `hold drift for ${r.token}`).toBe(0);
  };
  const member = async (id: string) => {
    await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [id, `Name ${id}`, `${id}@example.test`, "h"]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  };
  const role = async (id: string) => {
    await pool.query("INSERT INTO org_roles (id, name, active, is_example) VALUES (?,?,1,0)", [id, `Role ${id}`]); // module-review-ok: fixture SQL against the S5 scratch schema
  };
  const seat = async (roleId: string, userId: string) => {
    await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema
      "INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key, is_example) VALUES (?,?,?,?,?,0)",
      [`as-${roleId}-${userId}-${++n}`, roleId, "member", userId, `mem:${userId}`],
    );
  };
  /** Give a venture credits the way the village does: a member pays it, here straight from the pool faucet. */
  const fund = async (roleId: string, credits: number) => {
    const r = await postTransfer(pool, { from: CYCLE_POOL_FAUCET, to: `org:${roleId}`, tokenType: TOKEN, amount: units(credits), source: "org_send", idempotencyKey: `fund:${roleId}:${++n}` });
    expect(r.ok, r.error).toBe(true);
  };
  const ask = (userId: string, orgRoleId: string, amount: number, extra: Partial<{ currency: string; payTo: string; payRef: string; feePct: number }> = {}) =>
    requestOrgRedemption(pool, { userId, orgRoleId, tokenSlug: TOKEN, amount, currency: extra.currency ?? "USD", payTo: extra.payTo ?? "Bank account 0001 2345 6789", payRef: extra.payRef, feePct: extra.feePct, cycleStart: since(), fx: FX });
  const KEY = "ab".repeat(32);
  const keyBefore = process.env.VILLAGE_SECRETS_KEY;

  beforeAll(async () => {
    process.env.VILLAGE_SECRETS_KEY = KEY;
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
    for (const id of ["runner", "runner2", "treasurer", "other"]) await member(id);
    await role("cafe");
    await role("bakery");
    await seat("cafe", "runner");
    await seat("bakery", "runner2");
    for (const r of ["cafe", "bakery"]) expect((await openOrgAccount(pool, { orgRoleId: r, openedBy: null })).ok).toBe(true);
    await fund("cafe", 80);
    await fund("bakery", 80);
  }, 180_000);

  afterAll(async () => {
    if (keyBefore === undefined) delete process.env.VILLAGE_SECRETS_KEY;
    else process.env.VILLAGE_SECRETS_KEY = keyBefore;
    for (const k of [ORG_REDEMPTION_OPEN_KEY, ORG_REDEMPTION_CAP_KEY, ORG_REDEMPTION_CURRENCIES_KEY, ORG_REDEMPTION_FEE_KEY]) await setVariable(pool, k, "").catch(() => undefined);
    await pool?.end();
    await db?.drop();
  });

  it("is shut when a village is born, and open only to the venture's own people", async () => {
    const shut = await ask("runner", "cafe", 10);
    expect(shut).toMatchObject({ ok: false, status: 403 });
    if (!shut.ok) expect(shut.error).toMatch(/cannot redeem credits in this village yet/);
    await setVariable(pool, ORG_REDEMPTION_OPEN_KEY, "true");
    expect(await ask("other", "cafe", 10)).toMatchObject({ ok: false, status: 403 });
    expect(await ask("runner", "bakery", 10), "running one venture opens no other").toMatchObject({ ok: false, status: 403 });
    expect(await ask("runner", "nowhere", 10)).toMatchObject({ ok: false, status: 404 });
    expect(await orgBalance(pool, "cafe", TOKEN)).toBe(units(80));
  });

  it("holds the credits with the row, priced at the peg, and refuses what it cannot price", async () => {
    expect(await ask("runner", "cafe", 10, { payTo: " " })).toMatchObject({ ok: false, status: 409 });
    expect(await ask("runner", "cafe", 500)).toMatchObject({ ok: false, status: 409 });
    expect(await ask("runner", "cafe", 10, { currency: "EUR" }), "a currency the village does not offer").toMatchObject({ ok: false, status: 409 });
    await setVariable(pool, ORG_REDEMPTION_CURRENCIES_KEY, "USD,CRC");
    const noRate = await ask("runner", "cafe", 10, { currency: "CRC" });
    expect(noRate.ok).toBe(false);
    if (!noRate.ok) expect(noRate.error).toMatch(/no daily rate for CRC/);

    const r = await ask("runner", "cafe", 30);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.row).toMatchObject({ state: "requested", currency: "USD", pegCurrency: "USD", rateMinor: 100, grossMinor: 3000, amountUnits: units(30), requestedBy: "runner" });
    expect(await orgBalance(pool, "cafe", TOKEN)).toBe(units(50));
    expect(await balanceOf(pool, ORG_REDEMPTION_HOLD, TOKEN)).toBe(units(30));
    await conserves();
  });

  it("refuses a confirmation by anyone who runs the venture, and burns on a Treasury confirm", async () => {
    const r = await ask("runner", "cafe", 5);
    if (!r.ok) throw new Error(r.error);
    // A second person seated in the venture, who did not ask, is still refused.
    await seat("cafe", "other");
    const own = await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "other", paymentRef: "TX-own" });
    expect(own).toMatchObject({ ok: false, status: 409 });
    if (!own.ok) expect(own.error).toMatch(/You run this venture/);
    const asker = await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "runner", paymentRef: "TX-own" });
    expect(asker).toMatchObject({ ok: false, status: 409 });
    expect(await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "treasurer", paymentRef: "" })).toMatchObject({ ok: false, status: 409 });

    const retiredBefore = await balanceOf(pool, REDEEMED, TOKEN);
    const ok = await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "treasurer", paymentRef: "TX-555", paidAmount: "abc" }).then((bad) => {
      expect(bad, "a paid amount that is not one is refused").toMatchObject({ ok: false, status: 409 });
      return decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "treasurer", paymentRef: "TX-555", paidAmount: "5.20", paidCurrency: "usd" });
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      // What went out is kept beside what was asked, which is untouched.
      expect(ok.row).toMatchObject({ state: "confirmed", decidedBy: "treasurer", paymentRef: "TX-555", grossMinor: 500, rateMinor: 100, paidCurrency: "USD", paidMinor: 520, paidRateMinor: 104, paidFxRate: null });
    }
    expect(await balanceOf(pool, REDEEMED, TOKEN)).toBe(retiredBefore + units(5));
    const again = await decideOrgRedemption(pool, { id: r.row.id, to: "refused", actorHoldsKey: true, actorUserId: "treasurer", note: "changed my mind" });
    expect(again).toMatchObject({ ok: false, status: 409 });
    expect(await redeemedMoney(pool, "cafe"), "the venture's cash counts what went out").toEqual([{ currency: "USD", minor: 520, text: expect.any(String) }]);
    await conserves();
  });

  it("gives the credits back on a refusal or a cancel, once", async () => {
    const before = await orgBalance(pool, "cafe", TOKEN);
    const a = await ask("runner", "cafe", 4);
    const b = await ask("runner", "cafe", 6);
    if (!a.ok || !b.ok) throw new Error("asks failed");
    expect(await decideOrgRedemption(pool, { id: a.row.id, to: "refused", actorHoldsKey: true, actorUserId: "treasurer", note: "" })).toMatchObject({ ok: false });
    expect((await decideOrgRedemption(pool, { id: a.row.id, to: "refused", actorHoldsKey: true, actorUserId: "treasurer", note: "Not this moon" })).ok).toBe(true);
    expect(await decideOrgRedemption(pool, { id: b.row.id, to: "cancelled", actorUserId: "treasurer" }), "only the venture cancels").toMatchObject({ ok: false, status: 403 });
    expect((await decideOrgRedemption(pool, { id: b.row.id, to: "cancelled", actorUserId: "runner" })).ok).toBe(true);
    expect(await decideOrgRedemption(pool, { id: b.row.id, to: "cancelled", actorUserId: "runner" })).toMatchObject({ ok: false, status: 409 });
    expect(await orgBalance(pool, "cafe", TOKEN)).toBe(before);
    await conserves();
  });

  it("counts the cycle cap across every venture, waiting plus confirmed, and 0 means zero", async () => {
    // So far this cycle: 30 waiting + 5 confirmed for the cafe = 35. Refused and cancelled count nothing.
    const terms = await orgRedemptionTerms(pool, since(), FX);
    expect(terms.usedCredits).toBe(35);
    await setVariable(pool, ORG_REDEMPTION_CAP_KEY, "40");
    const over = await ask("runner2", "bakery", 6);
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.error).toMatch(/redeem 5 more/);
    expect((await ask("runner2", "bakery", 5)).ok).toBe(true);
    await setVariable(pool, ORG_REDEMPTION_CAP_KEY, "0");
    const zero = await ask("runner2", "bakery", 1);
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.error).toMatch(/not redeeming any credits this moon/);
    await conserves();
  });

  it("lets only one of two ventures racing for the last of the cap through", async () => {
    await setVariable(pool, ORG_REDEMPTION_CAP_KEY, "50"); // 40 spoken for, 10 left
    const [x, y] = await Promise.all([ask("runner", "cafe", 10), ask("runner2", "bakery", 10)]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    expect((await orgRedemptionTerms(pool, since(), FX)).usedCredits).toBe(50);
    await conserves();
  });

  it("refuses anybody who does not hold the key, admins included", async () => {
    await setVariable(pool, ORG_REDEMPTION_CAP_KEY, "100");
    const r = await ask("runner2", "bakery", 2);
    if (!r.ok) throw new Error(r.error);
    const admin = await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: false, actorUserId: "treasurer", paymentRef: "TX-9" });
    expect(admin).toMatchObject({ ok: false, status: 409 });
    if (!admin.ok) expect(admin.error).toMatch(/nobody stands in/);
    expect((await decideOrgRedemption(pool, { id: r.row.id, to: "cancelled", actorUserId: "runner2" })).ok).toBe(true);
    await conserves();
  });

  it("seals where to pay, shows four characters to anybody else, and takes a reference when it cannot seal", async () => {
    const r = await ask("runner2", "bakery", 1, { payTo: "IBAN XX00 1111 2222 3333" });
    if (!r.ok) throw new Error(r.error);
    const [raw] = await pool.query<any[]>("SELECT pay_to_sealed, pay_to_last4, pay_ref FROM org_redemptions WHERE id = ?", [r.row.id]); // module-review-ok: fixture read of the scratch schema
    expect(String(raw[0].pay_to_sealed)).not.toContain("3333");
    expect(raw[0].pay_to_last4).toBe("3333");
    expect(openPayTo(r.row)).toBe("IBAN XX00 1111 2222 3333");
    const name = async () => null;
    expect((await orgRedemptionView(r.row, name, name, true)).payTo).toBe("IBAN XX00 1111 2222 3333");
    const masked = await orgRedemptionView(r.row, name, name, false);
    expect(masked).toMatchObject({ payTo: null, payToLast4: "3333" });

    delete process.env.VILLAGE_SECRETS_KEY;
    try {
      const refused = await ask("runner2", "bakery", 1, { payTo: "IBAN XX00 1111 2222 4444" });
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.error).toMatch(/cannot keep payment details safely/);
      const byRef = await ask("runner2", "bakery", 1, { payTo: "", payRef: "Invoice 2026-17" });
      expect(byRef.ok, byRef.ok ? "" : byRef.error).toBe(true);
      if (byRef.ok) expect(byRef.row).toMatchObject({ payToSealed: null, payToLast4: null, payRef: "Invoice 2026-17" });
      expect((await orgRedemptionTerms(pool, since(), FX)).canSealDetails).toBe(false);
    } finally {
      process.env.VILLAGE_SECRETS_KEY = KEY;
    }
    await conserves();
  });

  it("tells the confirmers again after a week waiting, once a week, and the panel when nobody holds the key", async () => {
    const sent: string[] = [];
    const panel: string[] = [];
    const deps = (holders: string[]) => ({
      holders: async () => holders,
      notify: async (n: { dedupeKey: string; userId: string }) => { sent.push(n.dedupeKey); },
      notifyAdmins: async (_t: string, _title: string, key: string) => { panel.push(key); },
      labelOf: async () => "A venture",
    });
    const waiting = (await pool.query<any[]>("SELECT id, created_at, org_role_id FROM org_redemptions WHERE state = 'requested' ORDER BY created_at LIMIT 1"))[0][0]; // module-review-ok: fixture read of the scratch schema
    const born = new Date(waiting.created_at).getTime();
    expect(await remindWaitingOrgRedemptions(pool, deps(["treasurer"]), new Date(born + REMIND_AFTER_MS - 60_000)), "not before a week").toBe(0);
    await remindWaitingOrgRedemptions(pool, deps(["treasurer", "runner"]), new Date(born + REMIND_AFTER_MS + 60_000));
    const week1 = sent.filter((k) => k.startsWith(`org-redemption:${waiting.id}:waiting:1:`));
    expect(week1, "the treasurer, never the person who runs it").toEqual([`org-redemption:${waiting.id}:waiting:1:treasurer`]);
    await remindWaitingOrgRedemptions(pool, deps(["treasurer"]), new Date(born + 2 * REMIND_AFTER_MS + 60_000));
    expect(sent).toContain(`org-redemption:${waiting.id}:waiting:2:treasurer`);
    await remindWaitingOrgRedemptions(pool, deps([]), new Date(born + 3 * REMIND_AFTER_MS + 60_000));
    expect(panel).toContain(`org-redemption:${waiting.id}:waiting:3`);
  });

  it("never counts a venture's payout as the village paying the person who runs it", async () => {
    expect(await hasBeenPaidByVillage(pool, "runner", contributionTokens())).toBe(false);
    expect(await balanceOf(pool, memberAccount("runner"), TOKEN)).toBe(0);
  });

  it("snapshots the fee at the ask, pays the rest, and still retires every credit", async () => {
    await setVariable(pool, ORG_REDEMPTION_CAP_KEY, "1000000");
    await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "2");
    await fund("cafe", 20);
    const r = await ask("runner", "cafe", 10, { feePct: 2 });
    if (!r.ok) throw new Error(r.error);
    expect(r.row).toMatchObject({ grossMinor: 1000, feeBps: 200 });
    // A dial moved while it waits changes nothing about this request.
    await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "5");
    const view = await orgRedemptionView((await orgRedemptionRow(pool, r.row.id))!, async () => null, async () => null);
    expect(view).toMatchObject({ feeBps: 200, feeMinor: 20, netMinor: 980, grossMinor: 1000 });
    expect((await orgRedemptionTerms(pool, since(), FX)).feePct).toBe(5);

    const retiredBefore = await balanceOf(pool, REDEEMED, TOKEN);
    const treasuryBefore = await balanceOf(pool, "sys:treasury", TOKEN);
    const ok = await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "treasurer", paymentRef: "TX-fee" });
    expect(ok.ok).toBe(true);
    expect(await balanceOf(pool, REDEEMED, TOKEN), "the fee is never a smaller burn").toBe(retiredBefore + units(10));
    expect(await balanceOf(pool, "sys:treasury", TOKEN), "nothing about the fee is posted").toBe(treasuryBefore);
    await conserves();
    await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "0");
  });

  it("counts a blank confirmation as the amount after the fee, one way in SQL and in code", async () => {
    await role("mill");
    await seat("mill", "runner");
    expect((await openOrgAccount(pool, { orgRoleId: "mill", openedBy: null })).ok).toBe(true);
    await fund("mill", 100);
    let owed = 0;
    // 0.33 at 2.5% rounds up, 0.20 at 2.5% sits on the half, 250 is past the whole payment, and null is a row from before the fee.
    for (const [credits, pct, bps] of [[10, 2, 200], [0.33, 2.5, 250], [0.2, 2.5, 250], [3, 0, 0], [1, 100, 10000], [4, 0, null]] as const) {
      await setVariable(pool, ORG_REDEMPTION_FEE_KEY, String(pct));
      const r = await ask("runner", "mill", credits, { feePct: pct });
      if (!r.ok) throw new Error(r.error);
      if (bps === null) await pool.query("UPDATE org_redemptions SET fee_bps = NULL WHERE id = ?", [r.row.id]); // module-review-ok: fixture SQL against the S5 scratch schema
      const ok = await decideOrgRedemption(pool, { id: r.row.id, to: "confirmed", actorHoldsKey: true, actorUserId: "treasurer", paymentRef: "TX-blank" });
      expect(ok.ok).toBe(true);
      owed += orgRedemptionNet(r.row.grossMinor, bps).netMinor;
      expect(await redeemedMoney(pool, "mill"), `after ${credits} at ${pct}%`).toMatchObject([{ currency: "USD", minor: owed }]);
    }
    expect(owed).toBe(980 + 32 + 19 + 300 + 0 + 400);
    await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "0");
    await conserves();
  });

  it("refuses an ask that was shown another fee, and says the new figures", async () => {
    const before = await orgBalance(pool, "mill", TOKEN);
    await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "5");
    for (const feePct of [2, undefined]) {
      const r = await ask("runner", "mill", 10, { feePct });
      expect(r).toMatchObject({ ok: false, status: 409, code: "org.redemptionFeeMoved", values: { feePct: 5, netText: formatMoney(950, "USD") } });
    }
    expect(await orgBalance(pool, "mill", TOKEN), "nothing was held").toBe(before);
    const agreed = await ask("runner", "mill", 10, { feePct: 5 });
    expect(agreed).toMatchObject({ ok: true, row: { feeBps: 500 } });
    await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "0");
    await conserves();
  });

  describe("what people are told, through the real routes", () => {
    let server: http.Server;
    let base = "";
    let viewer = "runner";
    const told: Array<{ userId: string; title: string; body?: string | null; words?: unknown }> = [];
    const call = async (as: string, method: string, path: string, body?: unknown) => {
      viewer = as;
      const res = await fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); // module-review-ok: the test client dialling its own in-process server on 127.0.0.1
      return { status: res.status, json: (await res.json()) as any };
    };
    const redeem = async (feePct?: number) => {
      told.length = 0;
      const asked = await call("runner", "POST", "/api/org-redemptions", { orgRoleId: "mill", token: TOKEN, amount: 10, currency: "USD", payTo: "Bank 0001", feePct });
      expect(asked.status, JSON.stringify(asked.json)).toBe(201);
      const id = String(asked.json.redemption.id);
      const askedTitle = told[0];
      const reminded: string[] = [];
      await remindWaitingOrgRedemptions(pool, {
        holders: async () => ["treasurer"],
        notify: async (x) => { if (x.dedupeKey.includes(id)) reminded.push(x.title); },
        notifyAdmins: async () => {},
        labelOf: async () => "Mill",
      }, new Date(Date.now() + REMIND_AFTER_MS + 60_000));
      told.length = 0;
      const confirmed = await call("treasurer", "POST", `/api/admin/org-redemptions/${id}/confirm`, { paymentRef: "TX-1", paidAmount: "", paidCurrency: "" });
      expect(confirmed.status, JSON.stringify(confirmed.json)).toBe(200);
      let acts: string[] = [];
      // The record is written without the route waiting for it.
      await vi.waitFor(async () => {
        const [rows] = await pool.query<any[]>("SELECT text FROM health_events WHERE text LIKE 'org-redemption:%' ORDER BY id DESC LIMIT 2"); // module-review-ok: fixture read of the scratch schema
        acts = rows.map((r) => String(r.text)).sort();
        expect(acts.map((a) => a.split(":")[1])).toEqual(["asked", "confirmed"]);
      });
      await vi.waitFor(() => expect(told.some((t: any) => t.userId === "runner2")).toBe(true));
      return { view: asked.json.redemption, askedTitle, reminded, paid: told.find((t: any) => t.userId === "runner2"), acts };
    };

    beforeAll(async () => {
      await fund("mill", 100);
      await seat("mill", "runner2");
      const app = express();
      app.use(express.json());
      registerRoutes(app, {
        authedUser: async () => ({ id: viewer, role: "member" }),
        getPool: () => pool,
        guardCapability: async () => true,
        members: { byId: async (id: string) => ({ id, name: id }) },
        notify: async (x: any) => { told.push(x); },
        notifyAdmins: async () => {},
        overLimit: async () => false,
        redemptionKeyHolders: async () => ["treasurer"],
      } as never);
      server = http.createServer(app);
      await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(async () => {
      await new Promise<void>((ok) => (server ? server.close(() => ok()) : ok()));
    });

    it("with the fee at 0, nobody reads anything but what they read before the fee existed", async () => {
      expect(VARIABLES.find((x) => x.key === ORG_REDEMPTION_FEE_KEY)?.default).toBe("0");
      await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "");
      const worth = formatMoney(1000, "USD");
      const name = tokenDef(TOKEN)?.name;
      const label = (await orgAccountRow(pool, "mill"))?.label;
      const moneyBefore = (await redeemedMoney(pool, "mill"))[0].minor;
      // An asker that has never heard of the fee sends none, as every caller did before it.
      const r = await redeem();
      expect(r.view).toMatchObject({ grossMinor: 1000, netMinor: 1000, feeMinor: 0, feeBps: 0, grossText: worth, netText: worth });
      expect(r.askedTitle).toMatchObject({
        userId: "treasurer",
        title: `${label} asks to redeem 10 ${name} for ${worth}`,
        words: { key: "venture.askedToRedeem", params: { ventureLabel: label, credits: 10, tokenName: name, grossText: worth } },
      });
      expect(r.reminded).toEqual([`Mill has waited 7 days to redeem 10 ${name} for ${worth}`]);
      expect(r.paid).toMatchObject({
        userId: "runner2",
        title: `The Treasury paid ${label} ${worth} for 10 ${name}, and those credits are gone`,
        body: "Payment reference: TX-1. This records that the Treasury says it paid. If the money has not arrived, tell the Treasury.",
      });
      expect(r.acts).toEqual([`org-redemption:asked:${units(10)}:${TOKEN}:USD:1000`, `org-redemption:confirmed:${units(10)}:${TOKEN}:USD:1000`]);
      expect((await redeemedMoney(pool, "mill"))[0].minor).toBe(moneyBefore + 1000);
      await conserves();
    });

    it("with a fee, every message names the amount to pay, and the venture is told the fee", async () => {
      await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "2");
      const net = formatMoney(980, "USD");
      const stale = await call("runner", "POST", "/api/org-redemptions", { orgRoleId: "mill", token: TOKEN, amount: 10, currency: "USD", payTo: "Bank 0001" });
      expect(stale).toMatchObject({ status: 409, json: { code: "org.redemptionFeeMoved", values: { feePct: 2, netText: net } } });
      expect(stale.json.error).toContain(net);

      const r = await redeem(2);
      expect(r.askedTitle.title).toContain(`for ${net}`);
      expect(r.askedTitle.words).toMatchObject({ params: { grossText: net } });
      expect(r.reminded).toHaveLength(1);
      expect(r.reminded[0]).toContain(`for ${net}`);
      expect(r.paid.title).toContain(net);
      expect(r.paid.body).toContain(`The credits were worth ${formatMoney(1000, "USD")}, and the village kept its fee of ${formatMoney(20, "USD")}.`);
      expect(r.acts.every((a) => a.endsWith(":980"))).toBe(true);
      await setVariable(pool, ORG_REDEMPTION_FEE_KEY, "0");
      await conserves();
    });
  });
});
