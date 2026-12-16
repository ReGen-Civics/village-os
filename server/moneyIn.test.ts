/**
 * MONEY IN, AGAINST A REAL LEDGER: every law the crowdpool's ECON lane built,
 * each pinned by a named test (the lane's report lists them, with the control
 * that breaks each one and the test that goes red).
 *
 *   recorded once          one receipt backs one record
 *   E1                     nothing issues before the person confirms THAT record
 *   E2                     a sign-off holder who is neither the person nor the recorder
 *   issue                  the record's units, once, from the faucet, under its own key
 *   no mint without sign-off   the ledger itself refuses an unbacked issuing posting
 *   the hold (R5, R24)     campaign cash waits for the legal switch, dated to its arrival
 *   reverse                exactly what issued, once
 *   provenance (R18)       one token, the source behind the scenes
 *   unit locks (R19)       locked units never leave, whatever the door
 *   conservation           asserted after every movement
 */
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import type { PoolConnection } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ cashOn: false }));
vi.mock("./lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/variables")>();
  return {
    ...real,
    boolVar: (key: string) => (key === "crowdpool.cash_tokens_on" ? flags.cashOn : real.boolVar(key)),
  };
});

import { writeConfigDocument } from "./repos/appConfigDocs";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import {
  checkLedgerInvariants,
  loadTokenRegistry,
  lockUnits,
  lockedUnits,
  memberAccount,
  postTransfer,
  postTransferPair,
  releaseUnits,
  balanceOf,
  TREASURY,
  MINT_FAUCET,
  contributionTokens,
  hasBeenPaidByVillage,
  lockShortfall,
  postGraceNightBurn,
  postPaymentReversalLeg,
} from "./lib/ledger";
import { LEDGER_SOURCE_PAYS_A_CONTRIBUTION } from "./lib/contributionPay";
import { carryNow } from "./repos/moneyIn";
import { carryRateKey, type TokenRate } from "../shared/crowdpool";
import { MONEY_IN_SOURCES } from "../shared/moneyIn";
import { CREDITS, EARNED_EQUITY, EQUITY_BRIDGE, EQUITY_MINT, keys, reverse, villageId } from "./lib/economy";
import {
  confirmMoneyIn,
  declineMoneyIn,
  disownMoneyIn,
  heldMoneyInCounts,
  setLeaseShortListener,
  setMoneyInIssuedListener,
  openDueSignoffNotices,
  stopMoneyInByVote,
  equityProvenance,
  declinedMoneyInAmong,
  disownedMoneyInAmong,
  issueMoneyIn,
  issuePendingMoneyIn,
  issuedMoneyInAmong,
  moneyInDebts,
  moneyInFor,
  moneyInRecord,
  recordMoneyIn,
  moneyInLedgerReachOfCampaign,
  removeCampaignMoneyIn,
  setTestCampaignCheck,
  reverseMoneyIn,
  reversedMoneyInAmong,
  signOffMoneyIn,
  type MoneyInRecord,
  type RecordMoneyInInput,
  writeOffMoneyInDebt,
  pressMoneyInWriteOff,
} from "./lib/moneyIn";
import { createExit, setExitLeaseEnder, sweepBalances, type ExitSplitPolicy } from "./lib/exit";

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[moneyIn] TEST_DATABASE_URL not set. This suite SKIPPED.");
}

const HOLDERS = ["u-treasurer", "u-finance-lead"];
const RECORDER = "u-treasurer";
const SIGNER = "u-finance-lead";

describe.skipIf(!configured)("money in, against a real ledger", () => {
  let db: TestDb;
  let pool: mysql.Pool;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    await loadTokenRegistry(pool);
    // The village counts in dollars, the currency these records arrive in, so no cash here names an X6 value.
    await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    flags.cashOn = false;
  });

  const person = () => `u-${randomUUID().slice(0, 8)}`;
  const receipt = () => `TX-${randomUUID().slice(0, 12)}`;

  const input = (over: Partial<RecordMoneyInInput> = {}): RecordMoneyInInput => ({
    kind: "investment",
    form: "cash",
    userId: person(),
    amountMinor: 1_000_00,
    currency: "USD",
    channel: "bank",
    receiptRef: receipt(),
    earmark: "",
    receivedOn: "2026-12-01",
    tokensPerUnit: 1,
    recordedBy: RECORDER,
    ...over,
  });

  const recorded = async (over: Partial<RecordMoneyInInput> = {}): Promise<MoneyInRecord> => {
    const r = await recordMoneyIn(pool, input(over));
    if (!r.ok) throw new Error(`could not record: ${r.error}`);
    return r.record;
  };

  const confirmed = async (over: Partial<RecordMoneyInInput> = {}): Promise<MoneyInRecord> => {
    const rec = await recorded(over);
    const c = await confirmMoneyIn(pool, { id: rec.id, userId: rec.userId, fingerprint: rec.fingerprint });
    if (!c.ok) throw new Error(`could not confirm: ${c.error}`);
    return c.record;
  };

  /** The ledger rows one posting key produced. */
  const rowsUnder = async (key: string): Promise<any[]> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT from_account, to_account, token_type, amount, source, source_ref, description FROM token_ledger WHERE idempotency_key = ?",
      [key],
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  };

  /** Conservation over every account and every boot invariant. */
  const conserves = async () => {
    const [sums] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT token_type, SUM(balance) AS total FROM token_balances GROUP BY token_type",
    );
    for (const row of sums) expect(Number(row.total), `${row.token_type} summed over every account`).toBe(0);
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
    const [mirror] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT COUNT(*) AS n FROM token_ledger WHERE token_type = 'equity'",
    );
    expect(Number(mirror[0].n), "rows on the equity Hypha mirror").toBe(0);
  };

  const equityOf = (userId: string) => balanceOf(pool, memberAccount(userId), EARNED_EQUITY);

  // ── Recorded once ──────────────────────────────────────────────────────────

  describe("recorded once", () => {
    it("records a receipt once, and a retry with the same facts is the same record", async () => {
      const facts = input();
      const first = await recordMoneyIn(pool, facts);
      const again = await recordMoneyIn(pool, facts);
      expect(first.ok && again.ok).toBe(true);
      if (!first.ok || !again.ok) return;
      expect(again.duplicate).toBe(true);
      expect(again.record.id).toBe(first.record.id);
      expect(first.record.status).toBe("awaiting_holder_yes");
      expect(first.record.units).toBe(1_000);
      expect(first.record.postingKey).toBe(keys.moneyIn(villageId(), first.record.id));
    });

    it("refuses a second record on the same receipt with different facts", async () => {
      const facts = input();
      expect((await recordMoneyIn(pool, facts)).ok).toBe(true);
      const other = await recordMoneyIn(pool, { ...facts, amountMinor: 2_000_00 });
      expect(other).toMatchObject({ ok: false, code: "duplicate_receipt" });
    });

    it("records one delivery once on any channel: a second record answers the first, raced or after a crash (ADV round 2, A1 and A2)", async () => {
      const delivery = `dlv-${randomUUID()}`;
      const facts = input({ kind: "contribution", earmark: "campaign:c-one-delivery", receiptRef: `crowdpool:delivery:${delivery}`, deliveryRef: delivery });
      const first = await recordMoneyIn(pool, facts);
      expect(first).toMatchObject({ ok: true, duplicate: false });
      const firstId = first.ok ? first.record.id : "";
      // The same delivery by another channel, and by another receipt text: the first record, as a duplicate.
      for (const channel of ["cash", "card", "zeffy"] as const) {
        expect(await recordMoneyIn(pool, { ...facts, channel })).toMatchObject({ ok: true, duplicate: true, record: { id: firstId } });
      }
      expect(await recordMoneyIn(pool, { ...facts, receiptRef: "a steward's own words", deliveryRef: ` ${delivery.toUpperCase()} ` })).toMatchObject({ ok: true, duplicate: true, record: { id: firstId } });
      // Other facts for the same delivery still answer the first record, unchanged, naming what differed: a refusal would
      // strand a delivery whose first ask committed here and crashed before it kept the id (ADV).
      const other = await recordMoneyIn(pool, { ...facts, channel: "cash", amountMinor: 2_000_00, receivedOn: "2026-12-02" });
      expect(other).toMatchObject({ ok: true, duplicate: true, record: { id: firstId, amountMinor: facts.amountMinor }, differs: ["amountMinor", "receivedOn"] });

      // A1: four channels at once on each of six deliveries make one record each.
      const raced = await Promise.all(
        Array.from({ length: 6 }, async () => {
          const d = `dlv-${randomUUID()}`;
          const f = input({ kind: "contribution", earmark: "campaign:c-raced", receiptRef: `crowdpool:delivery:${d}`, deliveryRef: d });
          const all = await Promise.all((["bank", "cash", "card", "zeffy"] as const).map((channel) => recordMoneyIn(pool, { ...f, channel })));
          return new Set(all.map((r) => (r.ok ? r.record.id : `refused:${r.code}`)));
        }),
      );
      for (const ids of raced) expect(ids.size).toBe(1);

      // Without a delivery, a receipt still keys by its channel, as before.
      const plain = input();
      expect((await recordMoneyIn(pool, plain)).ok).toBe(true);
      expect(await recordMoneyIn(pool, { ...plain, channel: "cash" })).toMatchObject({ ok: true, duplicate: false });

      // A record that ends frees its delivery for a new one.
      expect((await disownMoneyIn(pool, { id: firstId, userId: facts.userId })).ok).toBe(true);
      const again = await recordMoneyIn(pool, { ...facts, channel: "cash" });
      expect(again.ok && !again.duplicate && again.record.id !== firstId).toBe(true);
    });

    it("frees the receipt when a record ends without standing", async () => {
      const facts = input();
      const first = await recorded(facts);
      expect((await disownMoneyIn(pool, { id: first.id, userId: first.userId })).ok).toBe(true);
      const corrected = await recordMoneyIn(pool, { ...facts, amountMinor: 900_00 });
      expect(corrected.ok && !corrected.duplicate && corrected.record.id !== first.id).toBe(true);
    });

    it("refuses a blank rate, a campaign contribution with no campaign, and goods off channel other", async () => {
      expect(await recordMoneyIn(pool, input({ tokensPerUnit: null }))).toMatchObject({ ok: false, code: "rate_unset" });
      expect(await recordMoneyIn(pool, input({ kind: "contribution", earmark: "" }))).toMatchObject({ ok: false, code: "invalid" });
      expect(await recordMoneyIn(pool, input({ form: "goods", channel: "bank" }))).toMatchObject({ ok: false, code: "invalid" });
      expect(await recordMoneyIn(pool, input({ receivedOn: "2999-01-01" }))).toMatchObject({ ok: false, code: "invalid" });
    });
  });

  // ── E1 ─────────────────────────────────────────────────────────────────────

  describe("E1: the person confirms that exact record", () => {
    it("issues nothing before the person confirms, and a sign-off before that yes is refused", async () => {
      const rec = await recorded();
      expect(await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "wrong_state" });
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: false, code: "wrong_state" });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
      expect(await equityOf(rec.userId)).toBe(0);
    });

    it("only the person it names confirms it", async () => {
      const rec = await recorded();
      expect(await confirmMoneyIn(pool, { id: rec.id, userId: SIGNER, fingerprint: rec.fingerprint })).toMatchObject({ ok: false, code: "not_yours" });
    });

    it("refuses a confirm carrying another record's fingerprint", async () => {
      const rec = await recorded();
      const other = await recorded({ userId: rec.userId });
      expect(await confirmMoneyIn(pool, { id: rec.id, userId: rec.userId, fingerprint: other.fingerprint })).toMatchObject({ ok: false, code: "not_the_record" });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("awaiting_holder_yes");
    });

    it("refuses to confirm or sign a record whose fields moved under its fingerprint", async () => {
      const rec = await recorded();
      await pool.query("UPDATE money_in SET units = units * 10 WHERE id = ?", [rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(await confirmMoneyIn(pool, { id: rec.id, userId: rec.userId, fingerprint: rec.fingerprint })).toMatchObject({ ok: false, code: "not_the_record" });
      const good = await confirmed();
      await pool.query("UPDATE money_in SET amount_minor = amount_minor + 1 WHERE id = ?", [good.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(await signOffMoneyIn(pool, { id: good.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "not_the_record" });
      expect(await rowsUnder(good.postingKey)).toEqual([]);
    });

    it("lets the person say not mine, and then nothing ever issues", async () => {
      const rec = await recorded();
      expect((await disownMoneyIn(pool, { id: rec.id, userId: rec.userId, reason: "never sent this" })).ok).toBe(true);
      expect(await confirmMoneyIn(pool, { id: rec.id, userId: rec.userId, fingerprint: rec.fingerprint })).toMatchObject({ ok: false, code: "wrong_state" });
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: false, code: "wrong_state" });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });
  });

  // ── E2 ─────────────────────────────────────────────────────────────────────

  describe("E2: a sign-off holder who is neither the person nor the recorder", () => {
    it("refuses the person as signer, even when they hold the power", async () => {
      const rec = await confirmed({ userId: "u-finance-lead" });
      const r = await signOffMoneyIn(pool, { id: rec.id, signerId: "u-finance-lead", signoffHolders: HOLDERS });
      expect(r).toMatchObject({ ok: false, code: "signoff_self" });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("refuses the recorder while another holder can sign", async () => {
      const rec = await confirmed({ recordedBy: RECORDER });
      expect(await signOffMoneyIn(pool, { id: rec.id, signerId: RECORDER, signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "signoff_recorder" });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("opens a seven-day member notice when the recorder is the only holder, and issues once it ends", async () => {
      const rec = await confirmed({ recordedBy: RECORDER });
      const before = Date.now();
      const r = await signOffMoneyIn(pool, { id: rec.id, signerId: RECORDER, signoffHolders: [RECORDER] });
      expect(r).toMatchObject({ ok: true, issued: false, notice: true });
      const opened = await moneyInRecord(pool, rec.id);
      expect(opened?.status).toBe("in_notice");
      const ends = new Date(opened?.noticeEndsAt ?? 0).getTime();
      expect(ends - before).toBeGreaterThanOrEqual(7 * 86_400_000 - 5_000);
      expect(ends - before).toBeLessThanOrEqual(7 * 86_400_000 + 60_000);
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: false, code: "wrong_state" });
      const early = await issuePendingMoneyIn(pool);
      expect(early.noticeEnded).not.toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
      // Seven days pass (the stored end moves into the past: the server's clock is what decides).
      await pool.query("UPDATE money_in SET notice_ends_at = ? WHERE id = ?", [new Date(Date.now() - 60_000), rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const later = await issuePendingMoneyIn(pool);
      expect(later.noticeEnded).toContain(rec.id);
      expect(later.issued).toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toHaveLength(1);
      await conserves();
    });

    it("ends a notice by the server's clock only: a caller's later `now` cannot end it early", async () => {
      const rec = await confirmed({ recordedBy: RECORDER });
      await signOffMoneyIn(pool, { id: rec.id, signerId: RECORDER, signoffHolders: [RECORDER], now: new Date("2020-01-01T00:00:00Z") });
      const opened = await moneyInRecord(pool, rec.id);
      expect(new Date(opened?.noticeEndsAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
      const out = await issuePendingMoneyIn(pool, new Date("2099-01-01T00:00:00Z"));
      expect(out.noticeEnded).not.toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("lets a village vote stop a record in its notice, and then nothing issues", async () => {
      const rec = await confirmed({ recordedBy: RECORDER });
      await signOffMoneyIn(pool, { id: rec.id, signerId: RECORDER, signoffHolders: [RECORDER] });
      expect(await stopMoneyInByVote(pool, { id: rec.id, ballotId: "ballot-1" })).toMatchObject({ ok: true, duplicate: false });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("declined");
      const out = await issuePendingMoneyIn(pool, new Date("2027-01-01T00:00:00Z"));
      expect(out.issued).not.toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("opens the notice when nobody signs in seven days, or nobody can", async () => {
      const rec = await confirmed();
      const setConfirmedDaysAgo = (days: number) =>
        pool.query("UPDATE money_in SET confirmed_at = ? WHERE id = ?", [new Date(Date.now() - days * 86_400_000), rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      await setConfirmedDaysAgo(6);
      expect(await openDueSignoffNotices(pool, { signoffHolders: HOLDERS })).not.toContain(rec.id);
      await setConfirmedDaysAgo(7.01);
      expect(await openDueSignoffNotices(pool, { signoffHolders: HOLDERS })).toContain(rec.id);
      const nobody = await confirmed();
      expect(await openDueSignoffNotices(pool, { signoffHolders: [nobody.userId] })).toContain(nobody.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("refuses a signer who holds no sign-off power", async () => {
      const rec = await confirmed();
      expect(await signOffMoneyIn(pool, { id: rec.id, signerId: "u-somebody", signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "signoff_not_role" });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("issues nothing a sign-off holder declined", async () => {
      const rec = await confirmed();
      expect((await declineMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "receipt does not match the bank" })).ok).toBe(true);
      expect(await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "wrong_state" });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });
  });

  // ── Issue ──────────────────────────────────────────────────────────────────

  describe("issue: the record's units, once", () => {
    it("issues the record's units once, from the equity faucet, under its own key and its door's source", async () => {
      const rec = await confirmed({ kind: "contribution", form: "goods", channel: "other", earmark: "campaign:c-issue", amountMinor: 2_500_00 });
      const r = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(r.ok && r.issued).toBe(true);
      expect(await rowsUnder(rec.postingKey)).toEqual([
        {
          from_account: EQUITY_MINT,
          to_account: memberAccount(rec.userId),
          token_type: EARNED_EQUITY,
          amount: 2_500,
          source: "crowdpool_goods",
          source_ref: rec.id,
          description: "Goods received 2026-12-01",
        },
      ]);
      expect(await equityOf(rec.userId)).toBe(2_500);
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("issued");
      await conserves();
    });

    it("a second issue, sign-off or release is the same issue", async () => {
      const rec = await confirmed();
      expect((await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).ok).toBe(true);
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: true, duplicate: true });
      expect(await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, duplicate: true });
      await issuePendingMoneyIn(pool);
      expect(await rowsUnder(rec.postingKey)).toHaveLength(1);
      expect(await equityOf(rec.userId)).toBe(1_000);
      await conserves();
    });

    it("makes the person a Contributor: money and goods count the same as work (Rye, 2026-09-08)", async () => {
      for (const s of MONEY_IN_SOURCES) expect(LEDGER_SOURCE_PAYS_A_CONTRIBUTION[s], s).toBe(true);
      // A crowdpool role period is role work, as `role_cycle` is (K5).
      expect(LEDGER_SOURCE_PAYS_A_CONTRIBUTION.crowdpool_role).toBe(true);
      const rec = await confirmed();
      expect(await hasBeenPaidByVillage(pool, rec.userId, contributionTokens())).toBe(false);
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(await hasBeenPaidByVillage(pool, rec.userId, contributionTokens())).toBe(true);
    });

    it("issues one person's two records as two postings, each under its own key", async () => {
      const who = person();
      const a = await confirmed({ userId: who });
      const b = await confirmed({ userId: who, amountMinor: 250_00 });
      for (const rec of [a, b]) expect((await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).ok).toBe(true);
      expect(await equityOf(who)).toBe(1_250);
      await conserves();
    });
  });

  // ── The ledger's own law ───────────────────────────────────────────────────

  describe("no mint without sign-off: the ledger's own money-in law", () => {
    const issueLeg = (rec: MoneyInRecord, over: Record<string, unknown> = {}) => ({
      from: EQUITY_MINT,
      to: memberAccount(rec.userId),
      tokenType: EARNED_EQUITY,
      amount: rec.units,
      source: rec.source,
      sourceRef: rec.id,
      idempotencyKey: rec.postingKey,
      ...over,
    });

    it("refuses a direct posting for a record nobody signed off", async () => {
      const waiting = await recorded();
      const r1 = await postTransfer(pool, issueLeg(waiting));
      expect(r1.ok).toBe(false);
      expect(r1.error).toMatch(/awaiting_holder_yes/);
      const confirmedOnly = await confirmed();
      const r2 = await postTransfer(pool, issueLeg(confirmedOnly));
      expect(r2.ok).toBe(false);
      expect(r2.error).toMatch(/awaiting_signoff/);
      expect(await equityOf(waiting.userId)).toBe(0);
      expect(await equityOf(confirmedOnly.userId)).toBe(0);
    });

    it("refuses a money-in posting that names no record", async () => {
      const r = await postTransfer(pool, {
        from: EQUITY_MINT,
        to: memberAccount(person()),
        tokenType: EARNED_EQUITY,
        amount: 5,
        source: "investment",
        idempotencyKey: keys.moneyIn(villageId(), randomUUID()),
      });
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/no money-in record issues under/);
    });

    it("refuses a posting whose amount, person, token or source differs from its record", async () => {
      const rec = await confirmed();
      // Signed off by hand so the record stands ready and only the leg is wrong.
      await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ?, issued_units = units WHERE id = ?", [SIGNER, rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      for (const [over, says] of [
        [{ amount: rec.units + 1 }, /exactly the units its issue wrote/],
        [{ to: memberAccount("u-someone-else") }, /own person/],
        [{ tokenType: CREDITS }, /issues earned-equity/],
        [{ source: "crowdpool_cash" }, /door's source/],
        [{ from: TREASURY }, /faucet/],
      ] as const) {
        const r = await postTransfer(pool, issueLeg(rec, over as Record<string, unknown>));
        expect(r.ok, JSON.stringify(over)).toBe(false);
        expect(r.error).toMatch(says);
      }
      // An issue written further from the record's exact value at its rate than any carry moves it is refused too (K22).
      await pool.query("UPDATE money_in SET issued_units = units + 5 WHERE id = ?", [rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const far = await postTransfer(pool, issueLeg(rec, { amount: rec.units + 5 }));
      expect(far.ok).toBe(false);
      expect(far.error).toMatch(/further from that than any carry/);
      await pool.query("UPDATE money_in SET issued_units = units WHERE id = ?", [rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
      const right = await postTransfer(pool, issueLeg(rec));
      expect(right.ok).toBe(true);
      await conserves();
    });

    it("refuses anything else in the money-in namespace, a money-in source keyed elsewhere, and a near-miss spelling", async () => {
      const to = memberAccount(person());
      const base = { from: EQUITY_MINT, to, tokenType: EARNED_EQUITY, amount: 3 };
      const squat = await postTransfer(pool, { ...base, source: "role_cycle", idempotencyKey: keys.moneyIn(villageId(), randomUUID()) });
      expect(squat.ok).toBe(false);
      expect(squat.error).toMatch(/money-in: namespace/);
      const elsewhere = await postTransfer(pool, { ...base, source: "investment", idempotencyKey: `role.cycle:local:${randomUUID()}` });
      expect(elsewhere.ok).toBe(false);
      expect(elsewhere.error).toMatch(/issued only by a money-in record/);
      const spelled = await postTransfer(pool, { ...base, source: "Investment", idempotencyKey: `x:${randomUUID()}` });
      expect(spelled.ok).toBe(false);
      expect(spelled.error).toMatch(/differs only in case/);
      expect(await balanceOf(pool, to, EARNED_EQUITY)).toBe(0);
    });

    it("refuses a money-in source as one leg of a pair", async () => {
      const rec = await confirmed();
      const r = await postTransferPair(pool, [
        issueLeg(rec) as any,
        { from: TREASURY, to: memberAccount(rec.userId), tokenType: CREDITS, amount: 1, source: "test_seed", idempotencyKey: `pair:${randomUUID()}` },
      ]);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/never one leg of a pair/);
    });
  });

  // ── The hold ───────────────────────────────────────────────────────────────

  describe("the hold: campaign cash waits for the legal switch (R5), dated to its arrival (R24)", () => {
    it("holds a co-founder's cash while the switch is off and issues it, dated to its arrival, when it turns on", async () => {
      const rec = await confirmed({ kind: "contribution", earmark: "campaign:c-hold", receivedOn: "2026-11-20", amountMinor: 3_000_00 });
      const signed = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(signed).toMatchObject({ ok: true, issued: false, holds: ["legal-ruling"] });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("held");
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: false, code: "held" });
      const stillOff = await issuePendingMoneyIn(pool);
      expect(stillOff.issued).not.toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);

      flags.cashOn = true;
      const released = await issuePendingMoneyIn(pool);
      expect(released.released).toContain(rec.id);
      expect(released.issued).toContain(rec.id);
      const after = await moneyInRecord(pool, rec.id);
      expect(after?.status).toBe("issued");
      expect(after?.receivedOn).toBe("2026-11-20");
      const rows = await rowsUnder(rec.postingKey);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ amount: 3_000, source: "crowdpool_cash", description: "Cash received 2026-11-20" });
      await conserves();
    });

    it("tells the issued listener once per issue: the second key, the hourly job after a hold or a notice, an issue pressed again; and a throw never undoes the issue (K30)", async () => {
      const heard: Array<{ recordId: string; duplicate: boolean; issuedAt: string | null; issuedUnits: number | null }> = [];
      setMoneyInIssuedListener(async (_p, e) => {
        heard.push({ recordId: e.recordId, duplicate: e.duplicate, issuedAt: e.issuedAt, issuedUnits: e.issuedUnits });
      });
      try {
        // The second key issues at once, and the listener hears it with the record's own issued figures.
        const plain = await confirmed({ amountMinor: 40_00 });
        expect(await signOffMoneyIn(pool, { id: plain.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
        const issuedPlain = await moneyInRecord(pool, plain.id);
        expect(heard).toEqual([{ recordId: plain.id, duplicate: false, issuedAt: issuedPlain?.issuedAt, issuedUnits: issuedPlain?.issuedUnits }]);
        // Issued again: answered duplicate, and heard again as a duplicate, so the listener must be idempotent.
        expect(await issueMoneyIn(pool, plain.id)).toMatchObject({ ok: true, duplicate: true });
        expect(heard.slice(1)).toEqual([{ recordId: plain.id, duplicate: true, issuedAt: issuedPlain?.issuedAt, issuedUnits: issuedPlain?.issuedUnits }]);

        // Campaign cash held by the switch is not heard until the hourly job issues it.
        heard.length = 0;
        const held = await confirmed({ kind: "contribution", earmark: "campaign:c-heard" });
        expect(await signOffMoneyIn(pool, { id: held.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: false });
        expect(heard).toEqual([]);
        flags.cashOn = true;
        expect((await issuePendingMoneyIn(pool)).issued).toContain(held.id);
        expect(heard.filter((h) => h.recordId === held.id)).toEqual([expect.objectContaining({ duplicate: false, issuedAt: expect.any(String) })]);

        // A recorder's own sign-off waits out its notice; the job that ends it issues, and is heard.
        const noticed = await confirmed({ recordedBy: RECORDER });
        expect(await signOffMoneyIn(pool, { id: noticed.id, signerId: RECORDER, signoffHolders: [RECORDER] })).toMatchObject({ notice: true });
        expect(heard.some((h) => h.recordId === noticed.id)).toBe(false);
        await pool.query("UPDATE money_in SET notice_ends_at = ? WHERE id = ?", [new Date(Date.now() - 60_000), noticed.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        expect((await issuePendingMoneyIn(pool)).issued).toContain(noticed.id);
        expect(heard.filter((h) => h.recordId === noticed.id)).toEqual([expect.objectContaining({ duplicate: false })]);

        // A listener that throws: the issue stands, posted once, and the answer is still the issue's.
        setMoneyInIssuedListener(async () => {
          throw new Error("the delivery could not be stamped");
        });
        const thrown = await confirmed({ amountMinor: 25_00 });
        expect(await signOffMoneyIn(pool, { id: thrown.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
        expect((await moneyInRecord(pool, thrown.id))?.status).toBe("issued");
        expect(await rowsUnder(thrown.postingKey)).toHaveLength(1);
      } finally {
        setMoneyInIssuedListener(null);
      }
      await conserves();
    });

    it("stores every spelling of a campaign earmark as one, and holds it (finding 6)", async () => {
      for (const earmark of ["Campaign:c-case", "CAMPAIGN:c-case", "campaign: c-case", "campaign :c-case", "\uFF43ampaign:c-case"]) {
        const r = await recordMoneyIn(pool, input({ kind: "investment", earmark }));
        expect(r.ok, earmark).toBe(true);
        if (!r.ok) continue;
        expect(r.record.earmark, earmark).toBe("campaign:c-case");
        const c = await confirmMoneyIn(pool, { id: r.record.id, userId: r.record.userId, fingerprint: r.record.fingerprint });
        expect(c.ok).toBe(true);
        const signed = await signOffMoneyIn(pool, { id: r.record.id, signerId: SIGNER, signoffHolders: HOLDERS });
        expect(signed, earmark).toMatchObject({ ok: true, issued: false, holds: ["legal-ruling"] });
      }
      for (const earmark of ["campaigns:x", "campaign-x", "campaign"]) {
        expect(await recordMoneyIn(pool, input({ kind: "investment", earmark })), earmark).toMatchObject({ ok: false, code: "invalid" });
      }
    });

    it("reads the hold at the moment of issue, in the seam and in the ledger (finding 4)", async () => {
      const rec = await confirmed({ kind: "contribution", earmark: "campaign:c-issue-time" });
      flags.cashOn = true;
      // Signed off while the switch was on, then left signed_off (as a refused issue would leave it).
      await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ? WHERE id = ?", [SIGNER, rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      flags.cashOn = false;
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: false, code: "held" });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("held");
      // The ledger refuses it too, even for a record standing signed off with its issue written.
      await pool.query("UPDATE money_in SET status = 'signed_off', issued_units = units WHERE id = ?", [rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const direct = await postTransfer(pool, { from: EQUITY_MINT, to: memberAccount(rec.userId), tokenType: EARNED_EQUITY, amount: rec.units, source: rec.source, idempotencyKey: rec.postingKey });
      expect(direct.ok).toBe(false);
      expect(direct.error).toMatch(/legal switch/);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("lets a held record end, so bounced cash never mints when the switch turns on (finding 5)", async () => {
      const ends = [
        async (r: MoneyInRecord) => disownMoneyIn(pool, { id: r.id, userId: r.userId, reason: "it never left my bank" }),
        async (r: MoneyInRecord) => declineMoneyIn(pool, { id: r.id, signerId: "u-treasurer-2", signoffHolders: [...HOLDERS, "u-treasurer-2"], reason: "bounced" }),
        async (r: MoneyInRecord) => reverseMoneyIn(pool, { id: r.id, by: SIGNER, reason: "bounced" }),
      ];
      const recs: MoneyInRecord[] = [];
      for (const end of ends) {
        const rec = await confirmed({ kind: "contribution", earmark: "campaign:c-bounce" });
        await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
        expect((await moneyInRecord(pool, rec.id))?.status).toBe("held");
        expect((await end(rec)).ok).toBe(true);
        recs.push(rec);
      }
      flags.cashOn = true;
      const out = await issuePendingMoneyIn(pool);
      for (const rec of recs) {
        expect(out.issued).not.toContain(rec.id);
        expect(await rowsUnder(rec.postingKey)).toEqual([]);
      }
      expect((await moneyInRecord(pool, recs[2].id))?.status).toBe("reversed");
    });

    it("counts held records for the village and each campaign", async () => {
      const a = await confirmed({ kind: "contribution", earmark: "campaign:c-count", amountMinor: 120_00 });
      const b = await confirmed({ kind: "contribution", earmark: "campaign:c-count", amountMinor: 30_50 });
      for (const r of [a, b]) await signOffMoneyIn(pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const counts = await heldMoneyInCounts(pool);
      expect(counts.byCampaign["c-count"]).toEqual({ records: 2, units: 150 });
      expect(counts.village.records).toBeGreaterThanOrEqual(2);
    });

    it("holds campaign cash recorded as an investment", async () => {
      const rec = await confirmed({ kind: "investment", earmark: "campaign:c-dodge" });
      const signed = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(signed).toMatchObject({ ok: true, issued: false, holds: ["legal-ruling"] });
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("refuses a direct posting for a held record", async () => {
      const rec = await confirmed({ kind: "contribution", earmark: "campaign:c-direct" });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const r = await postTransfer(pool, {
        from: EQUITY_MINT,
        to: memberAccount(rec.userId),
        tokenType: EARNED_EQUITY,
        amount: rec.units,
        source: rec.source,
        idempotencyKey: rec.postingKey,
      });
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/is held/);
    });

    it("holds again what a switch turned back off covers, before it issues", async () => {
      const rec = await confirmed({ kind: "contribution", earmark: "campaign:c-reheld" });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      await pool.query("UPDATE money_in SET status = 'signed_off' WHERE id = ?", [rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const out = await issuePendingMoneyIn(pool);
      expect(out.reheld).toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("never holds goods for a campaign", async () => {
      const rec = await confirmed({ kind: "contribution", form: "goods", channel: "other", earmark: "campaign:c-goods" });
      const r = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(r).toMatchObject({ ok: true, issued: true, holds: [] });
    });
  });

  // ── Reverse ────────────────────────────────────────────────────────────────

  describe("reverse: exactly what issued, once", () => {
    it("takes back exactly what issued, once", async () => {
      const rec = await confirmed();
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(await equityOf(rec.userId)).toBe(1_000);
      const r = await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "bank returned the transfer" });
      expect(r).toMatchObject({ ok: true, duplicate: false });
      expect(await equityOf(rec.userId)).toBe(0);
      expect(await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "again" })).toMatchObject({ ok: true, duplicate: true });
      const mirrors = await rowsUnder(keys.reversal(villageId(), rec.postingKey));
      expect(mirrors).toHaveLength(1);
      expect(mirrors[0]).toMatchObject({ from_account: memberAccount(rec.userId), to_account: EQUITY_MINT, amount: 1_000, source: "reversal" });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("reversed");
      await conserves();
    });

    it("refuses to reverse what the person has not yet confirmed or a holder has not signed", async () => {
      const rec = await recorded();
      expect(await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "x" })).toMatchObject({ ok: false, code: "wrong_state" });
      const confirmedRec = await confirmed();
      expect(await reverseMoneyIn(pool, { id: confirmedRec.id, by: SIGNER, reason: "x" })).toMatchObject({ ok: false, code: "wrong_state" });
    });
  });

  // ── The carry ──────────────────────────────────────────────────────────────

  describe("the carry: nothing lost, nothing issued twice (finding 1; the contract's carry, K22)", () => {
    /** The person's carry at one rate, in the contract's shape: value paid in, units issued against it. */
    const carryAt = (userId: string, rate: TokenRate, campaignId = "", currency = "USD") =>
      carryNow(pool, { userId, tokenSlug: EARNED_EQUITY, currency, rateKey: carryRateKey(rate) as string, campaignId });

    it("issues the floor of the total over 84 monthly instalments, not the sum of 84 floors", async () => {
      const who = person();
      for (let i = 0; i < 84; i++) {
        const rec = await confirmed({ userId: who, amountMinor: 238_095 });
        const r = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
        expect(r.ok).toBe(true);
      }
      expect(await equityOf(who)).toBe(199_999);
      expect(await carryAt(who, 1)).toEqual({ paidMinor: 84 * 238_095, issuedUnits: 199_999 });
      await conserves();
    });

    it("issues the floor of all the value at one rate: seven $3.00 receipts at 5/7 issue 15, where flooring each record to millionths issued 14 (K22)", async () => {
      const who = person();
      for (let i = 0; i < 7; i++) {
        const rec = await confirmed({ userId: who, amountMinor: 300, tokensPerUnit: 5 / 7 });
        const r = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
        expect(r.ok).toBe(true);
      }
      expect(await equityOf(who)).toBe(15);
      expect(await carryAt(who, 5 / 7)).toEqual({ paidMinor: 2_100, issuedUnits: 15 });
      await conserves();
    });

    it("takes a fraction rate as the village set it: $3.00 at 2/3 issues 2, where the decimal number issues 1 (K22)", async () => {
      const who = person();
      const third = await confirmed({ userId: who, amountMinor: 300, tokensPerUnit: { numerator: 2, denominator: 3 } });
      expect(third.units).toBe(2);
      expect((await signOffMoneyIn(pool, { id: third.id, signerId: SIGNER, signoffHolders: HOLDERS })).ok).toBe(true);
      expect(await equityOf(who)).toBe(2);
      expect(await carryAt(who, { numerator: 2, denominator: 3 })).toEqual({ paidMinor: 300, issuedUnits: 2 });
      const decimal = await confirmed({ userId: person(), amountMinor: 300, tokensPerUnit: 2 / 3 });
      expect(decimal.units).toBe(1);
      await conserves();
    });

    it("keeps one carry per rate: a record at another rate starts its own, so fractions never pool across rates (K22)", async () => {
      const who = person();
      const sign = async (amountMinor: number, tokensPerUnit: number) => {
        const rec = await confirmed({ userId: who, amountMinor, tokensPerUnit });
        expect((await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).ok).toBe(true);
      };
      await sign(150, 1); // 1.5 units at 1 per $1: 1 issues, half a unit waits
      await sign(50, 3); // 1.5 units at 3 per $1: its own carry, so 1 issues (pooled, the two halves would have made 2)
      expect(await equityOf(who)).toBe(2);
      await sign(50, 1); // back at 1 per $1: $2.00 there in all, so 2 there in all
      expect(await equityOf(who)).toBe(3);
      expect(await carryAt(who, 1)).toEqual({ paidMinor: 200, issuedUnits: 2 });
      expect(await carryAt(who, 3)).toEqual({ paidMinor: 50, issuedUnits: 1 });
      await conserves();
    });

    it("keeps each campaign's carry apart: one person giving to two campaigns at one rate (K23)", async () => {
      flags.cashOn = true;
      const who = person();
      const [a, b] = [`k23-a-${randomUUID().slice(0, 6)}`, `k23-b-${randomUUID().slice(0, 6)}`];
      const give = async (campaignId: string, amountMinor: number) => {
        const rec = await confirmed({ userId: who, kind: "contribution", earmark: `campaign:${campaignId}`, amountMinor });
        expect((await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS })).ok).toBe(true);
      };
      await give(a, 150); // 1.5 units toward campaign a: 1 issues, half a unit waits there
      await give(b, 150); // 1.5 toward campaign b at the same rate: its own carry, so 1 (one shared carry would make it 2)
      expect(await equityOf(who)).toBe(2);
      await give(a, 50); // campaign a reaches $2.00: 2 there in all, as FLOW owes for it
      expect(await equityOf(who)).toBe(3);
      expect(await carryAt(who, 1, a)).toEqual({ paidMinor: 200, issuedUnits: 2 });
      expect(await carryAt(who, 1, b)).toEqual({ paidMinor: 150, issuedUnits: 1 });
      expect(await carryAt(who, 1)).toEqual({ paidMinor: 0, issuedUnits: 0 });
      await conserves();
    });

    it("accepts an instalment worth less than a unit and carries it", async () => {
      const who = person();
      for (const cents of [150, 150, 150, 150, 50]) {
        const rec = await confirmed({ userId: who, amountMinor: cents });
        const r = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
        expect(r.ok, String(cents)).toBe(true);
      }
      expect(await equityOf(who)).toBe(6);
      expect(await carryAt(who, 1)).toEqual({ paidMinor: 650, issuedUnits: 6 });
    });

    it("takes the record off its carry with a reversal, so the next record issues the floor of what still stands", async () => {
      const who = person();
      const a = await confirmed({ userId: who, amountMinor: 1_050 });
      const b = await confirmed({ userId: who, amountMinor: 1_070 });
      for (const r of [a, b]) await signOffMoneyIn(pool, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect(await equityOf(who)).toBe(21);
      await reverseMoneyIn(pool, { id: a.id, by: SIGNER, reason: "returned" });
      // a issued 10 and gives them back; its $10.50 comes off the carry. b's $10.70 stands against the 11 b issued.
      expect(await equityOf(who)).toBe(11);
      expect(await carryAt(who, 1)).toEqual({ paidMinor: 1_070, issuedUnits: 11 });
      const c = await confirmed({ userId: who, amountMinor: 30 });
      await signOffMoneyIn(pool, { id: c.id, signerId: SIGNER, signoffHolders: HOLDERS });
      // $11.00 stands in all, and 11 is its floor: c issues nothing.
      expect(await equityOf(who)).toBe(11);
      expect(await carryAt(who, 1)).toEqual({ paidMinor: 1_100, issuedUnits: 11 });
      await conserves();
    });
  });

  // ── Provenance ─────────────────────────────────────────────────────────────

  describe("provenance (R18): one token, the source behind the scenes", () => {
    it("reads how each member's units were got, in one balance, net of reversals", async () => {
      const who = person();
      // Work: a role's pay out of the same faucet, as the existing pay path posts it.
      const work = await postTransfer(pool, {
        from: EQUITY_MINT,
        to: memberAccount(who),
        tokenType: EARNED_EQUITY,
        amount: 400,
        source: "role_cycle",
        idempotencyKey: `role.cycle:local:test:${randomUUID()}`,
      });
      expect(work.ok).toBe(true);
      const invest = await confirmed({ userId: who });
      await signOffMoneyIn(pool, { id: invest.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const goods = await confirmed({ userId: who, kind: "contribution", form: "goods", channel: "other", earmark: "campaign:c-prov", amountMinor: 600_00 });
      await signOffMoneyIn(pool, { id: goods.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const reversed = await confirmed({ userId: who, amountMinor: 50_00 });
      await signOffMoneyIn(pool, { id: reversed.id, signerId: SIGNER, signoffHolders: HOLDERS });
      await reverseMoneyIn(pool, { id: reversed.id, by: SIGNER, reason: "returned" });

      expect(await equityOf(who)).toBe(400 + 1_000 + 600);
      const read = (await equityProvenance(pool, [who])).get(who);
      expect(read).toEqual({ bySource: { role_cycle: 400, investment: 1_000, crowdpool_goods: 600 }, unattributed: 0 });
      const sum = Object.values(read?.bySource ?? {}).reduce((a, b) => a + b, 0);
      expect(sum).toBe(await equityOf(who));
      await conserves();
    });
  });

  // ── Unit locks ─────────────────────────────────────────────────────────────

  describe("unit locks (R19): locked units never leave, whatever the door", () => {
    /** Issue `units` of equity to a fresh member through a real record. */
    const holderOf = async (units: number): Promise<string> => {
      const rec = await confirmed({ amountMinor: units * 100 });
      const r = await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      if (!r.ok || !r.issued) throw new Error("could not issue");
      return rec.userId;
    };

    it("locks only units that are held and free", async () => {
      const who = await holderOf(100);
      expect(await lockUnits(pool, { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 101, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" })).toMatchObject({ ok: false });
      expect((await lockUnits(pool, { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 70, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" })).ok).toBe(true);
      expect(await lockUnits(pool, { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 31, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" })).toMatchObject({ ok: false });
      expect(await lockedUnits(pool, memberAccount(who), EARNED_EQUITY)).toBe(70);
    });

    it("refuses every debit that would cut into a lock, whatever the door", async () => {
      const who = await holderOf(100);
      const account = memberAccount(who);
      const lease = `lease:${randomUUID()}`;
      expect((await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 60, lockRef: lease, reason: "Lease on lot 14", lockedBy: "steward" })).ok).toBe(true);
      const doors = [
        { to: EQUITY_BRIDGE, source: "equity_claim" }, // a claim across to Hypha
        { to: EQUITY_MINT, source: "exit_settlement" }, // an exit sweep that burns
        { to: TREASURY, source: "redemption_hold" }, // a redemption's hold
      ];
      for (const d of doors) {
        const r = await postTransfer(pool, { from: account, tokenType: EARNED_EQUITY, amount: 41, idempotencyKey: `door:${randomUUID()}`, ...d });
        expect(r.ok, d.source).toBe(false);
        expect(r.error).toMatch(/locked/);
      }
      expect(await equityOf(who)).toBe(100);
      await conserves();
    });

    it("lets a debit leave exactly the locked units, and everything once released", async () => {
      const who = await holderOf(100);
      const account = memberAccount(who);
      const lease = `lease:${randomUUID()}`;
      await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 60, lockRef: lease, reason: "t", lockedBy: "steward" });
      expect((await postTransfer(pool, { from: account, to: EQUITY_BRIDGE, tokenType: EARNED_EQUITY, amount: 40, source: "equity_claim", idempotencyKey: `door:${randomUUID()}` })).ok).toBe(true);
      expect((await releaseUnits(pool, { lockRef: lease, releasedBy: "steward" })).ok).toBe(true);
      expect((await postTransfer(pool, { from: account, to: EQUITY_BRIDGE, tokenType: EARNED_EQUITY, amount: 60, source: "equity_claim", idempotencyKey: `door:${randomUUID()}` })).ok).toBe(true);
      expect(await equityOf(who)).toBe(0);
    });

    it("holds a member's sendable credits in place the same way", async () => {
      const a = person();
      const b = person();
      expect((await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(a), tokenType: CREDITS, amount: 500, source: "test_seed", idempotencyKey: `seed:${randomUUID()}` })).ok).toBe(true);
      await lockUnits(pool, { account: memberAccount(a), tokenType: CREDITS, units: 400, lockRef: `hold:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      const send = await postTransfer(pool, { from: memberAccount(a), to: memberAccount(b), tokenType: CREDITS, amount: 101, source: "transfer", idempotencyKey: `transfer:local:${randomUUID()}` });
      expect(send.ok).toBe(false);
      expect(send.error).toMatch(/locked/);
      expect((await postTransfer(pool, { from: memberAccount(a), to: memberAccount(b), tokenType: CREDITS, amount: 100, source: "transfer", idempotencyKey: `transfer:local:${randomUUID()}` })).ok).toBe(true);
    });

    it("lets the reversal of a record the lock names take its units, releases the lock, and tells the lease (findings 2, 7)", async () => {
      const rec = await confirmed({ amountMinor: 100_00 });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const lease = `lease:${randomUUID()}`;
      expect((await lockUnits(pool, { account: memberAccount(rec.userId), tokenType: EARNED_EQUITY, units: 100, lockRef: lease, reason: "t", lockedBy: "steward", backedBy: [rec.id] })).ok).toBe(true);
      const told: Array<{ lockRef: string; reversalRef: string }> = [];
      setLeaseShortListener(async (_pool, e) => told.push(e));
      try {
        expect((await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "bank returned it" })).ok).toBe(true);
      } finally {
        setLeaseShortListener(null);
      }
      expect(await equityOf(rec.userId)).toBe(0);
      expect(await lockedUnits(pool, memberAccount(rec.userId), EARNED_EQUITY)).toBe(0);
      expect(told).toEqual([{ lockRef: lease, reversalRef: `money-in-reversal:${rec.id}`, reason: "The money behind this lease was taken back: bank returned it" }]);
      await conserves();
    });

    it("takes back only free units when reversing a record the lock does not name, owes the rest with the lock standing, and later units pay it down (K17)", async () => {
      const a = await confirmed({ amountMinor: 100_00 });
      await signOffMoneyIn(pool, { id: a.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const account = memberAccount(a.userId);
      await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 100, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward", backedBy: [a.id] });
      const b = await confirmed({ userId: a.userId, amountMinor: 50_00 });
      await signOffMoneyIn(pool, { id: b.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect((await postTransfer(pool, { from: account, to: EQUITY_BRIDGE, tokenType: EARNED_EQUITY, amount: 50, source: "equity_claim", idempotencyKey: `door:${randomUUID()}` })).ok).toBe(true);
      const r = await reverseMoneyIn(pool, { id: b.id, by: SIGNER, reason: "bounced" });
      expect(r).toMatchObject({ ok: true });
      expect(await equityOf(a.userId)).toBe(100);
      expect(await lockedUnits(pool, account, EARNED_EQUITY)).toBe(100);
      const owed = await moneyInRecord(pool, b.id);
      expect(owed).toMatchObject({ status: "reversed", debtUnits: 50 });
      // The person sees it on their own records; a steward sees it in the list of debts.
      expect((await moneyInFor(pool, a.userId)).find((x) => x.id === b.id)?.debtUnits).toBe(50);
      expect((await moneyInDebts(pool)).find((d) => d.recordId === b.id)).toMatchObject({ userId: a.userId, debtUnits: 50 });
      // Later units above the lock pay it down, then stop when it is paid.
      const c = await confirmed({ userId: a.userId, amountMinor: 30_00 });
      await signOffMoneyIn(pool, { id: c.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect((await issuePendingMoneyIn(pool)).debtsPaid).toContain(b.id);
      expect((await moneyInRecord(pool, b.id))?.debtUnits).toBe(20);
      expect(await equityOf(a.userId)).toBe(100);
      const d = await confirmed({ userId: a.userId, amountMinor: 40_00 });
      await signOffMoneyIn(pool, { id: d.id, signerId: SIGNER, signoffHolders: HOLDERS });
      await issuePendingMoneyIn(pool);
      expect((await moneyInRecord(pool, b.id))?.debtUnits).toBe(0);
      expect(await equityOf(a.userId)).toBe(120);
      expect((await moneyInDebts(pool)).find((x) => x.recordId === b.id)).toBeUndefined();
      await conserves();
    });

    it("takes back what is free above the lock at once, and owes only the rest (K17)", async () => {
      const a = await confirmed({ amountMinor: 100_00 });
      await signOffMoneyIn(pool, { id: a.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const account = memberAccount(a.userId);
      await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 60, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward", backedBy: [a.id] });
      const b = await confirmed({ userId: a.userId, amountMinor: 50_00 });
      await signOffMoneyIn(pool, { id: b.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect((await postTransfer(pool, { from: account, to: EQUITY_BRIDGE, tokenType: EARNED_EQUITY, amount: 70, source: "equity_claim", idempotencyKey: `door:${randomUUID()}` })).ok).toBe(true);
      expect((await reverseMoneyIn(pool, { id: b.id, by: SIGNER, reason: "bounced" })).ok).toBe(true);
      expect(await equityOf(a.userId)).toBe(60);
      expect(await lockedUnits(pool, account, EARNED_EQUITY)).toBe(60);
      expect((await moneyInRecord(pool, b.id))?.debtUnits).toBe(30);
      await conserves();
    });

    it("lets a repayment take no more than the record owes, only from its own person, only in its own namespace (K17)", async () => {
      const a = await confirmed({ amountMinor: 100_00 });
      await signOffMoneyIn(pool, { id: a.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const account = memberAccount(a.userId);
      await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 100, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward", backedBy: [a.id] });
      const b = await confirmed({ userId: a.userId, amountMinor: 50_00 });
      await signOffMoneyIn(pool, { id: b.id, signerId: SIGNER, signoffHolders: HOLDERS });
      await postTransfer(pool, { from: account, to: EQUITY_BRIDGE, tokenType: EARNED_EQUITY, amount: 50, source: "equity_claim", idempotencyKey: `door:${randomUUID()}` });
      await reverseMoneyIn(pool, { id: b.id, by: SIGNER, reason: "bounced" });
      // Free units arrive from elsewhere, so only the law stands between a repayment and them.
      await postTransfer(pool, { from: MINT_FAUCET, to: account, tokenType: EARNED_EQUITY, amount: 200, source: "test_seed", idempotencyKey: `seed:${randomUUID()}` });
      const leg = (over: Record<string, unknown>) => ({ from: account, to: EQUITY_MINT, tokenType: EARNED_EQUITY, amount: 10, source: "money_in_repay", idempotencyKey: keys.moneyInRepay(villageId(), b.id, 50), ...over });
      const tooMuch = await postTransfer(pool, leg({ amount: 51, idempotencyKey: keys.moneyInRepay(villageId(), b.id, 999) }));
      expect(tooMuch.ok).toBe(false);
      expect(tooMuch.error).toMatch(/owes 50/);
      const someoneElse = person();
      await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(someoneElse), tokenType: EARNED_EQUITY, amount: 50, source: "test_seed", idempotencyKey: `seed:${randomUUID()}` });
      const wrongPerson = await postTransfer(pool, leg({ from: memberAccount(someoneElse) }));
      expect(wrongPerson.ok).toBe(false);
      const squat = await postTransfer(pool, { from: account, to: EQUITY_MINT, tokenType: EARNED_EQUITY, amount: 1, source: "exit_settlement", idempotencyKey: keys.moneyInRepay(villageId(), b.id, 49) });
      expect(squat.ok).toBe(false);
      expect((await moneyInRecord(pool, b.id))?.debtUnits).toBe(50);
    });

    it("refuses a lock that names another person's record as backing it", async () => {
      const mine = await confirmed();
      await signOffMoneyIn(pool, { id: mine.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const theirs = await confirmed();
      const r = await lockUnits(pool, { account: memberAccount(mine.userId), tokenType: EARNED_EQUITY, units: 10, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward", backedBy: [theirs.id] });
      expect(r).toMatchObject({ ok: false });
    });

    it("stores and matches one spelling of a lock reference, so another spelling cannot strand it", async () => {
      const rec = await confirmed();
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const id = randomUUID();
      const account = memberAccount(rec.userId);
      expect((await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 10, lockRef: `LEASE:${id.toUpperCase()}`, reason: "t", lockedBy: "steward" })).ok).toBe(true);
      expect(await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 10, lockRef: ` lease:${id} `, reason: "t", lockedBy: "steward" })).toMatchObject({ ok: true, duplicate: true });
      expect((await releaseUnits(pool, { lockRef: `Lease:${id}`, releasedBy: "steward" })).ok).toBe(true);
      expect(await lockedUnits(pool, account, EARNED_EQUITY)).toBe(0);
    });

    it("refuses a payment reversal, a grace night and the clawback of a member's send that would cut into a lock (K6)", async () => {
      const a = person();
      const b = person();
      expect((await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(a), tokenType: CREDITS, amount: 500, source: "test_seed", idempotencyKey: `seed:${randomUUID()}` })).ok).toBe(true);
      const sendKey = `transfer:local:${randomUUID()}`;
      expect((await postTransfer(pool, { from: memberAccount(a), to: memberAccount(b), tokenType: CREDITS, amount: 300, source: "transfer", idempotencyKey: sendKey })).ok).toBe(true);
      await lockUnits(pool, { account: memberAccount(b), tokenType: CREDITS, units: 300, lockRef: `hold:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      const refund = await postPaymentReversalLeg(pool, { from: memberAccount(b), to: TREASURY, tokenType: CREDITS, amount: 10, idempotencyKey: `pr:${randomUUID()}` });
      expect(refund.ok).toBe(false);
      expect(refund.error).toMatch(/locked/);
      const night = await postGraceNightBurn(pool, { from: memberAccount(b), to: TREASURY, tokenType: CREDITS, amount: 10, idempotencyKey: `night:${randomUUID()}` });
      expect(night.ok).toBe(false);
      expect(night.error).toMatch(/locked/);
      const undoSend = await reverse(pool, sendKey);
      expect(undoSend.ok).toBe(false);
      expect(await balanceOf(pool, memberAccount(b), CREDITS)).toBe(300);
      expect(await lockShortfall(pool, memberAccount(b), CREDITS)).toBe(0);
    });

    it("owes back a reversal that a lock naming no record would otherwise cut into, and the lock stands (K17)", async () => {
      const rec = await confirmed({ amountMinor: 80_00 });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const account = memberAccount(rec.userId);
      await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 80, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      expect((await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "never arrived" })).ok).toBe(true);
      expect(await lockShortfall(pool, account, EARNED_EQUITY)).toBe(0);
      expect(await equityOf(rec.userId)).toBe(80);
      expect((await moneyInRecord(pool, rec.id))?.debtUnits).toBe(80);
    });

    /** Settles all of `work`, or fails after `ms`: a starved pool would otherwise hang the run for good. */
    const within = async <T,>(ms: number, work: Promise<T>): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`still waiting after ${ms} ms: the pool starved`)), ms);
      });
      try {
        return await Promise.race([work, late]);
      } finally {
        clearTimeout(timer);
      }
    };

    it("answers twenty duplicate locks on one reference on a pool of eight, never holding a connection while it asks for another (ADV)", async () => {
      const who = await holderOf(100);
      const ref = `lease:${randomUUID()}`;
      const lock = { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 40, lockRef: ref, reason: "t", lockedBy: "steward" };
      const first = await lockUnits(pool, lock);
      expect(first.ok).toBe(true);
      const small = testPool(db, { connectionLimit: 8 });
      try {
        const all = await within(30_000, Promise.all(Array.from({ length: 20 }, () => lockUnits(small, lock))));
        expect(all.every((r) => r.ok && r.duplicate && r.lockId === first.lockId)).toBe(true);
      } finally {
        // Bounded too: a pool that starved may never close on its own.
        await within(10_000, small.end()).catch(() => undefined);
      }
    }, 60_000);

    it("issues twenty records at once on a pool of eight, never holding a connection while it asks for another (ADV)", async () => {
      const recs = await Promise.all(Array.from({ length: 20 }, () => confirmed({ amountMinor: 5_00 })));
      const small = testPool(db, { connectionLimit: 8 });
      try {
        const all = await within(30_000, Promise.all(recs.map((r) => signOffMoneyIn(small, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS }))));
        expect(all.every((r) => r.ok)).toBe(true);
      } finally {
        // Bounded too: a pool that starved may never close on its own.
        await within(10_000, small.end()).catch(() => undefined);
      }
      for (const r of recs) expect((await moneyInRecord(pool, r.id))?.status).toBe("issued");
      await conserves();
    }, 60_000);

    it("tells the issued listener after twelve second keys at once on a pool of eight, the listener using that pool, within its deadline (K30 c)", async () => {
      const recs = await Promise.all(Array.from({ length: 12 }, () => confirmed({ amountMinor: 5_00 })));
      const heard: string[] = [];
      // FLOW's listener stamps its delivery through the pool it is handed: it must be called with nothing held.
      setMoneyInIssuedListener(async (p, e) => {
        await moneyInRecord(p, e.recordId);
        heard.push(e.recordId);
      });
      const small = testPool(db, { connectionLimit: 8 });
      try {
        const all = await within(30_000, Promise.all(recs.map((r) => signOffMoneyIn(small, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS }))));
        expect(all.every((r) => r.ok && r.issued)).toBe(true);
        // Read at the deadline's side of teardown: every listener call had finished when its sign-off answered.
        expect([...heard].sort()).toEqual(recs.map((r) => r.id).sort());
      } finally {
        setMoneyInIssuedListener(null);
        await within(10_000, small.end()).catch(() => undefined);
      }
      await conserves();
    }, 60_000);

    it("issues twelve first-time people's second keys at once on a pool of eight, losing no race at the account lock (ADV round 3, F3)", async () => {
      // Twelve people with no ledger account yet: the shape whose gap lock deadlocked the issue.
      const recs = await Promise.all(Array.from({ length: 12 }, () => confirmed({ amountMinor: 5_00 })));
      const [before] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        `SELECT id FROM ledger_accounts WHERE id IN (${recs.map(() => "?").join(",")})`,
        recs.map((r) => memberAccount(r.userId)),
      );
      expect(before).toEqual([]);
      const warn = vi.spyOn(console, "warn");
      const small = testPool(db, { connectionLimit: 8 });
      try {
        const all = await within(30_000, Promise.all(recs.map((r) => signOffMoneyIn(small, { id: r.id, signerId: SIGNER, signoffHolders: HOLDERS }))));
        expect(all.every((r) => r.ok && r.issued)).toBe(true);
        expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes("lost a race at the account locks"))).toEqual([]);
      } finally {
        warn.mockRestore();
        await within(10_000, small.end()).catch(() => undefined);
      }
      for (const r of recs) expect(await rowsUnder(r.postingKey)).toHaveLength(1);
      await conserves();
    }, 60_000);

    it("issues on a press again a record its issue left signed off, once, for its signer or another holder (ADV round 3, F3)", async () => {
      const mine = await confirmed({ form: "goods", channel: "other" });
      const theirs = await confirmed({ form: "goods", channel: "other" });
      for (const r of [mine, theirs]) {
        // Signed off and never issued, as an issue that lost every race leaves it.
        await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ?, signed_at = NOW() WHERE id = ?", [SIGNER, r.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      }
      expect(await signOffMoneyIn(pool, { id: mine.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, duplicate: true, issued: true, record: { status: "issued" } });
      expect(await signOffMoneyIn(pool, { id: mine.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, duplicate: true, issued: true });
      expect(await rowsUnder(mine.postingKey)).toHaveLength(1);
      const other = "u-steward-3";
      expect(await signOffMoneyIn(pool, { id: theirs.id, signerId: other, signoffHolders: [...HOLDERS, other] })).toMatchObject({ ok: true, duplicate: true, issued: true, record: { signedBy: SIGNER } });
      expect(await rowsUnder(theirs.postingKey)).toHaveLength(1);
      await conserves();
    });

    it("names, of the ids it is given, only the records that issued, with money_in's own issue time (FLOW's heal)", async () => {
      const issued = await confirmed({ form: "goods", channel: "other" });
      expect(await signOffMoneyIn(pool, { id: issued.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      const waiting = await confirmed();
      const declined = await confirmed();
      expect((await declineMoneyIn(pool, { id: declined.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "bounced" })).ok).toBe(true);
      const read = await issuedMoneyInAmong(pool, [waiting.id, issued.id, declined.id, `nobody-${randomUUID()}`, issued.id]);
      const now = await moneyInRecord(pool, issued.id);
      expect(read).toEqual([{ id: issued.id, issuedAt: now?.issuedAt, issuedUnits: now?.issuedUnits }]);
    });

    it("names, of the ids it is given, only the records that were reversed, before or after they issued (FLOW's heal, K36 c)", async () => {
      // Reversed before it issued: signed off and never posted, as a record held while cash was off ends.
      const early = await confirmed({ form: "goods", channel: "other" });
      await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ?, signed_at = NOW() WHERE id = ?", [SIGNER, early.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(await reverseMoneyIn(pool, { id: early.id, by: SIGNER, reason: "bounced" })).toMatchObject({ ok: true, duplicate: false });
      // Reversed after it issued.
      const late = await confirmed({ form: "goods", channel: "other" });
      expect(await signOffMoneyIn(pool, { id: late.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      expect((await reverseMoneyIn(pool, { id: late.id, by: SIGNER, reason: "bank returned it" })).ok).toBe(true);
      const issued = await confirmed({ form: "goods", channel: "other" });
      expect(await signOffMoneyIn(pool, { id: issued.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      const waiting = await confirmed();
      const declined = await confirmed();
      expect((await declineMoneyIn(pool, { id: declined.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "bounced" })).ok).toBe(true);
      const read = await reversedMoneyInAmong(pool, [waiting.id, late.id, issued.id, early.id, declined.id, `nobody-${randomUUID()}`, early.id]);
      const [e, l] = [await moneyInRecord(pool, early.id), await moneyInRecord(pool, late.id)];
      expect(e?.issuedAt).toBeNull();
      expect(l?.issuedAt).not.toBeNull();
      expect(read).toEqual(
        [
          { id: early.id, endedAt: e?.endedAt, issuedAt: null },
          { id: late.id, endedAt: l?.endedAt, issuedAt: l?.issuedAt },
        ].sort((a, b) => (a.id < b.id ? -1 : 1)),
      );
      // The issued reader does not see a record reversed after it issued: its status is reversed now.
      expect(await issuedMoneyInAmong(pool, [late.id, issued.id])).toEqual([expect.objectContaining({ id: issued.id })]);
    });

    it("names, of the ids it is given, only the records that were declined, with when they ended (FLOW's heal, K39 e)", async () => {
      const declined = await confirmed();
      expect((await declineMoneyIn(pool, { id: declined.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "bounced" })).ok).toBe(true);
      const reversed = await confirmed({ form: "goods", channel: "other" });
      await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ?, signed_at = NOW() WHERE id = ?", [SIGNER, reversed.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect((await reverseMoneyIn(pool, { id: reversed.id, by: SIGNER, reason: "bounced" })).ok).toBe(true);
      const issued = await confirmed({ form: "goods", channel: "other" });
      expect(await signOffMoneyIn(pool, { id: issued.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      const waiting = await confirmed();
      const read = await declinedMoneyInAmong(pool, [waiting.id, reversed.id, declined.id, issued.id, `nobody-${randomUUID()}`, declined.id]);
      const now = await moneyInRecord(pool, declined.id);
      expect(now?.status).toBe("declined");
      expect(read).toEqual([{ id: declined.id, endedAt: now?.endedAt }]);
      // The reversed reader does not name a declined record, nor this one a reversed record.
      expect(await reversedMoneyInAmong(pool, [declined.id, reversed.id])).toEqual([expect.objectContaining({ id: reversed.id })]);
    });

    it("names, of the ids it is given, only the records their person disowned, waiting or held, with when they ended (FLOW's heal, K39 e)", async () => {
      // Disowned before the person's yes.
      const early = await recorded();
      expect((await disownMoneyIn(pool, { id: early.id, userId: early.userId })).ok).toBe(true);
      // Disowned while a hold kept it from issuing (cash is off at the start of each test).
      const held = await confirmed({ kind: "contribution", earmark: "campaign:c-disown" });
      await signOffMoneyIn(pool, { id: held.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect((await moneyInRecord(pool, held.id))?.status).toBe("held");
      expect((await disownMoneyIn(pool, { id: held.id, userId: held.userId, reason: "it never left my bank" })).ok).toBe(true);
      const declined = await confirmed();
      expect((await declineMoneyIn(pool, { id: declined.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "bounced" })).ok).toBe(true);
      const waiting = await recorded();
      const read = await disownedMoneyInAmong(pool, [waiting.id, held.id, declined.id, early.id, `nobody-${randomUUID()}`, early.id]);
      const [e, h] = [await moneyInRecord(pool, early.id), await moneyInRecord(pool, held.id)];
      expect([e?.status, h?.status]).toEqual(["disowned", "disowned"]);
      expect(read).toEqual(
        [
          { id: early.id, endedAt: e?.endedAt },
          { id: held.id, endedAt: h?.endedAt },
        ].sort((a, b) => (a.id < b.id ? -1 : 1)),
      );
      // The declined reader does not name a disowned record, nor this one a declined record.
      expect(await declinedMoneyInAmong(pool, [early.id, declined.id])).toEqual([expect.objectContaining({ id: declined.id })]);
    });

    it("records a delivery again after a decline for the wrong amount, and the new record issues as any other (K41 c)", async () => {
      flags.cashOn = true;
      const deliveryRef = `dlv-${randomUUID()}`;
      const facts = { kind: "contribution" as const, form: "goods" as const, channel: "other" as const, earmark: "campaign:c-again", deliveryRef, receiptRef: `crowdpool:delivery:${deliveryRef}` };
      const wrong = await confirmed({ ...facts, amountMinor: 500_00 });
      expect((await declineMoneyIn(pool, { id: wrong.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "the wrong amount" })).ok).toBe(true);
      // A yes pressed on the declined record before the steward records again is refused.
      expect(await confirmMoneyIn(pool, { id: wrong.id, userId: wrong.userId, fingerprint: wrong.fingerprint })).toMatchObject({ ok: false, code: "wrong_state" });
      const again = await recordMoneyIn(pool, input({ ...facts, userId: wrong.userId, amountMinor: 450_00 }));
      expect(again).toMatchObject({ ok: true, duplicate: false, record: { status: "awaiting_holder_yes", amountMinor: 450_00 } });
      if (!again.ok) return;
      expect(again.record.id).not.toBe(wrong.id);
      expect(await confirmMoneyIn(pool, { id: again.record.id, userId: wrong.userId, fingerprint: again.record.fingerprint })).toMatchObject({ ok: true });
      expect(await signOffMoneyIn(pool, { id: again.record.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      expect(await rowsUnder(again.record.postingKey)).toHaveLength(1);
      // The declined record stays as it was, history with nothing posted.
      expect(await moneyInRecord(pool, wrong.id)).toMatchObject({ status: "declined", amountMinor: 500_00 });
      expect(await rowsUnder(wrong.postingKey)).toEqual([]);
      await conserves();
    });

    it("records a delivery again after its person disowned it while held, and the new record issues once cash is on (K41 c)", async () => {
      const deliveryRef = `dlv-${randomUUID()}`;
      const facts = { kind: "contribution" as const, earmark: "campaign:c-again", deliveryRef, receiptRef: `crowdpool:delivery:${deliveryRef}` };
      const first = await confirmed(facts);
      await signOffMoneyIn(pool, { id: first.id, signerId: SIGNER, signoffHolders: HOLDERS });
      expect((await moneyInRecord(pool, first.id))?.status).toBe("held");
      expect((await disownMoneyIn(pool, { id: first.id, userId: first.userId, reason: "it never left my bank" })).ok).toBe(true);
      flags.cashOn = true;
      const again = await recordMoneyIn(pool, input({ ...facts, userId: first.userId }));
      expect(again).toMatchObject({ ok: true, duplicate: false });
      if (!again.ok) return;
      expect(await confirmMoneyIn(pool, { id: again.record.id, userId: first.userId, fingerprint: again.record.fingerprint })).toMatchObject({ ok: true });
      expect(await signOffMoneyIn(pool, { id: again.record.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      expect(await moneyInRecord(pool, first.id)).toMatchObject({ status: "disowned" });
      expect(await rowsUnder(first.postingKey)).toEqual([]);
      expect(await rowsUnder(again.record.postingKey)).toHaveLength(1);
      await conserves();
    });

    it("removes a TEST campaign's money in on ENGINE's connection, and names and refuses what reached a ledger, removing nothing (K46 e)", async () => {
      flags.cashOn = true;
      const campaign = `c-test-${randomUUID().slice(0, 8)}`;
      const dlv = (n: string) => `dlv-${n}-${randomUUID().slice(0, 8)}`;
      const facts = (deliveryRef: string) => ({
        kind: "contribution" as const,
        form: "goods" as const,
        channel: "other" as const,
        earmark: `campaign:${campaign}`,
        deliveryRef,
        receiptRef: `crowdpool:delivery:${deliveryRef}`,
      });
      const d1 = dlv("a");
      // d1 declined and recorded again (K41 c), d2 waiting for its yes, d3 issued (as no TEST campaign may: the case).
      const declined = await confirmed(facts(d1));
      expect((await declineMoneyIn(pool, { id: declined.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "test" })).ok).toBe(true);
      const again = await recorded({ ...facts(d1), userId: declined.userId });
      const waiting = await recorded(facts(dlv("b")));
      const issued = await confirmed(facts(dlv("c")));
      expect(await signOffMoneyIn(pool, { id: issued.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });

      const inEngines = async <T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> => {
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          const out = await fn(conn);
          await conn.commit();
          return out;
        } catch (e) {
          await conn.rollback();
          throw e;
        } finally {
          conn.release();
        }
      };
      expect(await inEngines((conn) => moneyInLedgerReachOfCampaign(conn, campaign))).toEqual(
        expect.arrayContaining([`money_in.issued:${issued.id}`, `money_in.ledger_posting:${issued.id}`]),
      );
      await expect(inEngines((conn) => removeCampaignMoneyIn(conn, campaign))).rejects.toThrow(`money_in.issued:${issued.id}`);
      for (const r of [declined, again, waiting, issued]) expect(await moneyInRecord(pool, r.id)).not.toBeNull();

      // Reversed, the issued record still reached a ledger: refused all the same.
      expect((await reverseMoneyIn(pool, { id: issued.id, by: SIGNER, reason: "test" })).ok).toBe(true);
      await expect(inEngines((conn) => removeCampaignMoneyIn(conn, campaign))).rejects.toThrow(`money_in.issued:${issued.id}`);

      // A campaign whose money in never reached a ledger is removed whole.
      const clean = `c-test-${randomUUID().slice(0, 8)}`;
      const cleanFacts = { ...facts(dlv("d")), earmark: `campaign:${clean}` };
      const one = await confirmed(cleanFacts);
      const two = await recorded({ ...facts(dlv("e")), earmark: `campaign:${clean}` });
      expect(await inEngines((conn) => moneyInLedgerReachOfCampaign(conn, clean))).toEqual([]);
      expect(await inEngines((conn) => removeCampaignMoneyIn(conn, clean))).toMatchObject({ moneyIn: 2 });
      for (const r of [one, two]) expect(await moneyInRecord(pool, r.id)).toBeNull();
      expect(await moneyInRecord(pool, waiting.id)).not.toBeNull();
      await conserves();
    });

    it("never signs off or issues a TEST campaign's record, through the hourly job or any press (K46 c)", async () => {
      flags.cashOn = true;
      const campaign = `c-test-${randomUUID().slice(0, 8)}`;
      const marked = new Set([campaign]);
      setTestCampaignCheck(async (_db, id) => marked.has(id));
      try {
        const facts = { kind: "contribution" as const, form: "goods" as const, channel: "other" as const, earmark: `campaign:${campaign}` };
        const waiting = await confirmed(facts);
        expect(await signOffMoneyIn(pool, { id: waiting.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: false, code: "test_campaign" });
        // Signed off by hand, as nothing in money_in would: the hourly job passes it over and a press refuses it.
        const signed = await confirmed(facts);
        await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ?, signed_at = NOW() WHERE id = ?", [SIGNER, signed.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        const out = await issuePendingMoneyIn(pool);
        expect(out.test).toEqual(expect.arrayContaining([signed.id]));
        expect(out.issued).not.toContain(signed.id);
        expect(await issueMoneyIn(pool, signed.id)).toMatchObject({ ok: false, code: "test_campaign" });
        expect(await rowsUnder(signed.postingKey)).toEqual([]);
        expect(await moneyInRecord(pool, signed.id)).toMatchObject({ status: "signed_off" });
        await conserves();
      } finally {
        setTestCampaignCheck(null);
      }
    });

    it("records a delivery again after its record issued and was reversed, and the new record issues as any other (K44 c)", async () => {
      const deliveryRef = `dlv-${randomUUID()}`;
      const facts = { form: "goods" as const, channel: "other" as const, deliveryRef, receiptRef: `crowdpool:delivery:${deliveryRef}` };
      const first = await confirmed(facts);
      expect(await signOffMoneyIn(pool, { id: first.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      expect((await reverseMoneyIn(pool, { id: first.id, by: SIGNER, reason: "the goods went back" })).ok).toBe(true);
      expect(await equityOf(first.userId)).toBe(0);
      const again = await recordMoneyIn(pool, input({ ...facts, userId: first.userId }));
      expect(again).toMatchObject({ ok: true, duplicate: false, record: { status: "awaiting_holder_yes" } });
      if (!again.ok) return;
      expect(again.record.id).not.toBe(first.id);
      expect(await confirmMoneyIn(pool, { id: first.id, userId: first.userId, fingerprint: first.fingerprint })).toMatchObject({ ok: false, code: "wrong_state" });
      expect(await confirmMoneyIn(pool, { id: again.record.id, userId: first.userId, fingerprint: again.record.fingerprint })).toMatchObject({ ok: true });
      expect(await signOffMoneyIn(pool, { id: again.record.id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: true });
      expect(await equityOf(first.userId)).toBe(1_000);
      // The reversed record stays as it was: its issue and its mirror, both still on the ledger.
      expect(await moneyInRecord(pool, first.id)).toMatchObject({ status: "reversed" });
      expect(await rowsUnder(first.postingKey)).toHaveLength(1);
      expect(await rowsUnder(keys.reversal(villageId(), first.postingKey))).toHaveLength(1);
      expect(await rowsUnder(again.record.postingKey)).toHaveLength(1);
      await conserves();
    });

    it("is idempotent on its reference and refuses to re-use a released one", async () => {
      const who = await holderOf(100);
      const account = memberAccount(who);
      const ref = `lease:${randomUUID()}`;
      const first = await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 50, lockRef: ref, reason: "t", lockedBy: "steward" });
      const again = await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 50, lockRef: ref, reason: "t", lockedBy: "steward" });
      expect(again).toMatchObject({ ok: true, duplicate: true, lockId: first.lockId });
      expect(await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 60, lockRef: ref, reason: "t", lockedBy: "steward" })).toMatchObject({ ok: false });
      expect(await lockedUnits(pool, account, EARNED_EQUITY)).toBe(50);
      expect((await releaseUnits(pool, { lockRef: ref, releasedBy: "steward" })).duplicate).toBe(false);
      expect((await releaseUnits(pool, { lockRef: ref, releasedBy: "steward" })).duplicate).toBe(true);
      expect(await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 50, lockRef: ref, reason: "t", lockedBy: "steward" })).toMatchObject({ ok: false });
      expect(await releaseUnits(pool, { lockRef: `lease:${randomUUID()}`, releasedBy: "steward" })).toMatchObject({ ok: false, notFound: true });
    });

    it("refuses a pair whose sender would cut into a lock", async () => {
      const a = person();
      await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(a), tokenType: CREDITS, amount: 100, source: "test_seed", idempotencyKey: `seed:${randomUUID()}` });
      await lockUnits(pool, { account: memberAccount(a), tokenType: CREDITS, units: 80, lockRef: `hold:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      const r = await postTransferPair(pool, [
        { from: memberAccount(a), to: TREASURY, tokenType: CREDITS, amount: 30, source: "swap_test", idempotencyKey: `pair:${randomUUID()}:leg1` },
        { from: MINT_FAUCET, to: memberAccount(a), tokenType: CREDITS, amount: 1, source: "swap_test", idempotencyKey: `pair:${randomUUID()}:leg2` },
      ]);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/locked/);
    });

    it("ends a leaver's leases through the registered ender before the sweep, so their units settle too", async () => {
      const who = await holderOf(100);
      await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        "INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'h')",
        [who, who, `${who}@example.test`],
      );
      const lease = `lease:${randomUUID()}`;
      await lockUnits(pool, { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 60, lockRef: lease, reason: "Lease on lot 9", lockedBy: "steward" });
      const ended: string[] = [];
      setExitLeaseEnder(async (p, e) => {
        ended.push(e.userId);
        await releaseUnits(p, { lockRef: lease, releasedBy: `exit:${e.exitId}` });
      });
      try {
        const made = await createExit(pool, { userId: who, kind: "voluntary", openedBy: "admin", noticeDays: 0 });
        if (!made.ok) throw new Error(made.error);
        const policy: ExitSplitPolicy = { keepPct: { credit: 100, voice: 100, recognition: 0, equity: 0 }, remainderAccount: "burn", coolingDays: 0, voiceOnExit: "keep", voiceConvertRate: "0" };
        const result = await sweepBalances(pool, { exitId: made.exit.id, userId: who, policy });
        expect(result.errors).toEqual([]);
        expect(ended).toEqual([who]);
        expect(await equityOf(who)).toBe(0);
        expect(result.swept[EARNED_EQUITY]).toBe(100);
      } finally {
        setExitLeaseEnder(null);
      }
      await conserves();
    });

    /** A leaver: the users row an exit needs, an exit with no notice, and the policy the sweep runs on. */
    const leaving = async (who: string) => {
      await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        "INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'h')",
        [who, who, `${who}@example.test`],
      );
      const made = await createExit(pool, { userId: who, kind: "voluntary", openedBy: "admin", noticeDays: 0 });
      if (!made.ok) throw new Error(made.error);
      const policy: ExitSplitPolicy = { keepPct: { credit: 100, voice: 100, recognition: 0, equity: 0 }, remainderAccount: "burn", coolingDays: 0, voiceOnExit: "keep", voiceConvertRate: "0" };
      return { settle: () => sweepBalances(pool, { exitId: made.exit.id, userId: who, policy }) };
    };

    /** A reversed record that left a debt of 80 behind a lease lock naming no record (K17). */
    const owing = async () => {
      const rec = await confirmed({ amountMinor: 80_00 });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      await lockUnits(pool, { account: memberAccount(rec.userId), tokenType: EARNED_EQUITY, units: 80, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      expect((await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "never arrived" })).ok).toBe(true);
      expect((await moneyInRecord(pool, rec.id))?.debtUnits).toBe(80);
      return rec;
    };

    it("releases a leaver's locks at the exit, so every unit settles (K24)", async () => {
      const who = await holderOf(100);
      const exit = await leaving(who);
      await lockUnits(pool, { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 60, lockRef: `lease:${randomUUID()}`, reason: "Lease on lot 3", lockedBy: "steward" });
      const result = await exit.settle();
      expect(result.errors).toEqual([]);
      expect(await lockedUnits(pool, memberAccount(who), EARNED_EQUITY)).toBe(0);
      expect(await equityOf(who)).toBe(0);
      expect(result.swept[EARNED_EQUITY]).toBe(100);
      await conserves();
    });

    it("pays a leaver's K17 debt down from the units their released locks freed, before the sweep (K24)", async () => {
      const rec = await owing();
      const exit = await leaving(rec.userId);
      const result = await exit.settle();
      expect(result.errors).toEqual([]);
      expect(result.refusal).toBeNull();
      expect((await moneyInRecord(pool, rec.id))?.debtUnits).toBe(0);
      expect(await equityOf(rec.userId)).toBe(0);
      expect(await rowsUnder(keys.moneyInRepay(villageId(), rec.id, 80))).toHaveLength(1);
      await conserves();
    });

    it("settles the exit with a debt still owed, and keeps the debt on its record for the stewards (K24)", async () => {
      const rec = await owing();
      // Owing more than the leaver will ever hold: the pay-down can take 80, and 40 stays owed.
      await pool.query("UPDATE money_in SET debt_units = 120 WHERE id = ?", [rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const exit = await leaving(rec.userId);
      const result = await exit.settle();
      expect(result.refusal).toBeNull();
      expect(result.errors).toEqual([]);
      expect(await equityOf(rec.userId)).toBe(0);
      expect((await moneyInRecord(pool, rec.id))?.debtUnits).toBe(40);
      expect((await moneyInDebts(pool)).find((d) => d.recordId === rec.id)).toMatchObject({ debtUnits: 40, userId: rec.userId });
      await conserves();
    });

    it("lets only two different stewards, with a note, write a debt off (K24)", async () => {
      const rec = await owing();
      const stewards = ["u-steward-a", "u-steward-b"];
      const writeOff = (by: readonly [string, string], note: string) => writeOffMoneyInDebt(pool, { id: rec.id, by, note, stewardHolders: stewards });
      expect(await writeOff(["u-steward-a", "u-steward-a"], "gone")).toMatchObject({ ok: false, code: "writeoff_needs_two" });
      expect(await writeOff(["u-steward-a", "u-someone"], "gone")).toMatchObject({ ok: false, code: "writeoff_needs_two" });
      expect(await writeOff(["u-steward-a", "u-steward-b"], "  ")).toMatchObject({ ok: false, code: "invalid" });
      expect((await moneyInRecord(pool, rec.id))?.debtUnits).toBe(80);
      const done = await writeOff(["u-steward-a", "u-steward-b"], "The cheque bounced and the member has left.");
      expect(done.ok).toBe(true);
      expect(await moneyInRecord(pool, rec.id)).toMatchObject({ debtUnits: 0, writtenOffUnits: 80, writtenOffBy: ["u-steward-a", "u-steward-b"], writtenOffNote: "The cheque bounced and the member has left." });
      expect((await moneyInDebts(pool)).some((d) => d.recordId === rec.id)).toBe(false);
      await conserves();
    });

    it("writes a debt off by two presses, the second from another person by K26's keys (K24, the stewards' route)", async () => {
      const rec = await owing();
      const stewards = ["u-steward-a", "u-steward-b", "u-steward-c"];
      const press = (by: string, byKeys: string[], note?: string) => pressMoneyInWriteOff(pool, { id: rec.id, by, byKeys, note, stewardHolders: stewards });
      expect(await press("u-someone", ["someone@example.com"], "gone")).toMatchObject({ ok: false, code: "writeoff_needs_two" });
      expect(await press("u-steward-a", ["a@example.com"], "  ")).toMatchObject({ ok: false, code: "invalid" });
      const first = await press("u-steward-a", ["a@example.com"], "The cheque bounced.");
      expect(first).toMatchObject({ ok: true, stage: "first", duplicate: false });
      // The waiting press shows on the stewards' debts list, so a second steward sees it after a reload.
      expect((await moneyInDebts(pool)).find((d) => d.recordId === rec.id)).toMatchObject({ writeOffFirstBy: "u-steward-a", writeOffFirstAt: expect.any(String) });
      expect(await moneyInRecord(pool, rec.id)).toMatchObject({ debtUnits: 80, writeOffFirstBy: "u-steward-a", writtenOffUnits: 0 });
      // The same person again, from the same account: their own first key is replaced, nothing is written off.
      expect(await press("u-steward-a", ["a@example.com"], "The cheque bounced twice.")).toMatchObject({ ok: true, stage: "first", duplicate: true });
      // The same person from ANOTHER account whose address names them (K26): still only a first key.
      expect(await press("u-steward-b", ["a@example.com"])).toMatchObject({ ok: true, stage: "first", duplicate: true });
      expect((await moneyInRecord(pool, rec.id))?.debtUnits).toBe(80);
      // The first key is now b's (the same person); a different person completes it with the first note.
      const done = await press("u-steward-c", ["c@example.com"]);
      expect(done).toMatchObject({ ok: true, stage: "done" });
      expect(await moneyInRecord(pool, rec.id)).toMatchObject({ debtUnits: 0, writtenOffUnits: 80, writtenOffBy: ["u-steward-b", "u-steward-c"], writtenOffNote: "The cheque bounced twice." });
      // A press after it is written off is a no-op.
      expect(await press("u-steward-a", ["a@example.com"], "again")).toMatchObject({ ok: true, stage: "done", duplicate: true });
      await conserves();
    });
  });
});
