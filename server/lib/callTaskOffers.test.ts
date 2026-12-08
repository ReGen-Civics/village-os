/**
 * A CALL'S TASK BECOMES AN OFFER: once a person accepts a task a call
 * suggested, every holder of its role is offered it with the call's day and
 * words; the first holder to accept takes it for the role; a role nobody
 * holds gets an agenda item, never a person; and unanswered copies make ONE
 * agenda item between them.
 *
 * Every person, role and call here is invented.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { agendaRef, returnUnclaimedOffers, UNCLAIMED_LEAD } from "./memberTaskOffers";
import { offerCallTask } from "./callTaskOffers";
import { register } from "../routes/memberTasks";

describe("the agenda key for a call's offers", () => {
  it("is the call task for a call's copies, and the board row for anything else", () => {
    expect(agendaRef({ id: "mt-1", source: "call", externalId: "ct-9" })).toBe("ct-9");
    expect(agendaRef({ id: "mt-1", source: "sera", externalId: "s-1" })).toBe("mt-1");
    expect(agendaRef({ id: "mt-1", source: "call", externalId: null })).toBe("mt-1");
  });
});

const configured = testDbConfigured();
const TZ = "America/Costa_Rica";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;

describe.skipIf(!configured)("a call's task offered to its role, against a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let whoami: string | null = null;
  const handlers = new Map<string, Handler>();
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const call = async (key: string, req: any) => {
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = { status(c: number) { out.status = c; return res; }, json(b: unknown) { out.body = b; return res; } };
    await handlers.get(key)!({ params: {}, body: {}, query: {}, ...req }, res);
    return out;
  };
  const boardOf = async (uid: string) => {
    whoami = uid;
    return (await call("GET /api/member-tasks/me", {})).body;
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const [id, name, handle] of [["m-wren", "Wren Alder", "wren"], ["m-ash", "Ash Reed", "ash"]]) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `handle`) VALUES (?,?,?,'x',?)", [id, name, `${handle}@example.test`, handle]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    await q("INSERT INTO `circles` (`id`, `name`, `aliases`, `is_example`) VALUES ('c-land', 'Land circle', '[]', 0)"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO `org_roles` (`id`, `circle_id`, `name`, `active`, `is_example`) VALUES ('r-water', 'c-land', 'Water Steward', 1, 0), ('r-empty', 'c-land', 'Seed Keeper', 1, 0)"); // module-review-ok: fixture SQL against the S5 scratch schema
    for (const uid of ["m-wren", "m-ash"]) {
      await q("INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`, `is_example`) VALUES (?,?,'member',?,?,0)", [`ora-${uid}`, "r-water", uid, uid]); // module-review-ok: fixture SQL against the S5 scratch schema
    }
    await q("INSERT INTO recordings (id, source, title, status, created_at) VALUES ('rec-1', 'manual', 'Monday call', 'published', '2026-12-07 17:00:00')"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO call_syntheses (id, recording_id, ai_body, body, model, is_example) VALUES ('syn-1', 'rec-1', 'x', 'x', 'test-model', 0)"); // module-review-ok: fixture SQL against the S5 scratch schema
    const app = { get: (p: string, h: Handler) => handlers.set(`GET ${p}`, h), post: (p: string, h: Handler) => handlers.set(`POST ${p}`, h), put: () => {}, patch: () => {}, delete: () => {}, use: () => {} } as any;
    register(app, {
      authedUser: async () => (whoami ? { id: whoami } : null), getPool: () => pool as any, overLimit: async () => false,
      timeZone: () => TZ, isAdmin: async () => false, adminActor: () => null,
    } as any);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    for (const t of ["member_tasks", "member_task_events", "call_tasks", "live_session_library", "live_session_library_sources"]) {
      await q(`DELETE FROM \`${t}\``); // module-review-ok: fixture SQL against the S5 scratch schema
    }
  });

  const task = async (id: string, roleId: string | null, status = "accepted") =>
    q("INSERT INTO call_tasks (id, synthesis_id, description, quote, timestamp_ms, role_id, status) VALUES (?, 'syn-1', 'Get three drilling quotes', 'we need three quotes before the 18th', 61000, ?, ?)", [id, roleId, status]); // module-review-ok: fixture SQL against the S5 scratch schema

  it("offers an accepted task to every holder, with the call's day and words, and only once", async () => {
    await task("ct-1", "r-water");
    expect(await offerCallTask(pool, "ct-1", { timeZone: TZ })).toEqual({ offered: 2, toAgenda: false });
    expect(await offerCallTask(pool, "ct-1", { timeZone: TZ })).toEqual({ offered: 0, toAgenda: false });
    const wren = await boardOf("m-wren");
    expect(wren.offers).toHaveLength(1);
    expect(wren.open).toHaveLength(0);
    expect(wren.offers[0]).toMatchObject({ title: "Get three drilling quotes", source: "call", offered: true });
    expect(wren.offers[0].origin).toMatchObject({ kind: "call", date: "2026-12-07", quote: "we need three quotes before the 18th", roleId: "r-water", line: "From Monday's call (7 Dec 2026)" });
  });

  it("offers nothing for a task nobody accepted", async () => {
    await task("ct-2", "r-water", "suggested");
    expect(await offerCallTask(pool, "ct-2", { timeZone: TZ })).toEqual({ offered: 0, toAgenda: false });
    expect(await q("SELECT `id` FROM `member_tasks`")).toEqual([]); // module-review-ok: fixture SQL against the S5 scratch schema
  });

  it("lets the first holder to accept take it for the role, and closes the other copy", async () => {
    await task("ct-3", "r-water");
    await offerCallTask(pool, "ct-3", { timeZone: TZ });
    const offer = (await boardOf("m-ash")).offers[0];
    expect((await call("POST /api/member-tasks/me/:id/accept", { params: { id: offer.id }, body: { version: offer.version } })).status).toBe(200);
    const ash = await boardOf("m-ash");
    expect(ash.open.map((t: any) => t.title)).toEqual(["Get three drilling quotes"]);
    expect(ash.open[0].reasons).toContain("from_call");
    const wren = await boardOf("m-wren");
    expect(wren.offers).toHaveLength(0);
    expect(wren.removed).toHaveLength(0);
    const [row] = await q("SELECT `offer_state`, `remove_reason` FROM `member_tasks` WHERE `user_id` = 'm-wren'"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(row).toMatchObject({ offer_state: "taken", remove_reason: "taken" });
  });

  it("puts a task for a role nobody holds on its circle's agenda, never on a person", async () => {
    await task("ct-4", "r-empty");
    expect(await offerCallTask(pool, "ct-4", { timeZone: TZ })).toEqual({ offered: 0, toAgenda: true });
    expect(await offerCallTask(pool, "ct-4", { timeZone: TZ })).toEqual({ offered: 0, toAgenda: false });
    expect(await q("SELECT `id` FROM `member_tasks`")).toEqual([]); // module-review-ok: fixture SQL against the S5 scratch schema
    const items = await q("SELECT l.`circle_id`, l.`title`, l.`brought_by_no`, s.`kind`, s.`ref`, s.`label` FROM `live_session_library` l JOIN `live_session_library_sources` s ON s.`library_id` = l.`id`"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(items).toEqual([{ circle_id: "c-land", title: `${UNCLAIMED_LEAD}Get three drilling quotes`, brought_by_no: 0, kind: "unclaimed_task", ref: "ct-4", label: "Seed Keeper" }]);
  });

  it("makes one agenda item when no holder answers in time", async () => {
    await task("ct-5", "r-water");
    await offerCallTask(pool, "ct-5", { timeZone: TZ });
    await q("UPDATE `member_tasks` SET `offered_at` = NOW() - INTERVAL 15 DAY"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await returnUnclaimedOffers(pool, { days: 14 })).toBe("2 of 2 offer(s) back with their role");
    const items = await q("SELECT s.`ref` FROM `live_session_library_sources` s"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(items).toEqual([{ ref: "ct-5" }]);
  });
});
