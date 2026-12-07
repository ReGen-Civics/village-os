/**
 * WHO HELPED, ON A REAL SCHEMA (docs/FIX_DESK_SPEC.md section 7a, the tracking half): every column counted right for a
 * small seeded village, the unsigned reports in one bucket that names nobody, the server's order, admins only (never a
 * power holder, never an agent's account), and every report counted, past the 300 the board reads.
 */
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register } from "./feedback";
import { ROUTE_POWERS } from "../lib/operatorRoutes";

const configured = testDbConfigured();
if (!configured) console.warn("[feedback.helpers.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("who helped: GET /api/admin/feedback/helpers", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table
  const call = (as?: string, admin = false) =>
    fetch(`${base}/api/admin/feedback/helpers`, { headers: { ...(as ? { authorization: `Bearer member-${as}` } : {}), ...(admin ? { "x-admin": "1" } : {}) } }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  let seq = 0;
  async function add(r: Record<string, unknown>): Promise<string> {
    const id = String(r.id ?? `fb-h-${++seq}`);
    const cols = { kind: "bug", title: `Report ${id}`, detail: "Words", fingerprint: id, may_relay: 0, status: "new", submitted_by: null, ...r, id };
    const keys = Object.keys(cols);
    await q(`INSERT INTO \`feedback_items\` (${keys.map((k) => `\`${k}\``).join(",")}) VALUES (${keys.map(() => "?").join(",")})`, keys.map((k) => (cols as any)[k]));
    return id;
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const [id, role, agent] of [["m-ana", "member", 0], ["m-ben", "member", 0], ["m-cy", "member", 0], ["m-dee", "member", 0], ["m-admin", "admin", 0], ["m-bot", "founder", 1]] as const) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_agent`) VALUES (?,?,?,'x',?,?)", [id, `Name ${id}`, `${id}@examples.invalid`, role, agent]);
    }
    const app = express();
    app.use(express.json());
    register(app, {
      isAdmin: async (req: any) => req.headers["x-admin"] === "1",
      authedUser: async (req: any) => {
        const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
        return m ? ((await q("SELECT `id`, `role` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null) : null;
      },
      getPool: () => pool,
      notify: async () => ({ inserted: true }),
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir: path.join(os.tmpdir(), "fixdesk-helpers-uploads"),
    } as never);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Ana's report was accepted, then went live, and she said it is fixed.
    const live = await add({ id: "root-live", submitted_by: "m-ana", status: "done", work_state: "live", reporter_verdict: "fixed", created_at: "2026-11-01 10:00:00" });
    // Ben said the same thing later (a repeat of a live root, "not yet"), and one of his was declined.
    await add({ submitted_by: "m-ben", duplicate_of: live, reporter_verdict: "not_fixed", created_at: "2026-11-02 10:00:00" });
    await add({ submitted_by: "m-ben", status: "declined", created_at: "2026-11-20 10:00:00" });
    // Cy's report was accepted and is being built; another of Cy's repeats a root nobody has accepted yet.
    await add({ submitted_by: "m-cy", status: "planned", work_state: "queued", created_at: "2026-11-03 10:00:00" });
    const waiting = await add({ id: "root-waiting", submitted_by: "m-ana", status: "new", created_at: "2026-11-04 10:00:00" });
    await add({ submitted_by: "m-cy", duplicate_of: waiting, created_at: "2026-11-05 10:00:00" });
    // A report nobody signed.
    await add({ status: "planned", created_at: "2026-11-06 10:00:00" });
    // Dee sent more than the board's 300 on her own; every one is counted.
    for (let i = 0; i < 320; i++) await add({ submitted_by: "m-dee", created_at: "2026-10-01 10:00:00" });
  }, 240_000);

  afterAll(async () => {
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
  });

  it("counts each column for each person, the unsigned bucket last, in the server's order", async () => {
    const res = await call("m-admin", true);
    expect(res.status).toBe(200);
    const { people } = await res.json();
    const row = (userId: string | null) => people.find((p: any) => p.userId === userId);
    expect(row("m-ana")).toMatchObject({ name: "Name m-ana", sent: 2, accepted: 1, live: 1, confirmed: 1, alsoReported: 0, declined: 0 });
    expect(row("m-ben")).toMatchObject({ sent: 2, accepted: 0, live: 0, confirmed: 0, alsoReported: 1, declined: 1 });
    expect(row("m-cy")).toMatchObject({ sent: 2, accepted: 1, live: 0, confirmed: 0, alsoReported: 0, declined: 0 });
    expect(row(null)).toMatchObject({ name: null, sent: 1, accepted: 1, live: 0 });
    expect(Date.parse(row("m-ben").lastAt)).toBeGreaterThan(Date.parse(row("m-ana").lastAt));
    // Live, then accepted, then also reported, then name; the reports nobody signed name nobody and come last.
    expect(people.map((p: any) => p.userId)).toEqual(["m-ana", "m-cy", "m-ben", "m-dee", null]);
  });

  it("reads every report, never only the newest 300", async () => {
    const { people } = await (await call("m-admin", true)).json();
    expect(people.find((p: any) => p.userId === "m-dee").sent).toBe(320);
    expect(people.reduce((s: number, p: any) => s + p.sent, 0)).toBe(327);
  });

  it("is an admin's alone: a stranger and a member are refused, an agent's account too, and no power opens it", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("m-ana")).status).toBe(401);
    const bot = await call("m-bot", true);
    expect(bot.status).toBe(403);
    expect((await bot.json()).reason).toBe("agent_account");
    expect(Object.keys(ROUTE_POWERS).some((k) => k.includes("/api/admin/feedback/helpers"))).toBe(false);
  });

  it("writes nothing", async () => {
    const before = await q("SELECT COUNT(*) AS n, SUM(`status` = 'new') AS fresh FROM `feedback_items`");
    await call("m-admin", true);
    expect(await q("SELECT COUNT(*) AS n, SUM(`status` = 'new') AS fresh FROM `feedback_items`")).toEqual(before);
  });
});
