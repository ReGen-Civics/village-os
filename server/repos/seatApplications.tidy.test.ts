/**
 * THE 90-DAY TIDY OF A MEMBER'S APPLICATION (server/repos/seatApplications.ts `clearAboutYouDecidedBefore`).
 *
 * At 90 days after a withdrawn or not-adopted decision, the references, the check, About you and Beyond the role go
 * (the lead, 1 Dec 2026: "yes include them"), on the application and on the role proposal it came from. An adopted
 * application keeps them, and so does one decided too recently.
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import { clearAboutYouDecidedBefore } from "./seatApplications";

const configured = testDbConfigured();

describe.skipIf(!configured)("the 90-day tidy takes Beyond the role with About you", () => {
  let db: TestDb;
  let pool: Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[];

  const ANSWERS = {
    aim: "Seeds saved from every bed.",
    about: { story: "I kept the seed shelf." },
    references: [{ name: "Test Reference", how: "the shelf", contact: "test-reference@example.com" }],
    beyond: { grow: "Patience.", team: "", land: "", gift: "A Friday loaf." },
  };
  const app = async (id: string, status: string, decidedAt: string | null) => {
    await q(
      "INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `note`, `settings_json`, `settings_hash`, `term_ends_at`, `status`, `decided_at`, `answers`) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      [id, "u-tidy", "u-tidy", JSON.stringify(["seat-seeds"]), "Why me.", JSON.stringify({ v: 1 }), "a".repeat(64), "2029-06-30 00:00:00", status, decidedAt, JSON.stringify(ANSWERS)],
    );
    await q("INSERT INTO `role_proposals` (`id`, `user_id`, `status`, `body_json`, `application_id`) VALUES (?,?,?,?,?)", [
      `rp-${id.slice(3)}`,
      "u-tidy",
      "submitted",
      JSON.stringify({ roles: [], newRoles: [], settings: { v: 1 }, season: { aim: "Seeds.", seasonalGoals: [], servesGoals: [], beyond: ANSWERS.beyond } }),
      id,
    ]);
  };
  // The driver hands a JSON column back already read; a string is read here.
  const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v) as any;
  const answersOf = async (id: string) => json((await q("SELECT answers FROM seat_applications WHERE id = ?", [id]))[0].answers);
  const seasonOf = async (id: string) => json((await q("SELECT body_json FROM role_proposals WHERE application_id = ?", [id]))[0].body_json).season;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 });
    await app("sa-00000000000000t1", "not-adopted", "2026-01-01 00:00:00");
    await app("sa-00000000000000t2", "withdrawn", "2026-01-01 00:00:00");
    await app("sa-00000000000000t3", "adopted", "2026-01-01 00:00:00");
    await app("sa-00000000000000t4", "not-adopted", "2026-11-30 00:00:00");
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("clears About you and Beyond the role from old withdrawn and not-adopted applications, and from their role proposals", async () => {
    await clearAboutYouDecidedBefore(pool, new Date("2026-09-01T00:00:00Z"));
    for (const id of ["sa-00000000000000t1", "sa-00000000000000t2"]) {
      const a = await answersOf(id);
      expect(a, id).not.toHaveProperty("beyond");
      expect(a, id).not.toHaveProperty("about");
      expect(a, id).not.toHaveProperty("references");
      // The application's own words and history stay.
      expect(a.aim, id).toBe("Seeds saved from every bed.");
      expect(await seasonOf(id), id).not.toHaveProperty("beyond");
      expect((await seasonOf(id)).aim, id).toBe("Seeds.");
    }
  });

  it("CONTROL: an adopted application keeps them, and so does one decided too recently", async () => {
    for (const id of ["sa-00000000000000t3", "sa-00000000000000t4"]) {
      expect((await answersOf(id)).beyond, id).toEqual(ANSWERS.beyond);
      expect((await seasonOf(id)).beyond, id).toEqual(ANSWERS.beyond);
    }
  });

  it("a second pass changes nothing", async () => {
    expect(await clearAboutYouDecidedBefore(pool, new Date("2026-09-01T00:00:00Z"))).toBe(0);
  });
});
