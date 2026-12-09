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
import { MY_CYCLE_ROUTE, type MyCycleResponse } from "../../shared/myCycle";
import { register } from "./moonRecaps";
import { moonOf } from "../lib/moonRecap";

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
  return async () => {
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = { status(c: number) { out.status = c; return res; }, json(b: unknown) { out.body = b; return res; } };
    await handlers.get(`GET ${MY_CYCLE_ROUTE}`)!({ params: {}, query: {}, body: {} }, res);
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
});
