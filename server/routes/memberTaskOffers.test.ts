/**
 * OFFERS ON A MEMBER'S BOARD (drizzle/0461): an offered task waits apart from
 * the list until the member accepts it, says where it came from, and one left
 * unanswered goes back to its role as that circle's agenda item, never onto a
 * person.
 *
 * The first block needs no database. The second runs against a real scratch
 * schema. Every person, role and call here is invented.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import type { MemberTaskRow } from "../repos/memberTasks";
import { agendaItemFor, returnUnclaimedOffers, UNCLAIMED_LEAD } from "../lib/memberTaskOffers";
import { goalWords, listOut, register } from "./memberTasks";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;

function collect() {
  const handlers = new Map<string, Handler>();
  const record = (method: string) => (p: string, handler: Handler) => handlers.set(`${method} ${p}`, handler);
  return { app: { get: record("GET"), post: record("POST"), put: record("PUT"), patch: record("PATCH"), delete: record("DELETE"), use: () => {} } as any, handlers };
}

const call = async (handlers: Map<string, Handler>, key: string, req: any = {}) => {
  const handler = handlers.get(key);
  if (!handler) throw new Error(`no handler registered for ${key}`);
  const out: { status: number; body: any } = { status: 200, body: undefined };
  const res: any = { status(code: number) { out.status = code; return res; }, json(body: unknown) { out.body = body; return res; } };
  await handler({ params: {}, body: {}, query: {}, ...req }, res);
  return out;
};

const SEASONS = { current: null, timezone: "America/Costa_Rica", seasons: [{ id: "s-next", goals: [{ id: "g-water", text: "Wells drilled and water flowing" }, { id: "g-blank", text: " " }] }] };

const deps = (pool: any, who: () => string | null) => ({
  authedUser: async () => (who() ? { id: who() } : null),
  getPool: () => pool,
  overLimit: async () => false,
  timeZone: () => "America/Costa_Rica",
  isAdmin: async () => who() === "m-steward",
  adminActor: () => (who() === "m-steward" ? { id: "m-steward" } : null),
  seasonState: () => SEASONS,
});

const row = (id: string, over: Partial<MemberTaskRow> = {}): MemberTaskRow => ({
  id, userId: "m-wren", title: `Task ${id}`, privateDetail: null, tier: "priority", horizon: null, dueOn: null, minutes: null,
  status: "open", removeReason: null, pinned: false, memberPinned: false, source: "sera", externalId: `x-${id}`, importBatch: null,
  memberEdited: false, confidence: null, requestedBy: null, seraRoleId: null, notNowCount: 0, offerState: null, offeredAt: null,
  origin: { kind: null, ref: null, quote: null, date: null, seasonGoalId: null, roleId: null },
  version: 1, createdOn: "2026-12-07", doneAt: null, removedAt: null, updatedAt: null, ...over,
});

describe("offers without a database", () => {
  it("keeps an open offer out of the ranked list and out of the counts", () => {
    const out = listOut([row("a"), row("b", { offerState: "offered" }), row("c", { offerState: "accepted" })], "2026-12-07", "balanced");
    expect(out.offers.map((t) => t.id)).toEqual(["b"]);
    expect(out.open.map((t) => t.id).sort()).toEqual(["a", "c"]);
    expect(out.counts.today + out.counts.week + out.counts.later + out.counts.hidden).toBe(2);
  });

  it("never offers a returned task back for restoring", () => {
    const out = listOut([row("r", { status: "removed", offerState: "returned" }), row("s", { status: "removed" })], "2026-12-07", "balanced");
    expect(out.removed.map((t) => t.id)).toEqual(["s"]);
  });

  it("names the call's day and the season goal on the card", () => {
    const goals = goalWords(SEASONS);
    expect(goals.has("g-blank")).toBe(false);
    const out = listOut([row("o", { offerState: "offered", origin: { kind: "call", ref: "mtg-1", quote: "Wren will chase the drilling quote", date: "2026-12-07", seasonGoalId: "g-water", roleId: "r-water" } })], "2026-12-07", "balanced", goals);
    expect(out.offers[0].origin).toMatchObject({
      line: "From Monday's call (7 Dec 2026), serves: Wells drilled and water flowing",
      quote: "Wren will chase the drilling quote",
      goal: "Wells drilled and water flowing",
    });
  });

  it("writes the agenda item as the village's, with the role and the words said", () => {
    const item = agendaItemFor({ title: "Chase the drilling quote", quote: "Wren will chase it", originDate: "2026-12-07" }, { name: "Water Steward", circleId: "c-land" });
    expect(item).toMatchObject({ circleId: "c-land", label: "Water Steward", title: `${UNCLAIMED_LEAD}Chase the drilling quote` });
    expect(item.note).toContain("It belongs to Water Steward.");
    expect(item.note).toContain('Said on Monday 7 Dec 2026: "Wren will chase it"');
    // No role: an item for no circle in particular.
    expect(agendaItemFor({ title: "x", quote: null, originDate: null }, null)).toMatchObject({ circleId: null, label: "" });
  });

  it("has an accept door that refuses a stranger", async () => {
    const c = collect();
    register(c.app, deps(null, () => null));
    expect((await call(c.handlers, "POST /api/member-tasks/me/:id/accept", { params: { id: "x" } })).status).toBe(401);
  });
});

const configured = testDbConfigured();

describe.skipIf(!configured)("offers against a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let whoami: string | null = null;
  let handlers: Map<string, Handler>;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `handle`) VALUES (?,?,?,'x',?)", ["m-wren", "Wren Alder", "wren@example.test", "wren"]); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO `circles` (`id`, `name`, `aliases`, `is_example`) VALUES ('c-land', 'Land circle', '[]', 0)"); // module-review-ok: fixture SQL against the S5 scratch schema
    await q("INSERT INTO `org_roles` (`id`, `circle_id`, `name`, `active`, `is_example`) VALUES ('r-water', 'c-land', 'Water Steward', 1, 0)"); // module-review-ok: fixture SQL against the S5 scratch schema
    const c = collect();
    register(c.app, deps(pool, () => whoami));
    handlers = c.handlers;
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    whoami = "m-wren";
    for (const t of ["member_tasks", "member_task_events", "member_task_access", "member_task_import_queue", "sera_person_links", "live_session_library", "live_session_library_sources"]) {
      await q(`DELETE FROM \`${t}\``); // module-review-ok: fixture SQL against the S5 scratch schema
    }
  });

  const proposed = { tasks: [
    { id: "s-1", title: "Chase the drilling quote", priority: "High", status: "Proposed", owner_id: "own-wren", role_id: "r-water",
      source_meeting_id: "mtg-1207", meeting_date: "2026-12-07", source_quote: "Wren will chase the drilling quote", season_goal_id: "g-water" },
    { id: "s-2", title: "Book the potluck", priority: "Low", status: "Open", owner_id: "own-wren" },
  ] };

  const importAll = async () => {
    whoami = "m-steward";
    const r = await call(handlers, "POST /api/admin/member-tasks/import", { body: { userId: "m-wren", seraOwnerId: "own-wren", answer: proposed, dryRun: false } });
    whoami = "m-wren";
    return r;
  };

  it("lands a proposed task as an offer with its source, and only Accept puts it on the list", async () => {
    expect((await importAll()).body.created).toBe(2);
    const list = (await call(handlers, "GET /api/member-tasks/me")).body;
    expect(list.offers).toHaveLength(1);
    expect(list.open.map((t: any) => t.title)).toEqual(["Book the potluck"]);
    const offer = list.offers[0];
    expect(offer.origin).toMatchObject({ kind: "meeting", date: "2026-12-07", roleId: "r-water", quote: "Wren will chase the drilling quote" });
    expect(offer.origin.line).toBe("From Monday's meeting (7 Dec 2026), serves: Wells drilled and water flowing");

    const ok = await call(handlers, "POST /api/member-tasks/me/:id/accept", { params: { id: offer.id }, body: { version: offer.version } });
    expect(ok.status).toBe(200);
    expect(ok.body.task.offered).toBe(false);
    // Accepting twice, or at an old version, is a conflict: one press, one answer.
    expect((await call(handlers, "POST /api/member-tasks/me/:id/accept", { params: { id: offer.id }, body: { version: offer.version } })).status).toBe(409);
    const after = (await call(handlers, "GET /api/member-tasks/me")).body;
    expect(after.offers).toHaveLength(0);
    expect(after.open.map((t: any) => t.title).sort()).toEqual(["Book the potluck", "Chase the drilling quote"]);
  });

  it("later leaves it offered", async () => {
    await importAll();
    const offer = (await call(handlers, "GET /api/member-tasks/me")).body.offers[0];
    expect((await call(handlers, "POST /api/member-tasks/me/:id/not-now", { params: { id: offer.id } })).status).toBe(200);
    expect((await call(handlers, "GET /api/member-tasks/me")).body.offers).toHaveLength(1);
  });

  it("sends an unanswered offer back to its role's circle agenda, once, and never back onto the board", async () => {
    await importAll();
    const offer = (await call(handlers, "GET /api/member-tasks/me")).body.offers[0];
    // Too young: nothing moves.
    expect(await returnUnclaimedOffers(pool, { days: 14 })).toBe("no offers due back");
    await q("UPDATE `member_tasks` SET `offered_at` = NOW() - INTERVAL 15 DAY WHERE `id` = ?", [offer.id]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await returnUnclaimedOffers(pool, { days: 14 })).toBe("1 of 1 offer(s) back with their role");

    const [task] = await q("SELECT `status`, `offer_state`, `remove_reason` FROM `member_tasks` WHERE `id` = ?", [offer.id]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(task).toMatchObject({ status: "removed", offer_state: "returned", remove_reason: "unclaimed" });
    const items = await q("SELECT l.`circle_id`, l.`title`, l.`brought_by_no`, l.`status`, s.`kind`, s.`label` FROM `live_session_library` l JOIN `live_session_library_sources` s ON s.`library_id` = l.`id`"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ circle_id: "c-land", title: `${UNCLAIMED_LEAD}Chase the drilling quote`, brought_by_no: 0, status: "waiting", kind: "unclaimed_task", label: "Water Steward" });

    // A second run adds nothing, and the member cannot restore it onto their board.
    expect(await returnUnclaimedOffers(pool, { days: 14 })).toBe("no offers due back");
    expect(await q("SELECT `id` FROM `live_session_library`")).toHaveLength(1); // module-review-ok: fixture SQL against the S5 scratch schema
    const list = (await call(handlers, "GET /api/member-tasks/me")).body;
    expect(list.removed).toHaveLength(0);
    const [v] = await q("SELECT `version` FROM `member_tasks` WHERE `id` = ?", [offer.id]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect((await call(handlers, "POST /api/member-tasks/me/:id/undo", { params: { id: offer.id }, body: { version: v.version } })).status).toBe(409);
  });

  it("lets an Accept made in time win over the sweep", async () => {
    await importAll();
    const offer = (await call(handlers, "GET /api/member-tasks/me")).body.offers[0];
    await q("UPDATE `member_tasks` SET `offered_at` = NOW() - INTERVAL 15 DAY WHERE `id` = ?", [offer.id]); // module-review-ok: fixture SQL against the S5 scratch schema
    await call(handlers, "POST /api/member-tasks/me/:id/accept", { params: { id: offer.id }, body: { version: offer.version } });
    expect(await returnUnclaimedOffers(pool, { days: 14 })).toBe("no offers due back");
    expect(await q("SELECT `id` FROM `live_session_library`")).toEqual([]); // module-review-ok: fixture SQL against the S5 scratch schema
  });
});
