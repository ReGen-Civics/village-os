/**
 * 0470_money_in, RUN A SECOND TIME: the provisioned schema already ran it once
 * (the harness migrates every file in drizzle/), so running it again here is the
 * second run on a migrated schema. It must change nothing: no table, no column,
 * no index, no row. Expand-only, so nothing that existed before it moved either.
 */
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { splitStatements } from "./db/migrate";

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[moneyIn.migration] TEST_DATABASE_URL not set. This suite SKIPPED.");
}

const DRIZZLE = path.join(process.cwd(), "drizzle");
const FILE = fs.readdirSync(DRIZZLE).find((f) => /^\d{4}_money_in\.sql$/.test(f)) ?? "";
const MIGRATION = path.join(DRIZZLE, FILE);

describe.skipIf(!configured)("the money_in migration, run twice", () => {
  let db: TestDb;
  let pool: mysql.Pool;

  const runMigration = async () => {
    for (const sql of splitStatements(fs.readFileSync(MIGRATION, "utf-8"))) {
      await pool.query(sql); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    }
  };

  /** Every base table's shape and row count, so a stray change anywhere shows. */
  const shape = async (): Promise<Record<string, { rows: number; create: string }>> => {
    const [tables] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT `TABLE_NAME` AS t FROM information_schema.`TABLES` WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_TYPE` = 'BASE TABLE' ORDER BY `TABLE_NAME`",
    );
    const out: Record<string, { rows: number; create: string }> = {};
    for (const { t } of tables) {
      const [n] = await pool.query<any[]>(`SELECT COUNT(*) AS n FROM \`${String(t)}\``); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const [c] = await pool.query<any[]>(`SHOW CREATE TABLE \`${String(t)}\``); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      out[String(t)] = { rows: Number(n[0].n), create: String(c[0]["Create Table"]).replace(/AUTO_INCREMENT=\d+ /, "") };
    }
    return out;
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 });
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("is one file the runner discovers, as four statements", () => {
    expect(FILE).not.toBe("");
    expect(splitStatements(fs.readFileSync(MIGRATION, "utf-8"))).toHaveLength(4);
  });

  it("created its four tables on the first run, empty, with their unique keys NOT NULL", async () => {
    const s = await shape();
    expect(s.money_in?.rows).toBe(0);
    expect(s.unit_locks?.rows).toBe(0);
    expect(s.unit_lock_backing?.rows).toBe(0);
    expect(s.money_in_carry?.rows).toBe(0);
    expect(s.unit_lock_backing.create).toMatch(/PRIMARY KEY \(`lock_id`,`record_id`\)/);
    // The contract's carry (K22, K23): one row per person, token, currency, exact rate and campaign, two running totals.
    expect(s.money_in_carry.create).toMatch(/PRIMARY KEY \(`user_id`,`token_slug`,`currency`,`rate_key`,`campaign_id`\)/);
    expect(s.money_in_carry.create).toMatch(/`paid_minor` bigint(\(\d+\))? NOT NULL/);
    expect(s.money_in_carry.create).toMatch(/`issued_units` bigint(\(\d+\))? NOT NULL/);
    expect(s.money_in.create).not.toMatch(/units_micro/);
    expect(s.money_in.create).toMatch(/UNIQUE KEY `money_in_dedupe` \(`dedupe_key`\)/);
    expect(s.money_in.create).toMatch(/UNIQUE KEY `money_in_posting` \(`posting_key`\)/);
    expect(s.money_in.create).toMatch(/`dedupe_key` varchar\(160\)[^,]*NOT NULL/);
    expect(s.money_in.create).toMatch(/`posting_key` varchar\(191\)[^,]*NOT NULL/);
    expect(s.unit_locks.create).toMatch(/UNIQUE KEY `unit_locks_ref` \(`lock_ref`\)/);
    expect(s.money_in.create).toMatch(/UNIQUE KEY `money_in_voice_posting` \(`voice_posting_key`\)/);
    expect(s.money_in.create).toMatch(/`voice_posting_key` varchar\(191\)[^,]*NOT NULL/);
    expect(s.money_in.create).toMatch(/`voice_status` varchar\(16\)[^,]*NOT NULL DEFAULT 'none'/);
    expect(s.unit_locks.create).toMatch(/`lock_ref` varchar\(160\)[^,]*NOT NULL/);
  });

  it("changes nothing at all on the second run", async () => {
    const before = await shape();
    await runMigration();
    expect(await shape()).toEqual(before);
  });
});
