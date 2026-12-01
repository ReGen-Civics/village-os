/**
 * Beyond the role, offered back at the season's end (server/lib/beyondBack.ts): the member's OWN applications
 * adopted for that season, answered ones only, as written. Never another member's, never another season's.
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import { beyondOfSeason } from "./beyondBack";

const configured = testDbConfigured();

describe.skipIf(!configured)("what a member is offered back at the season's end", () => {
  let db: TestDb;
  let pool: Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: a test seeds its own scratch schema; no cache sits above it
  const BEYOND = { grow: "Patience,  honestly.", team: "", land: "", gift: "A Friday loaf." };

  const app = async (id: string, who: string, status: string, season: string, answers: unknown) => {
    await q(
      "INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `note`, `settings_json`, `settings_hash`, `term_ends_at`, `term_season_id`, `status`, `answers`) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      [id, who, who, JSON.stringify(["seat-unnamed"]), "Why me.", JSON.stringify({ v: 1 }), "a".repeat(64), "2029-06-30 00:00:00", season, status, answers === null ? null : JSON.stringify(answers)],
    );
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 });
    await app("sa-00000000000000b1", "u-wren", "adopted", "s-dry", { beyond: BEYOND });
    await app("sa-00000000000000b2", "u-wren", "adopted", "s-dry", { aim: "Nothing beyond." });
    await app("sa-00000000000000b3", "u-wren", "not-adopted", "s-dry", { beyond: BEYOND });
    await app("sa-00000000000000b4", "u-wren", "adopted", "s-green", { beyond: BEYOND });
    await app("sa-00000000000000b5", "u-ivo", "adopted", "s-dry", { beyond: { ...BEYOND, gift: "Somebody else's loaf." } });
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("gives back the member's own adopted application for that season, as written, and nothing it should not", async () => {
    const back = await beyondOfSeason(pool, "u-wren", "s-dry");
    expect(back).toEqual([{ roles: ["seat-unnamed"], answers: BEYOND }]);
    expect(JSON.stringify(back)).not.toContain("Somebody else's loaf.");
  });

  it("CONTROL: another member asks and gets their own alone; a season with nothing written gives nothing", async () => {
    expect((await beyondOfSeason(pool, "u-ivo", "s-dry")).map((b) => b.answers.gift)).toEqual(["Somebody else's loaf."]);
    expect(await beyondOfSeason(pool, "u-wren", "s-none")).toEqual([]);
  });
});
