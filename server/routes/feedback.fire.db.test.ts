/**
 * THE FIRE'S BOARD, ITS ROUTES ON A REAL SCHEMA (docs/FIX_DESK_SPEC.md sections 5.2 and 7; piece 5).
 *
 * Over real HTTP against the feedback routes, the migration applied, a stand-in for the notification spine and the
 * dials held in a map:
 *
 *   - POST /api/admin/feedback/:id/accept: each outcome of acceptFeedback, as a status and one sentence; the red rule
 *     (a founder's press only), with its control; an agent's account and a stranger refused;
 *   - POST /api/admin/feedback/:id/ask: a desk note and a notice; nothing to ask on an anonymous report;
 *   - the PUT's `reply`: kept as a desk note and the notice's body; with none, the stock line exactly as before;
 *   - the PUT's lane correction leaves an admin audit line, from what to what, by whom;
 *   - the GET carries the two dials the board reads.
 */
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dials = new Map<string, string>();
vi.mock("../lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/variables")>();
  return {
    ...real,
    boolVar: (key: string) => (dials.has(key) ? dials.get(key) === "true" : real.boolVar(key)),
    numberVar: (key: string) => (dials.has(key) ? Number(dials.get(key)) : real.numberVar(key)),
    stringVar: (key: string) => (dials.has(key) ? String(dials.get(key)) : real.stringVar(key)),
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register } from "./feedback";
import { feedbackStatusNotice } from "../lib/feedback";

const configured = testDbConfigured();
if (!configured) console.warn("[feedback.fire.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("the Fire's board: the desk's routes, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const notices: any[] = [];
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table

  /** "Bearer member-<id>" signs that member in; an admin is any member whose role is admin or founder, or anyone sending x-admin. */
  function call(p: string, init: { method?: string; as?: string; admin?: boolean; json?: unknown } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.admin) headers["x-admin"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  const accept = (id: string, as: string) => call(`/api/admin/feedback/${id}/accept`, { method: "POST", as, admin: true });
  const ask = (id: string, as: string, body: unknown) => call(`/api/admin/feedback/${id}/ask`, { method: "POST", as, admin: true, json: { body } });
  const put = (id: string, as: string, json: unknown) => call(`/api/admin/feedback/${id}`, { method: "PUT", as, admin: true, json });

  async function report(as: string | undefined, extra: Record<string, unknown> = {}): Promise<string> {
    const r = await call("/api/feedback", {
      method: "POST",
      as,
      json: { kind: "bug", title: "The wall is blank", detail: "The gratitude wall shows nothing after a week.", pageUrl: "https://village.example/wall", ...extra },
    });
    expect(r.status).toBe(200);
    return String((await r.json()).id);
  }
  const row = async (id: string) => (await q("SELECT * FROM `feedback_items` WHERE `id` = ?", [id]))[0];
  const notesOf = async (id: string) => q("SELECT `author_kind`, `author_id`, `body` FROM `feedback_notes` WHERE `feedback_id` = ? ORDER BY `created_at`, `id`", [id]);

  beforeAll(async () => {
    process.env.FRONTEND_URL = "https://village.example";
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const [id, role, agent] of [
      ["m-ana", "member", 0],
      ["m-founder", "founder", 0],
      ["m-admin", "admin", 0],
      ["m-bot", "founder", 1],
    ] as const) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_agent`) VALUES (?,?,?,'x',?,?)", [id, `Name ${id}`, `${id}@examples.invalid`, role, agent]);
    }
    const app = express();
    app.use(express.json());
    register(app, {
      isAdmin: async (req: any) => req.headers["x-admin"] === "1",
      authedUser: async (req: any) => {
        const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
        if (!m) return null;
        return (await q("SELECT `id`, `role` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null;
      },
      getPool: () => pool,
      notify: async (n: any) => {
        notices.push(n);
        return { inserted: true };
      },
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir: path.join(os.tmpdir(), "fixdesk-fire-uploads"),
    } as never);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    delete process.env.FRONTEND_URL;
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    notices.length = 0;
    dials.clear();
    await q("DELETE FROM `feedback_notes` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `health_events` WHERE `entity_type` = 'feedback'");
  });

  describe("POST /api/admin/feedback/:id/accept", () => {
    it("refuses a stranger and an agent's account, and changes nothing", async () => {
      const id = await report("m-ana");
      expect((await call(`/api/admin/feedback/${id}/accept`, { method: "POST" })).status).toBe(401);
      const bot = await accept(id, "m-bot");
      expect(bot.status).toBe(403);
      expect((await bot.json()).reason).toBe("agent_account");
      expect((await row(id)).status).toBe("new");
      expect(notices).toEqual([]);
    });

    it("accepts a waiting report in one press, tells the reporter, and says so", async () => {
      const id = await report("m-ana");
      const res = await accept(id, "m-admin");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true, queued: false, told: 1 });
      const r = await row(id);
      expect([r.status, r.accepted_how, r.accepted_by, r.work_state]).toEqual(["planned", "person", "m-admin", null]);
      expect(notices.map((n) => n.dedupeKey)).toEqual([`feedback:${id}:accepted`]);
    });

    it("queues it as a work order while the fix desk is on", async () => {
      dials.set("feedback.fix_desk", "true");
      const id = await report("m-ana");
      expect(await (await accept(id, "m-admin")).json()).toMatchObject({ success: true, queued: true });
      expect((await row(id)).work_state).toBe("queued");
    });

    it("answers each refusal with a fitting status and one sentence", async () => {
      const id = await report("m-ana");
      await accept(id, "m-admin");
      const again = await accept(id, "m-admin");
      expect(again.status).toBe(409);
      expect(await again.json()).toEqual({ reason: "not_waiting", error: "This report is no longer waiting. Somebody has already moved it." });

      const none = await accept("fb-nope", "m-admin");
      expect(none.status).toBe(404);
      expect((await none.json()).reason).toBe("not_found");

      const root = await report("m-ana");
      const rep = await report("m-ana");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [root, rep]);
      const repeat = await accept(rep, "m-admin");
      expect(repeat.status).toBe(409);
      expect((await repeat.json()).reason).toBe("is_repeat");

      dials.set("feedback.fix_desk", "true");
      dials.set("feedback.fix_desk_day_orders", "0");
      const capped = await report("m-ana");
      const cap = await accept(capped, "m-admin");
      expect(cap.status).toBe(409);
      expect(await cap.json()).toMatchObject({ reason: "day_cap" });
      expect((await row(capped)).status).toBe("new");
    });

    it("accepts a red report only on a founder's press (403 for anyone else), and the control: the same press lands once it is yellow", async () => {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judge_lane` = 'red' WHERE `id` = ?", [id]);
      const admin = await accept(id, "m-admin");
      expect(admin.status).toBe(403);
      expect(await admin.json()).toEqual({ reason: "red_needs_founder", error: "A red report is accepted only by a founder." });
      expect((await row(id)).status).toBe("new");
      // Control: the very same admin press on the same report lands the moment it is not red, so the 403 above is the red rule.
      await q("UPDATE `feedback_items` SET `judge_lane` = 'yellow' WHERE `id` = ?", [id]);
      expect((await accept(id, "m-admin")).status).toBe(200);

      const red2 = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judge_lane` = 'red' WHERE `id` = ?", [red2]);
      expect((await accept(red2, "m-founder")).status).toBe(200);
      expect((await row(red2)).accepted_by).toBe("m-founder");
    });

    it("writes an admin audit line for the acceptance", async () => {
      const id = await report("m-ana");
      await accept(id, "m-admin");
      await new Promise((r) => setTimeout(r, 50));
      const ev = await q("SELECT `text`, `actor_user_id`, `audience` FROM `health_events` WHERE `entity_ref` = ? AND `text` LIKE 'feedback:accepted%'", [id]);
      expect(ev).toEqual([{ text: "feedback:accepted:planned", actor_user_id: "m-admin", audience: "admin" }]);
    });
  });

  describe("POST /api/admin/feedback/:id/ask", () => {
    it("writes a desk note on the report and tells its reporter", async () => {
      const id = await report("m-ana");
      const res = await ask(id, "m-admin", "Which week was it?");
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ success: true, told: 1 });
      expect(await notesOf(id)).toEqual([{ author_kind: "desk", author_id: "m-admin", body: "Which week was it?" }]);
      expect(notices[0]).toMatchObject({ userId: "m-ana", body: "Which week was it?", dedupeKey: `feedback:${id}:ask:${body.noteId}` });
    });

    it("refuses an empty question, an anonymous report, an agent and a stranger", async () => {
      const id = await report("m-ana");
      expect((await ask(id, "m-admin", "   ")).status).toBe(400);
      const anon = await report(undefined);
      const a = await ask(anon, "m-admin", "Which week?");
      expect(a.status).toBe(409);
      expect((await a.json()).reason).toBe("anonymous");
      expect((await ask(id, "m-bot", "Which week?")).status).toBe(403);
      expect((await call(`/api/admin/feedback/${id}/ask`, { method: "POST", json: { body: "x" } })).status).toBe(401);
      expect(await notesOf(id)).toEqual([]);
      expect(notices).toEqual([]);
    });
  });

  describe("the PUT's sentence with a decline", () => {
    it("keeps the desk's sentence as a note and sends it in place of the stock line", async () => {
      const id = await report("m-ana");
      const res = await put(id, "m-admin", { status: "declined", reply: "We are keeping the wall as it is this season." });
      expect(await res.json()).toEqual({ success: true, notified: true, noted: true });
      expect((await row(id)).status).toBe("declined");
      expect(await notesOf(id)).toEqual([{ author_kind: "desk", author_id: "m-admin", body: "We are keeping the wall as it is this season." }]);
      expect(notices.map((n) => n.body)).toEqual(["We are keeping the wall as it is this season."]);
    });

    it("with no sentence, behaves exactly as before: the stock line and no note", async () => {
      const id = await report("m-ana");
      expect(await (await put(id, "m-admin", { status: "declined" })).json()).toEqual({ success: true, notified: true });
      expect(notices.map((n) => n.body)).toEqual([feedbackStatusNotice("declined", "bug")!.line]);
      expect(await notesOf(id)).toEqual([]);
    });

    it("refuses a sentence with any other status, and a sentence that is not words", async () => {
      const id = await report("m-ana");
      expect((await put(id, "m-admin", { status: "planned", reply: "Lovely." })).status).toBe(400);
      expect((await put(id, "m-admin", { status: "declined", reply: 42 })).status).toBe(400);
      expect((await row(id)).status).toBe("new");
      expect(await notesOf(id)).toEqual([]);
    });
  });

  describe("the PUT's corrected lane leaves a trace", () => {
    it("records from what to what, by whom, in the admin trail, and nothing when the lane did not change", async () => {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judge_lane` = 'green' WHERE `id` = ?", [id]);
      expect((await put(id, "m-admin", { judgeLane: "yellow" })).status).toBe(200);
      expect((await put(id, "m-admin", { judgeLane: "yellow" })).status).toBe(200);
      expect((await put(id, "m-admin", { workBrief: "Fix the wall." })).status).toBe(200);
      await new Promise((r) => setTimeout(r, 50));
      const ev = await q("SELECT `text`, `actor_user_id`, `audience` FROM `health_events` WHERE `entity_ref` = ? AND `text` LIKE 'feedback:lane:%'", [id]);
      expect(ev).toEqual([{ text: "feedback:lane:green->yellow:The wall is blank", actor_user_id: "m-admin", audience: "admin" }]);
    });
  });

  it("the GET carries the two dials the board reads", async () => {
    await report("m-ana");
    const off = await (await call("/api/admin/feedback", { admin: true })).json();
    expect(off.desk).toEqual({ on: false, greenLane: "hold" });
    dials.set("feedback.fix_desk", "true");
    dials.set("feedback.green_lane", "auto");
    const on = await (await call("/api/admin/feedback", { admin: true })).json();
    expect(on.desk).toEqual({ on: true, greenLane: "auto" });
  });
});
