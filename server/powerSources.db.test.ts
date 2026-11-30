/**
 * TITLE AND DIRECT GRANTS, against the real tables (0446_titles_and_direct_grants;
 * docs/POWER_SOURCES.md 2.3).
 *
 * Nothing in the product writes these tables yet, so every row here is a
 * fixture, and the claim under test is the READ: which rows carry a power, and
 * that the gate's plane (`namedGrantCapabilitiesFor`, which `capabilityCtx`
 * adds to the role plane), the holder count (`liveHoldersNow`) and the proof
 * snapshot give one answer for the same rows. The pure rules sit first.
 *
 * Every person here is invented.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { liveGrantRows, liveGrantRowsFor } from "./repos/powerSources";
import { ACCOUNT_TITLE_POWERS, NEVER_BY_GRANT, accountTitlePowers, grantCounts, namedGrantCapabilities, namedGrantCapabilitiesFor, type GrantRow } from "./lib/powerSources";
import { readPowerSnapshot } from "./lib/powerSnapshot";
import { sourceKey } from "./lib/powerSnapshotDiff";

const DAY = 86_400_000;
const row = (capability: string, over: Partial<GrantRow> = {}): GrantRow => ({
  id: `g-${capability}`, userId: "u-ana", capability, sourceKind: "title", titleId: "t-ana", title: "steward",
  startsAt: null, endsAt: null, givenBy: null, givenByBallotId: null, ...over,
});

describe("which grants carry a power", () => {
  const ctx = { villageHeld: [] as string[], agent: false };

  it("a title's grant and a direct grant both carry their key", () => {
    expect(namedGrantCapabilities([row("library.keep"), row("org.seat", { sourceKind: "direct", titleId: null, title: null })], ctx)).toEqual([
      "library.keep",
      "org.seat",
    ]);
  });

  it("never the veto, never a key that may not move, never a key the village holds, never an agent's", () => {
    expect(NEVER_BY_GRANT).toEqual(["steward.veto"]);
    expect(grantCounts(row("steward.veto"), ctx)).toBe(false);
    expect(grantCounts(row("ballot.vote"), ctx)).toBe(false);
    expect(grantCounts(row("library.keep"), { ...ctx, villageHeld: ["library.keep"] })).toBe(false);
    expect(grantCounts(row("library.keep"), { ...ctx, agent: true })).toBe(false);
    // CONTROL: the same row for a person, on a key the village has not taken on.
    expect(grantCounts(row("library.keep"), ctx)).toBe(true);
  });

  it("a founder holds role.pay by name, and nothing else; never an agent, never on a key the village holds (Q29)", () => {
    expect(ACCOUNT_TITLE_POWERS).toEqual({ founder: ["role.pay"] });
    expect(accountTitlePowers("founder", ctx)).toEqual(["role.pay"]);
    expect(accountTitlePowers("admin", ctx)).toEqual([]);
    expect(accountTitlePowers("member", ctx)).toEqual([]);
    expect(accountTitlePowers("founder", { ...ctx, agent: true })).toEqual([]);
    expect(accountTitlePowers("founder", { ...ctx, villageHeld: ["role.pay"] })).toEqual([]);
  });

  it("a direct grant past its end date carries nothing, decided on read", () => {
    const now = new Date();
    expect(grantCounts(row("library.keep", { endsAt: new Date(now.getTime() - DAY).toISOString() }), { ...ctx, now })).toBe(false);
    expect(grantCounts(row("library.keep", { endsAt: new Date(now.getTime() + DAY).toISOString() }), { ...ctx, now })).toBe(true);
  });
});

const configured = testDbConfigured();

describe.skipIf(!configured)("grants on the real tables, read by every reader the same way", () => {
  let db: TestDb;
  let pool: Pool;
  const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: the suite's fixture helper onto the scratch schema it provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const [id, role, agent] of [["u-ana", "member", 0], ["u-ben", "member", 0], ["u-cal", "member", 0], ["u-bot", "member", 1]] as const) {
      await q("INSERT INTO users (id, name, email, password_hash, role, is_agent, membership_granted) VALUES (?,?,?,?,?,?,1)", [id, id.slice(2), `${id}@example.invalid`, "x", role, agent || null]);
    }
    // Ana is a steward by title, with two powers; Ben's title was taken away; Cal holds one power directly, until tomorrow.
    await q("INSERT INTO person_titles (id, user_id, title, live_slot, given_by) VALUES ('t-ana','u-ana','steward','u-ana:steward','u-founder')");
    await q("INSERT INTO person_titles (id, user_id, title, live_slot, given_by, ended_at) VALUES ('t-ben','u-ben','steward','t-ben','u-founder', NOW())");
    await q("INSERT INTO person_titles (id, user_id, title, live_slot) VALUES ('t-bot','u-bot','steward','u-bot:steward')");
    const grants: Array<[string, string, string, string, string | null, Date | null, boolean]> = [
      ["g1", "u-ana", "library.keep", "title", "t-ana", null, false],
      ["g2", "u-ana", "org.seat", "title", "t-ana", null, false],
      ["g3", "u-ana", "steward.veto", "title", "t-ana", null, false],
      ["g4", "u-ana", "quest.consent", "title", "t-ana", null, true],
      ["g5", "u-ben", "library.keep", "title", "t-ben", null, false],
      ["g6", "u-cal", "library.keep", "direct", null, new Date(Date.now() + DAY), false],
      ["g7", "u-cal", "org.seat", "direct", null, new Date(Date.now() - DAY), false],
      ["g8", "u-bot", "library.keep", "title", "t-bot", null, false],
    ];
    for (const [id, user, cap, kind, title, ends, ended] of grants) {
      await q(
        "INSERT INTO power_grants (id, user_id, capability, source_kind, title_id, ends_at, given_by, ended_at, end_kind) VALUES (?,?,?,?,?,?,?,?,?)",
        [id, user, cap, kind, title, ends, "u-founder", ended ? new Date() : null, ended ? "passed" : null],
      );
    }
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("reads a live grant, and leaves out an ended grant and every grant of an ended title", async () => {
    const all = await liveGrantRows(pool);
    // The read keeps the veto's row and the lapsed date's row: refusing those is the rule's, in the lib.
    expect(all.map((g) => g.id).sort()).toEqual(["g1", "g2", "g3", "g6", "g7", "g8"]);
    expect(all.find((g) => g.id === "g1")).toMatchObject({ userId: "u-ana", sourceKind: "title", title: "steward", titleId: "t-ana" });
    expect(all.some((g) => g.id === "g4" || g.id === "g5")).toBe(false);
    expect((await liveGrantRowsFor(pool, "u-cal")).map((g) => g.id).sort()).toEqual(["g6", "g7"]);
  });

  it("the gate's plane carries the live keys and nothing the rule refuses", async () => {
    const ctx = { villageHeld: [] as string[], agent: false };
    expect(await namedGrantCapabilitiesFor(pool, "u-ana", ctx)).toEqual(["library.keep", "org.seat"]);
    expect(await namedGrantCapabilitiesFor(pool, "u-ben", ctx)).toEqual([]);
    expect(await namedGrantCapabilitiesFor(pool, "u-cal", ctx)).toEqual(["library.keep"]);
    expect(await namedGrantCapabilitiesFor(pool, "u-bot", { ...ctx, agent: true })).toEqual([]);
    expect(await namedGrantCapabilitiesFor(pool, "u-ana", { ...ctx, villageHeld: ["org.seat"] })).toEqual(["library.keep"]);
  });

  it("the snapshot names each grant as its source, and the holder count agrees with the gate", async () => {
    const s = await readPowerSnapshot(pool);
    const of = (user: string, cap: string) => s.people.find((p) => p.userId === user)?.powers.find((x) => x.capability === cap);
    expect(of("u-ana", "library.keep")?.held).toBe(true);
    expect(of("u-ana", "library.keep")?.sources.map(sourceKey)).toEqual(["title:steward@t-ana until taken away"]);
    expect(of("u-ana", "org.seat")?.counted).toBe(true);
    expect(of("u-ana", "steward.veto")?.held ?? false).toBe(false);
    expect(of("u-ben", "library.keep")?.held ?? false).toBe(false);
    expect(of("u-cal", "library.keep")?.sources).toEqual([expect.objectContaining({ kind: "direct", ref: "g6", grantedBy: "u-founder" })]);
    expect(of("u-cal", "org.seat")?.held ?? false).toBe(false);
    expect(of("u-bot", "library.keep")?.held ?? false).toBe(false);
    expect(s.disagreements).toEqual([]);
  });
});
