/**
 * 0468 RUN, NOT REVIEWED: old Pulse lines from `moduleActivity` name their module.
 *
 * The file is read off disk and executed through the runner's own `splitStatements`, so this exercises the
 * bytes that run at boot. The provisioned schema already applied 0468 to an empty table; the rows seeded
 * here stand for a village's history from before #2376.
 *
 * WHAT IT HAS TO PROVE:
 *   1. The file is the seven statements it says it is.
 *   2. Each old public line of the seven kinds gets its module.
 *   3. Nothing else moves: another kind, an admin row, a row already naming a module (even a different one).
 *   4. A second run changes nothing.
 *   5. With the stamp, the Pulse keeps an old members-only line from a visitor (the reason for the file).
 */
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ModuleLifecycle } from "../shared/modules";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { splitStatements } from "./db/migrate";

const lifecycles: Record<string, ModuleLifecycle> = {};
vi.mock("./lib/modules", async (orig) => ({
  ...(await orig<typeof import("./lib/modules")>()),
  effectiveLifecycle: (id: string) => lifecycles[id] ?? "off",
}));

import { recentEvents } from "./lib/events";
import { modulesHiddenFrom } from "./lib/readerReach";

const configured = testDbConfigured();
const MIGRATION = path.join(process.cwd(), "drizzle", "0468_old_pulse_lines_name_their_module.sql");

/** kind -> the module 0468 names for it. */
const STAMPS: Record<string, string> = {
  automation: "automation",
  exchange: "exchange",
  forum: "forum",
  decision: "forum",
  regen: "health",
  resources: "resources",
  tools: "tools",
};

describe.skipIf(!configured)("0468, old Pulse lines name their module", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;

  const runMigration = async () => {
    for (const sql of splitStatements(fs.readFileSync(MIGRATION, "utf-8"))) {
      await pool.query(sql); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    }
  };

  /** An old row as the platform wrote it before #2376. */
  const seed = async (kind: string, audience: "public" | "admin", origin: string | null): Promise<string> => {
    const id = `evt-0468-${++n}`;
    const sql = "INSERT INTO `health_events` (`id`, `kind`, `text`, `actor_kind`, `origin_module_id`, `audience`) VALUES (?,?,?,?,?,?)"; // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query(sql, [id, kind, `TEST an old ${kind} line ${n}`, "human", origin, audience]); // module-review-ok: the fixture row above
    return id;
  };

  const originOf = async (id: string): Promise<string | null> => {
    const [rows] = await pool.query<any[]>("SELECT `origin_module_id` AS o FROM `health_events` WHERE `id` = ?", [id]); // module-review-ok: reading back the fixture row
    return rows[0]?.o ?? null;
  };

  const ids: Record<string, string> = {};
  const controls: Record<string, { id: string; want: string | null }> = {};

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 });
    for (const kind of Object.keys(STAMPS)) ids[kind] = await seed(kind, "public", null);
    controls.otherKind = { id: await seed("quest", "public", null), want: null };
    controls.governance = { id: await seed("governance", "public", null), want: null };
    controls.adminRow = { id: await seed("tools", "admin", null), want: null };
    controls.alreadyNamed = { id: await seed("forum", "public", "rites"), want: "rites" };
    await runMigration();
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("is the file the runner discovers, as seven statements", () => {
    expect(/^0468_.*\.sql$/.test(path.basename(MIGRATION))).toBe(true);
    expect(splitStatements(fs.readFileSync(MIGRATION, "utf-8"))).toHaveLength(7);
  });

  it("names the module on each old public line of the seven kinds", async () => {
    for (const [kind, module] of Object.entries(STAMPS)) {
      expect(await originOf(ids[kind]), kind).toBe(module);
    }
  });

  it("moves nothing else: another kind, a governance line, an admin row, a row already naming a module", async () => {
    for (const [name, c] of Object.entries(controls)) {
      expect(await originOf(c.id), name).toBe(c.want);
    }
  });

  it("changes nothing on a second run", async () => {
    const [before] = await pool.query<any[]>("SELECT `id`, `origin_module_id` FROM `health_events` ORDER BY `id`"); // module-review-ok: fixture read
    await runMigration();
    const [after] = await pool.query<any[]>("SELECT `id`, `origin_module_id` FROM `health_events` ORDER BY `id`"); // module-review-ok: fixture read
    expect(after).toEqual(before);
  });

  it("keeps an old members-only line from a visitor on the Pulse, and leaves it for a member", async () => {
    lifecycles.tools = "members";
    const visitor = (await recentEvents(pool, "public", 500, modulesHiddenFrom("visitor"))).map((e) => e.id);
    const member = (await recentEvents(pool, "public", 500, modulesHiddenFrom("member"))).map((e) => e.id);
    expect(visitor).not.toContain(ids.tools);
    expect(member).toContain(ids.tools);
  });
});
