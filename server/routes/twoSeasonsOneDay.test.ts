/**
 * WHICH SEASON A ROLE BELONGS TO when the calendar is not one season after the other, over real HTTP and a real schema,
 * with the clock held.
 *
 * A village may let the season that closes run on past the first day of the next one, so that nobody's role ends before
 * it is renewed. From that day two seasons hold the calendar, and the newer is the one that runs. A role asked for before
 * that day and starting on it was filed under the older one, which was still running when it was asked for: seated on the
 * first morning, it was at once "ready to be re-chosen", with the powers it carries off. And where a day lies between two
 * seasons, a proposal sent on that day was refused at the last press, because no season ran.
 *
 * Every name and date is made up. `Date` alone is held: the database keeps its own clock.
 */
import type mysql from "mysql2/promise";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { createOrgRole, listOrgAssignments } from "../lib/orgChart";
import { seatFromApplication } from "../lib/seatApplicationCloser";
import { harness, HOLDER, OWNER, P } from "../testkit/roleProposalHarness";

const configured = testDbConfigured();
if (!configured) console.warn("[twoSeasonsOneDay] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const CLOSING = { id: "s-closing", name: "The closing season", startsOn: "2027-08-02", endsOn: "2027-11-14", goals: [] };
const NEXT = { id: "s-next", name: "The next season", startsOn: "2027-11-15", endsOn: "2028-02-13", goals: [] };
/** The closing season runs on to the next one's end, beside it. */
const BOTH = [{ ...CLOSING, endsOn: NEXT.endsOn }, NEXT];
const ROLE = "seat-two-seasons";
const FIRST_MORNING = "2027-11-15T09:00:00Z";

describe.skipIf(!configured)("the season a role belongs to is the one that runs on its first day", () => {
  const h = harness({ byCalendar: true });
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const at = (when: string) => vi.setSystemTime(new Date(when));
  const now = () => ({ now: new Date(), lapse: { ...h.lapse(), now: new Date() }, calendar: h.calendar() });

  /** A proposal for the season being planned, sent the way the page sends it, then adopted. Its application's id. */
  const proposed = async (): Promise<string> => {
    h.as(OWNER);
    const made = await h.call("POST", P, {});
    expect(made.body.proposal.target, made.text).toMatchObject({ seasonId: NEXT.id });
    const id = made.body.proposal.id;
    await h.call("PUT", `${P}/${id}`, { roles: [{ roleId: ROLE }], season: { aim: "The bell rings on time.", seasonalGoals: [{ title: "A new rope" }] } });
    const sent = await h.call("POST", `${P}/${id}/submit`);
    expect(sent.status, sent.text).toBe(201);
    h.as(HOLDER);
    const adopted = await h.call("POST", `/api/governance/role-applications/${sent.body.id}/adopt`);
    expect(adopted.body.status, adopted.text).toBe("adopted");
    return sent.body.id;
  };
  const termOf = async (id: string) => (await q("SELECT term_season_id AS season, term_follows_season AS follows FROM seat_applications WHERE id = ?", [id]))[0];
  /** What the hourly job does once the day has come, and what the chart then says of the role. */
  const seated = async (id: string) => {
    expect((await seatFromApplication(pool, id, now())).outcome.kind).toBe("seated");
    const held = (await listOrgAssignments(pool, { ...h.lapse(), now: new Date() })).filter((a) => a.orgRoleId === ROLE && a.applicationId === id);
    return held.map((a) => ({ season: a.seasonId, lapsed: a.lapsed }));
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    h.state.pool = () => pool;
    await h.start();
    await createOrgRole(pool, { id: ROLE, name: "Bell keeper", seats: 1 });
  });
  afterAll(async () => {
    await h.stop();
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const t of ["org_role_assignments", "seat_applications", "role_proposals"]) await q(`DELETE FROM ${t}`);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sent before the turn while the closing season runs on past it, a role is the next season's, and is not up again on its first morning", async () => {
    h.state.seasons = BOTH;
    at("2027-11-12T09:00:00Z");
    const id = await proposed();
    expect(await termOf(id)).toMatchObject({ season: NEXT.id, follows: 1 });
    at(FIRST_MORNING);
    expect(await seated(id)).toEqual([{ season: NEXT.id, lapsed: false }]);
  });

  it("one filed under the closing season before this was right is seated in the season that runs", async () => {
    h.state.seasons = BOTH;
    at("2027-11-12T09:00:00Z");
    const id = await proposed();
    await q("UPDATE seat_applications SET term_season_id = ? WHERE id = ?", [CLOSING.id, id]);
    at(FIRST_MORNING);
    expect(await seated(id)).toEqual([{ season: NEXT.id, lapsed: false }]);
  });

  it("on a day between two seasons, a proposal for the one that begins next morning is taken", async () => {
    h.state.seasons = [CLOSING, NEXT];
    at("2027-11-14T09:00:00Z");
    const id = await proposed();
    expect(await termOf(id)).toMatchObject({ season: NEXT.id, follows: 1 });
    at(FIRST_MORNING);
    expect(await seated(id)).toEqual([{ season: NEXT.id, lapsed: false }]);
  });

  it("CONTROL: a role that starts well inside the closing season is the closing season's, and is up again when the next one runs", async () => {
    h.state.seasons = BOTH;
    at("2027-08-20T09:00:00Z");
    h.as(OWNER);
    const asked = await h.call("POST", "/api/governance/role-applications", {
      seatIds: [ROLE],
      deliverables: "The bell rung for every meal.",
      fitStatement: "I live beside it.",
      seatSettings: { v: 1, pay: { kind: "honorary" } },
    });
    h.as(HOLDER);
    expect((await h.call("POST", `/api/governance/role-applications/${asked.body.id}/adopt`)).body, asked.text).toMatchObject({ status: "adopted", seated: 1 });
    expect(await termOf(asked.body.id)).toMatchObject({ season: CLOSING.id });
    at(FIRST_MORNING);
    const held = await listOrgAssignments(pool, { ...h.lapse(), now: new Date() });
    expect(held.filter((a) => a.orgRoleId === ROLE)).toMatchObject([{ seasonId: CLOSING.id, lapsed: true }]);
  });
});
