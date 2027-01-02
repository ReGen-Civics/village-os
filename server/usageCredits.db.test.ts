/**
 * USAGE CREDITS ON A REAL SCHEMA (0465; shared/usageCredits.ts, server/lib/usageCredits.ts).
 *
 * What the lead decided on 8 Dec 2026, held to the ledger:
 *   - usage credits expire at a month's end for the person first given them;
 *   - once a provider (a venture's account) receives them, they stop expiring;
 *   - only what was held when the month ended is taken, once, however often the job runs;
 *   - the boot checks B1 to B3 refuse the shapes that would break the first-holder promise.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, registerToken } from "./lib/ledger";
import { recordGameStart } from "./lib/gameStart";
import { expireUsageCredits } from "./lib/usageCredits";
import { writeTokenExpiryPolicy } from "./repos/tokens";
import { USAGE_EXPIRED, USAGE_MINT } from "../shared/usageCredits";

const configured = testDbConfigured();
if (!configured) console.warn("[usageCredits.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const USAGE = "usage-test";
const CAFE = "org:cafe-test";

describe.skipIf(!configured)("usage credits, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table
  let n = 0;
  const post = (from: string, to: string, amount: number, source: string) =>
    postTransfer(pool, { from, to, tokenType: USAGE, amount, source, idempotencyKey: `usage-test:${++n}` });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await recordGameStart(pool, { ballotId: "b-launch", startedBy: "m-founder", note: "launched for the suite" });
    await registerToken(pool, { slug: USAGE, name: "Usage Test", kind: "credit", governance: "platform", transferable: false });
    await writeTokenExpiryPolicy(pool, USAGE, "month_end_first_holder");
    await loadTokenRegistry(pool);
    await q("INSERT IGNORE INTO ledger_accounts (id, kind, user_id, label, faucet) VALUES (?, 'org', NULL, 'Cafe', 0)", [CAFE]);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("expires what each member held when the month ended, and never a venture's balance", async () => {
    for (const r of [
      await post(USAGE_MINT, memberAccount("ana"), 100, "usage_issue"),
      await post(USAGE_MINT, memberAccount("ben"), 50, "usage_issue"),
      await post(memberAccount("ana"), CAFE, 30, "org_send"),
    ]) expect(r.ok).toBe(true);
    // Everything so far happened in November.
    await q("UPDATE token_ledger SET `at` = '2026-11-15 12:00:00' WHERE token_type = ?", [USAGE]); // module-review-ok: fixture backdating in the S5 scratch schema this suite provisioned, never a production table
    // Given on 2 December: belongs to December and is not taken with November.
    expect((await post(USAGE_MINT, memberAccount("ana"), 20, "usage_issue")).ok).toBe(true);
    await q("UPDATE token_ledger SET `at` = '2026-12-02 12:00:00' WHERE token_type = ? AND idempotency_key = ?", [USAGE, `usage-test:${n}`]); // module-review-ok: fixture backdating in the S5 scratch schema this suite provisioned, never a production table

    const out = await expireUsageCredits(pool, new Date("2026-12-03T12:00:00Z"), "UTC");
    expect(out.monthKey).toBe("2026-11");
    expect(out.problems).toEqual([]);
    expect(out.holders).toBe(2);
    expect(out.expired[USAGE]).toBe(120);

    expect(await balanceOf(pool, memberAccount("ana"), USAGE)).toBe(20);
    expect(await balanceOf(pool, memberAccount("ben"), USAGE)).toBe(0);
    expect(await balanceOf(pool, CAFE, USAGE)).toBe(30);
    expect(await balanceOf(pool, USAGE_EXPIRED, USAGE)).toBe(120);
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
  });

  it("posts nothing twice when the job runs again in the same month", async () => {
    const again = await expireUsageCredits(pool, new Date("2026-12-03T13:00:00Z"), "UTC");
    expect(again.holders).toBe(0);
    expect(await balanceOf(pool, USAGE_EXPIRED, USAGE)).toBe(120);
  });

  it("boot check B2 refuses a usage credit moved from one member to another", async () => {
    expect((await post(memberAccount("ana"), memberAccount("ben"), 5, "member_send")).ok).toBe(true);
    const report = await checkLedgerInvariants(pool);
    expect(report.problems.some((p) => p.includes(`"${USAGE}"`) && p.includes("member-to-member"))).toBe(true);
  });

  it("boot check B1 refuses a usage credit marked transferable", async () => {
    await q("UPDATE tokens SET transferable = 1 WHERE slug = ?", [USAGE]);
    const report = await checkLedgerInvariants(pool);
    expect(report.problems.some((p) => p.includes(`"${USAGE}" expires and is marked transferable`))).toBe(true);
    await q("UPDATE tokens SET transferable = 0 WHERE slug = ?", [USAGE]);
  });

  it("boot check B3 refuses anything leaving the expiry sink", async () => {
    expect((await post(USAGE_EXPIRED, memberAccount("ben"), 1, "member_send")).ok).toBe(true);
    const report = await checkLedgerInvariants(pool);
    expect(report.problems.some((p) => p.includes(USAGE_EXPIRED) && p.includes("only ever receives"))).toBe(true);
  });
});
