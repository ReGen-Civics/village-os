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
  function call(p: string, init: { method?: string; as?: string; admin?: boolean; json?: unknown; connector?: boolean } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.admin) headers["x-admin"] = "1";
    if (init.connector) headers["x-village-connector"] = "1";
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
      // Sorted first: with the desk on, an unsorted report is a founder's to accept (the red rule binds it, below).
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'yellow' WHERE `id` = ?", [id]);
      expect(await (await accept(id, "m-admin")).json()).toMatchObject({ success: true, queued: true });
      expect((await row(id)).work_state).toBe("queued");
    });

    it("answers each refusal with a fitting status and one sentence", async () => {
      const id = await report("m-ana");
      await accept(id, "m-admin");
      const again = await accept(id, "m-admin");
      expect(again.status).toBe(409);
      expect(await again.json()).toEqual({ reason: "not_waiting", error: "This report is no longer waiting. Somebody has already moved it.", code: "feedback.reportNoLongerWaitingSomebody" });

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
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'yellow' WHERE `id` = ?", [capped]);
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
      expect(await admin.json()).toEqual({ reason: "red_needs_founder", error: "A red report is accepted only by a founder.", code: "feedback.redReportAcceptedOnlyFounderSpbp" });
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
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'green' WHERE `id` = ?", [id]);
      expect((await put(id, "m-admin", { judgeLane: "yellow" })).status).toBe(200);
      expect((await put(id, "m-admin", { judgeLane: "yellow" })).status).toBe(200);
      expect((await put(id, "m-admin", { workBrief: "Fix the wall." })).status).toBe(200);
      await new Promise((r) => setTimeout(r, 50));
      const ev = await q("SELECT `text`, `actor_user_id`, `audience` FROM `health_events` WHERE `entity_ref` = ? AND `text` LIKE 'feedback:lane:%'", [id]);
      expect(ev).toEqual([{ text: "feedback:lane:green->yellow:The wall is blank", actor_user_id: "m-admin", audience: "admin" }]);
    });
  });

  describe("the PUT's red rule: a red report moves to planned only on a founder's press", () => {
    it("refuses any other admin with 403 and changes nothing; a founder's press lands", async () => {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judge_lane` = 'red' WHERE `id` = ?", [id]);
      const no = await put(id, "m-admin", { status: "planned" });
      expect(no.status).toBe(403);
      expect(await no.json()).toMatchObject({ reason: "red_needs_founder" });
      expect((await row(id)).status).toBe("new");
      expect(notices).toEqual([]);
      // An agent's account holding the founder role is no founder.
      expect((await put(id, "m-bot", { status: "planned" })).status).toBe(403);
      // Raising the lane to red in the same press counts as red.
      const other = await report("m-ana");
      expect((await put(other, "m-admin", { status: "planned", judgeLane: "red" })).status).toBe(403);
      expect([(await row(other)).status, (await row(other)).judge_lane]).toEqual(["new", null]);
      // Control: the same admin press on a yellow report lands, so the 403 above is the red rule.
      await q("UPDATE `feedback_items` SET `judge_lane` = 'yellow' WHERE `id` = ?", [other]);
      expect((await put(other, "m-admin", { status: "planned" })).status).toBe(200);
      expect((await put(id, "m-founder", { status: "planned" })).status).toBe(200);
      expect((await row(id)).status).toBe("planned");
    });
  });

  describe("POST /api/admin/feedback/:id/requeue: build it again", () => {
    const requeue = (id: string, as: string) => call(`/api/admin/feedback/${id}/requeue`, { method: "POST", as, admin: true });
    async function cameBack(state: "reopened" | "gave_up", status = "planned", lane: string | null = "yellow"): Promise<string> {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `status` = ?, `work_state` = ?, `work_ref` = 'owner/repo#7', `judge_lane` = ?, `accepted_how` = 'person', `accepted_at` = NOW() - INTERVAL 3 DAY WHERE `id` = ?", [status, state, lane, id]);
      return id;
    }

    it("puts a reopened report back in the queue in one press, clears the old pull request, and tells the reporters", async () => {
      dials.set("feedback.fix_desk", "true");
      const id = await cameBack("reopened");
      const rep = await report("m-ana");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [id, rep]);
      const res = await requeue(id, "m-admin");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true, queued: true, told: 2 });
      const r = await row(id);
      expect([r.status, r.work_state, r.work_ref, r.accepted_how, r.accepted_by]).toEqual(["planned", "queued", null, "person", "m-admin"]);
      expect(notices.map((n) => n.title)).toEqual(["We are having another go at this: The wall is blank", "We are having another go at this: The wall is blank"]);
      // The body does not say the title again (the live test of 1.4.48: the card read the same sentence twice).
      expect(notices[0].body).toBe("You will hear here when it is live, and you can say then whether it is fixed.");
      expect(notices[0].dedupeKey).toMatch(new RegExp(`^feedback:${id}:again:`));
      // A second press finds nothing to build again, and rings nobody.
      const again = await requeue(id, "m-admin");
      expect(again.status).toBe(409);
      expect((await again.json()).reason).toBe("not_back");
      expect(notices).toHaveLength(2);
    });

    it("takes the shape a builder's give-up leaves (status seen, work state gave_up), and planned with gave_up", async () => {
      dials.set("feedback.fix_desk", "true");
      const seen = await cameBack("gave_up", "seen");
      expect((await requeue(seen, "m-admin")).status).toBe(200);
      expect([(await row(seen)).status, (await row(seen)).work_state]).toEqual(["planned", "queued"]);
      const planned = await cameBack("gave_up");
      expect((await requeue(planned, "m-admin")).status).toBe(200);
    });

    it("refuses what did not come back, with the state guard's control", async () => {
      dials.set("feedback.fix_desk", "true");
      const fresh = await report("m-ana");
      const queued = await cameBack("reopened");
      await q("UPDATE `feedback_items` SET `work_state` = 'queued' WHERE `id` = ?", [queued]);
      const live = await cameBack("reopened");
      await q("UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live' WHERE `id` = ?", [live]);
      for (const id of [fresh, queued, live]) {
        const r = await requeue(id, "m-admin");
        expect(r.status, id).toBe(409);
        expect((await r.json()).reason).toBe("not_back");
      }
      expect((await row(fresh)).status).toBe("new");
      expect((await row(live)).status).toBe("done");
      // Control: the very same row lands the moment it has the came-back shape.
      await q("UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'reopened' WHERE `id` = ?", [live]);
      expect((await requeue(live, "m-admin")).status).toBe(200);
      expect((await requeue("fb-nope", "m-admin")).status).toBe(404);
    });

    it("is refused while the fix desk is off, at the day's cap, on a repeat, and to an agent", async () => {
      const id = await cameBack("reopened");
      const off = await requeue(id, "m-admin");
      expect(off.status).toBe(409);
      expect((await off.json()).reason).toBe("desk_off");
      dials.set("feedback.fix_desk", "true");
      dials.set("feedback.fix_desk_day_orders", "0");
      expect((await (await requeue(id, "m-admin")).json()).reason).toBe("day_cap");
      dials.set("feedback.fix_desk_day_orders", "5");
      const rep = await report("m-ana");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ?, `status` = 'planned', `work_state` = 'reopened' WHERE `id` = ?", [id, rep]);
      expect((await (await requeue(rep, "m-admin")).json()).reason).toBe("is_repeat");
      expect((await requeue(id, "m-bot")).status).toBe(403);
      expect((await row(id)).work_state).toBe("reopened");
      expect(notices).toEqual([]);
    });

    it("a red report goes back only on a founder's press", async () => {
      dials.set("feedback.fix_desk", "true");
      const id = await cameBack("reopened", "planned", "red");
      const no = await requeue(id, "m-admin");
      expect(no.status).toBe(403);
      expect((await no.json()).reason).toBe("red_needs_founder");
      expect((await row(id)).work_state).toBe("reopened");
      expect((await requeue(id, "m-founder")).status).toBe(200);
    });
  });

  /*
   * THE RED RULE BINDS ONLY REPORTS THE JUDGE HAS ALREADY SORTED (the security review, 4 Dec 2026). Rye: "yes to your
   * suggestions", one of which: a red item is accepted only by a founder. Before the fix, a report the judge had not
   * read yet had no lane, and so no red rule: any admin could accept it into the queue, set its lane before the judge
   * ran, or unlink a repeat of a red report and accept it. Each case below is pressed by an admin who is not a founder
   * (refused) and then by a founder (lands).
   */
  describe("the red rule binds only reports the judge has sorted", () => {
    const desk = () => {
      dials.set("feedback.fix_desk", "true");
      dials.set("feedback.fix_desk_day_orders", "5");
    };

    it("(a) an unsorted report is not accepted into the queue by an admin who is not a founder; a founder may", async () => {
      desk();
      const id = await report("m-ana");
      const no = await accept(id, "m-admin");
      expect(no.status).toBe(403);
      expect(await no.json()).toEqual({ reason: "not_sorted", error: "This one has not been sorted yet. It will be within a few minutes, or a founder can accept it now." });
      expect([(await row(id)).status, (await row(id)).work_state]).toEqual(["new", null]);
      expect(notices).toEqual([]);
      const yes = await accept(id, "m-founder");
      expect(yes.status).toBe(200);
      expect([(await row(id)).status, (await row(id)).work_state, (await row(id)).accepted_by]).toEqual(["planned", "queued", "m-founder"]);
    });

    it("(a) moving it to seen first does not get round it", async () => {
      desk();
      const id = await report("m-ana");
      expect((await put(id, "m-admin", { status: "seen" })).status).toBe(200);
      expect((await accept(id, "m-admin")).status).toBe(403);
      expect((await row(id)).status).toBe("seen");
      expect((await accept(id, "m-founder")).status).toBe(200);
    });

    it("(a) with the fix desk off nothing changes: accepting is plain triage and nothing is queued", async () => {
      const id = await report("m-ana");
      expect((await accept(id, "m-admin")).status).toBe(200);
      expect([(await row(id)).status, (await row(id)).work_state]).toEqual(["planned", null]);
    });

    it("(a) Build it again on a report with no lane is a founder's press too", async () => {
      desk();
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'reopened', `accepted_at` = NOW() - INTERVAL 3 DAY WHERE `id` = ?", [id]);
      const no = await call(`/api/admin/feedback/${id}/requeue`, { method: "POST", as: "m-admin", admin: true });
      expect(no.status).toBe(403);
      expect((await no.json()).reason).toBe("not_sorted");
      expect((await row(id)).work_state).toBe("reopened");
      expect((await call(`/api/admin/feedback/${id}/requeue`, { method: "POST", as: "m-founder", admin: true })).status).toBe(200);
    });

    it("(b) setting a lane on a report the judge has not read is a founder's press, refused before any write", async () => {
      desk();
      const id = await report("m-ana");
      for (const lane of ["green", "yellow", "red", null]) {
        const no = await put(id, "m-admin", { judgeLane: lane, workBrief: "An order written early." });
        expect(no.status, String(lane)).toBe(403);
        expect((await no.json()).reason).toBe("not_sorted");
      }
      expect([(await row(id)).judge_lane, (await row(id)).work_brief]).toEqual([null, null]);
      expect((await put(id, "m-founder", { judgeLane: "yellow" })).status).toBe(200);
      expect((await row(id)).judge_lane).toBe("yellow");
      // Control: once the judge has read it, the same admin press lands, so the 403 above is the unsorted rule.
      const other = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'green' WHERE `id` = ?", [other]);
      expect((await put(other, "m-admin", { judgeLane: "yellow" })).status).toBe(200);
    });

    it("(c) unlinking a repeat that was never judged puts it back for the judge, and it cannot be accepted meanwhile", async () => {
      desk();
      const root = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'red' WHERE `id` = ?", [root]);
      const rep = await report("m-ana");
      expect((await put(rep, "m-admin", { duplicateOf: root })).status).toBe(200);
      expect((await put(rep, "m-admin", { status: "seen" })).status).toBe(200);
      expect((await put(rep, "m-admin", { duplicateOf: null })).status).toBe(200);
      const r = await row(rep);
      expect([r.duplicate_of, r.status, r.judged_at, r.judge_lane]).toEqual([null, "new", null, null]);
      const no = await accept(rep, "m-admin");
      expect(no.status).toBe(403);
      expect((await no.json()).reason).toBe("not_sorted");
      expect((await accept(rep, "m-founder")).status).toBe(200);
    });

    it("(c) unlinking a repeat that had been judged before it was linked leaves its status and judgment", async () => {
      const root = await report("m-ana");
      const rep = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'yellow', `status` = 'seen' WHERE `id` = ?", [rep]);
      expect((await put(rep, "m-admin", { duplicateOf: root })).status).toBe(200);
      expect((await put(rep, "m-admin", { duplicateOf: null })).status).toBe(200);
      const r = await row(rep);
      expect([r.duplicate_of, r.status, r.judge_lane]).toEqual([null, "seen", "yellow"]);
      expect(r.judged_at).not.toBeNull();
    });
  });

  /*
   * A REPORT OF HOW SOMETHING FELT NEVER BECOMES A WORK ORDER (spec 6.2; the coordinator, 4 Dec 2026). Accepting it is
   * acknowledging it: `planned`, no work state, whoever presses and whatever the dial says; the reporter reads the
   * not-queued words; Build it again refuses it.
   */
  describe("a report of how something felt", () => {
    it("is acknowledged, never queued, by a founder or anyone else, with the desk on", async () => {
      dials.set("feedback.fix_desk", "true");
      for (const presser of ["m-admin", "m-founder"]) {
        notices.length = 0;
        const id = await report("m-ana", { kind: "feedback" });
        const res = await accept(id, presser);
        expect(res.status, presser).toBe(200);
        expect(await res.json()).toEqual({ success: true, queued: false, told: 1 });
        const r = await row(id);
        expect([r.status, r.work_state], presser).toEqual(["planned", null]);
        expect(notices[0].body).toBe("It has a place in the work now. There is no date on it yet.");
      }
      // Control: a bug from the same reporter, pressed by the same founder, is queued, so the null above is the kind.
      const bug = await report("m-ana");
      expect((await (await accept(bug, "m-founder")).json()).queued).toBe(true);
    });

    it("Build it again refuses it, with a plain sentence, and changes nothing", async () => {
      dials.set("feedback.fix_desk", "true");
      const id = await report("m-ana", { kind: "feedback" });
      await q("UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'reopened', `judged_at` = NOW() WHERE `id` = ?", [id]);
      const no = await call(`/api/admin/feedback/${id}/requeue`, { method: "POST", as: "m-founder", admin: true });
      expect(no.status).toBe(409);
      expect(await no.json()).toEqual({ reason: "how_it_felt", error: "This report says how something felt, and those are never built. Read it, and accept it to say it was heard." });
      expect((await row(id)).work_state).toBe("reopened");
    });
  });

  /*
   * THE CONNECTOR AT THE DESK'S DOORS (the security review, 4 Dec 2026). The guide's route refuses a request that came
   * through the connector or an agent token; the desk's person routes checked only for an agent's ACCOUNT, so a founder's
   * own connector could press Accept in their name. Each door, pressed by an admin through the connector: 403, one plain
   * sentence, nothing written. The control is the same press without the connector header.
   */
  describe("the connector at the desk's doors", () => {
    const viaConnector = (p: string, method: string, json?: unknown) => call(p, { method, as: "m-founder", admin: true, connector: true, json });

    it("refuses Accept, Ask, Build it again, the PUT and the helpers tally through the connector, and writes nothing", async () => {
      dials.set("feedback.fix_desk", "true");
      const id = await report("m-ana");
      const doors: Array<[string, string, unknown]> = [
        [`/api/admin/feedback/${id}/accept`, "POST", undefined],
        [`/api/admin/feedback/${id}/ask`, "POST", { body: "Which week?" }],
        [`/api/admin/feedback/${id}/requeue`, "POST", undefined],
        [`/api/admin/feedback/${id}`, "PUT", { status: "declined" }],
        ["/api/admin/feedback/helpers", "GET", undefined],
      ];
      for (const [p, method, json] of doors) {
        const r = await viaConnector(p, method, json);
        expect(r.status, `${method} ${p}`).toBe(403);
        const body = await r.json();
        expect(body.reason, p).toBe("connector");
        expect(body.error).toBe("This is pressed by a person at the desk. Open the Fire in your own browser and press it there.");
      }
      expect((await row(id)).status).toBe("new");
      expect(await notesOf(id)).toEqual([]);
      expect(notices).toEqual([]);
      // Control: the same founder's press without the connector lands.
      expect((await accept(id, "m-founder")).status).toBe(200);
      expect((await call("/api/admin/feedback/helpers", { as: "m-founder", admin: true })).status).toBe(200);
    });
  });

  /*
   * SEEN (docs/FIX_DESK_SPEC.md section 7c): a person read the watch's warning. Who may press it is who may triage: an
   * admin, or a holder of `intake.moderate`, whom the real isAdmin lets through for exactly the routes
   * server/lib/operatorRoutes.ts names (the permission matrix's powerHolder column proves that door on the real stack).
   * A member, a stranger, an agent's account and the connector are refused, and the press writes watch_note alone.
   */
  describe("POST /api/admin/feedback/:id/watch-seen", () => {
    const NOTE = JSON.stringify({ v: 1, page: "/wall", before: 2, after: 9 });
    const seen = (id: string, init: { as?: string; admin?: boolean; connector?: boolean } = {}) => call(`/api/admin/feedback/${id}/watch-seen`, { method: "POST", ...init });
    async function watched(): Promise<string> {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live', `live_at` = ?, `watch_note` = ?, `watch_at` = ? WHERE `id` = ?", [new Date(Date.now() - 3 * 3_600_000), NOTE, new Date(Date.now() - 3_600_000), id]);
      return id;
    }

    it("is a triage power: the same one as accept, ask and requeue", async () => {
      const { routePower } = await import("../lib/operatorRoutes");
      expect(routePower("POST", "/api/admin/feedback/:id/watch-seen")).toBe("intake.moderate");
      expect(routePower("POST", "/api/admin/feedback/:id/watch-seen")).toBe(routePower("POST", "/api/admin/feedback/:id/requeue"));
    });

    it("refuses a stranger, a member, an agent's account and the connector, and writes nothing", async () => {
      const id = await watched();
      expect((await seen(id)).status).toBe(401);
      expect((await seen(id, { as: "m-ana" })).status).toBe(401);
      const bot = await seen(id, { as: "m-bot", admin: true });
      expect(bot.status).toBe(403);
      expect((await bot.json()).reason).toBe("agent_account");
      const via = await seen(id, { as: "m-founder", admin: true, connector: true });
      expect(via.status).toBe(403);
      expect((await via.json()).reason).toBe("connector");
      expect((await row(id)).watch_note).toBe(NOTE);
      // Control: the same founder without the connector lands.
      expect((await seen(id, { as: "m-founder", admin: true })).status).toBe(200);
    });

    it("an admin's press empties watch_note, keeps watch_at, changes nothing else, tells nobody and leaves an audit line", async () => {
      const id = await watched();
      const before = await row(id);
      const res = await seen(id, { as: "m-admin", admin: true });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true, seen: true });
      const after = await row(id);
      expect(after.watch_note).toBeNull();
      const { watch_note: _a, ...restAfter } = after;
      const { watch_note: _b, ...restBefore } = before;
      expect(restAfter).toEqual(restBefore);
      expect(after.watch_at).not.toBeNull();
      expect(notices).toEqual([]);
      await new Promise((r) => setTimeout(r, 50));
      const audit = await q("SELECT `text`, `actor_user_id`, `audience` FROM `health_events` WHERE `entity_ref` = ? AND `text` LIKE 'feedback:watch%'", [id]);
      expect(audit).toEqual([{ text: "feedback:watch-seen", actor_user_id: "m-admin", audience: "admin" }]);
    });

    it("answers a second press and an unknown report in plain words", async () => {
      const id = await watched();
      expect((await seen(id, { as: "m-admin", admin: true })).status).toBe(200);
      const again = await seen(id, { as: "m-admin", admin: true });
      expect(again.status).toBe(409);
      expect(await again.json()).toEqual({ error: "There is no warning on this report any more. Reload the board.", code: "feedback.thereNoWarningReportAny", reason: "no_warning" });
      const none = await seen("fb-nope", { as: "m-admin", admin: true });
      expect(none.status).toBe(404);
      expect((await none.json()).reason).toBe("not_found");
    });
  });

  it("marking a fix live stamps when it went live", async () => {
    const id = await report("m-ana");
    await q("UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'queued' WHERE `id` = ?", [id]);
    expect((await row(id)).live_at).toBeNull();
    expect((await put(id, "m-admin", { status: "done" })).status).toBe(200);
    const at = (await row(id)).live_at;
    expect(at).not.toBeNull();
    expect(Math.abs(Date.parse(new Date(at).toISOString()) - Date.now())).toBeLessThan(10 * 60 * 1000);
    const listed = (await (await call("/api/admin/feedback", { admin: true })).json()).items.find((i: any) => i.id === id);
    expect(listed.live_at).not.toBeNull();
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
