/**
 * THE PAIR POSTER NEVER HOLDS A CONNECTION WHILE IT ASKS THE POOL FOR ANOTHER.
 *
 * Twenty identical pairs on a pool of eight: they queue on the account locks,
 * one posts, and every other one lands on the duplicate-key path. That path used
 * to read the stored keys through the POOL while still holding its own
 * connection, so once every connection was held that way nobody could finish,
 * for good, with no timeout (the same shape the crowdpool adversary found in
 * `lockUnits`). This run fails at a deadline instead of hanging the suite.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, postTransferPair, registerToken, TREASURY } from "./lib/ledger";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[ledgerPairPoolFreeze] TEST_DATABASE_URL not set. This suite SKIPPED.");
}

/** Settles `work`, or fails after `ms`: a starved pool would otherwise hang the run for good. */
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`still waiting after ${ms} ms: the pool starved`)), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

describe.skipIf(!configured)("the pair poster under a busy pool", () => {
  let db: TestDb;
  let pool: mysql.Pool;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await loadTokenRegistry(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("answers twenty identical pairs on a pool of eight, every one: one posts and the rest are duplicates", async () => {
    await registerToken(pool, { slug: "freeze-a", name: "Freeze A", kind: "credit", governance: "platform", transferable: false });
    await registerToken(pool, { slug: "freeze-b", name: "Freeze B", kind: "credit", governance: "platform", transferable: false });
    await postTransfer(pool, { from: "sys:mint", to: TREASURY, tokenType: "freeze-b", amount: 100, source: "exchange_stock", idempotencyKey: "freeze-stock-b" });
    await postTransfer(pool, { from: "sys:mint", to: memberAccount("freezer"), tokenType: "freeze-a", amount: 50, source: "admin_mint", idempotencyKey: "freeze-grant-a" });
    const legs = [
      { from: memberAccount("freezer"), to: TREASURY, tokenType: "freeze-a", amount: 10, source: "exchange_swap", idempotencyKey: "ord:freeze-1:leg1" },
      { from: TREASURY, to: memberAccount("freezer"), tokenType: "freeze-b", amount: 20, source: "exchange_swap", idempotencyKey: "ord:freeze-1:leg2" },
    ] as const;

    const small = testPool(db, { connectionLimit: 8 });
    try {
      const all = await within(30_000, Promise.all(Array.from({ length: 20 }, () => postTransferPair(small, [{ ...legs[0] }, { ...legs[1] }]))));
      expect(all.every((r) => r.ok)).toBe(true);
      expect(all.filter((r) => !r.duplicate)).toHaveLength(1);
    } finally {
      // Bounded too: a pool that starved may never close on its own.
      await within(10_000, small.end()).catch(() => undefined);
    }
    expect((await checkLedgerInvariants(pool)).ok).toBe(true);
  }, 60_000);
});
