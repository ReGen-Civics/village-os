/**
 * The one-time import of the old JSON files (scripts/import-json-to-mysql.ts) updates an account by its id, and stops when
 * an address has its place taken by another account. No TEST_DATABASE_URL and it skips (harness rule).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";

const ROOT = path.resolve(import.meta.dirname, "..");

describe.skipIf(!testDbConfigured())("the import of the old files", () => {
  let db: TestDb;
  let pool: Pool;
  let dir = "";
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "village-import-"));
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop?.();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const run = (users: unknown[]): Promise<string> => {
    fs.writeFileSync(path.join(dir, "users.json"), JSON.stringify({ users }));
    return new Promise((resolve) =>
      execFile(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/import-json-to-mysql.ts"), "--dir", dir], { cwd: ROOT, env: { PATH: process.env.PATH, DATABASE_URL: db.url } }, (_err, out, err) => resolve(`${out}${err}`)),
    );
  };
  const accounts = async () => (await pool.query<any[]>("SELECT id, name, email, password_hash FROM users ORDER BY id"))[0]; // module-review-ok: reading back the scratch schema this suite provisioned

  it("keeps each account its own", async () => {
    const zoe = { id: "u-1", name: "Zoe", email: "zoe@example.test", passwordHash: "one" };
    await run([zoe]);
    await run([{ ...zoe, name: "Zoe Marsh" }]);
    const said = await run([{ id: "u-2", name: "Zoë", email: "zoë@example.test", passwordHash: "two" }]);
    expect(said).toContain("The address of account u-2 has its place taken by account u-1");
    expect(await accounts()).toEqual([{ id: "u-1", name: "Zoe Marsh", email: "zoe@example.test", password_hash: "one" }]);
  }, 60_000);
});
