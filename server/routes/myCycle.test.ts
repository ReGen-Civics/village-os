/**
 * GET /api/me/cycle, the moon popover's one read (shared/myCycle.ts): signed in, own data only. The season half
 * stands with the moon review module off; with it on, the open moon, the next, the review and its deep link come
 * from the same functions My moon uses.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type mysql from "mysql2/promise";

const lifecycle = vi.hoisted(() => ({ moonReview: "off" as string }));
vi.mock("../lib/modules", async (orig) => ({
  ...(await orig<typeof import("../lib/modules")>()),
  effectiveLifecycle: (id: string) => (id === "moon-review" ? lifecycle.moonReview : "off"),
}));

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { MOON_ROUTES, type MyMoonResponse } from "../../shared/moonRecap";
import { MY_CYCLE_ROUTE, type MyCycleResponse } from "../../shared/myCycle";
import { insertApplication } from "../repos/seatApplications";
import { register } from "./moonRecaps";
import { moonOf } from "../lib/moonRecap";
import { pathFor } from "../lib/pathFacts";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;
const TZ = "America/Costa_Rica";
const SEASONS = [
  { id: "s1", name: "First Season", startsOn: "2026-09-21", endsOn: "2027-03-20" },
  { id: "s2", name: "Second Season", startsOn: "2027-03-21", endsOn: "2027-06-20" },
];

function mount(pool: any, who: () => string | null) {
  const handlers = new Map<string, Handler>();
  const record = (method: string) => (p: string, h: Handler) => handlers.set(`${method} ${p}`, h);
  const app = { get: record("GET"), post: record("POST"), put: record("PUT"), patch: record("PATCH"), delete: record("DELETE"), use: () => undefined } as any;
  register(app, {
    authedUser: async () => (who() ? { id: who() } : null),
    getPool: () => pool,
    overLimit: async () => false,
    seasonState: () => ({ current: SEASONS[0], seasons: SEASONS, timezone: TZ }),
    lapseContext: () => ({ currentSeasonId: null, cadence: "never" }),
    members: { byId: async (id: string) => ({ id, name: id }) } as any,
    notify: async () => ({}) as any,
    cashKeyHolders: async () => [],
    keyHolders: async () => [],
    mayAct: async () => ({ ok: false, reachedPast: false, villageHolds: true, source: "test", message: "No." }) as any,
  } as any);
  return async (path: string = MY_CYCLE_ROUTE) => {
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = { status(c: number) { out.status = c; return res; }, json(b: unknown) { out.body = b; return res; } };
    await handlers.get(`GET ${path}`)!({ params: {}, query: {}, body: {} }, res);
    return out;
  };
}

describe("GET /api/me/cycle without a database", () => {
  it("answers 401 to a stranger", async () => {
    lifecycle.moonReview = "off";
    expect((await mount(null, () => null)()).status).toBe(401);
  });

  it("draws the season with the module off: its review window in the last week, and the season after it", async () => {
    lifecycle.moonReview = "off";
    const out = await mount(null, () => "m-wren")();
    expect(out.status).toBe(200);
    const body = out.body as MyCycleResponse;
    expect(body.moon).toBeNull();
    expect(body.past).toEqual([]);
    expect(body.season?.review).toEqual({ opensOn: "2027-03-13", dueOn: "2027-03-20" });
    expect(body.season?.upcoming?.name).toBe("Second Season");
  });
});

describe.skipIf(!testDbConfigured())("GET /api/me/cycle against a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await pool.query("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `handle`) VALUES ('m-wren','Wren Alder','wren@example.test','x','wren')"); // module-review-ok: fixture SQL against the S5 scratch schema
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("names the open moon and the next, the review's days and a link straight into the moon", async () => {
    lifecycle.moonReview = "members";
    const out = await mount(pool, () => "m-wren")();
    expect(out.status).toBe(200);
    const moon = (out.body as MyCycleResponse).moon!;
    expect(moon).not.toBeNull();
    expect(moon.cycleId).toBe(LUNAR_CLOCK.boundsFor(new Date(Date.parse(`${(out.body as MyCycleResponse).today}T23:59:00-06:00`))).id);
    expect(moon.firstDay <= (out.body as MyCycleResponse).today && (out.body as MyCycleResponse).today <= moon.lastDay).toBe(true);
    expect(moon.next.firstDay > moon.lastDay).toBe(true);
    // The review's days are the moon's own, the same function My moon reads (moonOf, no moved days in this village).
    const ref = moonOf(LUNAR_CLOCK.boundsFor(new Date(`${moon.firstDay}T23:59:00-06:00`)), TZ).ref;
    expect([moon.sendBy, moon.endOfMoonFriday, moon.halfwayDay]).toEqual([ref.sendBy, ref.endOfMoonFriday, ref.halfwayDay]);
    expect(moon.href).toBe(`/profile?moon=${moon.cycleId}#my-moon`);
    expect(moon.review.status).toBeNull();
    // No role's terms carry money for this member, so there is no invoice date to keep.
    expect(moon.invoice).toBeNull();
  });

  /** The moon of 10 October to 8 November 2026 is walked through on the 6th, and the one after it on 4 December. */
  it("somebody who starts once the walkthrough has come: a moon with paid days of theirs asks them, and without pay the next one does; My moon, the popover and their path say the same", async () => {
    lifecycle.moonReview = "members";
    const read = mount(pool, () => "m-wren");
    const { sendBy } = moonOf(LUNAR_CLOCK.boundsFor(new Date("2026-10-20T12:00:00Z")), TZ).ref;
    await pool.query("INSERT INTO `org_roles` (`id`, `name`, `accountabilities`) VALUES ('r-water', 'Water keeper', '[]')"); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`, `started_at`) VALUES ('a-wren', 'r-water', 'member', 'm-wren', 'm-wren', '2026-11-07 15:00:00')"); // module-review-ok: fixture SQL against the S5 scratch schema
    await insertApplication(pool, {
      id: "sa-00000000000000c1", candidateUserId: "m-wren", proposedBy: "m-wren", seatIds: ["r-water"], note: null, deliverables: null,
      settings: { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 300000, per: "moon" } } as any, settingsHash: "0".repeat(64),
      termEndsAt: new Date("2027-03-20T06:00:00Z"), termSeasonId: "s1", termFollowsSeason: true, startsAt: null, status: "adopted",
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-07T18:00:00Z"));
      const both = async () => {
        const page = (await read(MOON_ROUTES.myMoon)).body as MyMoonResponse;
        const moon = ((await read()).body as MyCycleResponse).moon!;
        expect(moon.cycleId, "one moon, in both").toBe(page.moon.cycleId);
        const path = await pathFor({ pool, now: new Date(), timeZone: TZ, clock: LUNAR_CLOCK, role: "user", founderPowerStands: false, member: { trained: true, joining: null, claims: [], budget: { remaining: 0, total: 0 } }, commitment: "Love Letter" }, "m-wren");
        const steps = [path, ...path.also].map((a) => a.state);
        return { firstRecapOn: page.firstRecapOn, paidDays: page.invoice?.lines.map((l) => l.daysHeld) ?? null, asks: moon.asks, invoiceDue: moon.invoice?.dueOn ?? null, path: [steps.includes("recap-due"), path.dates.first_recap ?? null] };
      };
      expect(await both(), "no pay").toEqual({ firstRecapOn: "2026-12-04", paidDays: null, asks: false, invoiceDue: null, path: [false, null] });
      await pool.query("UPDATE `org_role_assignments` SET `application_id` = 'sa-00000000000000c1' WHERE `id` = 'a-wren'"); // module-review-ok: fixture SQL against the S5 scratch schema
      // The 7th and the 8th are on this moon's invoice, and on no later one.
      expect(await both(), "paid").toEqual({ firstRecapOn: "2026-11-06", paidDays: [2], asks: true, invoiceDue: sendBy, path: [true, sendBy] });
    } finally {
      vi.useRealTimers();
    }
  });
});
