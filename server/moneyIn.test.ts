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
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ cashOn: false }));
vi.mock("./lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/variables")>();
  return {
    ...real,
    boolVar: (key: string) => (key === "crowdpool.cash_tokens_on" ? flags.cashOn : real.boolVar(key)),
  };
});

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
import { MONEY_IN_SOURCES } from "../shared/moneyIn";
import { CREDITS, EARNED_EQUITY, EQUITY_BRIDGE, EQUITY_MINT, keys, reverse, villageId } from "./lib/economy";
import {
  confirmMoneyIn,
  declineMoneyIn,
  disownMoneyIn,
  openDueSignoffNotices,
  stopMoneyInByVote,
  equityProvenance,
  issueMoneyIn,
  issuePendingMoneyIn,
  moneyInRecord,
  recordMoneyIn,
  reverseMoneyIn,
  signOffMoneyIn,
  type MoneyInRecord,
  type RecordMoneyInInput,
} from "./lib/moneyIn";
import { createExit, sweepBalances, type ExitSplitPolicy } from "./lib/exit";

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
      const signedAt = new Date("2026-12-02T10:00:00Z");
      const r = await signOffMoneyIn(pool, { id: rec.id, signerId: RECORDER, signoffHolders: [RECORDER], now: signedAt });
      expect(r).toMatchObject({ ok: true, issued: false, notice: true });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("in_notice");
      expect(await issueMoneyIn(pool, rec.id)).toMatchObject({ ok: false, code: "wrong_state" });
      const early = await issuePendingMoneyIn(pool, new Date("2026-12-08T10:00:00Z"));
      expect(early.noticeEnded).not.toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
      const later = await issuePendingMoneyIn(pool, new Date("2026-12-09T10:00:01Z"));
      expect(later.noticeEnded).toContain(rec.id);
      expect(later.issued).toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toHaveLength(1);
      await conserves();
    });

    it("lets a village vote stop a record in its notice, and then nothing issues", async () => {
      const rec = await confirmed({ recordedBy: RECORDER });
      await signOffMoneyIn(pool, { id: rec.id, signerId: RECORDER, signoffHolders: [RECORDER], now: new Date("2026-12-02T10:00:00Z") });
      expect(await stopMoneyInByVote(pool, { id: rec.id, ballotId: "ballot-1" })).toMatchObject({ ok: true, duplicate: false });
      expect((await moneyInRecord(pool, rec.id))?.status).toBe("declined");
      const out = await issuePendingMoneyIn(pool, new Date("2027-01-01T00:00:00Z"));
      expect(out.issued).not.toContain(rec.id);
      expect(await rowsUnder(rec.postingKey)).toEqual([]);
    });

    it("opens the notice when nobody signs in seven days, or nobody can", async () => {
      const rec = await confirmed();
      const confirmedAt = new Date((await moneyInRecord(pool, rec.id))?.confirmedAt ?? Date.now());
      const soon = await openDueSignoffNotices(pool, { signoffHolders: HOLDERS, now: new Date(confirmedAt.getTime() + 6 * 86_400_000) });
      expect(soon).not.toContain(rec.id);
      const late = await openDueSignoffNotices(pool, { signoffHolders: HOLDERS, now: new Date(confirmedAt.getTime() + 7 * 86_400_000 + 1000) });
      expect(late).toContain(rec.id);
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
      await pool.query("UPDATE money_in SET status = 'signed_off', signed_by = ? WHERE id = ?", [SIGNER, rec.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      for (const [over, says] of [
        [{ amount: rec.units + 1 }, /exactly/],
        [{ to: memberAccount("u-someone-else") }, /own person/],
        [{ tokenType: CREDITS }, /issues earned-equity/],
        [{ source: "crowdpool_cash" }, /door's source/],
        [{ from: TREASURY }, /faucet/],
      ] as const) {
        const r = await postTransfer(pool, issueLeg(rec, over as Record<string, unknown>));
        expect(r.ok, JSON.stringify(over)).toBe(false);
        expect(r.error).toMatch(says);
      }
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

    it("refuses a campaign earmark in any spelling but the canonical one (lead L-3)", async () => {
      for (const earmark of ["Campaign:c-case", "CAMPAIGN:c-case", "campaign: c-case"]) {
        expect(await recordMoneyIn(pool, input({ kind: "investment", earmark })), earmark).toMatchObject({ ok: false, code: "invalid" });
      }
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

    it("refuses to reverse what never issued", async () => {
      const rec = await confirmed();
      expect(await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "x" })).toMatchObject({ ok: false, code: "wrong_state" });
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

    it("lets a clawback mirror through a lock: an undone payment is the truth", async () => {
      const rec = await confirmed({ amountMinor: 100_00 });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      await lockUnits(pool, { account: memberAccount(rec.userId), tokenType: EARNED_EQUITY, units: 100, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      expect((await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "bank returned it" })).ok).toBe(true);
      expect(await equityOf(rec.userId)).toBe(0);
      await conserves();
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

    it("shows the shortfall a reversed issue leaves under a lock", async () => {
      const rec = await confirmed({ amountMinor: 80_00 });
      await signOffMoneyIn(pool, { id: rec.id, signerId: SIGNER, signoffHolders: HOLDERS });
      const account = memberAccount(rec.userId);
      await lockUnits(pool, { account, tokenType: EARNED_EQUITY, units: 80, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      expect(await lockShortfall(pool, account, EARNED_EQUITY)).toBe(0);
      await reverseMoneyIn(pool, { id: rec.id, by: SIGNER, reason: "never arrived" });
      expect(await lockShortfall(pool, account, EARNED_EQUITY)).toBe(80);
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
      expect(await releaseUnits(pool, { lockRef: `lease:${randomUUID()}`, releasedBy: "steward" })).toMatchObject({ ok: false });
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

    it("leaves locked units in place at an exit sweep and settles the rest", async () => {
      const who = await holderOf(100);
      await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
        "INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'h')",
        [who, who, `${who}@example.test`],
      );
      await lockUnits(pool, { account: memberAccount(who), tokenType: EARNED_EQUITY, units: 60, lockRef: `lease:${randomUUID()}`, reason: "Lease on lot 3", lockedBy: "steward" });
      const made = await createExit(pool, { userId: who, kind: "voluntary", openedBy: "admin", noticeDays: 0 });
      if (!made.ok) throw new Error(made.error);
      const policy: ExitSplitPolicy = {
        keepPct: { credit: 100, voice: 100, recognition: 0, equity: 0 },
        remainderAccount: "burn",
        coolingDays: 0,
        voiceOnExit: "keep",
        voiceConvertRate: "0",
      };
      const result = await sweepBalances(pool, { exitId: made.exit.id, userId: who, policy });
      expect(result.errors).toEqual([]);
      expect(await equityOf(who)).toBe(60);
      expect(result.swept[EARNED_EQUITY]).toBe(40);
      await conserves();
    });
  });
});
