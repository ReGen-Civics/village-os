/**
 * THE BACKUP DRILL ROW, PROVED BY THE SEED VAULT'S NOTES (shared/seedVault.ts).
 *
 * The control: with no notes the row is the manual row it always was. The new path: a note from a
 * passing drill within 36 hours turns it green with no confirm. And a human confirm still wins.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import { confirmManual, launchStatus, type LaunchDeps } from "./launch";
import { LAUNCH_REQUIREMENTS } from "../../shared/launchRequirements";
import { BACKUP_DRILL_ROW } from "../../shared/roadStones";
import { SEED_VAULT_DOC_KEY, type SeedVaultDoc } from "../../shared/seedVault";

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[launchSeedVault.test] TEST_DATABASE_URL not set. The backup drill row is UNCHECKED here.");
}

let db: TestDb;
let pool: mysql.Pool;

const deps = (): LaunchDeps => {
  const checks: LaunchDeps["checks"] = {};
  for (const r of LAUNCH_REQUIREMENTS) {
    if (r.checkKey.startsWith("manual:") || r.checkKey.startsWith("decide:")) continue;
    checks[r.checkKey] = () => ({ state: "missing" as const, detail: "not in this test" });
  }
  return { checks, moduleLifecycle: () => "off" };
};

const drillRow = async () => {
  const item = (await launchStatus(pool, deps())).items.find((i) => i.id === BACKUP_DRILL_ROW);
  if (!item) throw new Error("the backup drill row is not on the journey");
  return item;
};

async function writeNotes(doc: SeedVaultDoc | null): Promise<void> {
  await pool.query("DELETE FROM app_config WHERE config_key IN (?, 'launch-state')", [SEED_VAULT_DOC_KEY]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  if (doc) {
    await pool.query("INSERT INTO app_config (config_key, value) VALUES (?, ?)", [SEED_VAULT_DOC_KEY, JSON.stringify(doc)]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  }
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

describe.skipIf(!configured)("the backup drill row reads the Seed Vault", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the S5 scratch-schema harness pool, the ledger.test.ts shape
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("control: with no notes the row waits on a human, as before", async () => {
    await writeNotes(null);
    expect((await drillRow()).state).toBe("missing");
  });

  it("control: a drill older than 36 hours does not count", async () => {
    await writeNotes({ github: [{ copy: "github", ok: true, drillPassed: true, at: hoursAgo(40) }] });
    expect((await drillRow()).state).toBe("missing");
  });

  it("a passing drill within 36 hours turns the row green with no confirm", async () => {
    await writeNotes({ offsite: [{ copy: "offsite", ok: true, drillPassed: true, at: hoursAgo(3) }] });
    const row = await drillRow();
    expect(row.state).toBe("ok");
    expect(row.detail).toContain("the offsite copy");
  });

  it("a human confirm still wins with no notes at all", async () => {
    await writeNotes(null);
    expect((await confirmManual(pool, BACKUP_DRILL_ROW, "a founder", true)).ok).toBe(true);
    const row = await drillRow();
    expect(row.state).toBe("ok");
    expect(row.confirmedBy).toBe("a founder");
  });
});
