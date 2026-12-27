/**
 * THE TWO MORNINGS A SEASON TURNS ON, for four kinds of role, over real HTTP and a real schema, with the clock held.
 *
 * One season is over as a day begins, and the next one starts the morning after, with no later one on the calendar. Two
 * villages: one leaves its dates as they are, so every term that ends with the season is over on the day between; the
 * other moved the closing season's end past the turn, so on the first morning its roles wait to be re-chosen while they
 * still run.
 *
 * The four roles: one that carries a Power group, one with access outside the platform, one held for one moon with an
 * end of its own, and one taken up in the season's last days.
 *
 * What is held on both mornings, in both villages:
 *   1. a role whose own date is still ahead is never told that its term has ended, and nobody is asked to take its
 *      access back; where it waits to be re-chosen it is told so, once, and not when they have asked already;
 *   2. a renewal the village adopts withdraws an ask to take access back, and the access goes with the role;
 *   3. a new proposal, and the banner that leads to it, are for the season that begins, though none is dated after it;
 *   4. "Carry on" is taken after the end too, and each role is offered one of the two things by that name, never both;
 *   5. a role carried on for the season that begins belongs to that season, also where two seasons hold its first day.
 *
 * Every name and date is made up. `Date` alone is held: the database keeps its own clock, so each fixture writes its days.
 */
import type mysql from "mysql2/promise";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { carryOnCardsFor } from "../lib/moonRenewal";
import { createOrgRole, expiringSeatings, seatHolder, seatingsChanged } from "../lib/orgChart";
import { seatFromApplication } from "../lib/seatApplicationCloser";
import { restampSeatsToCalendar } from "../lib/seatTermLanding";
import { runTermWatch, termWatchLookaheadDays } from "../lib/stewardship";
import { insertApplication } from "../repos/seatApplications";
import { civilDateInstant, resolveSeatTerm } from "../../shared/seatTerms";
import { harness, HOLDER, P, PEOPLE, runningSeason } from "../testkit/roleProposalHarness";

const configured = testDbConfigured();
if (!configured) console.warn("[carryOnAtTheTurn] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const CLOSING = { id: "s-closing", name: "The closing season", startsOn: "2027-08-02", endsOn: "2027-11-14", goals: [] };
const NEXT = { id: "s-next", name: "The next season", startsOn: "2027-11-15", endsOn: "2028-02-13", goals: [] };
/** The day between, which belongs to no season, and the first morning of the next one. */
const BETWEEN = "2027-11-14T09:00:00Z";
const FIRST = "2027-11-15T09:00:00Z";

/**
 * Each role, who holds it, when they took it up, and the end day of its own where it has one. The first two were asked for
 * and adopted; the others were seated by hand, since a yes to an application in a season's last weeks starts a role in the next.
 */
const HELD = {
  power: { role: "seat-turn-bell", name: "Bell keeper", user: "u-bell", since: "2027-08-02", endsOn: null, asked: true },
  access: { role: "seat-turn-gate", name: "Gate keeper", user: "u-gate", since: "2027-08-02", endsOn: null, asked: true },
  moon: { role: "seat-turn-fire", name: "Fire keeper", user: "u-fire", since: "2027-10-25", endsOn: "2027-11-28", asked: false },
  late: { role: "seat-turn-book", name: "Book keeper", user: "u-book", since: "2027-11-08", endsOn: null, asked: false },
} as const;
type Kind = keyof typeof HELD;
const KINDS = Object.keys(HELD) as Kind[];

describe.skipIf(!configured)("carrying a role on, on the mornings a season turns", () => {
  const h = harness({ byCalendar: true });
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const at = (when: string) => vi.setSystemTime(new Date(when));

  /** What the watch said, each notice once, the way the bell keeps it. */
  let told: Array<{ userId: string; title: string; body: string; key: string }> = [];
  const heard = new Set<string>();
  const watch = async () => {
    const now = new Date();
    await runTermWatch({
      pool,
      now,
      clock: LUNAR_CLOCK,
      season: { current: runningSeason(h.state.seasons), timezone: "UTC" },
      seatings: await expiringSeatings(pool, { ...h.lapse(), now }, termWatchLookaheadDays(now, LUNAR_CLOCK)),
      notify: async (n) => {
        if (heard.has(n.dedupeKey)) return { fresh: false };
        heard.add(n.dedupeKey);
        told.push({ userId: n.userId, title: n.title, body: String(n.body), key: String(n.words?.key) });
        return { fresh: true };
      },
      notifyAdmins: async () => {},
    });
  };
  const keysFor = (kind: Kind) => told.filter((t) => t.userId === HELD[kind].user).map((t) => t.key);
  const asks = async () => (await q("SELECT org_role_id, state FROM role_access_tasks WHERE kind = 'revoke'")).map((r: any) => `${r.org_role_id}:${r.state}`);
  const seatingOf = async (kind: Kind) => (await q("SELECT id, application_id FROM org_role_assignments WHERE org_role_id = ? AND ended_at IS NULL", [HELD[kind].role]))[0];
  const row = async (kind: Kind) => {
    h.as(HELD[kind].user);
    const r = await h.call("GET", "/api/season-plans/mine");
    expect(r.status, r.text).toBe(200);
    return { season: r.body.season, seat: r.body.heldSeats.find((s: any) => s.id === HELD[kind].role) };
  };
  /** The press on "Carry on", as the walk it opens sends it: the season planned, and the terms it follows. */
  const carryOn = async (kind: Kind) => {
    const held = await seatingOf(kind);
    h.as(HELD[kind].user);
    return h.call("POST", "/api/governance/role-applications", {
      seatIds: [HELD[kind].role],
      deliverables: "The work goes on as it has.",
      fitStatement: "I have kept this since I took it up.",
      seatSettings: { v: 1, pay: { kind: "honorary" } },
      seasonId: NEXT.id,
      ...(held.application_id ? { supersedesId: held.application_id } : {}),
    });
  };
  /** The hourly job, once a role's first day has come. */
  const seatNow = async (id: string) => (await seatFromApplication(pool, id, { now: new Date(), lapse: { ...h.lapse(), now: new Date() }, calendar: h.calendar() })).outcome.kind;
  const adopt = async (id: string) => {
    h.as(HOLDER);
    const r = await h.call("POST", `/api/governance/role-applications/${id}/adopt`);
    expect(r.body.status, r.text).toBe("adopted");
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    h.state.pool = () => pool;
    await h.start();
    for (const k of KINDS) {
      PEOPLE[HELD[k].user] = { id: HELD[k].user, name: HELD[k].name };
      await createOrgRole(pool, { id: HELD[k].role, name: HELD[k].name, seats: 1 });
    }
    await q("INSERT INTO org_role_power_groups (org_role_id, role_id, created_by) VALUES (?, 'group-bell', 'fixture')", [HELD.power.role]);
  });
  afterAll(async () => {
    await h.stop();
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    told = [];
    heard.clear();
    for (const t of ["role_access_tasks", "org_role_assignments", "seat_applications", "role_proposals"]) await q(`DELETE FROM ${t}`);
    h.state.seasons = [CLOSING, NEXT];
    for (const k of KINDS) {
      const { role, user, since, endsOn, asked } = HELD[k];
      at(`${since}T09:00:00Z`);
      if (asked) {
        h.as(user);
        const a = await h.call("POST", "/api/governance/role-applications", {
          seatIds: [role],
          deliverables: "The work of the role, done well.",
          fitStatement: "I would like to care for this.",
          seatSettings: { v: 1, pay: { kind: "honorary" } },
        });
        expect(a.status, a.text).toBe(201);
        await adopt(a.body.id);
      } else {
        const term = resolveSeatTerm({ requestedEndsOn: endsOn, calendar: h.calendar(), capAtSeasonEnd: false, now: new Date() });
        if (!term.ok) throw new Error(term.error);
        expect(await seatHolder(pool, role, { userId: user, seasonId: term.seasonId, termEndsAt: term.endsAt, termFollowsSeason: term.followsSeason, grantedBy: HOLDER })).toMatchObject({ ok: true });
      }
      expect(await q("SELECT season_id FROM org_role_assignments WHERE org_role_id = ? AND ended_at IS NULL", [role]), `${k} is held in the season that closes`).toEqual([{ season_id: CLOSING.id }]);
      await q("UPDATE org_role_assignments SET started_at = ? WHERE org_role_id = ?", [new Date(`${since}T09:00:00Z`), role]);
    }
    const gate = await seatingOf("access");
    await q("INSERT INTO role_access_tasks (id, assignment_id, org_role_id, holder_user_id, item_key, item_label, kind, state) VALUES ('task-gate', ?, ?, ?, 'gate-code', 'The gate code', 'grant', 'done')", [gate.id, HELD.access.role, HELD.access.user]);
    seatingsChanged();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The village moves the closing season's end past the turn, on a day before it, and the roles that follow it move with it. */
  const moveTheEnd = async () => {
    at("2027-11-12T09:00:00Z");
    h.state.seasons = [{ ...CLOSING, endsOn: NEXT.endsOn }, NEXT];
    await restampSeatsToCalendar({ pool, calendar: h.calendar(), now: new Date(), permissionHoldings: () => [], writePermissionTerms: async () => {}, roleName: (id) => id, notify: async () => ({}) });
    seatingsChanged();
  };

  describe("a village that leaves its dates as they are", () => {
    it.each([
      ["the day between", BETWEEN],
      ["the first morning", FIRST],
    ])("%s: three terms are over and say so, the moon's runs on, and only the ended one is asked for its access", async (_day, when) => {
      at(when);
      await watch();
      expect(keysFor("power")).toEqual(["term.endedPowers"]);
      expect(keysFor("access")).toEqual(["term.ended"]);
      expect(keysFor("late")).toEqual(["term.ended"]);
      expect(keysFor("moon")).toEqual([]);
      expect(await asks()).toEqual([`${HELD.access.role}:open`]);
      for (const k of ["power", "access", "late"] as const) {
        const { seat } = await row(k);
        expect(seat, k).toMatchObject({ lapsed: true, termOver: true, termEndsOn: "2027-11-14" });
        // The season's "Carry on", which is the one that still helps, and not the moon's.
        expect(seat, k).not.toHaveProperty("moonAsksOn");
        expect(seat, k).not.toHaveProperty("placeTaken");
      }
      expect((await row("moon")).seat).toMatchObject({ lapsed: false, termOver: false, moonAsksOn: "2027-11-21" });
    });

    it.each([
      ["the day between", BETWEEN],
      ["the first morning", FIRST],
    ])("%s: Carry on is taken after the end, and the yes withdraws the ask to take the access back", async (_day, when) => {
      at(when);
      await watch();
      for (const k of ["power", "access", "late"] as const) {
        const asked = await carryOn(k);
        expect(asked.status, `${k}: ${asked.text}`).toBe(201);
        await adopt(asked.body.id);
      }
      expect(await asks()).toEqual([]);
      // Nor is it asked again while the renewal waits for its first day, or once it is seated.
      at("2027-11-15T21:00:00Z");
      await watch();
      expect(await asks()).toEqual([]);
    });
  });

  describe("a village that moved the closing season's end past the turn", () => {
    beforeEach(moveTheEnd);

    it("the day between: nothing has ended and nothing is asked", async () => {
      at(BETWEEN);
      await watch();
      expect(told).toEqual([]);
      expect(await asks()).toEqual([]);
      for (const k of ["power", "access", "late"] as const) expect((await row(k)).seat, k).toMatchObject({ lapsed: false, termOver: false, termEndsOn: NEXT.endsOn });
    });

    it("the first morning: each is ready to be re-chosen and told so once, nobody hears that a term ended, and no access is asked for", async () => {
      at(FIRST);
      await watch();
      expect(keysFor("power")).toEqual(["term.seasonTurnedPowers"]);
      expect(keysFor("access")).toEqual(["term.seasonTurned"]);
      expect(keysFor("late")).toEqual(["term.seasonTurned"]);
      expect(keysFor("moon")).toEqual([]);
      for (const t of told) expect(`${t.title} ${t.body}`).not.toMatch(/ended|run out/);
      expect(told.find((t) => t.userId === HELD.power.user)!.body).toContain("The powers that come with it are off until it is.");
      expect(await asks()).toEqual([]);
      // The next morning, and the one after: said once.
      const first = told.length;
      for (const day of ["2027-11-16T09:00:00Z", "2027-11-17T09:00:00Z"]) {
        at(day);
        await watch();
      }
      expect(told).toHaveLength(first);
      at(FIRST);
      expect((await row("power")).seat).toMatchObject({ lapsed: true, termOver: false, powersOff: true, termEndsOn: NEXT.endsOn });
      for (const k of ["access", "late"] as const) {
        const { season, seat } = await row(k);
        expect(season).toMatchObject({ id: NEXT.id, begun: true });
        expect(seat, k).toMatchObject({ lapsed: true, termOver: false });
        expect(seat, k).not.toHaveProperty("powersOff");
      }
      expect((await row("moon")).seat).toMatchObject({ lapsed: false, moonAsksOn: "2027-11-21" });
    });

    it.each(["power", "access", "late"] as const)("asked and adopted before the turn (%s), it begins on the first morning as a role of the new season", async (k) => {
      at("2027-11-13T09:00:00Z");
      const asked = await carryOn(k);
      expect(asked.status, asked.text).toBe(201);
      await adopt(asked.body.id);
      // The closing season still holds this day, and will hold the first morning too: the role is the next season's all the same.
      expect(await q("SELECT term_season_id FROM seat_applications WHERE id = ?", [asked.body.id])).toEqual([{ term_season_id: NEXT.id }]);
      at(FIRST);
      // The job that seats them may run after the watch: nobody who has a yes is asked in between.
      await watch();
      expect(keysFor(k)).toEqual([]);
      expect(await seatNow(asked.body.id)).toBe("seated");
      await watch();
      expect(keysFor(k)).toEqual([]);
      const { seat } = await row(k);
      expect(seat).toMatchObject({ lapsed: false, termOver: false, termEndsOn: NEXT.endsOn });
      expect(seat).not.toHaveProperty("powersOff");
    });

    it("an application the version before this one filed under the closing season is seated in the new one", async () => {
      at("2027-11-13T09:00:00Z");
      const asked = await carryOn("power");
      await adopt(asked.body.id);
      await q("UPDATE seat_applications SET term_season_id = ? WHERE id = ?", [CLOSING.id, asked.body.id]);
      at(FIRST);
      expect(await seatNow(asked.body.id)).toBe("seated");
      expect((await row("power")).seat).toMatchObject({ lapsed: false, termEndsOn: NEXT.endsOn });
    });

    it("somebody who has asked to carry on and waits to hear is not asked again on the first morning", async () => {
      at("2027-11-13T09:00:00Z");
      expect((await carryOn("access")).status).toBe(201);
      at(FIRST);
      await watch();
      expect(keysFor("access")).toEqual([]);
      // CONTROL: the others, who have said nothing, are.
      expect(keysFor("late")).toEqual(["term.seasonTurned"]);
    });

    it("the first morning: Carry on is taken, and adopted it begins that day with the access it had", async () => {
      at(FIRST);
      const before = (await seatingOf("access")).id;
      const asked = await carryOn("access");
      expect(asked.status, asked.text).toBe(201);
      await adopt(asked.body.id);
      const now = await seatingOf("access");
      expect(now.id).not.toBe(before);
      expect(now.application_id).toBe(asked.body.id);
      expect(await q("SELECT assignment_id, state FROM role_access_tasks WHERE kind = 'grant'")).toEqual([{ assignment_id: now.id, state: "done" }]);
      await watch();
      expect(keysFor("access")).toEqual([]);
    });
  });

  it("Carry on is taken again after a refusal, on the terms still held", async () => {
    await moveTheEnd();
    at(FIRST);
    const first = await carryOn("access");
    expect(first.status, first.text).toBe(201);
    // CONTROL: while it waits for an answer, a second one is not taken.
    expect((await carryOn("access")).status).toBe(409);
    await q("UPDATE seat_applications SET status = 'not-adopted', decided_at = UTC_TIMESTAMP() WHERE id = ?", [first.body.id]);
    const again = await carryOn("access");
    expect(again.status, again.text).toBe(201);
    await adopt(again.body.id);
    expect((await row("access")).seat).toMatchObject({ lapsed: false, termEndsOn: NEXT.endsOn });
  });

  it("Carry on is taken from somebody who never aligned with their earlier terms, as people who came through the open form begin", async () => {
    const DOOR = "seat-turn-door";
    const first = "sa-00000000000000f1";
    const terms = { seatIds: [DOOR], deliverables: "The door opens on time.", fitStatement: "I like to greet people.", seatSettings: { v: 1, pay: { kind: "honorary" } } };
    PEOPLE["u-door"] = { id: "u-door", name: "Door keeper" };
    await createOrgRole(pool, { id: DOOR, name: "Door keeper", seats: 1 });
    // The open form writes the application for them, and the village says yes before they have aligned with anything.
    at("2027-08-02T09:00:00Z");
    await insertApplication(pool, {
      id: first, candidateUserId: "u-door", proposedBy: "u-door", seatIds: [DOOR], note: null, deliverables: terms.deliverables,
      settings: { v: 1, pay: { kind: "honorary" } }, settingsHash: "0".repeat(64),
      termEndsAt: civilDateInstant(CLOSING.endsOn, "UTC")!, termSeasonId: CLOSING.id, termFollowsSeason: true, startsAt: null, status: "awaiting-holder",
    });
    await adopt(first);
    const theirs = "SELECT COUNT(*) AS n FROM alignments a JOIN seat_applications s ON s.text_id = a.text_id WHERE s.id = ?";
    expect(await q(`${theirs} AND a.user_id = 'u-door'`, [first])).toEqual([{ n: 0 }]);
    // CONTROL: the village's own yes to the same words is on record, so there are words, and one side is missing.
    expect(await q(theirs, [first])).toEqual([{ n: 1 }]);

    await moveTheEnd();
    at(FIRST);
    h.as("u-door");
    const asked = await h.call("POST", "/api/governance/role-applications", { ...terms, seasonId: NEXT.id, supersedesId: first });
    expect(asked.status, asked.text).toBe(201);
    await adopt(asked.body.id);
    expect(await q("SELECT application_id, season_id FROM org_role_assignments WHERE org_role_id = ? AND ended_at IS NULL", [DOOR])).toEqual([{ application_id: asked.body.id, season_id: NEXT.id }]);
  });

  describe("two roles on one agreement, and only one of them carried on", () => {
    const BREAD = "seat-turn-bread";
    const SALT = "seat-turn-salt";
    let agreement: string;
    const ask = (seatIds: string[], over: object = {}) => {
      h.as("u-baker");
      return h.call("POST", "/api/governance/role-applications", { seatIds, deliverables: "Bread each morning.", fitStatement: "I bake.", seatSettings: { v: 1, pay: { kind: "honorary" } }, ...over });
    };
    beforeEach(async () => {
      PEOPLE["u-baker"] = { id: "u-baker", name: "Baker" };
      for (const [id, name] of [[BREAD, "Bread keeper"], [SALT, "Salt keeper"]]) await createOrgRole(pool, { id, name, seats: 1 }).catch(() => undefined);
      at("2027-08-02T09:00:00Z");
      const a = await ask([BREAD, SALT]);
      expect(a.status, a.text).toBe(201);
      await adopt(a.body.id);
      agreement = a.body.id;
    });

    it("is taken where the earlier terms are over by the new first day", async () => {
      at("2027-11-12T09:00:00Z");
      const kept = await ask([BREAD], { seasonId: NEXT.id, supersedesId: agreement });
      expect(kept.status, kept.text).toBe(201);
    });

    it("is refused where they run on past it, or the role left behind would keep the old agreement and its pay alive beside the new one", async () => {
      await moveTheEnd();
      at("2027-11-13T09:00:00Z");
      const kept = await ask([BREAD], { seasonId: NEXT.id, supersedesId: agreement });
      expect(kept.status).toBe(409);
      expect(kept.body).toMatchObject({ code: "seat.earlierTermsStillRun", field: "seatIds" });
      // Both together replace the whole agreement, so nothing of it is left to pay.
      const both = await ask([BREAD, SALT], { seasonId: NEXT.id, supersedesId: agreement });
      expect(both.status, both.text).toBe(201);
      await adopt(both.body.id);
      at(FIRST);
      expect(await seatNow(both.body.id)).toBe("seated");
      expect(await q("SELECT COUNT(*) AS n FROM org_role_assignments WHERE application_id = ? AND ended_at IS NULL", [agreement])).toEqual([{ n: 0 }]);
    });
  });

  it("access taken back while the role waited is to be given again once it is carried on", async () => {
    at(FIRST);
    await watch();
    await q("UPDATE role_access_tasks SET state = 'done' WHERE kind = 'revoke'");
    const asked = await carryOn("access");
    await adopt(asked.body.id);
    const now = await seatingOf("access");
    expect(await q("SELECT assignment_id, state FROM role_access_tasks WHERE kind = 'grant'")).toEqual([{ assignment_id: now.id, state: "open" }]);
  });

  it.each([
    ["the day between", BETWEEN, false, false],
    ["the first morning", FIRST, true, false],
    ["three weeks in", "2027-12-06T09:00:00Z", true, false],
    ["the day before, with the end moved past the turn", BETWEEN, false, true],
    ["the first morning, with two seasons running", FIRST, true, true],
    ["three weeks in, with two seasons running", "2027-12-06T09:00:00Z", true, true],
  ])("%s: a new proposal and the banner are for the season that begins, with none dated after it", async (_day, when, begun, moved) => {
    if (moved) await moveTheEnd();
    at(when);
    // Somebody who holds nothing, so the banner's only reason is the season itself.
    PEOPLE["u-new"] = { id: "u-new", name: "Newly here" };
    h.as("u-new");
    expect((await h.call("GET", `${P}/mine`)).body.nextSeason).toMatchObject({ seasonId: NEXT.id, begun });
    const nudge = (await h.call("GET", `${P}/nudge`)).body;
    expect(nudge).toMatchObject({ show: true, reason: "window-open", heading: begun ? "Propose your roles for this season" : "Propose your roles for next season" });
    const made = await h.call("POST", P, {});
    expect(made.body.proposal.target).toMatchObject({ seasonId: NEXT.id, begun, ended: false });
  });

  it("in its last week a role is offered one Carry on: the moon's where it runs by the moon, the season's where it ends with it", async () => {
    // Two days before the season ends: the role taken up four days ago ends with it, and was offered one more moon as well.
    at("2027-11-12T09:00:00Z");
    expect(await carryOnCardsFor(pool, HELD.late.user, new Date(), LUNAR_CLOCK)).toEqual([]);
    expect((await row("late")).seat).not.toHaveProperty("moonAsksOn");
    at("2027-11-22T09:00:00Z");
    expect((await carryOnCardsFor(pool, HELD.moon.user, new Date(), LUNAR_CLOCK)).map((c) => c.roleName)).toEqual([HELD.moon.name]);
    expect((await row("moon")).seat).toHaveProperty("moonAsksOn");
  });
});
