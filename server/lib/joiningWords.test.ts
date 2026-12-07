/**
 * A person's own words kept in their profile (0453): the copy, the fill that never overwrites, the edit, erasure,
 * and THE BACKFILL ON A TEST VILLAGE, whose dry-run counts are printed for the lead before it ships.
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import { forgetJoiningWords, keepJoiningWords, readJoiningWords, saveJoiningEdit } from "../repos/joiningWords";
import { ALL_PRIVATE, wordsFromProposal } from "../../shared/joiningWords";
import { backfillJoiningWords, keepJoiningWordsForEveryone } from "./joiningWordsBackfill";

const configured = testDbConfigured();

describe.skipIf(!configured)("a person keeps their own words from their proposal", () => {
  let db: TestDb;
  let pool: Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: a test seeds its own scratch schema; no cache sits above it
  const ABOUT = { based: "Uvita, Costa Rica", languages: "Spanish", story: "I kept the seed shelf.", location: "nearby", experienceYears: 6, wouldLive: "yes" };
  const BEYOND = { grow: "Patience.", team: "", land: "", gift: "A Friday loaf." };
  const REFS = [{ name: "Test Reference", how: "the shelf", contact: "test-reference@example.com" }];

  const user = (id: string, email: string) => q("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [id, `Test ${id}`, email]);
  const app = (id: string, who: string, status: string, answers: unknown) =>
    q(
      "INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `note`, `settings_json`, `settings_hash`, `term_ends_at`, `status`, `decided_at`, `answers`) VALUES (?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?)",
      [id, who, who, JSON.stringify(["seat-seeds"]), "Why me.", JSON.stringify({ v: 1 }), "a".repeat(64), "2029-06-30 00:00:00", status, answers === null ? null : JSON.stringify(answers)],
    );

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 });
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("keeps a copy, every part private; a later acceptance fills only what is empty; their edit is theirs; erasure deletes it", async () => {
    const words = wordsFromProposal({ about: ABOUT, beyond: BEYOND });
    expect(await keepJoiningWords(pool, "u-kept", words, "sa-00000000000000k1")).toBe("made");
    const first = await readJoiningWords(pool, "u-kept");
    expect(first?.words).toEqual(words);
    expect(first?.shown).toEqual(ALL_PRIVATE);
    // Their edit, and a part shown.
    const edited = { ...words, about: { ...words.about, story: "My own words now." } };
    expect(await saveJoiningEdit(pool, "u-kept", edited, { about: true, place: false, beyond: false })).toBe(true);
    // A second acceptance with other words overwrites nothing they wrote.
    expect(await keepJoiningWords(pool, "u-kept", wordsFromProposal({ about: { ...ABOUT, story: "An older story." } }), "sa-00000000000000k2")).toBe("unchanged");
    expect((await readJoiningWords(pool, "u-kept"))?.words.about.story).toBe("My own words now.");
    // Nothing to keep writes nothing.
    expect(await keepJoiningWords(pool, "u-none", wordsFromProposal({}), "sa-00000000000000k3")).toBe("nothing");
    expect(await readJoiningWords(pool, "u-none")).toBeNull();
    expect(await forgetJoiningWords(pool, "u-kept")).toBe(1);
    expect(await readJoiningWords(pool, "u-kept")).toBeNull();
  });

  it("THE BACKFILL ON A TEST VILLAGE: what it reads and writes, counted dry first, then run, then run again", async () => {
    await user("u-ana", "test-ana@example.com");
    await user("u-ben", "test-ben@example.com");
    await user("u-gone", "deleted-u-gone@anonymized.invalid");
    await user("u-cy", "test-cy@example.com");
    // Ana: two adopted applications (the second fills nothing new), Ben: one held-full with Beyond the role on its
    // role proposal, a tombstone's adopted one, Cy's not adopted, and an adopted one holding no words of hers.
    await app("sa-000000000000ana1", "u-ana", "adopted", { about: ABOUT, references: REFS, beyond: BEYOND });
    await app("sa-000000000000ana2", "u-ana", "adopted", { about: { ...ABOUT, story: "A second story." } });
    await app("sa-000000000000ben1", "u-ben", "held-full", { aim: "Seeds." });
    await q("INSERT INTO `role_proposals` (`id`, `user_id`, `status`, `body_json`, `application_id`) VALUES (?,?,?,?,?)", [
      "rp-0000000000000ben",
      "u-ben",
      "submitted",
      JSON.stringify({ roles: [], newRoles: [], settings: { v: 1 }, season: { aim: "Seeds.", seasonalGoals: [], servesGoals: [], beyond: BEYOND } }),
      "sa-000000000000ben1",
    ]);
    await app("sa-00000000000gone1", "u-gone", "adopted", { about: ABOUT });
    await app("sa-0000000000000cy1", "u-cy", "not-adopted", { about: ABOUT });
    await app("sa-0000000000000cy2", "u-cy", "adopted", null);
    // An outside applicant adopted whose address has an account here, one whose address has none, and an agent's.
    const open = (id: string, email: string, body: unknown) =>
      q("INSERT INTO `open_role_proposals` (`id`, `name`, `email`, `email_key`, `status`, `body_json`, `decided_at`) VALUES (?,?,?,?,'adopted',?,UTC_TIMESTAMP(3))", [id, "Test Applicant", email, email, JSON.stringify(body)]);
    await user("u-ola", "test-ola@example.com");
    await open("op-00000000000000o1", "test-ola@example.com", { about: ABOUT });
    await open("op-00000000000000o2", "test-nobody@example.com", { about: ABOUT });
    await open("op-00000000000000o3", "test-agent@example.com", { about: ABOUT, agent: { keeperUserId: "u-ana" } });
    // An adoption whose decided_at was never stamped is still read (the coordinator, 7 Dec 2026: the boot run read zero
    // open proposals on production, through a read that needed decided_at and compared it with the year 9999).
    await q("INSERT INTO `open_role_proposals` (`id`, `name`, `email`, `email_key`, `status`, `body_json`) VALUES (?,?,?,?,'adopted',?)", ["op-00000000000000o4", "Test Applicant", "test-undated@example.com", "test-undated@example.com", JSON.stringify({ about: ABOUT })]);
    // The test's account lookup: Ola's row owns its address (an accepted member here), nobody else's resolves.
    const members = { byEmail: async (e: string) => (e === "test-ola@example.com" ? { id: "u-ola", email: e, role: "founder" } : null) };

    const before = await q("SELECT COUNT(*) AS n FROM member_joining_words");
    const dry = await backfillJoiningWords(pool, members, { dryRun: true });
    // Printed for the lead and the coordinator: the counts on this TEST village, before anything ships.
    console.log(`[joining-words backfill, TEST village, dry run] ${JSON.stringify(dry)}`);
    expect(Number((await q("SELECT COUNT(*) AS n FROM member_joining_words"))[0].n)).toBe(Number(before[0].n));
    expect(dry).toMatchObject({ applicationsRead: 4, openProposalsRead: 4, withoutWords: 1, openSkipped: 3, made: 3, filled: 0, unchanged: 1, people: 3 });

    // The real run is the boot's own (the lead's yes, 2 Dec 2026): its one log line carries the counts to the deploy log.
    const bootLog: string[] = [];
    const run = await keepJoiningWordsForEveryone(pool, members, (line) => bootLog.push(line));
    console.log(`[joining-words backfill, TEST village, run] ${JSON.stringify(run)}`);
    // With what the reads stand on, by status, counts only, so a run that reads nothing says why (7 Dec 2026).
    const COUNTS =
      "Joining words kept for people accepted before this release: 3 kept, 0 filled, 1 unchanged, for 3 people (4 applications and 4 open proposals read, 1 without words, 3 open skipped). Every part private. " +
      "On file: applications by status: adopted 4, held-full 1, not-adopted 1; open proposals by status: adopted 4.";
    expect(bootLog).toEqual([`[startup] ${COUNTS}`]);
    // The same counts reach the village's own admin audit trail, one admin-only event, counts only.
    const trail = await q("SELECT kind, text, actor_kind, actor_user_id, entity_type, entity_ref, audience FROM health_events WHERE entity_type = 'joining_words_backfill'"); // module-review-ok: the stored row, read back raw from the scratch schema this suite provisioned
    expect(trail).toEqual([{ kind: "audit", text: COUNTS, actor_kind: "system", actor_user_id: null, entity_type: "joining_words_backfill", entity_ref: "joining-words-backfill-2026-12-02", audience: "admin" }]);
    expect(COUNTS).not.toMatch(/u-ana|u-ben|u-ola|seed shelf|example\.com/);
    expect(run).toMatchObject({ made: 3, people: 3 });
    // The dry run said exactly what the run then did.
    expect({ ...run, dryRun: true }).toEqual(dry);
    // Every row private, references never copied, the tombstone and the not-adopted never kept.
    const rows = await q("SELECT user_id, words_json, shown_json FROM member_joining_words ORDER BY user_id");
    expect(rows.map((r) => r.user_id)).toEqual(["u-ana", "u-ben", "u-ola"]);
    expect(rows.every((r) => r.shown_json === null)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("test-reference@example.com");
    expect((await readJoiningWords(pool, "u-ana"))?.words.about.story).toBe("I kept the seed shelf.");
    expect((await readJoiningWords(pool, "u-ben"))?.words.beyond).toEqual(BEYOND);
    // Idempotent: a second run makes and fills nothing.
    const again = await backfillJoiningWords(pool, members, { dryRun: false });
    console.log(`[joining-words backfill, TEST village, second run] ${JSON.stringify(again)}`);
    expect(again).toMatchObject({ made: 0, filled: 0 });
  });
});
