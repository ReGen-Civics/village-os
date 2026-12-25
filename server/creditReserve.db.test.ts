/**
 * THE RESERVE ON A REAL SCHEMA (0466; server/lib/creditReserve.ts). What it backs is read off the ledger: usage
 * credits issued, less expired, less retired. The record is added up in its own currency and never touches the
 * ledger, so conservation holds whatever it says.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, registerToken } from "./lib/ledger";
import { recordGameStart } from "./lib/gameStart";
import { setVariable } from "./lib/variables";
import { REDEEMED } from "./lib/redemption";
import { recordReserveEntry, reserveEntries, reserveReport } from "./lib/creditReserve";
import { writeTokenExpiryPolicy } from "./repos/tokens";
import { ORG_REDEMPTION_CURRENCIES_KEY, ORG_REDEMPTION_RATE_KEY } from "../shared/orgRedemptions";
import { USAGE_EXPIRED, USAGE_MINT } from "../shared/usageCredits";

const configured = testDbConfigured();
if (!configured) console.warn("[creditReserve.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const USAGE = "usage-reserve-test";

describe.skipIf(!configured)("the reserve that backs credits, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;
  const post = (from: string, to: string, amount: number, source: string) =>
    postTransfer(pool, { from, to, tokenType: USAGE, amount, source, idempotencyKey: `reserve-test:${++n}` });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await recordGameStart(pool, { ballotId: "b-launch", startedBy: "m-founder", note: "launched for the suite" });
    // Whole credits, so the amounts below read as credits.
    await registerToken(pool, { slug: USAGE, name: "Usage Reserve Test", kind: "credit", governance: "platform", transferable: false });
    await writeTokenExpiryPolicy(pool, USAGE, "month_end_first_holder");
    await loadTokenRegistry(pool);
    await setVariable(pool, ORG_REDEMPTION_CURRENCIES_KEY, "CRC");
    await setVariable(pool, ORG_REDEMPTION_RATE_KEY, "500");
  }, 180_000);

  afterAll(async () => {
    for (const k of [ORG_REDEMPTION_CURRENCIES_KEY, ORG_REDEMPTION_RATE_KEY]) await setVariable(pool, k, "").catch(() => undefined);
    await pool?.end();
    await db?.drop();
  });

  it("backs nothing and needs nothing before anything is issued", async () => {
    const r = await reserveReport(pool);
    expect(r).toMatchObject({ currency: "CRC", pegMinor: 50000, reserveMinor: 0, backedCredits: 0, neededMinor: 0, coverageBps: null });
  });

  it("backs what was issued, less what expired and what was retired", async () => {
    expect((await post(USAGE_MINT, memberAccount("ana"), 100, "usage_issue")).ok).toBe(true);
    expect((await post(USAGE_MINT, memberAccount("ben"), 60, "usage_issue")).ok).toBe(true);
    expect((await post(memberAccount("ben"), USAGE_EXPIRED, 60, "usage_expiry")).ok).toBe(true);
    expect((await post(memberAccount("ana"), REDEEMED, 10, "redemption_burn")).ok).toBe(true);
    const r = await reserveReport(pool);
    expect(r.backedCredits).toBe(90);
    expect(r.backedByToken[USAGE]).toBe(90);
    expect(r).toMatchObject({ neededMinor: 90 * 50000, coverageBps: 0, shortfallMinor: 90 * 50000 });
  });

  it("adds up its own record, a withdrawal subtracted and a correction signed, and refuses what it cannot record", async () => {
    expect(await recordReserveEntry(pool, { kind: "deposit", amountMinor: 5_000_000, currency: "CRC", reference: "BN-001", recordedBy: "m-treasury" })).toMatchObject({ ok: true });
    expect(await recordReserveEntry(pool, { kind: "withdrawal", amountMinor: 500_000, currency: "crc", reference: "BN-002", recordedBy: "m-treasury" })).toMatchObject({ ok: true });
    expect(await recordReserveEntry(pool, { kind: "correction", amountMinor: -100, currency: "CRC", recordedBy: "m-treasury" })).toMatchObject({ ok: true });
    expect(await recordReserveEntry(pool, { kind: "deposit", amountMinor: 100, currency: "USD", reference: "X", recordedBy: null })).toMatchObject({ ok: false, status: 400 });
    expect(await recordReserveEntry(pool, { kind: "deposit", amountMinor: 100, currency: "CRC", reference: "", recordedBy: null })).toMatchObject({ ok: false, status: 400 });

    const r = await reserveReport(pool);
    expect(r.reserveMinor).toBe(4_499_900);
    expect(r.entries).toBe(3);
    expect(r.coverageBps).toBe(Math.floor((4_499_900 * 10000) / (90 * 50000)));
    expect(r.shortfallMinor).toBe(90 * 50000 - 4_499_900);
    expect((await reserveEntries(pool)).map((e) => e.kind)).toEqual(["correction", "withdrawal", "deposit"]);
  });

  it("never touches the ledger", async () => {
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
  });
});
