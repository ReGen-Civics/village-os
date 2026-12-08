/**
 * THE FIX DESK'S SPINE ON A REAL SCHEMA (docs/FIX_DESK_SPEC.md sections 2.3, 4 and 5; piece 1).
 *
 * Over real HTTP against the feedback routes, with the migration applied, a stand-in for the notification spine and
 * the dials held in a map:
 *
 *   - a report stores the page's state (sanitised, stamped by the server), the read-back and the answers; a bad
 *     context is dropped and the report still lands;
 *   - the picture's promise is the server's dials at capture, never the body's word;
 *   - "Your reports": a person reads their own reports and a count of the others, never another person's words; an
 *     agent's account and a stranger are refused; another person's id is a 404, never a 403;
 *   - the reporter answers the desk, and says whether a live fix worked; "not yet" reopens it;
 *   - the desk's GET carries the notes, the repeat count and the promise; its PUT links repeats (root only, never
 *     itself, never a chain), corrects the lane, writes the work order;
 *   - acceptFeedback and askReporter: the dials, the day's cap failing closed, the red floor, the notices with
 *     their links and keys, and the reporters of the repeats told with the root.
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
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register } from "./feedback";
import { acceptFeedback, askReporter } from "../lib/fixDesk";

const configured = testDbConfigured();
if (!configured) console.warn("[feedback.fixDesk.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const AT = Date.parse("2026-12-04T10:00:00.000Z");
const CONTEXT = {
  v: 1,
  path: "/quests/q-12",
  viewport: { w: 390, h: 844, dpr: 3 },
  touch: true,
  theme: "dark",
  locale: "es-CR",
  browser: "Safari 17 iOS",
  bundle: "index-B6yHa53f",
  scrollY: 10,
  errors: [{ message: "Could not reach ana@example.org", at: AT }],
  failed: [],
  trail: ["/quests"],
  capturedAt: "2026-12-04T10:00:00.000Z",
};

describe.skipIf(!configured)("the fix desk's spine, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const notices: any[] = [];
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table
  const deps = () => ({ getPool: () => pool, notify: async (n: any) => { notices.push(n); return { inserted: true }; } });
  const wasFrontend = process.env.FRONTEND_URL;

  /** The suite's own server: "Bearer member-<id>" signs that member in, "x-admin: 1" is an admin. */
  function call(p: string, init: { method?: string; as?: string; admin?: boolean; json?: unknown; form?: FormData; connector?: boolean } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.admin) headers["x-admin"] = "1";
    if (init.connector) headers["x-village-connector"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined) }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }

  async function report(as: string | undefined, extra: Record<string, unknown> = {}): Promise<string> {
    const r = await call("/api/feedback", {
      method: "POST",
      as,
      json: { kind: "bug", title: "The wall is blank", detail: "The gratitude wall shows nothing after a week.", pageUrl: "https://village.example/wall?x=1", ...extra },
    });
    expect(r.status).toBe(200);
    return String((await r.json()).id);
  }
  const row = async (id: string) => (await q("SELECT * FROM `feedback_items` WHERE `id` = ?", [id]))[0];

  beforeAll(async () => {
    process.env.FRONTEND_URL = "https://village.example";
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const [id, role, agent] of [
      ["m-ana", "member", 0],
      ["m-ben", "member", 0],
      ["m-cy", "member", 0],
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
      uploadsDir: path.join(os.tmpdir(), "fixdesk-spine-uploads"),
    } as never);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    if (wasFrontend === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = wasFrontend;
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    notices.length = 0;
    dials.clear();
    await q("DELETE FROM `feedback_notes` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
  });

  describe("POST /api/feedback takes the fix desk's three fields", () => {
    it("stores the page's state sanitised and stamped, the read-back and the answers", async () => {
      const id = await report("m-ana", {
        context: { ...CONTEXT, cookie: "sid=1", name: "Ana" },
        understood: "The wall shows nothing after a week.",
        answers: [{ q: "Which wall?", a: "Gratitude" }, { q: "Skipped?", a: "" }, { q: "Third?", a: "never kept" }],
      });
      const r = await row(id);
      const ctx = JSON.parse(r.context_json);
      expect(ctx.path).toBe("/quests/q-12");
      expect(ctx.server.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(typeof ctx.server.build).toBe("string");
      expect(r.context_json).not.toContain("ana@example.org");
      expect(r.context_json).not.toContain("cookie");
      expect(r.context_json).not.toContain("Ana");
      expect(r.understood).toBe("The wall shows nothing after a week.");
      expect(JSON.parse(r.answers_json)).toEqual([{ q: "Which wall?", a: "Gratitude" }]);
    });

    it("reads the context and answers a multipart form carries as JSON strings", async () => {
      const form = new FormData();
      form.append("kind", "idea");
      form.append("detail", "A map of the orchard would help newcomers.");
      form.append("context", JSON.stringify(CONTEXT));
      form.append("answers", JSON.stringify([{ q: "Where?", a: "On the welcome page" }]));
      const res = await call("/api/feedback", { method: "POST", as: "m-ana", form });
      expect(res.status).toBe(200);
      const r = await row(String((await res.json()).id));
      expect(JSON.parse(r.context_json).path).toBe("/quests/q-12");
      expect(JSON.parse(r.answers_json)).toEqual([{ q: "Where?", a: "On the welcome page" }]);
    });

    it("drops a bad context and keeps the report", async () => {
      const id = await report("m-ana", { context: { ...CONTEXT, v: 2 } });
      const big = await report("m-ana", { context: { ...CONTEXT, padding: "x".repeat(7000) } });
      expect((await row(id)).context_json).toBeNull();
      expect((await row(big)).context_json).toBeNull();
      expect((await row(id)).title).toBe("The wall is blank");
    });

    it("records the picture's promise from the server's dials at capture, never from the body", async () => {
      const off = await report("m-ana", { picture_to_builders: 1, pictureToBuilders: true });
      expect(Number((await row(off)).picture_to_builders)).toBe(0);
      dials.set("feedback.fix_desk", "true");
      const halfway = await report("m-ana", { picture_to_builders: 1 });
      expect(Number((await row(halfway)).picture_to_builders)).toBe(0);
      dials.set("feedback.builders_see_pictures", "true");
      const on = await report("m-ana", { picture_to_builders: 0 });
      expect(Number((await row(on)).picture_to_builders)).toBe(1);
    });

    it("the form's config says builders see the picture only while both dials are on", async () => {
      const said = async () => (await (await call("/api/feedback/config")).json()).buildersSeePicture;
      expect(await said()).toBe(false);
      dials.set("feedback.builders_see_pictures", "true");
      expect(await said()).toBe(false);
      dials.set("feedback.fix_desk", "true");
      expect(await said()).toBe(true);
    });
  });

  describe("a reporter's own", () => {
    it("refuses a stranger and an agent's account", async () => {
      expect((await call("/api/feedback/mine")).status).toBe(401);
      expect((await call("/api/feedback/mine", { as: "m-bot" })).status).toBe(403);
    });

    it("reads only their own reports, with a count of the others and never their words", async () => {
      const root = await report("m-ana", { context: CONTEXT });
      const ben = await report("m-ben", { detail: "Ben's own private words about the wall being empty." });
      const cy = await report("m-cy");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` IN (?, ?)", [root, ben, cy]);
      await insertDeskAndReporterNotes(root, ben);

      const mine = await (await call("/api/feedback/mine", { as: "m-ana" })).json();
      expect(mine.items.map((i: any) => i.id)).toEqual([root]);
      expect(mine.items[0]).toMatchObject({ id: root, status: "new", pagePath: "/quests/q-12", others: 2, verdict: null });
      // The contract the form reads, exactly.
      // `thanked`: what they were thanked on this report (thanks for fixes), null until a thanks is sent.
      expect(Object.keys(mine.items[0]).sort()).toEqual(["createdAt", "id", "kind", "notes", "others", "pagePath", "status", "thanked", "title", "understood", "verdict", "words", "workState"]);
      expect(mine.items[0].thanked).toBeNull();

      const bens = await (await call("/api/feedback/mine", { as: "m-ben" })).json();
      expect(bens.items[0]).toMatchObject({ id: ben, others: 2, pagePath: "/wall" });
      // Each reads back their OWN words, and nobody else's travel with them.
      expect(bens.items[0].words).toBe("Ben's own private words about the wall being empty.");
      expect(JSON.stringify(mine)).not.toContain("Ben's own private words");
      for (const n of bens.items[0].notes) expect(Object.keys(n).sort()).toEqual(["authorKind", "body", "createdAt", "id"]);
      const text = JSON.stringify(bens);
      expect(text).not.toContain("m-ana");
      expect(text).not.toContain("Name m-");
      expect(text).not.toContain("the root reporter's own answer");
      // The desk's question on the root reaches every reporter of it; another reporter's answer reaches nobody else.
      expect(bens.items[0].notes.map((n: any) => [n.authorKind, n.body])).toEqual([["desk", "Which week was it?"], ["reporter", "Ben answers"]]);
      // Ben's own words are his to read back, and they reach nobody else: not the root's reporter, not another repeat's.
      const cys = JSON.stringify(await (await call("/api/feedback/mine", { as: "m-cy" })).json());
      expect(cys).not.toContain("Ben's own private words");
      expect(cys).not.toContain("Ben answers");
    });

    it("answers the desk on their own report, and another person's id is a 404", async () => {
      const id = await report("m-ana");
      expect((await call(`/api/feedback/${id}/notes`, { method: "POST", as: "m-ben", json: { body: "not mine" } })).status).toBe(404);
      expect((await call(`/api/feedback/fb-nope/notes`, { method: "POST", as: "m-ana", json: { body: "x" } })).status).toBe(404);
      expect((await call(`/api/feedback/${id}/notes`, { method: "POST", as: "m-ana", json: { body: "   " } })).status).toBe(400);
      expect((await call(`/api/feedback/${id}/notes`, { method: "POST", as: "m-ana", json: { body: "It was last Tuesday." } })).status).toBe(200);
      expect(await q("SELECT `author_kind`, `author_id`, `body` FROM `feedback_notes` WHERE `feedback_id` = ?", [id])).toEqual([
        { author_kind: "reporter", author_id: "m-ana", body: "It was last Tuesday." },
      ]);
    });

    it("says whether a live fix worked, only while it is live, and not yet reopens it", async () => {
      const id = await report("m-ana");
      expect((await call(`/api/feedback/${id}/verdict`, { method: "POST", as: "m-ana", json: { fixed: true } })).status).toBe(409);
      await q("UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live' WHERE `id` = ?", [id]);
      expect((await call(`/api/feedback/${id}/verdict`, { method: "POST", as: "m-ben", json: { fixed: false } })).status).toBe(404);
      expect((await call(`/api/feedback/${id}/verdict`, { method: "POST", as: "m-ana", json: { fixed: "no" } })).status).toBe(400);
      const res = await call(`/api/feedback/${id}/verdict`, { method: "POST", as: "m-ana", json: { fixed: false, words: "Still blank on my phone." } });
      expect(await res.json()).toMatchObject({ success: true, verdict: "not_fixed", reopened: true });
      const r = await row(id);
      expect([r.status, r.work_state, r.reporter_verdict]).toEqual(["planned", "reopened", "not_fixed"]);
      expect((await q("SELECT `body` FROM `feedback_notes` WHERE `feedback_id` = ?", [id])).map((n) => n.body)).toEqual(["Still blank on my phone."]);
    });
  });

  describe("the reporter's doors: the connector, and another person's report", () => {
    it("refuses Your reports, an answer and a verdict through the connector, with one plain sentence, and writes nothing", async () => {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live' WHERE `id` = ?", [id]);
      const doors: Array<[string, string, unknown]> = [
        ["/api/feedback/mine", "GET", undefined],
        [`/api/feedback/${id}/notes`, "POST", { body: "Through the connector." }],
        [`/api/feedback/${id}/verdict`, "POST", { fixed: false }],
      ];
      for (const [p, method, json] of doors) {
        const r = await call(p, { method, as: "m-ana", json, connector: true });
        expect(r.status, p).toBe(403);
        expect(await r.json()).toEqual({
          error: "Only the person who sent a report can read or answer it, from their own browser. Open the village yourself to see it.",
          code: "feedback.onlyPersonWhoSentReport",
          reason: "connector",
        });
      }
      expect([(await row(id)).status, (await row(id)).reporter_verdict]).toEqual(["done", null]);
      expect(await q("SELECT `id` FROM `feedback_notes` WHERE `feedback_id` = ?", [id])).toEqual([]);
      // Control: the same person without the connector reads their own reports.
      expect((await call("/api/feedback/mine", { as: "m-ana" })).status).toBe(200);
    });

    it("a verdict posted on someone else's report answers 404, the same as no report, and writes nothing", async () => {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live' WHERE `id` = ?", [id]);
      const theirs = await call(`/api/feedback/${id}/verdict`, { method: "POST", as: "m-ben", json: { fixed: false, words: "Not mine to say." } });
      const nobody = await call(`/api/feedback/fb-nope/verdict`, { method: "POST", as: "m-ben", json: { fixed: false } });
      expect(theirs.status).toBe(404);
      expect(nobody.status).toBe(404);
      // One answer for both, so an id cannot be confirmed by asking.
      expect(await theirs.json()).toEqual(await nobody.json());
      const r = await row(id);
      expect([r.status, r.work_state, r.reporter_verdict, Number(r.reopen_count)]).toEqual(["done", "live", null, 0]);
      expect(await q("SELECT `id` FROM `feedback_notes` WHERE `feedback_id` = ?", [id])).toEqual([]);
    });
  });

  describe("a secret in a page's address does not travel", () => {
    it("stores a door page's address with its code blanked, and a profile's whole", async () => {
      const door = await report("m-ana", { pageUrl: "https://village.example/door/K7Q2ZP?x=1" });
      const prof = await report("m-ana", { pageUrl: "https://village.example/profile/ana-lucia" });
      expect((await row(door)).page_url).toBe("https://village.example/door/…");
      expect((await row(prof)).page_url).toBe("https://village.example/profile/ana-lucia");
    });

    it("keeps a page's numeric id whole in the stored address (a path is not prose), and still scrubs an email there", async () => {
      const num = await report("m-ana", { pageUrl: "https://village.example/quests/12345?x=1" });
      const mail = await report("m-ana", { pageUrl: "https://village.example/people/ana@example.org" });
      expect((await row(num)).page_url).toBe("https://village.example/quests/12345");
      expect((await row(mail)).page_url).toBe("https://village.example/people/<email>");
    });
  });

  describe("a work order the desk writes that names a member", () => {
    it("is kept (a person decided) and the answer says it names someone, in plain words", async () => {
      const id = await report("m-ana");
      await q("UPDATE `users` SET `handle` = 'benito' WHERE `id` = 'm-ben'");
      const put = (json: unknown) => call(`/api/admin/feedback/${id}`, { method: "PUT", admin: true, as: "m-admin", json });
      const named = await put({ workBrief: "Fix the wall\nName m-cy saw it blank." });
      expect(named.status).toBe(200);
      expect(await named.json()).toEqual({ success: true, notified: false, namesSomeone: true, message: "This names a member. Builders read it, and on GitHub it is public." });
      expect((await row(id)).work_brief).toBe("Fix the wall\nName m-cy saw it blank.");
      const handle = await put({ workBrief: "Fix the wall\nAsk @benito which week." });
      expect((await handle.json()).namesSomeone).toBe(true);
      // Control: the same press with no member named answers as before.
      const plain = await put({ workBrief: "Fix the wall\nThe wall shows nothing after a week." });
      expect(await plain.json()).toEqual({ success: true, notified: false });
    });
  });

  describe("the desk's GET and PUT", () => {
    it("GET carries the notes, the repeat count, the stored context and the picture's promise", async () => {
      const root = await report("m-ana", { context: CONTEXT });
      const rep = await report("m-ben");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [root, rep]);
      await q("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`) VALUES ('n-1', ?, 'desk', 'm-admin', 'Which week?')", [root]);
      expect((await call("/api/admin/feedback")).status).toBe(401);
      const body = await (await call("/api/admin/feedback", { admin: true })).json();
      const item = body.items.find((i: any) => i.id === root);
      expect(item.repeats).toBe(1);
      expect(item.notes.map((n: any) => n.body)).toEqual(["Which week?"]);
      expect(item.context.path).toBe("/quests/q-12");
      expect(item.pictureToBuilders).toBe(false);
      expect(item).toHaveProperty("work_state");
      expect(body.items.find((i: any) => i.id === rep).duplicate_of).toBe(root);
    });

    it("PUT links a repeat to the root, never to itself and never as a chain", async () => {
      const a = await report("m-ana");
      const b = await report("m-ben");
      const c = await report("m-cy");
      const put = (id: string, json: unknown) => call(`/api/admin/feedback/${id}`, { method: "PUT", admin: true, json });
      expect((await put(a, { duplicateOf: a })).status).toBe(400);
      expect((await put(a, { duplicateOf: "fb-nope" })).status).toBe(400);
      expect((await put(b, { duplicateOf: a })).status).toBe(200);
      // c points at b, which repeats a: it lands on a.
      expect((await put(c, { duplicateOf: b })).status).toBe(200);
      expect((await row(c)).duplicate_of).toBe(a);
      // a cannot repeat its own repeat.
      expect((await put(a, { duplicateOf: b })).status).toBe(400);
      // Linking the root elsewhere carries its repeats along, so nothing points at a repeat.
      const d = await report("m-ana");
      expect((await put(a, { duplicateOf: d })).status).toBe(200);
      expect([(await row(a)).duplicate_of, (await row(b)).duplicate_of, (await row(c)).duplicate_of]).toEqual([d, d, d]);
      expect((await put(a, { duplicateOf: null })).status).toBe(200);
      expect((await row(a)).duplicate_of).toBeNull();
    });

    it("PUT corrects the lane and writes the work order scrubbed, and still refuses an unknown status", async () => {
      const id = await report("m-ana");
      // Sorted first: a lane on a report the judge has not read is a founder's to set.
      await q("UPDATE `feedback_items` SET `judged_at` = NOW() WHERE `id` = ?", [id]);
      const put = (json: unknown) => call(`/api/admin/feedback/${id}`, { method: "PUT", admin: true, json });
      expect((await put({ judgeLane: "purple" })).status).toBe(400);
      expect((await put({ status: "lost" })).status).toBe(400);
      expect((await put({})).status).toBe(400);
      expect((await put({ judgeLane: "yellow", workBrief: "Fix the wall. Reporter said write to ana@example.org" })).status).toBe(200);
      const r = await row(id);
      expect(r.judge_lane).toBe("yellow");
      expect(r.work_brief).toBe("Fix the wall. Reporter said write to <email>");
      expect(r.status).toBe("new");
    });

    it("lets only a founder lower a red lane, changes nothing when it refuses, and lets the desk raise one", async () => {
      const id = await report("m-ana");
      const dup = await report("m-ben");
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'red', `work_brief` = 'Original order.' WHERE `id` = ?", [id]);
      const put = (as: string, json: unknown) => call(`/api/admin/feedback/${id}`, { method: "PUT", admin: true, as, json });
      for (const lane of ["yellow", "green", null, ""]) {
        const r = await put("m-admin", { judgeLane: lane, workBrief: "Rewritten order.", duplicateOf: dup });
        expect(r.status, String(lane)).toBe(403);
      }
      // An agent's account holding the founder role is no founder either.
      expect((await put("m-bot", { judgeLane: "yellow" })).status).toBe(403);
      const still = await row(id);
      expect([still.judge_lane, still.work_brief, still.duplicate_of]).toEqual(["red", "Original order.", null]);
      // Keeping it red, or writing other fields, stays open to the desk.
      expect((await put("m-admin", { judgeLane: "red", workBrief: "Clearer order." })).status).toBe(200);
      expect((await put("m-founder", { judgeLane: "yellow" })).status).toBe(200);
      expect((await row(id)).judge_lane).toBe("yellow");
      // Raising a lane needs no founder.
      expect((await put("m-admin", { judgeLane: "red" })).status).toBe(200);
      expect((await row(id)).judge_lane).toBe("red");
    });

    it("tells the reporter again when a reopened fix goes live a second time, and clears their verdict", async () => {
      const root = await report("m-ana");
      const rep = await report("m-ben");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [root, rep]);
      await q("UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'queued' WHERE `id` = ?", [root]);
      const live = () => call(`/api/admin/feedback/${root}`, { method: "PUT", admin: true, json: { status: "done" } });
      expect(await (await live()).json()).toMatchObject({ notified: true });
      expect([(await row(root)).status, (await row(root)).work_state]).toEqual(["done", "live"]);
      // Both reporters answer; Ana says not yet, which reopens the root and counts it.
      expect((await call(`/api/feedback/${rep}/verdict`, { method: "POST", as: "m-ben", json: { fixed: true } })).status).toBe(200);
      expect((await call(`/api/feedback/${root}/verdict`, { method: "POST", as: "m-ana", json: { fixed: false } })).status).toBe(200);
      expect([(await row(root)).status, (await row(root)).work_state, Number((await row(root)).reopen_count)]).toEqual(["planned", "reopened", 1]);
      expect(await (await live()).json()).toMatchObject({ notified: true });
      expect(notices.map((n) => n.dedupeKey)).toEqual([`feedback:${root}:done`, `feedback:${rep}:done`, `feedback:${root}:done:1`, `feedback:${rep}:done:1`]);
      expect([(await row(root)).reporter_verdict, (await row(rep)).reporter_verdict]).toEqual([null, null]);
      expect([(await row(root)).status, (await row(root)).work_state]).toEqual(["done", "live"]);
      // And "Is it fixed?" can be answered again.
      expect((await call(`/api/feedback/${root}/verdict`, { method: "POST", as: "m-ana", json: { fixed: true } })).status).toBe(200);
      expect((await row(root)).reporter_verdict).toBe("fixed");
    });

    it("a status change tells the reporter and every repeat's reporter, each linked to their own page", async () => {
      const root = await report("m-ana", { context: { ...CONTEXT, path: "/admin", view: { place: "fire", view: "today" } }, pageUrl: "https://village.example/admin?place=fire" });
      const rep = await report("m-ben", { pageUrl: "https://elsewhere.example/wall" });
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [root, rep]);
      const res = await call(`/api/admin/feedback/${root}`, { method: "PUT", admin: true, json: { status: "done" } });
      expect(await res.json()).toMatchObject({ success: true, notified: true });
      expect(notices.map((n) => [n.userId, n.type, n.link, n.dedupeKey])).toEqual([
        ["m-ana", "feedback", `/admin?place=fire&view=today#report-${root}`, `feedback:${root}:done`],
        ["m-ben", "feedback", `/profile#report-${rep}`, `feedback:${rep}:done`],
      ]);
    });
  });

  describe("acceptFeedback and askReporter", () => {
    it("accepts as planning only while the fix desk is off, and as a work order while it is on", async () => {
      const id = await report("m-ana");
      const r1 = await acceptFeedback(deps() as never, id, "person", "m-admin");
      expect(r1).toEqual({ ok: true, queued: false, told: 1 });
      expect([(await row(id)).status, (await row(id)).work_state, (await row(id)).accepted_how, (await row(id)).accepted_by]).toEqual(["planned", null, "person", "m-admin"]);
      expect(notices[0]).toMatchObject({ userId: "m-ana", type: "feedback", link: `/wall#report-${id}`, dedupeKey: `feedback:${id}:accepted` });
      expect(await acceptFeedback(deps() as never, id, "person", "m-admin")).toEqual({ ok: false, reason: "not_waiting" });

      dials.set("feedback.fix_desk", "true");
      const id2 = await report("m-ana");
      // With the desk on, an unsorted report is a founder's to accept; once the judge has sorted it, any desk person's.
      expect(await acceptFeedback(deps() as never, id2, "person", "m-admin")).toEqual({ ok: false, reason: "not_sorted" });
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'yellow' WHERE `id` = ?", [id2]);
      expect(await acceptFeedback(deps() as never, id2, "person", "m-admin")).toMatchObject({ ok: true, queued: true });
      expect((await row(id2)).work_state).toBe("queued");
    });

    it("holds the day's cap, and 0 means none", async () => {
      dials.set("feedback.fix_desk", "true");
      dials.set("feedback.fix_desk_day_orders", "0");
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'yellow' WHERE `id` = ?", [id]);
      expect(await acceptFeedback(deps() as never, id, "person", "m-admin")).toEqual({ ok: false, reason: "day_cap" });
      expect((await row(id)).status).toBe("new");
      dials.set("feedback.fix_desk_day_orders", "1");
      expect(await acceptFeedback(deps() as never, id, "person", "m-admin")).toMatchObject({ ok: true, queued: true });
      const id2 = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judged_at` = NOW(), `judge_lane` = 'yellow' WHERE `id` = ?", [id2]);
      expect(await acceptFeedback(deps() as never, id2, "person", "m-admin")).toEqual({ ok: false, reason: "day_cap" });
      expect((await row(id2)).status).toBe("new");
    });

    it("accepts a red report only on a founder's own press, never an agent's, never the judge's", async () => {
      const id = await report("m-ana");
      await q("UPDATE `feedback_items` SET `judge_lane` = 'red' WHERE `id` = ?", [id]);
      expect(await acceptFeedback(deps() as never, id, "person", "m-admin")).toEqual({ ok: false, reason: "red_needs_founder" });
      expect(await acceptFeedback(deps() as never, id, "person", "m-bot")).toEqual({ ok: false, reason: "red_needs_founder" });
      expect(await acceptFeedback(deps() as never, id, "founder", null)).toEqual({ ok: false, reason: "not_founder" });
      expect(await acceptFeedback(deps() as never, id, "green", null)).toEqual({ ok: false, reason: "red_needs_founder" });
      // A founder's own red report waits for a founder's press like any other (spec 6.4).
      const foundersRed = await report("m-founder");
      await q("UPDATE `feedback_items` SET `judge_lane` = 'red' WHERE `id` = ?", [foundersRed]);
      expect(await acceptFeedback(deps() as never, foundersRed, "founder", null)).toEqual({ ok: false, reason: "red_needs_founder" });
      expect(await acceptFeedback(deps() as never, id, "person", "m-founder")).toMatchObject({ ok: true });
    });

    it("accepts as a founder's report only when its sender acts as a founder at that moment", async () => {
      const anon = await report(undefined);
      expect(await acceptFeedback(deps() as never, anon, "founder", null)).toEqual({ ok: false, reason: "not_founder" });
      const member = await report("m-ana");
      expect(await acceptFeedback(deps() as never, member, "founder", null)).toEqual({ ok: false, reason: "not_founder" });
      const bot = await report("m-bot");
      expect(await acceptFeedback(deps() as never, bot, "founder", null)).toEqual({ ok: false, reason: "not_founder" });
      const theirs = await report("m-founder");
      // The role is read when it lands: a founder who stepped down since sending is not one now.
      await q("UPDATE `users` SET `role` = 'member' WHERE `id` = 'm-founder'");
      try {
        expect(await acceptFeedback(deps() as never, theirs, "founder", null)).toEqual({ ok: false, reason: "not_founder" });
      } finally {
        await q("UPDATE `users` SET `role` = 'founder' WHERE `id` = 'm-founder'");
      }
      expect(await acceptFeedback(deps() as never, theirs, "founder", null)).toMatchObject({ ok: true });
      expect((await row(theirs)).accepted_how).toBe("founder");
    });

    it("accepts as green only a report the judge called green, and never a repeat", async () => {
      const id = await report("m-ana");
      expect(await acceptFeedback(deps() as never, id, "green", null)).toEqual({ ok: false, reason: "not_green" });
      await q("UPDATE `feedback_items` SET `judge_lane` = 'green' WHERE `id` = ?", [id]);
      const rep = await report("m-ben");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [id, rep]);
      expect(await acceptFeedback(deps() as never, rep, "person", "m-admin")).toEqual({ ok: false, reason: "is_repeat" });
      const ok = await acceptFeedback(deps() as never, id, "green", null);
      expect(ok).toMatchObject({ ok: true, told: 2 });
      expect((await row(id)).accepted_by).toBeNull();
      expect(notices.map((n) => n.dedupeKey)).toEqual([`feedback:${id}:accepted`, `feedback:${rep}:accepted`]);
    });

    it("asks the reporters a question, on the root, each under their own key", async () => {
      const root = await report("m-ana");
      const rep = await report("m-ben");
      await q("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [root, rep]);
      expect(await askReporter(deps() as never, root, "   ", "m-admin")).toEqual({ ok: false, reason: "empty" });
      const anon = await report(undefined);
      expect(await askReporter(deps() as never, anon, "Which week?", "m-admin")).toEqual({ ok: false, reason: "anonymous" });
      const r = await askReporter(deps() as never, rep, "Which week was it?", "m-admin");
      expect(r).toMatchObject({ ok: true, told: 2 });
      const noteId = (r as { noteId: string }).noteId;
      expect(await q("SELECT `feedback_id`, `author_kind`, `author_id` FROM `feedback_notes` WHERE `id` = ?", [noteId])).toEqual([
        { feedback_id: root, author_kind: "desk", author_id: "m-admin" },
      ]);
      expect(notices.map((n) => n.dedupeKey)).toEqual([`feedback:${root}:ask:${noteId}`, `feedback:${rep}:ask:${noteId}`]);
      expect(notices[0].body).toBe("Which week was it?");
    });
  });

  /** A desk question on the root, the root reporter's answer there, and the repeat's reporter's own answer. */
  async function insertDeskAndReporterNotes(root: string, rep: string): Promise<void> {
    await q("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`, `created_at`) VALUES ('n-a', ?, 'desk', 'm-admin', 'Which week was it?', '2026-12-04 10:00:00')", [root]);
    await q("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`, `created_at`) VALUES ('n-b', ?, 'reporter', 'm-ana', 'the root reporter''s own answer', '2026-12-04 10:01:00')", [root]);
    await q("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`, `created_at`) VALUES ('n-c', ?, 'reporter', 'm-ben', 'Ben answers', '2026-12-04 10:02:00')", [rep]);
    await q("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`, `created_at`) VALUES ('n-d', ?, 'judge', NULL, 'judge note nobody reporter sees', '2026-12-04 10:03:00')", [rep]);
  }
});
