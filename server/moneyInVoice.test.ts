/**
 * VOICE FOR CASH (crowdpool ruling R36) AND THE SIGNING GATE (constitution
 * II.18; voice-from-money US10), against a real ledger and a real membership
 * signing. Its own schema, because its tests save valuation models, which every
 * later Voice computation in the schema reads: the first runs before any model
 * exists, and every test after it prices by a saved one.
 *
 *   no model yet      no Voice is worked out before the village saves a model (#995),
 *                     and cash is read against the village's currency, never its own
 *   the gate          only a member with a current signed membership letter earns Voice
 *   held, then issued Voice for an unsigned member waits at the amount it earned, and issues once on signing
 *   the rate          voice.cash_pct of the model's voicePerUnit, on cash only; goods earn none
 *   the ledger law    money-in Voice posts only against its record, in its own namespace
 *   reversal          a reversed record takes its Voice back, or cancels what was waiting,
 *                     also when the reversal leaves a debt (K17)
 *   work-only count   cash Voice never counts as work
 *   X6                cash in another currency names its value in the Voice scale's currency
 */
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ cashOn: true, cashPct: null as number | null }));
vi.mock("./lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/variables")>();
  return {
    ...real,
    boolVar: (key: string) => (key === "crowdpool.cash_tokens_on" ? flags.cashOn : real.boolVar(key)),
    numberVar: (key: string) => (key === "voice.cash_pct" && flags.cashPct !== null ? flags.cashPct : real.numberVar(key)),
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { checkLedgerInvariants, loadTokenRegistry, lockUnits, memberAccount, postTransfer, balanceOf } from "./lib/ledger";
import { EQUITY_MINT, VILLAGE_VOICE, VOICE_MINT, ensureVoiceToken, keys, villageId, EARNED_EQUITY } from "./lib/economy";
import { confirmMoneyIn, issuePendingMoneyIn, moneyInRecord, recordMoneyIn, reverseMoneyIn, signOffMoneyIn, type RecordMoneyInInput } from "./lib/moneyIn";
import { hasSignedMembership } from "./lib/membershipSigned";
import { alignSigning, currentLetter } from "./lib/membershipLetter";
import { MEMBERSHIP, letterSourceFrom } from "../shared/membershipLetter";
import { insertEnding, textsForParty } from "./repos/alignments";
import { endingIdFor } from "./lib/alignmentSubjects";
import { userParty } from "../shared/alignments";
import { currentModel, saveModelVersion } from "./lib/valuationStore";
import { workEarnedVoice } from "./lib/voiceProvenance";
import { cashVoiceMinor } from "../shared/moneyIn";
import { minorDigits } from "../shared/seatSettings";
import { VOICE_DECIMALS } from "../shared/tokenScale";
import { defaultDisplayCurrency } from "../shared/money";

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[moneyInVoice] TEST_DATABASE_URL not set. This suite SKIPPED.");
}

const HOLDERS = ["u-treasurer", "u-finance-lead"];
const SIGNER = "u-finance-lead";
const LETTER_SOURCE = letterSourceFrom({ project: { name: "Test Village", commitmentName: "membership agreement" }, currency: { name: "Seeds" } }, null);

describe.skipIf(!configured)("Voice for cash, behind the signing gate", () => {
  let db: TestDb;
  let pool: mysql.Pool;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    await loadTokenRegistry(pool);
    await ensureVoiceToken(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    flags.cashOn = true;
    flags.cashPct = null;
  });

  const person = () => `u-${randomUUID().slice(0, 8)}`;

  /** The member's own click on the membership letter: a real signing, through the code the journey runs. */
  const sign = async (userId: string): Promise<void> => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await alignSigning(conn, { letter: currentLetter(LETTER_SOURCE), signingId: `sg-${randomUUID()}`, userId, now: new Date() });
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  };

  const input = (over: Partial<RecordMoneyInInput> = {}): RecordMoneyInInput => ({
    kind: "investment",
    form: "cash",
    userId: person(),
    amountMinor: 1_000_00,
    currency: "USD",
    channel: "bank",
    receiptRef: `TX-${randomUUID().slice(0, 12)}`,
    earmark: "",
    receivedOn: "2026-12-01",
    tokensPerUnit: 1,
    recordedBy: "u-treasurer",
    ...over,
  });

  /** Record, confirm and sign off: the units issue at once (the switch is on in this file unless a test turns it off). */
  const issued = async (over: Partial<RecordMoneyInInput> = {}) => {
    const r = await recordMoneyIn(pool, input(over));
    if (!r.ok) throw new Error(r.error);
    const c = await confirmMoneyIn(pool, { id: r.record.id, userId: r.record.userId, fingerprint: r.record.fingerprint });
    if (!c.ok) throw new Error(c.error);
    await signOffMoneyIn(pool, { id: r.record.id, signerId: SIGNER, signoffHolders: HOLDERS });
    return (await moneyInRecord(pool, r.record.id))!;
  };

  const voiceRows = async (key: string): Promise<any[]> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT from_account, to_account, token_type, amount, source FROM token_ledger WHERE idempotency_key = ?",
      [key],
    );
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  };

  const voiceOf = (userId: string) => balanceOf(pool, memberAccount(userId), VILLAGE_VOICE);

  /** What $1,000 earns at the dial and the model this schema prices with. */
  const expectedVoice = async (amountMinor: number, pct = 10) => {
    const model = await currentModel(pool, "USD");
    return cashVoiceMinor(amountMinor, minorDigits(model.currency), model.voicePerUnit, pct, VOICE_DECIMALS);
  };

  const conserves = async () => expect((await checkLedgerInvariants(pool)).problems).toEqual([]);

  // ── Before the village adopts a model (#995) ────────────────────────────────

  describe("before the village adopts a valuation model", () => {
    it("works out no Voice until a model is saved, and reads cash in another currency against the village's own currency (#995, X6)", async () => {
      expect((await currentModel(pool, "USD")).version).toBe(0);
      const who = person();
      await sign(who);
      // No brand currency is set in this schema, so the village counts in the site's default, never the cash's own.
      const village = defaultDisplayCurrency({ fiatCurrency: "" });
      expect(village).not.toBe("USD");
      const bare = await recordMoneyIn(pool, input({ userId: who, currency: "USD" }));
      expect(bare).toMatchObject({ ok: false, code: "invalid", error: expect.stringContaining(village) });
      const rec = await issued({ userId: who, currency: "USD", voiceBasisMinor: 900_00 });
      expect(rec.status).toBe("issued");
      expect(rec.voiceStatus).toBe("none");
      expect(rec.voiceMinor).toBeNull();
      expect((await issuePendingMoneyIn(pool)).voiceIssued).not.toContain(rec.id);
      expect(await voiceOf(who)).toBe(0);
      // Once the village saves its model, the next run prices the Voice on the named value, in the village's currency.
      const saved = await saveModelVersion(pool, await currentModel(pool, village), { door: "test", actorId: "u-test" });
      expect(saved.ok).toBe(true);
      expect((await issuePendingMoneyIn(pool)).voiceIssued).toContain(rec.id);
      const model = await currentModel(pool, village);
      expect(model.currency).toBe(village);
      const after = (await moneyInRecord(pool, rec.id))!;
      expect(after.voiceMinor).toBe(cashVoiceMinor(900_00, minorDigits(village), model.voicePerUnit, 10, VOICE_DECIMALS));
      expect(after.voiceMinor).toBeGreaterThan(0);
      expect(await voiceOf(who)).toBe(after.voiceMinor);
      await conserves();
    });
  });

  // ── With the village's model saved: every test below prices by it ───────────

  describe("with the village's valuation model saved", () => {
    beforeAll(async () => {
      const saved = await saveModelVersion(pool, { ...(await currentModel(pool, "USD")), currency: "USD" }, { door: "test", actorId: "u-test" });
      expect(saved.ok).toBe(true);
    });

    // ── The gate ────────────────────────────────────────────────────────────────

    it("answers signed only for a member's own current membership letter", async () => {
      const who = person();
      expect(await hasSignedMembership(pool, who)).toBe(false);
      expect(await hasSignedMembership(pool, "")).toBe(false);
      await sign(who);
      expect(await hasSignedMembership(pool, who)).toBe(true);
      expect(await hasSignedMembership(pool, person())).toBe(false);
      // A letter that has ended is no signing any more: here its member left the village, as erasure records it.
      const left = person();
      await sign(left);
      const [letter] = (await textsForParty(pool, left)).filter((t) => t.subjectType === MEMBERSHIP);
      expect(await hasSignedMembership(pool, left)).toBe(true);
      await insertEnding(pool, { id: endingIdFor("party_left", letter.id), textId: letter.id, kind: "party_left", refersTo: null, partyKey: userParty(left), effectiveAt: new Date(Date.now() - 60_000), recordedBy: null });
      expect(await hasSignedMembership(pool, left)).toBe(false);
    });

    // ── Held, then issued ───────────────────────────────────────────────────────

    it("holds an unsigned member's cash Voice at the amount it earned, and issues it once when they sign", async () => {
      const rec = await issued();
      expect(rec.status).toBe("issued");
      expect(await balanceOf(pool, memberAccount(rec.userId), EARNED_EQUITY)).toBe(1_000);
      const want = await expectedVoice(1_000_00);
      expect(want).toBeGreaterThan(0);
      expect(rec.voiceStatus).toBe("held");
      expect(rec.voiceMinor).toBe(want);
      expect(await voiceRows(rec.voicePostingKey)).toEqual([]);

      const before = await issuePendingMoneyIn(pool);
      expect(before.voiceIssued).not.toContain(rec.id);

      await sign(rec.userId);
      const after = await issuePendingMoneyIn(pool);
      expect(after.voiceIssued).toContain(rec.id);
      expect(await voiceRows(rec.voicePostingKey)).toEqual([
        { from_account: VOICE_MINT, to_account: memberAccount(rec.userId), token_type: VILLAGE_VOICE, amount: want, source: "investment_voice" },
      ]);
      expect(await voiceOf(rec.userId)).toBe(want);
      const again = await issuePendingMoneyIn(pool);
      expect(again.voiceIssued).not.toContain(rec.id);
      expect(await voiceRows(rec.voicePostingKey)).toHaveLength(1);
      await conserves();
    });

    it("issues a signed co-founder's crowdpool cash Voice with its units, under the crowdpool's own money source", async () => {
      const who = person();
      await sign(who);
      const rec = await issued({ userId: who, kind: "contribution", earmark: "campaign:c-voice" });
      expect(rec.voiceStatus).toBe("issued");
      expect(await voiceRows(rec.voicePostingKey)).toEqual([
        { from_account: VOICE_MINT, to_account: memberAccount(who), token_type: VILLAGE_VOICE, amount: await expectedVoice(1_000_00), source: "crowdpool_cash_voice" },
      ]);
      await conserves();
    });

    it("waits with its units while the legal switch holds them", async () => {
      const who = person();
      await sign(who);
      flags.cashOn = false;
      const rec = await issued({ userId: who, kind: "contribution", earmark: "campaign:c-switch" });
      expect(rec.status).toBe("held");
      expect(rec.voiceStatus).toBe("none");
      expect(await voiceOf(who)).toBe(0);
      flags.cashOn = true;
      await issuePendingMoneyIn(pool);
      const after = await moneyInRecord(pool, rec.id);
      expect(after?.status).toBe("issued");
      expect(after?.voiceStatus).toBe("issued");
      expect(await voiceOf(who)).toBe(await expectedVoice(1_000_00));
    });

    // ── The rate ────────────────────────────────────────────────────────────────

    it("earns at voice.cash_pct of the work rate: a tenth by default, nothing at 0, and never for goods", async () => {
      const who = person();
      await sign(who);
      flags.cashPct = 25;
      const quarter = await issued({ userId: who, amountMinor: 400_00 });
      expect(quarter.voiceMinor).toBe(await expectedVoice(400_00, 25));
      flags.cashPct = 0;
      const none = await issued({ userId: who, amountMinor: 400_00 });
      expect(none.voiceStatus).toBe("zero");
      expect(await voiceRows(none.voicePostingKey)).toEqual([]);
      flags.cashPct = null;
      const goods = await issued({ userId: who, form: "goods", channel: "other", amountMinor: 400_00 });
      expect(goods.voiceStatus).toBe("none");
      await issuePendingMoneyIn(pool);
      expect((await moneyInRecord(pool, goods.id))?.voiceStatus).toBe("none");
      expect(await voiceRows(goods.voicePostingKey)).toEqual([]);
    });

    // ── The ledger's own law ────────────────────────────────────────────────────

    it("refuses a direct Voice posting for a record whose Voice is held, and anything else in its namespace", async () => {
      const rec = await issued();
      expect(rec.voiceStatus).toBe("held");
      const direct = await postTransfer(pool, {
        from: VOICE_MINT,
        to: memberAccount(rec.userId),
        tokenType: VILLAGE_VOICE,
        amount: rec.voiceMinor ?? 1,
        source: "investment_voice",
        idempotencyKey: rec.voicePostingKey,
      });
      expect(direct.ok).toBe(false);
      expect(direct.error).toMatch(/held/);
      const squat = await postTransfer(pool, {
        from: VOICE_MINT,
        to: memberAccount(rec.userId),
        tokenType: VILLAGE_VOICE,
        amount: 1,
        source: "quest_consent",
        idempotencyKey: keys.moneyInVoice(villageId(), randomUUID()),
      });
      expect(squat.ok).toBe(false);
      const elsewhere = await postTransfer(pool, {
        from: VOICE_MINT,
        to: memberAccount(rec.userId),
        tokenType: VILLAGE_VOICE,
        amount: 1,
        source: "crowdpool_cash_voice",
        idempotencyKey: `quest.completed:local:${randomUUID()}`,
      });
      expect(elsewhere.ok).toBe(false);
      expect(await voiceOf(rec.userId)).toBe(0);
    });

    // ── Reversal ────────────────────────────────────────────────────────────────

    it("takes issued Voice back with its record, and cancels Voice still waiting", async () => {
      const signed = person();
      await sign(signed);
      const a = await issued({ userId: signed });
      expect(await voiceOf(signed)).toBe(a.voiceMinor);
      expect((await reverseMoneyIn(pool, { id: a.id, by: SIGNER, reason: "bounced" })).ok).toBe(true);
      expect(await voiceOf(signed)).toBe(0);
      expect((await moneyInRecord(pool, a.id))?.voiceStatus).toBe("reversed");
      expect(await voiceRows(keys.reversal(villageId(), a.voicePostingKey))).toHaveLength(1);

      const b = await issued();
      expect(b.voiceStatus).toBe("held");
      await reverseMoneyIn(pool, { id: b.id, by: SIGNER, reason: "bounced" });
      expect((await moneyInRecord(pool, b.id))?.voiceStatus).toBe("reversed");
      await sign(b.userId);
      await issuePendingMoneyIn(pool);
      expect(await voiceOf(b.userId)).toBe(0);
      await conserves();
    });

    it("takes a record's Voice back on a reversal that leaves a debt (K17)", async () => {
      const signed = person();
      await sign(signed);
      const a = await issued({ userId: signed });
      expect(a.voiceStatus).toBe("issued");
      expect(await voiceOf(signed)).toBe(a.voiceMinor);
      // A lease lock naming no record holds every unit, so the reversal can take none back and owes them all.
      await lockUnits(pool, { account: memberAccount(signed), tokenType: a.tokenSlug, units: a.issuedUnits!, lockRef: `lease:${randomUUID()}`, reason: "t", lockedBy: "steward" });
      expect((await reverseMoneyIn(pool, { id: a.id, by: SIGNER, reason: "bounced" })).ok).toBe(true);
      const after = await moneyInRecord(pool, a.id);
      expect(after?.status).toBe("reversed");
      expect(after?.debtUnits).toBe(a.issuedUnits);
      expect(after?.voiceStatus).toBe("reversed");
      expect(await voiceOf(signed)).toBe(0);
      expect(await voiceRows(keys.reversal(villageId(), a.voicePostingKey))).toHaveLength(1);
      await conserves();
    });

    // ── Work-only count ─────────────────────────────────────────────────────────

    it("never counts cash Voice as work", async () => {
      const who = person();
      await sign(who);
      await issued({ userId: who, kind: "contribution", earmark: "campaign:c-work" });
      expect(await voiceOf(who)).toBeGreaterThan(0);
      const read = await workEarnedVoice(pool, [who]);
      expect(read.byUser.get(who)).toBe(0);
      expect(read.unclassified).toEqual([]);
    });

    // ── X6, LAST: it saves a valuation model that every later Voice read would see ──

    it("needs cash in another currency to name its value in the Voice scale's currency, and prices Voice on it (X6)", async () => {
      const base = await currentModel(pool, "CRC");
      const saved = await saveModelVersion(pool, { ...base, currency: "CRC" }, { door: "test", actorId: "u-test" });
      expect(saved.ok).toBe(true);
      const who = person();
      await sign(who);
      const bare = await recordMoneyIn(pool, input({ userId: who, currency: "USD" }));
      expect(bare).toMatchObject({ ok: false, code: "invalid" });
      const rec = await issued({ userId: who, currency: "USD", voiceBasisMinor: 500_000_00 });
      const model = await currentModel(pool, "CRC");
      expect(rec.voiceMinor).toBe(cashVoiceMinor(500_000_00, minorDigits("CRC"), model.voicePerUnit, 10, VOICE_DECIMALS));
      expect(rec.voiceStatus).toBe("issued");
      expect(await balanceOf(pool, memberAccount(who), EARNED_EQUITY)).toBe(1_000);
      expect(await balanceOf(pool, EQUITY_MINT, EARNED_EQUITY)).toBeLessThan(0);
      await conserves();
    });
  });
});
