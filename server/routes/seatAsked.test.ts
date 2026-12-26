/**
 * WHAT THE FORM IS TOLD ABOUT SOMEBODY ASKED FOR AGAIN, AND WHAT THE DOOR REFUSES (server/routes/powerHands.ts,
 * `registerSeatVote`), with the reads handed in and a clock that stands still. The two make one reading, so each case asks
 * both. A vote that is really opened, carried and landed is in server/steward.routes.e2e.test.ts.
 */
import type { Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import type { SeatAsked } from "../../shared/seatAgain";
import { civilDateInstant, type CalendarSeason } from "../../shared/seatTerms";
import { registerSeatVote } from "./powerHands";

const ZONE = "America/Costa_Rica";
const WINTER: CalendarSeason = { id: "winter", startsOn: "2026-12-21", endsOn: "2027-03-21" };
const SPRING: CalendarSeason = { id: "spring", startsOn: "2027-03-21", endsOn: "2027-06-20" };
const SUMMER: CalendarSeason = { id: "summer", startsOn: "2027-06-20", endsOn: "2027-09-22" };
const until = (day: string) => (civilDateInstant(day, ZONE) as Date).toISOString();

// A vote opened on 20 February lasts seven days and takes effect at the new moon of 8 March.
beforeEach(() => { vi.useFakeTimers({ now: new Date("2027-02-20T18:00:00Z"), toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

function door(place: { roleId: string; userId: string; termEndsAt?: string | null } | null, over: { seasons?: CalendarSeason[]; current?: string | null; asked?: string[]; mayOpen?: boolean; ready?: boolean } = {}) {
  const routes = new Map<string, (req: any, res: any) => Promise<unknown>>();
  const app = { get: (at: string, h: any) => routes.set(`GET ${at}`, h), post: (at: string, h: any) => routes.set(`POST ${at}`, h) } as unknown as Express;
  const people: Record<string, any> = { "u-sol": { id: "u-sol", name: "Sol Amery", email: "sol@example.test" } };
  const openSeatVote = registerSeatVote(app, {
    authedUser: async () => ({ id: "u-rhoda", name: "Rhoda Vane" }),
    capabilityCtx: async () => ({}),
    members: { byId: async (id: string) => people[id.toLowerCase()] ?? null },
    firstName: (name: string) => String(name).split(" ")[0],
    stageOf: async () => "member",
    getPool: () => ({ query: async () => [(over.asked ?? []).map((ref) => ({ id: "bal-9", subject_ref: ref }))] }),
    rolesRepo: { all: () => [{ id: "steward", name: "Steward", capabilities: ["steward.veto"] }, { id: "keepers", name: "Garden Keepers", capabilities: [] }] },
    loadRoleHolders: () => (place ? [place] : []),
    refuseUnlessMemberMayOpen: async (_req: unknown, res: any) => { if (over.mayOpen !== false) return false; res.status(403).json({ error: "not yours" }); return true; },
    // Asked after `cannot` and before the end that was picked: a door that gets here has refused nothing the form would show.
    roleBallotSetup: async () => ({ tokenProblem: over.ready ? null : "the door got past every refusal about the days" }),
    roleConsequences: () => [],
    seatCalendar: () => ({ seasons: over.seasons ?? [WINTER, SPRING, SUMMER], currentSeasonId: over.current === undefined ? "winter" : over.current, timezone: ZONE }),
    landingDeps: () => ({ vetoHours: () => 72, nextBoundaryAfter: (after: Date) => LUNAR_CLOCK.nextBoundaryAfter(after) }),
  } as any);
  return {
    async form(roleId: string, termEndsOn = "", userId = "u-sol"): Promise<{ status: number; json: SeatAsked }> {
      const out = { status: 200, json: null as any };
      const res = { status(s: number) { out.status = s; return res; }, json(b: unknown) { out.json = b; return res; } };
      await routes.get("GET /api/governance/role-seats/asked")!({ query: { userId, roleId, termEndsOn } }, res);
      return out;
    },
    open: (roleId: string, termEndsOn?: string) => openSeatVote({ userId: "u-sol", roleId, reason: "Sol has kept this going through the winter, and nobody had to ask twice.", termEndsOn, openedBy: { id: "u-rhoda", name: "Rhoda Vane" } } as any),
  };
}
const steward = (day: string | null) => ({ roleId: "steward", userId: "u-sol", termEndsAt: day ? until(day) : null });
const PAST_THE_DAYS = { ok: false, status: 409, body: { error: "the door got past every refusal about the days" } };

describe("a steward whose place ends with the season", () => {
  it("is asked for the season that comes next, from the day their place ends", async () => {
    const d = door(steward("2027-03-21"));
    expect((await d.form("steward")).json).toEqual({
      again: { name: "Sol", roleName: "Steward", sitsUntil: "2027-03-21", endedOn: null, from: "2027-03-21", until: "2027-06-20", gap: false },
      underWay: null, problem: null,
    });
    expect(await d.open("steward")).toEqual(PAST_THE_DAYS);
  });

  it("once voted in for it, is not asked for the season after that until it has begun", async () => {
    const words = "Sol is voted in until 2027-06-20 already. A steward role lasts one season at a time, so open this vote once that season has begun.";
    const d = door(steward("2027-06-20"));
    expect((await d.form("steward")).json.problem).toEqual({ error: words, code: "power.stewardVotedInAlready", values: { firstName: "Sol", endsOn: "2027-06-20" } });
    expect(await d.open("steward")).toMatchObject({ ok: false, status: 409, body: { code: "power.stewardVotedInAlready", error: words } });
    // The season has turned: spring runs, and summer is the next.
    const spring = door(steward("2027-06-20"), { current: "spring" });
    expect((await spring.form("steward")).json).toMatchObject({ again: { from: "2027-06-20", until: "2027-09-22" }, problem: null });
    expect(await spring.open("steward")).toEqual(PAST_THE_DAYS);
  });

  it("cannot be asked for while no next season is on the calendar, and both say what mends it", async () => {
    const d = door(steward("2027-03-21"), { seasons: [WINTER] });
    const said = (await d.form("steward")).json;
    expect(said.again, "the place they have is still said").toMatchObject({ sitsUntil: "2027-03-21", until: null });
    expect(said.problem).toEqual({ error: "A steward role lasts one season, and the season after this one is not set yet. Add it in Admin first, then open this vote.", code: "power.stewardNextSeasonNotSet" });
    expect(await d.open("steward")).toMatchObject({ status: 409, body: { code: "power.stewardNextSeasonNotSet" } });
  });
});

describe("the days, whoever it is", () => {
  it("a place that ends before a vote can take effect: from the day it does, with nobody in between", async () => {
    expect((await door(steward("2027-02-27")).form("steward")).json.again).toEqual({ name: "Sol", roleName: "Steward", sitsUntil: "2027-02-27", endedOn: null, from: "2027-03-08", until: "2027-03-21", gap: true });
  });

  it("a place that has ended: the day it did, and from when the vote would give it again", async () => {
    expect((await door(steward("2027-02-10")).form("steward")).json.again).toEqual({ name: "Sol", roleName: "Steward", sitsUntil: null, endedOn: "2027-02-10", from: "2027-03-08", until: "2027-03-21", gap: false });
  });

  it("any other group may be asked for as long as the village likes, and an end that is no later is mended by another day", async () => {
    const d = door({ roleId: "keepers", userId: "u-sol", termEndsAt: until("2027-06-20") });
    expect((await d.form("keepers", "2028-01-10")).json).toMatchObject({ again: { from: "2027-06-20", until: "2028-01-10" }, problem: null });
    expect(await d.open("keepers", "2028-01-10")).toEqual(PAST_THE_DAYS);
    expect((await d.form("keepers", "2027-05-01")).json, "the form asks for another day where it is picked").toMatchObject({ again: { sitsUntil: "2027-06-20", until: null }, problem: null });
    const ready = door({ roleId: "keepers", userId: "u-sol", termEndsAt: until("2027-06-20") }, { ready: true });
    expect(await ready.open("keepers", "2027-05-01")).toMatchObject({ status: 409, body: { code: "power.sitsUntilNameLaterEnd", endsOn: "2027-06-20" } });
  });

  it("a place with no end leaves the village nothing to decide, and the form says so before anything is written", async () => {
    const d = door({ roleId: "keepers", userId: "u-sol", termEndsAt: null });
    expect((await d.form("keepers")).json).toMatchObject({ again: null, problem: { code: "power.alreadySitsThereNothingVillage" } });
    expect(await d.open("keepers")).toMatchObject({ status: 409, body: { code: "power.alreadySitsThereNothingVillage" } });
  });
});

describe("who is told, and about whom", () => {
  it("only somebody who may open such a vote", async () => {
    const no = await door(steward("2027-03-21"), { mayOpen: false }).form("steward");
    expect([no.status, no.json]).toEqual([403, { error: "not yours" }]);
  });

  it("nothing is said about somebody who has no place there, nobody at all, or a role that is not there", async () => {
    const nothing = { again: null, underWay: null, problem: null };
    expect((await door(null).form("steward")).json).toEqual(nothing);
    expect((await door(steward("2027-03-21")).form("steward", "", "u-nobody")).json).toEqual(nothing);
    expect((await door(steward("2027-03-21")).form("no-such-role")).json).toEqual(nothing);
  });

  it("goes by the id that was found, however the request wrote it", async () => {
    const said = (await door(steward("2027-03-21"), { asked: ["u-sol@steward"] }).form("steward", "", " U-SOL ")).json;
    expect(said.again?.sitsUntil).toBe("2027-03-21");
    expect(said.underWay, "the vote that runs about this very place").toBe("bal-9");
  });
});
