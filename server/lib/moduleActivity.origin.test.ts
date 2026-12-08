/**
 * A module's Pulse line names its module (the lead, 7 Dec 2026: members means members only).
 *
 * `moduleActivity` writes a module's public line once the module is at `members` or wider. Before this
 * fix it wrote no `origin_module_id`, so the Pulse could not tell whose line it was, and a visitor read a
 * members-only module's activity. Here: real settings, a real line, and the real Pulse route.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { loadModuleSettings, moduleActivity } from "./modules";
import { register as registerPulse } from "../routes/pulse";

type Handler = (req: any, res: any) => Promise<unknown>;
let db: TestDb;
let pool: mysql.Pool;
let pulse: Handler;

async function pulseAs(reader: "visitor" | "member"): Promise<string[]> {
  let body: any;
  const res: any = { status: () => res, json: (b: unknown) => ((body = b), res) };
  await pulse({ reader }, res);
  return (body as Array<{ text: string }>).map((e) => e.text);
}

async function setTools(lifecycle: "members" | "public"): Promise<void> {
  const upsert = "INSERT INTO module_settings (module_id, lifecycle) VALUES ('tools', ?) ON DUPLICATE KEY UPDATE lifecycle = VALUES(lifecycle)"; // module-review-ok: switching a module in the suite's own scratch schema, as the e2e suites do before boot
  await pool.query(upsert, [lifecycle]); // module-review-ok: the scratch setting above
  await loadModuleSettings(pool);
}

describe.skipIf(!testDbConfigured())("moduleActivity stamps its module, so the Pulse keeps a members-only module from visitors", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    const app: any = { get: (_path: string, h: Handler) => void (pulse = h) };
    registerPulse(app, {
      getPool: () => pool,
      authedUser: async (req: any) => (req.reader === "visitor" ? null : { id: "u-member" }),
      isAdmin: async () => false,
    } as any);
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM health_events"); // module-review-ok: the suite clears its own scratch schema between cases
  });

  it("the line carries the module's id", async () => {
    await setTools("members");
    await moduleActivity("tools", "tools", "TEST a hammer was added to the village toolbox");
    const [rows] = await pool.query<any[]>("SELECT origin_module_id FROM health_events WHERE text LIKE 'TEST a hammer%'"); // module-review-ok: reading back the scratch row this case wrote
    expect(rows.map((r) => r.origin_module_id)).toEqual(["tools"]);
  });

  it("members: a visitor does not read the line on the Pulse, a member does", async () => {
    await setTools("members");
    await moduleActivity("tools", "tools", "TEST a saw was added to the village toolbox");
    expect(await pulseAs("visitor")).not.toContain("TEST a saw was added to the village toolbox");
    expect(await pulseAs("member")).toContain("TEST a saw was added to the village toolbox");
  });

  it("public: a visitor reads it", async () => {
    await setTools("public");
    await moduleActivity("tools", "tools", "TEST a ladder was added to the village toolbox");
    expect(await pulseAs("visitor")).toContain("TEST a ladder was added to the village toolbox");
  });
});
