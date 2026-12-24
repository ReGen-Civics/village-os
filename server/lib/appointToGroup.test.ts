/**
 * WHAT APPOINTING SOMEBODY DOES WHEN THEY MAY HAVE A PLACE THERE ALREADY (server/lib/appointToGroup.ts).
 *
 * The rule alone, with a clock and a store of its own. The same door over real HTTP, with the power used afterwards, is
 * server/adminGroupSeat.routes.e2e.test.ts.
 */
import type { Pool } from "mysql2/promise";
import { describe, expect, it, vi } from "vitest";
import { civilDateInstant, type SeatTerm } from "../../shared/seatTerms";
import { appointmentFor, appointToGroup, seatByVote, type AppointDeps, type PlaceRow } from "./appointToGroup";

const ZONE = "America/Costa_Rica";
const NOW = new Date("2030-01-10T18:00:00Z");
const at = (day: string) => civilDateInstant(day, ZONE) as Date;
const until = (day: string): SeatTerm => ({ ok: true, endsAt: at(day), endsOn: day, seasonId: "s-now", followsSeason: false, caution: null });
const NO_SEASON: SeatTerm = { ok: false, code: "no_season", error: "No season is running." };

const place = (endsOn: string | null): PlaceRow => ({
  id: "rh-first", roleId: "g-keepers", userId: "u-ana", grantedBy: "u-first", grantedAt: "2029-10-01T06:00:00.000Z",
  termEndsAt: endsOn ? at(endsOn).toISOString() : null, seasonId: "s-before", termFollowsSeason: true,
});
const press = (held: PlaceRow | undefined, day: string | null, more: { insteadOf?: string | null; mayEndSooner?: boolean; term?: SeatTerm } = {}) =>
  appointmentFor(held, {
    id: "rh-new", roleId: "g-keepers", userId: "u-ana", by: "u-now", now: NOW, timezone: ZONE,
    term: more.term ?? until(day ?? "2030-03-20"), dayNamed: day !== null,
    insteadOf: "insteadOf" in more ? more.insteadOf : undefined, mayEndSooner: more.mayEndSooner ?? true,
  });

describe("nobody there, or a place that has ended", () => {
  it("gives a place to somebody who had none", () => {
    expect(press(undefined, null)).toMatchObject({ did: "appointed", row: { id: "rh-new", roleId: "g-keepers", userId: "u-ana", grantedBy: "u-now", grantedAt: NOW.toISOString(), termEndsAt: at("2030-03-20").toISOString(), seasonId: "s-now" } });
  });

  it("puts a new place in the stead of one that has ended, from its very last moment on", () => {
    const held = place("2030-01-03");
    expect(press(held, null)).toMatchObject({ did: "again", before: held, row: { id: "rh-new", grantedBy: "u-now", termEndsAt: at("2030-03-20").toISOString(), seasonId: "s-now", termFollowsSeason: false } });
    const thisMoment = { ...held, termEndsAt: NOW.toISOString() };
    expect(press(thisMoment, null).did, "the end is the first moment without the power").toBe("again");
    expect(press({ ...held, termEndsAt: new Date(NOW.getTime() + 1000).toISOString() }, null).did, "control: one second before it, the place still runs").toBe("holds");
  });

  it("gives no place without an end: the calendar's own sentence comes back", () => {
    expect(press(undefined, null, { term: NO_SEASON })).toEqual({ did: "noTerm", code: "no_season", error: "No season is running." });
    expect(press(place("2030-01-03"), null, { term: NO_SEASON }).did).toBe("noTerm");
  });
});

describe("a place that still runs", () => {
  const held = place("2030-02-01");

  it("is said to run, on a day the calendar could give nobody a new one too", () => {
    expect(press(held, null)).toEqual({ did: "holds", row: held });
    expect(press(held, null, { term: NO_SEASON })).toEqual({ did: "holds", row: held });
    expect(press(held, "2030-02-01"), "the day it ends on already").toEqual({ did: "holds", row: held });
  });

  it("moves its end only on a yes that names the end it has now", () => {
    expect(press(held, "2030-04-01")).toEqual({ did: "ask", row: held });
    expect(press(held, "2030-04-01", { insteadOf: "2030-02-15" }).did, "somebody else moved it meanwhile").toBe("ask");
    expect(press(held, "2030-04-01", { insteadOf: null }).did, "no end at all is not what it has").toBe("ask");
    const moved = press(held, "2030-04-01", { insteadOf: "2030-02-01" });
    expect(moved).toMatchObject({ did: "moved", before: held });
    expect(moved.did === "moved" && moved.row, "given by the same person on the same day, with an id that is warned about its new end").toEqual({ ...held, id: "rh-new", termEndsAt: at("2030-04-01").toISOString(), seasonId: "s-now", termFollowsSeason: false });
  });

  it("a place with no end is given one the same way", () => {
    const open = place(null);
    expect(press(open, null)).toEqual({ did: "holds", row: open });
    expect(press(open, "2030-04-01").did).toBe("ask");
    expect(press(open, "2030-04-01", { insteadOf: "2030-02-01" }).did).toBe("ask");
    expect(press(open, "2030-04-01", { insteadOf: null }).did).toBe("moved");
  });

  it("ends no sooner by the hand of somebody who may not take a person out, whatever they say yes to", () => {
    const decider = { mayEndSooner: false };
    expect(press(held, "2030-01-20", decider)).toEqual({ did: "adminOnly", row: held });
    expect(press(held, "2030-01-20", { ...decider, insteadOf: "2030-02-01" }).did).toBe("adminOnly");
    expect(press(place(null), "2030-04-01", { ...decider, insteadOf: null }).did, "every day is sooner than no end").toBe("adminOnly");
    expect(press(held, "2030-04-01", { ...decider, insteadOf: "2030-02-01" }).did).toBe("moved");
  });
});

describe("the act, with its store", () => {
  const TODAY = new Date();
  const inDays = (n: number) => new Date(TODAY.getTime() + n * 864e5).toISOString().slice(0, 10);

  /** A store in memory with one lock, as the route's own is, and a list of what was said to anybody. */
  const village = (rows: PlaceRow[], write?: (next: PlaceRow[]) => Promise<void>) => {
    const said: string[] = [];
    let table = rows;
    let queue: Promise<unknown> = Promise.resolve();
    const deps: AppointDeps<PlaceRow> = {
      pool: { query: vi.fn(async () => [[], []]) } as unknown as Pool,
      calendar: { seasons: [{ id: "s-now", startsOn: inDays(-30), endsOn: inDays(60) }], currentSeasonId: "s-now", timezone: "UTC" },
      places: () => table.map((r) => ({ ...r })),
      write: write ?? (async (next) => { await new Promise((r) => setTimeout(r, 5)); table = next; }),
      lock: <T,>(fn: () => Promise<T>) => { const run = queue.then(fn); queue = run.catch(() => undefined); return run; },
      addActivity: (_kind, text) => said.push(text),
      notify: async (n) => said.push(n.title),
    };
    return { deps, said, rows: () => table };
  };
  const ask = (day: string | undefined, more = {}) => ({ role: { id: "g-keepers", name: "Garden Keepers" }, member: { id: "u-ana", firstName: "Ana" }, by: "u-now", mayEndSooner: true, requestedEndsOn: day, capAtSeasonEnd: false, insteadOf: undefined, ...more });
  const endedPlace = (): PlaceRow => ({ ...place(null), termEndsAt: new Date(TODAY.getTime() - 864e5).toISOString() });

  it("two who press at once leave one row, and the second is told the first one's day", async () => {
    const v = village([endedPlace(), { ...place(null), id: "rh-ben", userId: "u-ben" }]);
    const [first, second] = await Promise.all([appointToGroup(v.deps, ask(inDays(20))), appointToGroup(v.deps, ask(inDays(40)))]);
    expect(first).toMatchObject({ status: 200, body: { did: "again", endsOn: inDays(20), holders: 2 } });
    expect(second).toMatchObject({ status: 409, body: { did: "ask", endsOn: inDays(20), confirmWith: "insteadOf", error: `Ana already holds Garden Keepers, until ${inDays(20)}. Nothing has changed.` } });
    expect(v.rows().filter((r) => r.userId === "u-ana")).toHaveLength(1);
    expect(v.rows().find((r) => r.userId === "u-ben"), "nobody else's place is touched").toMatchObject({ id: "rh-ben" });
    expect(v.said).toEqual(["Ana joined the Garden Keepers", "You were appointed to the Garden Keepers"]);
  });

  it("is never a success when nothing was written, and says nothing to anybody else", async () => {
    const running = { ...place(null), termEndsAt: new Date("2037-01-01T00:00:00Z").toISOString() };
    const v = village([running]);
    const said = [];
    for (const a of [ask(undefined), ask(inDays(20)), ask(inDays(20), { mayEndSooner: false })]) said.push(await appointToGroup(v.deps, a));
    expect(said.map((s) => [s.status, s.body.error])).toEqual([
      [409, "Ana already holds Garden Keepers, until 2037-01-01. Nothing has changed. To change that, pick another end date."],
      [409, "Ana already holds Garden Keepers, until 2037-01-01. Nothing has changed."],
      [403, "Ana holds Garden Keepers longer than that, and ending a place sooner is an admin act. Nothing has changed."],
    ]);
    expect(v.said).toEqual([]);
    expect(v.rows()).toEqual([running]);
    expect(v.deps.pool.query, "no line in the audit or the history either").not.toHaveBeenCalled();
  });

  it("a write that failed is never announced", async () => {
    const v = village([endedPlace()], async () => { throw new Error("the table is away"); });
    await expect(appointToGroup(v.deps, ask(undefined))).rejects.toThrow("the table is away");
    expect(v.said).toEqual([]);
    expect(v.deps.pool.query).not.toHaveBeenCalled();
  });

  it("the place stands when the history cannot be written", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const v = village([endedPlace()]);
    v.deps.pool.query = vi.fn(async (sql: unknown) => { if (String(sql).includes("role_holder_terms")) throw new Error("away"); return [[], []]; }) as never;
    expect(await appointToGroup(v.deps, ask(undefined))).toMatchObject({ status: 200, body: { did: "again" } });
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  });

  describe("a vote of the village that carried", () => {
    const vote = (day: string) => ({ roleId: "g-keepers", userId: "u-ana", ballotId: "bal-1", term: { endsAt: new Date(`${day}T00:00:00Z`), endsOn: day, seasonId: "s-now", followsSeason: false } });
    const running = (days: number): PlaceRow => ({ ...place(null), termEndsAt: new Date(`${inDays(days)}T00:00:00Z`).toISOString() });

    it("gives a place to somebody who has none, and again to somebody whose place has ended, held by the vote", async () => {
      for (const rows of [[], [endedPlace()]]) {
        const v = village(rows);
        const seated = await seatByVote(v.deps, vote(inDays(40)));
        expect(seated).toMatchObject({ endsOn: inDays(40), wrote: { userId: "u-ana", grantedBy: "bal-1" } });
        expect(v.rows(), "one row for each person and group").toEqual([seated.wrote]);
      }
    });

    it("gives a place that still runs the later end, and it is the vote's from then on", async () => {
      const v = village([running(10)]);
      expect(await seatByVote(v.deps, vote(inDays(40)))).toMatchObject({ endsOn: inDays(40), wrote: { grantedBy: "bal-1", grantedAt: place(null).grantedAt } });
      expect(v.rows()).toHaveLength(1);
    });

    it("never makes a place shorter, and answers the day they really sit until", async () => {
      for (const [row, until] of [[running(90), inDays(90)], [running(40), inDays(40)], [place(null), null]] as const) {
        const v = village([row]);
        expect(await seatByVote(v.deps, vote(inDays(40)))).toEqual({ wrote: null, endsOn: until });
        expect(v.rows()).toEqual([row]);
        expect(v.deps.pool.query, "and writes no term either").not.toHaveBeenCalled();
      }
    });
  });
});
