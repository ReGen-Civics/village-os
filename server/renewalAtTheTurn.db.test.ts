/**
 * A RENEWAL, WALKED THROUGH THE SEASON'S TURN (23 Dec 2026).
 *
 * A renewal ends one seating and opens the next, so every page that asked when somebody's seating began read the morning
 * of the turn. When a season turns, a whole team can be renewed at once, and each of them would have been greeted as brand
 * new for fourteen days: "Your role has taken root", the plan for the season put away, their moon folded behind a first
 * recap.
 *
 * Three people go through the same turn, on a real schema and through the sweep that seats people on the day:
 *
 *   Wren     has held the water for a season, and is renewed in it
 *   Rowan    has held the gate for a season, and takes up another role
 *   Juniper  holds nothing, and takes up a first role: the CONTROL, new in every way
 *
 * The turn is run with the database's own clock standing at that morning, because a seating is dated by the database. The
 * year, the season and the zone are made up; the next moon opens on the day of the turn, as it does where seasons follow
 * the moon.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { LUNAR_CLOCK, clockFor } from "../shared/cycleClock";
import { moonDayInstant } from "../shared/moonRecap";
import { isRenewal } from "../shared/seatEndings";
import type { SeatCalendar } from "../shared/seatTerms";
import { civilDay, freshOf } from "../shared/yourPath";
import { servePaths } from "./lib/onboarding";
import { moonOf, myMoon } from "./lib/moonRecap";
import { clearPathFactReaders, pathFactsFor, pathFor, providePathFacts, type PathEnv } from "./lib/pathFacts";
import { runSeasonTurn } from "./lib/seasonTurn";
import { insertApplication, seatingsEverHolding } from "./repos/seatApplications";

const TZ = "America/Phoenix";
/** Five minutes into the first day of the new season, where the village lives. */
const TURN = new Date("2031-02-21T07:05:00Z");
const calendar = (currentSeasonId: string): SeatCalendar => ({
  seasons: [
    { id: "s-roots", startsOn: "2030-11-25", endsOn: "2031-02-21" },
    { id: "s-bloom", startsOn: "2031-02-21", endsOn: "2031-05-21" },
  ],
  currentSeasonId,
  timezone: TZ,
});
const DAYS = { enabled: true, title: "Our first 14 days", phases: [{ name: "Arrive", fromDay: 1, toDay: 14, items: [{ key: "welcome", title: "A welcome" }] }], circles: {}, owners: {}, checkins: [] };
/** Who takes up which role at the turn, and the application the village adopted for it in the weeks before. */
const ADOPTED = { "u-wren": ["r-water", "sa-000000000000wren"], "u-rowan": ["r-path", "sa-00000000000rowan"], "u-juniper": ["r-seed", "sa-0000000000juniper"] } as const;

const configured = testDbConfigured();
if (!configured) console.warn("[renewalAtTheTurn] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("a renewal through the season's turn", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const env = (now: Date): PathEnv => ({
    pool, now, timeZone: TZ, clock: clockFor("lunar"), role: "user", founderPowerStands: false, commitment: "",
    member: { trained: true, joining: null, claims: [{ status: "approved" }], budget: { remaining: 0, total: 0 } },
  });
  /** What My moon says to somebody on a day: `firstRecapOn`, the one thing it asks of who is new. */
  const firstRecap = async (userId: string, now: Date) =>
    (await myMoon(pool, userId, moonOf(LUNAR_CLOCK.boundsFor(moonDayInstant(now, LUNAR_CLOCK.mode, TZ)), TZ), { clock: LUNAR_CLOCK, timeZone: TZ, seasons: [], cashPayHolderNames: async () => [], now })).firstRecapOn;
  const firstDaysOf = async (userId: string, now: Date) => (await servePaths({ db: pool, today: civilDay(now, TZ), consented: () => false }, userId)).filter((p) => p.mine);

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const [id, name] of [["u-wren", "Wren Alder"], ["u-rowan", "Rowan Pike"], ["u-juniper", "Juniper Hale"]]) {
      await q("INSERT INTO users (id, name, email, handle, password_hash) VALUES (?,?,?,?,'x')", [id, name, `${id}@example.test`, id]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    await q("INSERT INTO org_roles (id, name, seats, active) VALUES ('r-water','Water keeper',1,1),('r-gate','Gate keeper',1,1),('r-path','Path keeper',1,1),('r-seed','Seed keeper',1,1)"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO app_config (config_key, value) VALUES ('onboarding-path', ?)", [JSON.stringify(DAYS)]); // module-review-ok: the village's own document on the scratch schema
    for (const [id, role, who] of [["a-wren", "r-water", "u-wren"], ["a-rowan", "r-gate", "u-rowan"]]) {
      await q("INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key, season_id, started_at, term_ends_at) VALUES (?,?,'member',?,?,'s-roots','2030-11-25 15:00:00','2031-02-21 07:00:00')", [id, role, who, who]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    for (const [who, [role, id]] of Object.entries(ADOPTED)) {
      await insertApplication(pool, {
        id, candidateUserId: who, proposedBy: who, seatIds: [role], note: null, deliverables: null, settings: { v: 1 } as never, settingsHash: "0".repeat(64),
        termEndsAt: new Date("2031-05-21T07:00:00Z"), termSeasonId: "s-bloom", termFollowsSeason: true, startsAt: null, status: "adopted",
      });
    }
    // What the profile and the strip are told of a role adopted and not started (the reader in server/routes/confidentiality.ts).
    providePathFacts("applications", async (userId) => {
      const mine = ADOPTED[userId as keyof typeof ADOPTED];
      const waits = !!mine && (await seatingsEverHolding(pool, mine[1])) === 0;
      return { applications: waits ? [{ id: mine[1], roles: [mine[0]], status: "adopted", steps: [], firstDay: "2031-02-21" }] : [] };
    });
  }, 180_000);

  afterAll(async () => {
    clearPathFactReaders();
    await pool?.end();
    await db?.drop();
  });

  it("in the weeks before, adopted for the season to come: whoever holds a role waits for it like anybody, and is not new", async () => {
    const before = env(new Date("2031-02-03T18:00:00Z"));
    expect((await pathFor(before, "u-wren")).fresh).toBe(false);
    expect((await pathFor(before, "u-rowan")).fresh).toBe(false);
    expect((await pathFor(before, "u-juniper")).fresh).toBe(true);
  });

  it("the turn seats all three, and ends the term it renews", async () => {
    const then = testPool(db, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    then.on("connection", (c) => {
      c.query(`SET timestamp = ${TURN.getTime() / 1000}`); // module-review-ok: the database's own clock, standing at the morning of the turn
    });
    try {
      const said = await runSeasonTurn({
        getPool: () => then,
        notify: async () => {},
        notifyAdmins: async () => {},
        closer: {} as never,
        lapse: () => ({ currentSeasonId: "s-bloom", cadence: "season_turn" }),
        calendar: () => calendar("s-bloom"),
        now: () => TURN,
      });
      expect(said).toBe("3 seated, 0 still held, 0 ended vote(s) closed");
    } finally {
      await then.end();
    }
    const terms = await q("SELECT started_at, ended_at, ended_reason, application_id FROM org_role_assignments WHERE user_id = 'u-wren' ORDER BY started_at"); // module-review-ok: fixture read of the scratch schema
    expect(terms.map((t: any) => [t.started_at.toISOString(), t.ended_at?.toISOString() ?? null, t.application_id])).toEqual([
      ["2030-11-25T15:00:00.000Z", TURN.toISOString(), null],
      [TURN.toISOString(), null, ADOPTED["u-wren"][1]],
    ]);
    // The record keeps the application's id. A page knows the sentence, and says it with the role's name (PathFacts.tsx).
    expect(isRenewal(terms[0].ended_reason)).toBe(true);
  });

  it("that same morning, whoever was renewed goes on as before: no first days, no first recap, nothing put away", async () => {
    const morning = new Date("2031-02-21T15:00:00Z");
    const facts = await pathFactsFor(env(morning), "u-wren");
    expect(facts.seatings).toEqual([expect.objectContaining({ roleId: "r-water", startedOn: "2030-11-25", heldFrom: "2030-11-25", termEndsOn: "2031-05-21", lapsed: false })]);
    expect(freshOf(facts)).toBe(false);
    const path = await pathFor(env(morning), "u-wren");
    expect([path, ...path.also].map((a) => a.state)).not.toContain("first-days");
    expect(await firstDaysOf("u-wren", morning)).toEqual([]);
    expect(await firstRecap("u-wren", morning)).toBeNull();
  });

  it("a second role is new to its holder, and their moons go on as before", async () => {
    const morning = new Date("2031-02-21T15:00:00Z");
    // The old seat is still theirs: the turn ends a term only where the same person takes the same role on.
    const facts = await pathFactsFor(env(morning), "u-rowan");
    expect(facts.seatings.map((s) => [s.roleId, s.startedOn, s.heldFrom]).sort()).toEqual([["r-gate", "2030-11-25", "2030-11-25"], ["r-path", "2031-02-21", "2030-11-25"]]);
    expect(freshOf(facts)).toBe(true);
    expect((await firstDaysOf("u-rowan", morning)).map((p) => [p.roleName, p.day])).toEqual([["Path keeper", 1]]);
    expect(await firstRecap("u-rowan", morning)).toBeNull();
  });

  it("CONTROL: whoever holds a first role from that morning is new in every way", async () => {
    const morning = new Date("2031-02-21T15:00:00Z");
    const facts = await pathFactsFor(env(morning), "u-juniper");
    expect(facts.seatings).toEqual([expect.objectContaining({ roleId: "r-seed", startedOn: "2031-02-21", heldFrom: "2031-02-21" })]);
    expect(freshOf(facts)).toBe(true);
    expect((await firstDaysOf("u-juniper", morning)).map((p) => [p.roleName, p.day])).toEqual([["Seed keeper", 1]]);
    expect(await firstRecap("u-juniper", morning)).toBe("2031-03-21");
  });
});
