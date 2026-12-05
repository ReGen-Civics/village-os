/**
 * THE BUILDERS' DESK ON A REAL SCHEMA (docs/FIX_DESK_SPEC.md sections 8.1 and 8.4; piece 6).
 *
 * Over real HTTP against server/routes/fixDeskOrders.ts, with the migration applied, the dials held in a map, the
 * desk token held in a variable the test sets, and a stand-in for the notification spine:
 *
 *   - the door: no token, a short token or the dial off is 404 on every route; a wrong or missing token is 401 and
 *     never 404; ten wrong tokens from one address and the next is not even compared; the limits are asked;
 *   - the compare is constant time (crypto.timingSafeEqual runs whatever the length sent);
 *   - the token opens nothing else: it is no session, no agent token, and a member's route reads it as nobody;
 *   - an order's exact keys, and none of the reporter's words, name, notes or who accepted it;
 *   - a red row, a repeat, a `feedback` kind, a brief-less row, a lane-less row and a row that is not planned are
 *     never orders;
 *   - two claims at once, one wins; every report transition from every state;
 *   - the picture's three conditions, one at a time, and `hasPicture` agreeing with the route each time;
 *   - the lapsed claim; live once, nobody told the second time, live again after a reopening, and another village's
 *     line matching nothing.
 */
import crypto from "node:crypto";
import fs from "node:fs";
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
import { register } from "./fixDeskOrders";
import { register as registerFeedback } from "./feedback";
import { feedbackShotsDir } from "../lib/feedback";
import { builderPicturesDir, DESK_KEY_HAS_SPACES, deskTokenMatches, fixDeskTokenWriteRefusal, runFixDeskClaims, runFixDeskLive } from "../lib/fixDeskOrders";
import { loadSecrets, putSecret, secretValue } from "../lib/secrets";
import { decodeToken } from "../lib/memberTokens";
import { isAgentBearer } from "../lib/agentTokens";
import { apiBehindEntrance } from "../../shared/entrance";
import { DESK_ERRORS, FIX_ORDER_KEYS } from "../../shared/fixDeskOrders";

const configured = testDbConfigured();
if (!configured) console.warn("[fixDeskOrders.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const TOKEN = "t".repeat(20) + "0123456789abcdef0123456789abcdef"; // 52 characters
const CONTEXT = {
  v: 1,
  path: "/quests/q-12",
  view: { place: "fire", view: "fixes" },
  viewport: { w: 390, h: 844, dpr: 3 },
  touch: true,
  theme: "dark",
  locale: "es-CR",
  browser: "Safari 17 iOS",
  bundle: "index-B6yHa53f",
  scrollY: 10,
  errors: [],
  failed: [],
  trail: ["/quests"],
  capturedAt: "2026-12-04T10:00:00.000Z",
  server: { version: "1.4.0", build: "2026-12-04 abc1234" },
};
/** What no sentence a person reads from the desk may contain (shared/fixDeskOrders.test.ts holds the same list). */
const UNFRIENDLY = /token|unauthori[sz]ed|invalid|payload|bearer|header|authori[sz]ation|\b[1-5]\d\d\b/i;
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

describe.skipIf(!configured)("the builders' desk, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  let deskToken = TOKEN;
  const notices: any[] = [];
  const limitsAsked: string[] = [];
  const overBuckets = new Set<string>();
  const uploadsDir = path.join(os.tmpdir(), `fixdesk-orders-uploads-${process.pid}`, "uploads");
  const shotsDir = feedbackShotsDir(uploadsDir);
  const wasFrontend = process.env.FRONTEND_URL;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table
  const deps = () => ({ getPool: () => pool, notify: async (n: any) => { notices.push(n); return { inserted: true }; } });

  let ipSeq = 0;
  /** A fresh address per test by default, so one test's misses never spend another's budget. */
  let ip = "198.51.100.1";

  function call(p: string, init: { method?: string; token?: string | null; header?: string; json?: unknown; from?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { "x-test-ip": init.from ?? ip };
    if (init.header !== undefined) headers.authorization = init.header;
    else if (init.token !== null) headers.authorization = `Bearer ${init.token ?? TOKEN}`;
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }

  /** A builder's picture, as multipart; `null` sends no body at all. */
  function upload(id: string, form: Record<string, string | Blob> | null, init: { from?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { "x-test-ip": init.from ?? ip, authorization: `Bearer ${TOKEN}` };
    let body: FormData | undefined;
    if (form) {
      body = new FormData();
      for (const [k, v] of Object.entries(form)) {
        if (typeof v === "string") body.set(k, v);
        else body.set(k, v, "picture.png");
      }
    }
    return fetch(`${base}/api/fix-desk/orders/${id}/pictures`, { method: "POST", headers, body }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  /** A real, tiny PNG that sharp can open. */
  const tinyPng = async (): Promise<Buffer> => (await import("sharp")).default({ create: { width: 4, height: 4, channels: 3, background: "#336699" } }).png().toBuffer();

  let seq = 0;
  /** One report row, as the desk would hold it once accepted. Every field can be overridden. */
  async function seed(o: Record<string, unknown> = {}): Promise<string> {
    seq++;
    const id = String(o.id ?? `fb-1764842400${String(seq).padStart(3, "0")}-a${seq}`);
    const r = {
      kind: "bug",
      title: "Reporter words: the wall is blank",
      detail: "Reporter detail: Ana saw nothing after a week.",
      page_url: "https://village.example/wall/ana?x=1",
      submitted_by: "m-ana",
      status: "planned",
      judge_lane: "green",
      work_state: "queued",
      work_brief: "The gratitude wall is empty\nThe wall at /wall shows no cards after a week. Done looks like: cards show.",
      accepted_how: "person",
      accepted_by: "m-admin",
      duplicate_of: null,
      context_json: JSON.stringify(CONTEXT),
      understood: "Reporter read-back words",
      answers_json: JSON.stringify([{ q: "Which wall?", a: "Reporter answer words" }]),
      picture_to_builders: 0,
      screenshot_file: null,
      reopen_count: 0,
      claimed_by: null,
      created_offset_s: seq,
      ...o,
    } as Record<string, any>;
    await q(
      "INSERT INTO `feedback_items` (`id`,`kind`,`title`,`detail`,`page_url`,`submitted_by`,`fingerprint`,`status`,`judge_lane`,`work_state`,`work_brief`,`accepted_how`,`accepted_by`,`accepted_at`,`duplicate_of`,`context_json`,`understood`,`answers_json`,`picture_to_builders`,`screenshot_file`,`reopen_count`,`claimed_by`,`created_at`) " +
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NOW(),?,?,?,?,?,?,?,?, NOW() - INTERVAL 1 DAY + INTERVAL ? SECOND)",
      [id, r.kind, r.title, r.detail, r.page_url, r.submitted_by, `fp-${id}`.slice(0, 64), r.status, r.judge_lane, r.work_state, r.work_brief, r.accepted_how, r.accepted_by, r.duplicate_of, r.context_json, r.understood, r.answers_json, r.picture_to_builders, r.screenshot_file, r.reopen_count, r.claimed_by, r.created_offset_s],
    );
    return id;
  }
  const row = async (id: string) => (await q("SELECT * FROM `feedback_items` WHERE `id` = ?", [id]))[0];
  const notesOf = async (id: string) => q("SELECT * FROM `feedback_notes` WHERE `feedback_id` = ? ORDER BY `created_at`, `id`", [id]);

  beforeAll(async () => {
    process.env.FRONTEND_URL = "https://village.example";
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async (bucket: string) => {
        limitsAsked.push(bucket);
        return [...overBuckets].some((b) => bucket.startsWith(b));
      },
      clientIp: (req: any) => String(req.headers["x-test-ip"] ?? "203.0.113.9"),
      uploadsDir,
      deskToken: () => deskToken,
    });
    // A member's own route beside it, with the real session check, to prove the desk token is nobody there.
    registerFeedback(app, {
      isAdmin: async () => false,
      authedUser: async (req: any) => {
        const h = String(req.headers.authorization ?? "");
        return h.startsWith("Bearer ") ? decodeToken("a-test-auth-secret-of-enough-length", h.slice(7), 30) : null;
      },
      getPool: () => pool,
      notify: async () => ({ inserted: true }),
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir,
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
    fs.rmSync(path.dirname(uploadsDir), { recursive: true, force: true });
  });

  beforeEach(async () => {
    notices.length = 0;
    limitsAsked.length = 0;
    overBuckets.clear();
    dials.clear();
    dials.set("feedback.fix_desk", "true");
    deskToken = TOKEN;
    ip = `198.51.100.${++ipSeq}`;
    await q("DELETE FROM `feedback_notes` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `fix_desk_pictures` WHERE `id` IS NOT NULL");
  });

  const ROUTES = (id: string): Array<[string, string, unknown?]> => [
    ["GET", "/api/fix-desk/orders?state=queued"],
    ["GET", `/api/fix-desk/orders/${id}`],
    ["POST", `/api/fix-desk/orders/${id}/claim`, { by: "github:o/r#1" }],
    ["POST", `/api/fix-desk/orders/${id}/report`, { state: "released" }],
    ["GET", `/api/fix-desk/orders/${id}/picture`],
    // The builder's before and after pictures (spec 7b): the same door, before any body is read.
    ["POST", `/api/fix-desk/orders/${id}/pictures`, { which: "before" }],
    ["DELETE", `/api/fix-desk/orders/${id}/pictures/fdp-nothing`],
  ];

  describe("the door", () => {
    it("answers 404 on every route with no token set, as if the route did not exist", async () => {
      const id = await seed();
      deskToken = "";
      for (const [method, p, json] of ROUTES(id)) expect((await call(p, { method, json })).status, `${method} ${p}`).toBe(404);
      // Nothing was counted on the 404 path: a disabled desk costs a stranger's flood nothing.
      expect(limitsAsked).toEqual([]);
    });

    it("answers 404 with a token one character short of 32, even when the caller sends that exact token", async () => {
      const id = await seed();
      deskToken = "s".repeat(31);
      for (const [method, p, json] of ROUTES(id)) expect((await call(p, { method, json, token: deskToken })).status, `${method} ${p}`).toBe(404);
      deskToken = "s".repeat(32);
      expect((await call("/api/fix-desk/orders", { token: deskToken })).status).toBe(200);
    });

    it("answers 404 while the dial feedback.fix_desk is off, with the right token", async () => {
      const id = await seed();
      dials.set("feedback.fix_desk", "false");
      for (const [method, p, json] of ROUTES(id)) expect((await call(p, { method, json })).status, `${method} ${p}`).toBe(404);
    });

    it("answers 401, never 404, to a wrong token, a missing header and a header that is not a bearer", async () => {
      const id = await seed();
      // Each route from its own address, so seven wrong keys never spend one address's ten.
      for (const [i, [method, p, json]] of ROUTES(id).entries()) {
        expect((await call(p, { method, json, token: TOKEN.slice(0, -1) + "X", from: `192.0.2.${10 + i}` })).status, `wrong: ${method} ${p}`).toBe(401);
      }
      expect((await call("/api/fix-desk/orders", { token: null })).status).toBe(401);
      expect((await call("/api/fix-desk/orders", { header: TOKEN })).status).toBe(401);
      expect((await call("/api/fix-desk/orders", { token: TOKEN + "extra" })).status).toBe(401);
      expect((await call("/api/fix-desk/orders", { token: TOKEN.slice(0, 32) })).status).toBe(401);
      expect((await call("/api/fix-desk/orders")).status).toBe(200);
    });

    it("never logs what was sent on a refused attempt", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const sent = "a-guess-that-must-never-reach-a-log-line-0000";
      await call("/api/fix-desk/orders", { token: sent });
      const logged = warn.mock.calls.map((c) => c.join(" ")).join("\n");
      warn.mockRestore();
      expect(logged).toContain("refused");
      expect(logged).not.toContain(sent);
      expect(logged).not.toContain(TOKEN);
    });

    it("stops comparing after ten wrong tokens from one address in an hour, even when the eleventh is right", async () => {
      for (let i = 0; i < 10; i++) expect((await call("/api/fix-desk/orders", { token: `wrong-${i}` })).status).toBe(401);
      expect((await call("/api/fix-desk/orders")).status).toBe(429);
      // Another address is not held by this one's misses.
      expect((await call("/api/fix-desk/orders", { from: "192.0.2.77" })).status).toBe(200);
    });

    it("asks overLimit by address on every request, and on the token for reads and writes apart", async () => {
      const id = await seed();
      await call("/api/fix-desk/orders");
      await call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "me" } });
      expect(limitsAsked).toEqual([`fix-desk-addr:${ip}`, "fix-desk-token:read", `fix-desk-addr:${ip}`, "fix-desk-token:write"]);
      overBuckets.add("fix-desk-addr:");
      expect((await call("/api/fix-desk/orders")).status).toBe(429);
      overBuckets.clear();
      overBuckets.add("fix-desk-token:write");
      expect((await call(`/api/fix-desk/orders/${id}/report`, { method: "POST", json: { state: "released" } })).status).toBe(429);
      expect((await call("/api/fix-desk/orders")).status).toBe(200);
    });

    it("compares in constant time: timingSafeEqual runs for a right token, a wrong one, and one of another length", () => {
      const spy = vi.spyOn(crypto, "timingSafeEqual");
      expect(deskTokenMatches(TOKEN, TOKEN)).toBe(true);
      expect(deskTokenMatches(TOKEN.replace(/.$/, "Y"), TOKEN)).toBe(false);
      expect(deskTokenMatches("short", TOKEN)).toBe(false);
      expect(deskTokenMatches(null, TOKEN)).toBe(false);
      expect(spy).toHaveBeenCalledTimes(4);
      // Both sides arrive as 32-byte digests, so the length sent is never what is compared.
      for (const [a, b] of spy.mock.calls) expect([(a as Buffer).length, (b as Buffer).length]).toEqual([32, 32]);
      spy.mockRestore();
      expect(deskTokenMatches(TOKEN, "s".repeat(31))).toBe(false);
    });
  });

  describe("every refusal a person can read (Rye, 4 Dec 2026: a more helpful error to non-technical people)", () => {
    it("walks every error path: each body has its code, a plain message and what to do, and never the key or a stumbling word", async () => {
      const seen: Array<{ path: string; status: number; body: any }> = [];
      const take = async (label: string, r: Promise<Response>, status: number) => {
        const res = await r;
        expect(res.status, label).toBe(status);
        seen.push({ path: label, status, body: await res.json() });
      };
      const queued = await seed();
      const plain = await seed({ picture_to_builders: 0 });
      const taken = await seed({ work_state: "claimed", claimed_by: "first" });

      await take("wrong key", call("/api/fix-desk/orders", { token: "a-desk-key-this-village-never-saw-0000" }), 401); // module-review-ok: a made-up key, sent to prove a key the village never saved is refused
      await take("no key sent", call("/api/fix-desk/orders", { token: null }), 401);
      await take("list of the wrong state", call("/api/fix-desk/orders?state=claimed"), 400);
      await take("unknown order", call("/api/fix-desk/orders/fb-nobody"), 404);
      await take("claim of an unknown order", call("/api/fix-desk/orders/fb-nobody/claim", { method: "POST", json: { by: "me" } }), 404);
      await take("report on an unknown order", call("/api/fix-desk/orders/fb-nobody/report", { method: "POST", json: { state: "released" } }), 404);
      await take("picture of an unknown order", call("/api/fix-desk/orders/fb-nobody/picture"), 404);
      await take("no picture", call(`/api/fix-desk/orders/${plain}/picture`), 404);
      await take("claim with no name", call(`/api/fix-desk/orders/${queued}/claim`, { method: "POST", json: {} }), 400);
      await take("already taken", call(`/api/fix-desk/orders/${taken}/claim`, { method: "POST", json: { by: "second" } }), 409);
      await take("unknown report", call(`/api/fix-desk/orders/${taken}/report`, { method: "POST", json: { state: "done" } }), 400);
      await take("in review with no pull request", call(`/api/fix-desk/orders/${taken}/report`, { method: "POST", json: { state: "in_review" } }), 400);
      await take("report before taking it", call(`/api/fix-desk/orders/${queued}/report`, { method: "POST", json: { state: "released" } }), 409);
      overBuckets.add("fix-desk-token:read");
      await take("the key used a great deal", call("/api/fix-desk/orders"), 429);
      overBuckets.clear();
      overBuckets.add("fix-desk-addr:");
      await take("one connection asking a great deal", call("/api/fix-desk/orders"), 429);
      overBuckets.clear();
      const from = "192.0.2.200";
      for (let i = 0; i < 10; i++) await call("/api/fix-desk/orders", { token: `a-wrong-desk-key-number-${i}-0000000000`, from });
      await take("paused after wrong keys", call("/api/fix-desk/orders", { from }), 429);

      // The builder's measure and its before and after pictures (spec 7b).
      const report = (id: string, json: unknown) => call(`/api/fix-desk/orders/${id}/report`, { method: "POST", json });
      await take("a measure it cannot read", report(taken, { state: "in_review", ref: "o/r#1", measure: { files: 1.5, lines: 2, migration: false } }), 400);
      await take("a measure with another report", report(taken, { state: "released", measure: { files: 1, lines: 2, migration: false } }), 400);
      const pic = (id: string, form: Record<string, string | Blob> | null, init: { from?: string } = {}) => upload(id, form, init);
      const png = new Blob([await tinyPng()], { type: "image/png" });
      await take("a picture on work nobody holds", pic(queued, { which: "before", picture: png }), 409);
      await take("a picture with no which", pic(taken, { picture: png }), 400);
      await take("no picture at all", pic(taken, null), 400);
      await take("a picture of the wrong kind", pic(taken, { which: "after", picture: new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/png" }) }), 400);
      await take("a picture that cannot be opened", pic(taken, { which: "after", picture: new Blob([PNG], { type: "image/png" }) }), 400);
      {
        // Past the pixel ceiling: a real 1x1 PNG whose header then declares 8000 by 8000, its CRC made good again.
        const sharp = (await import("sharp")).default;
        const huge = Buffer.from(await sharp({ create: { width: 1, height: 1, channels: 3, background: "#000" } }).png().toBuffer());
        huge.writeUInt32BE(8000, 16);
        huge.writeUInt32BE(8000, 20);
        let c = ~0 >>> 0;
        for (const byte of huge.subarray(12, 29)) {
          c ^= byte;
          for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
        }
        huge.writeUInt32BE(~c >>> 0, 29);
        await take("a picture past the pixel ceiling", pic(taken, { which: "after", picture: new Blob([huge], { type: "image/png" }) }), 400);
        const frame = (bg: string) => sharp({ create: { width: 4, height: 4, channels: 3, background: bg } }).png().toBuffer();
        const gif = await sharp([await frame("#f00"), await frame("#00f")], { join: { animated: true } }).gif().toBuffer();
        await take("a picture that moves", pic(taken, { which: "after", picture: new Blob([gif], { type: "image/gif" }) }), 400);
      }
      await take("a picture too large", pic(taken, { which: "after", picture: new Blob([Buffer.alloc(4 * 1024 * 1024 + 10, 1)], { type: "image/png" }) }), 413);
      await take("taking off a picture that is not there", call(`/api/fix-desk/orders/${taken}/pictures/fdp-nobody`, { method: "DELETE" }), 404);
      // The village cannot store it: the builders' folder is a file, so the write fails and the row is taken back.
      const picDir = path.join(path.dirname(uploadsDir), "private-fix-desk-pictures");
      fs.rmSync(picDir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(picDir), { recursive: true });
      fs.writeFileSync(picDir, "not a folder");
      await take("a picture the village cannot store", pic(taken, { which: "after", picture: png }), 503);
      fs.rmSync(picDir, { force: true });
      expect(await q("SELECT * FROM `fix_desk_pictures` WHERE `feedback_id` = ?", [taken])).toEqual([]);
      for (let i = 0; i < 4; i++) expect((await pic(taken, { which: "before", picture: png })).status).toBe(200);
      await take("a fifth picture", pic(taken, { which: "after", picture: png }), 409);
      overBuckets.add("fix-desk-token:pictures");
      await take("the key sent a great many pictures", pic(taken, { which: "after", picture: png }), 429);
      overBuckets.clear();

      for (const { path: label, body } of seen) {
        expect(Object.keys(body).sort(), label).toEqual(["error", "message", "whatToDo"]);
        expect(body.error, label).toMatch(/^[a-z_]+$/);
        for (const words of [body.message, body.whatToDo]) {
          expect(typeof words === "string" && words.trim().length > 10, label).toBe(true);
          expect(words, label).not.toMatch(UNFRIENDLY);
          expect(words, label).not.toContain(TOKEN);
          expect(words, label).not.toContain("a-desk-key-this-village-never-saw");
        }
      }
      // Every refusal in the catalog is reachable here but one: `moved`, a race between the read and the write.
      const codes = new Set(seen.map((s) => s.body.error));
      expect([...new Set(Object.values(DESK_ERRORS).map((e) => e.error))].filter((c) => !codes.has(c))).toEqual(["moved"]);
      expect(seen.find((s) => s.path === "wrong key")!.body).toEqual(DESK_ERRORS.keyNotRecognised);
    });

    it("keeps the closed desk's 404 bare: it confirms nothing", async () => {
      deskToken = "";
      const r = await call("/api/fix-desk/orders/fb-nobody");
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: "Not found" });
      deskToken = TOKEN;
      dials.set("feedback.fix_desk", "false");
      expect(await (await call("/api/fix-desk/orders")).json()).toEqual({ error: "Not found" });
    });
  });

  describe("the token at save time", () => {
    it("refuses a value under 32 characters and one starting vat_, each with its sentence, and lets a good value save", async () => {
      expect(fixDeskTokenWriteRefusal("fix_desk_token", "s".repeat(31))).toBe(
        "That desk key is too short to keep the village safe. Make it longer: at least 32 characters, with no spaces. A password manager's generator makes a good one.",
      );
      expect(fixDeskTokenWriteRefusal("fix_desk_token", `  ${"s".repeat(31)}  `)).toMatch(/too short/);
      expect(fixDeskTokenWriteRefusal("fix_desk_token", `vat_${"a".repeat(40)}`)).toBe(
        "That starts with vat_, so it looks like an agent's own key, which is a different thing and would never reach the desk. Make up a new key for the desk instead: a long random string with no spaces, at least 32 characters long.",
      );
      // A bearer value cannot carry a space, so a key with any whitespace inside it is refused where the founder saves it.
      const spaced = "a long phrase only the founder would write, 2026";
      for (const v of [spaced, `${"k".repeat(20)}\t${"k".repeat(20)}`, `${"k".repeat(20)}\n${"k".repeat(20)}`]) {
        expect(fixDeskTokenWriteRefusal("fix_desk_token", v)).toBe(DESK_KEY_HAS_SPACES);
      }
      expect(DESK_KEY_HAS_SPACES).toBe("A desk key cannot have spaces in it. Join the words with dashes, or use a password manager's generator, and make it at least 32 characters.");
      // Spaces only at the ends are trimmed off, never refused.
      expect(fixDeskTokenWriteRefusal("fix_desk_token", `  ${TOKEN}  `)).toBeNull();
      for (const v of ["s".repeat(31), `vat_${"a".repeat(40)}`, spaced]) expect(fixDeskTokenWriteRefusal("fix_desk_token", v)).not.toMatch(UNFRIENDLY);
      // The sentence never carries the value.
      expect(fixDeskTokenWriteRefusal("fix_desk_token", `vat_${"a".repeat(40)}`)).not.toContain("a".repeat(8));
      // Clearing always passes, a good value passes, and no other slot is this rule's business.
      expect(fixDeskTokenWriteRefusal("fix_desk_token", "")).toBeNull();
      expect(fixDeskTokenWriteRefusal("fix_desk_token", TOKEN)).toBeNull();
      expect(fixDeskTokenWriteRefusal("entrance_pass_token", "short")).toBeNull();
      // A good value saves, sealed, and is exactly what the desk then compares against.
      const env = { ...process.env, VILLAGE_SECRETS_KEY: "ab".repeat(32) } as NodeJS.ProcessEnv;
      await loadSecrets(pool, env, { readOnly: true });
      await putSecret(pool, "fix_desk_token", TOKEN, "desk-test", env);
      const stored = secretValue("fix_desk_token", env);
      expect(stored).toBe(TOKEN);
      expect(deskTokenMatches(TOKEN, stored)).toBe(true);
      const raw = JSON.stringify(await q("SELECT `value` FROM `app_config` WHERE `config_key` = 'integration-secrets'"));
      expect(raw).not.toContain(TOKEN);
      await putSecret(pool, "fix_desk_token", "", "desk-test", env);
      expect(secretValue("fix_desk_token", env)).toBe("");
    });
  });

  describe("the token reaches nothing else", () => {
    it("is no session, no agent token, and a member's own route reads it as nobody", async () => {
      expect(decodeToken("a-test-auth-secret-of-enough-length", TOKEN, 30)).toBeNull();
      expect(isAgentBearer(`Bearer ${TOKEN}`)).toBe(false);
      const r = await call("/api/feedback/mine");
      expect(r.status).toBe(401);
      expect(r.headers.get("set-cookie")).toBeNull();
      const desk = await call("/api/fix-desk/orders");
      expect(desk.headers.get("set-cookie")).toBeNull();
    });

    it("is the only thing the entrance lets through on /api/fix-desk, and the entrance still gates its neighbours", () => {
      expect(apiBehindEntrance("/api/fix-desk/orders")).toBe(false);
      expect(apiBehindEntrance("/api/fix-desk/orders/fb-1/picture")).toBe(false);
      expect(apiBehindEntrance("/api/fix-desks")).toBe(true);
      expect(apiBehindEntrance("/api/fix-deskX")).toBe(true);
      expect(apiBehindEntrance("/api/fix-desk-anything/orders")).toBe(true);
      expect(apiBehindEntrance("/api/feedback/mine")).toBe(true);
    });
  });

  describe("what an order is", () => {
    it("answers exactly the contract's keys, and none of the reporter's words, name, notes or who accepted it", async () => {
      const id = await seed({ claimed_by: null });
      await q("INSERT INTO `feedback_notes` (`id`,`feedback_id`,`author_kind`,`author_id`,`body`) VALUES ('fbn-1', ?, 'desk', 'm-admin', 'A desk note words')", [id]);
      const r = await call(`/api/fix-desk/orders/${id}`);
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const { order } = await r.json();
      expect(Object.keys(order)).toEqual([...FIX_ORDER_KEYS]);
      expect(order).toMatchObject({
        id,
        state: "queued",
        claimedBy: null,
        kind: "bug",
        lane: "green",
        title: "The gratitude wall is empty",
        brief: "The gratitude wall is empty\nThe wall at /wall shows no cards after a week. Done looks like: cards show.",
        pagePath: "/wall/ana",
        view: { place: "fire", view: "fixes" },
        hasPicture: false,
        acceptedHow: "person",
      });
      expect(order.context.path).toBe("/quests/q-12");
      expect(Object.keys(order.village)).toEqual(["version", "build"]);
      const text = JSON.stringify(order);
      for (const secret of ["Reporter words", "Reporter detail", "Reporter read-back", "Reporter answer", "A desk note", "m-ana", "m-admin"]) {
        expect(text, secret).not.toContain(secret);
      }
      // The list answers the same shape.
      const list = await (await call("/api/fix-desk/orders?state=queued")).json();
      expect(list.orders.map((o: any) => Object.keys(o))).toEqual([[...FIX_ORDER_KEYS]]);
    });

    it("makes an order of a person's acceptance the judge never saw, and reads its lane as yellow", async () => {
      const id = await seed({ judge_lane: null, accepted_how: "person" });
      const list = await (await call("/api/fix-desk/orders")).json();
      expect(list.orders.map((o: any) => [o.id, o.lane, o.acceptedHow])).toEqual([[id, "yellow", "person"]]);
      expect((await (await call(`/api/fix-desk/orders/${id}`)).json()).order.lane).toBe("yellow");
      const claimed = await call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "local:rye" } });
      expect(claimed.status).toBe(200);
      expect((await claimed.json()).order).toMatchObject({ state: "claimed", lane: "yellow" });
      // The lane is read, never written: the row still has none.
      expect((await row(id)).judge_lane).toBeNull();
    });

    it("lists twenty real orders even when older rows with blank briefs come first", async () => {
      for (let i = 0; i < 30; i++) await seed({ work_brief: "\n \n" });
      const real: string[] = [];
      for (let i = 0; i < 22; i++) real.push(await seed());
      const list = await (await call("/api/fix-desk/orders")).json();
      expect(list.orders.map((o: any) => o.id)).toEqual(real.slice(0, 20));
    });

    it("never makes an order of a red row, a repeat, a feedback kind, a brief-less row, a lane-less row not a person's, or one not planned", async () => {
      const root = await seed();
      const not = [
        await seed({ judge_lane: "red" }),
        await seed({ judge_lane: "red", work_state: "claimed", claimed_by: "x" }),
        await seed({ duplicate_of: root }),
        await seed({ kind: "feedback" }),
        await seed({ work_brief: null }),
        await seed({ work_brief: "   \n  " }),
        await seed({ work_brief: "" }),
        await seed({ judge_lane: null, accepted_how: "founder" }),
        await seed({ judge_lane: null, accepted_how: "green" }),
        await seed({ judge_lane: "red", accepted_how: "person" }),
        await seed({ status: "seen" }),
        await seed({ status: "done", work_state: "live" }),
        await seed({ work_state: "gave_up" }),
        await seed({ work_state: "reopened" }),
        await seed({ work_state: null }),
      ];
      const list = await (await call("/api/fix-desk/orders")).json();
      expect(list.orders.map((o: any) => o.id)).toEqual([root]);
      for (const id of not) {
        expect((await call(`/api/fix-desk/orders/${id}`)).status, id).toBe(404);
        expect((await call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "me" } })).status, id).toBe(404);
        expect((await call(`/api/fix-desk/orders/${id}/report`, { method: "POST", json: { state: "released" } })).status, id).toBe(404);
        expect((await call(`/api/fix-desk/orders/${id}/picture`)).status, id).toBe(404);
      }
      expect((await call("/api/fix-desk/orders/fb-nobody")).status).toBe(404);
    });

    it("lists only queued orders, oldest first, twenty at most; only state=queued is asked", async () => {
      const ids: string[] = [];
      for (let i = 0; i < 22; i++) ids.push(await seed());
      await seed({ work_state: "claimed", claimed_by: "someone", created_offset_s: -100 });
      const list = await (await call("/api/fix-desk/orders?state=queued")).json();
      expect(list.orders.map((o: any) => o.id)).toEqual(ids.slice(0, 20));
      expect((await call("/api/fix-desk/orders?state=claimed")).status).toBe(400);
    });
  });

  /*
   * THE PAGE'S ADDRESS IN AN ORDER. Rye, 4 Dec 2026: "The public github issue can have the whole address". So a profile's
   * path reaches a builder whole. A door code in the path is a credential, never an address (the security review), so it
   * arrives blanked, including from a row stored before the rule (its raw page_url and its old context).
   */
  describe("the page's address in an order", () => {
    it("a /profile/<handle> path reaches a builder whole, and a /door/<code> path arrives blanked", async () => {
      const prof = await seed({ page_url: "https://village.example/profile/ana-lucia", context_json: JSON.stringify({ ...CONTEXT, path: "/profile/ana-lucia", trail: ["/profile/ana-lucia"] }) });
      const door = await seed({
        page_url: "https://village.example/door/K7Q2ZP",
        context_json: JSON.stringify({ ...CONTEXT, path: "/door/K7Q2ZP", trail: ["/door/K7Q2ZP"], failed: [{ method: "GET", path: "/api/rites/door/K7Q2ZP", status: 404, at: 1764842400000 }] }),
      });
      const p = (await (await call(`/api/fix-desk/orders/${prof}`)).json()).order;
      expect(p.pagePath).toBe("/profile/ana-lucia");
      expect(p.context.path).toBe("/profile/ana-lucia");
      const d = (await (await call(`/api/fix-desk/orders/${door}`)).json()).order;
      expect(d.pagePath).toBe("/door/…");
      expect(d.context.path).toBe("/door/…");
      expect(d.context.trail).toEqual(["/door/…"]);
      expect(d.context.failed[0].path).toBe("/api/rites/door/…");
      const listed = JSON.stringify(await (await call("/api/fix-desk/orders?state=queued")).json());
      expect(listed).not.toContain("K7Q2ZP");
      expect(listed).toContain("/profile/ana-lucia");
    });
  });

  describe("claiming", () => {
    it("two claims at once: one wins, the other is told 409, and the winner's label is kept", async () => {
      const id = await seed();
      const [a, b] = await Promise.all([
        call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "github:o/r#1" } }),
        call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "local:rye" } }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const winner = a.status === 200 ? await a.json() : await b.json();
      const r = await row(id);
      expect(r.work_state).toBe("claimed");
      expect(r.claimed_by).toBe(winner.order.claimedBy);
      expect(r.claimed_at).not.toBeNull();
      expect(winner.order.state).toBe("claimed");
      // Still readable while claimed, so a builder can see it is taken.
      expect((await (await call(`/api/fix-desk/orders/${id}`)).json()).order.state).toBe("claimed");
    });

    it("needs a label, at most 80 characters kept", async () => {
      const id = await seed();
      expect((await call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: {} })).status).toBe(400);
      expect((await call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "   " } })).status).toBe(400);
      expect((await call(`/api/fix-desk/orders/${id}/claim`, { method: "POST", json: { by: "x".repeat(200) } })).status).toBe(200);
      expect((await row(id)).claimed_by).toBe("x".repeat(80));
    });
  });

  describe("reporting, every transition from every state", () => {
    const report = (id: string, json: unknown) => call(`/api/fix-desk/orders/${id}/report`, { method: "POST", json });

    it("refuses every report on a queued order with 409, and a state it does not know with 400", async () => {
      const id = await seed();
      for (const state of ["in_review", "gave_up", "released"]) expect((await report(id, { state, ref: "o/r#1" })).status, state).toBe(409);
      expect((await report(id, { state: "live" })).status).toBe(400);
      expect((await row(id)).work_state).toBe("queued");
    });

    for (const from of ["claimed", "in_review"] as const) {
      it(`from ${from}: in_review stores the pull request, and needs one`, async () => {
        const id = await seed({ work_state: from, claimed_by: "github:o/r#1" });
        expect((await report(id, { state: "in_review" })).status).toBe(400);
        const r = await report(id, { state: "in_review", ref: "o/r#42", note: "Opened as a draft. Call 555-123-4567." });
        expect(r.status).toBe(200);
        const body = await r.json();
        expect(body.state).toBe("in_review");
        expect(body.order.state).toBe("in_review");
        const after = await row(id);
        expect([after.work_state, after.work_ref, after.status, after.claimed_by]).toEqual(["in_review", "o/r#42", "planned", "github:o/r#1"]);
        const notes = await notesOf(id);
        expect(notes.map((n: any) => [n.author_kind, n.author_id])).toEqual([["builder", null]]);
        expect(notes[0].body).not.toContain("555-123-4567");
      });

      it(`from ${from}: gave_up sends it back to the Fire with the builder's note`, async () => {
        const id = await seed({ work_state: from, claimed_by: "github:o/r#1" });
        const r = await report(id, { state: "gave_up", note: "The diff reads red: it touches sign-in." });
        expect(r.status).toBe(200);
        expect((await r.json()).order).toBeNull();
        const after = await row(id);
        expect([after.work_state, after.status, after.claimed_by, after.claimed_at]).toEqual(["gave_up", "seen", null, null]);
        expect((await notesOf(id)).map((n: any) => [n.author_kind, n.body])).toEqual([["builder", "The diff reads red: it touches sign-in."]]);
        expect((await call(`/api/fix-desk/orders/${id}`)).status).toBe(404);
      });

      it(`from ${from}: released puts it back in the queue with nobody holding it`, async () => {
        const id = await seed({ work_state: from, claimed_by: "github:o/r#1" });
        const r = await report(id, { state: "released" });
        expect(r.status).toBe(200);
        expect((await r.json()).order).toMatchObject({ state: "queued", claimedBy: null });
        const after = await row(id);
        expect([after.work_state, after.status, after.claimed_by, after.claimed_at]).toEqual(["queued", "planned", null, null]);
        expect(await notesOf(id)).toEqual([]);
      });
    }

    it("a give-up with no words still leaves the desk a note", async () => {
      const id = await seed({ work_state: "claimed", claimed_by: "me" });
      expect((await report(id, { state: "gave_up" })).status).toBe(200);
      expect((await notesOf(id)).map((n: any) => n.body)).toEqual(["The builder gave up and left no reason."]);
    });
  });

  describe("the picture", () => {
    const SHOT = "feedbackshot-1764842400000-ab12cd.png";
    const pictureOrder = () => seed({ picture_to_builders: 1, screenshot_file: SHOT });
    const hasPicture = async (id: string) => (await (await call(`/api/fix-desk/orders/${id}`)).json()).order.hasPicture;

    beforeEach(() => {
      fs.mkdirSync(shotsDir, { recursive: true });
      fs.writeFileSync(path.join(shotsDir, SHOT), PNG);
      dials.set("feedback.builders_see_pictures", "true");
    });

    it("is served with the private headers and the image's own type when all three conditions hold", async () => {
      const id = await pictureOrder();
      const r = await call(`/api/fix-desk/orders/${id}/picture`, { header: `Bearer ${TOKEN}` });
      expect(r.status).toBe(200);
      expect(r.redirected).toBe(false);
      expect(r.headers.get("content-type")).toBe("image/png");
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect(r.headers.get("content-security-policy")).toContain("sandbox");
      expect(Buffer.from(await r.arrayBuffer()).equals(PNG)).toBe(true);
      expect(await hasPicture(id)).toBe(true);
    });

    it("is 404, and hasPicture false, when the reporter was not told at Send", async () => {
      const id = await seed({ picture_to_builders: 0, screenshot_file: SHOT });
      expect((await call(`/api/fix-desk/orders/${id}/picture`)).status).toBe(404);
      expect(await hasPicture(id)).toBe(false);
    });

    it("is 404, and hasPicture false, when the village stopped letting builders see pictures", async () => {
      const id = await pictureOrder();
      dials.set("feedback.builders_see_pictures", "false");
      expect((await call(`/api/fix-desk/orders/${id}/picture`)).status).toBe(404);
      expect(await hasPicture(id)).toBe(false);
    });

    it("is 404, and hasPicture false, when the file is gone", async () => {
      const id = await pictureOrder();
      fs.rmSync(path.join(shotsDir, SHOT));
      expect((await call(`/api/fix-desk/orders/${id}/picture`)).status).toBe(404);
      expect(await hasPicture(id)).toBe(false);
    });

    it("is 404 for a stored name the form never minted", async () => {
      fs.writeFileSync(path.join(shotsDir, "elsewhere.png"), PNG);
      const id = await seed({ picture_to_builders: 1, screenshot_file: "../private-feedback-shots/elsewhere.png" });
      expect((await call(`/api/fix-desk/orders/${id}/picture`)).status).toBe(404);
      expect(await hasPicture(id)).toBe(false);
    });
  });

  describe("the stalled claim (fix-desk-claims)", () => {
    it("returns a claim older than 48 hours to the queue with a note, and leaves a younger claim and any review alone", async () => {
      const old = await seed({ work_state: "claimed", claimed_by: "gone" });
      const young = await seed({ work_state: "claimed", claimed_by: "here" });
      const review = await seed({ work_state: "in_review", claimed_by: "pr" });
      await q("UPDATE `feedback_items` SET `claimed_at` = NOW() - INTERVAL 49 HOUR WHERE `id` IN (?, ?)", [old, review]);
      await q("UPDATE `feedback_items` SET `claimed_at` = NOW() - INTERVAL 47 HOUR WHERE `id` = ?", [young]);
      expect(await runFixDeskClaims(pool, builderPicturesDir(uploadsDir))).toBe("1 lapsed claim(s) back in the queue");
      expect([(await row(old)).work_state, (await row(old)).claimed_by]).toEqual(["queued", null]);
      expect((await notesOf(old)).map((n: any) => [n.author_kind, n.body])).toEqual([["builder", "The claim lapsed: no report came in 48 hours, so the order is back in the queue."]]);
      expect((await row(young)).work_state).toBe("claimed");
      expect((await row(review)).work_state).toBe("in_review");
      expect(await runFixDeskClaims(pool, builderPicturesDir(uploadsDir))).toBe("no claim lapsed");
    });
  });

  describe("live, with no call to GitHub (fix-desk-live)", () => {
    it("marks a planned root live once, tells its reporter and its repeats' with the link, and tells nobody the second time", async () => {
      const root = await seed({ id: "fb-1764842400000-root0001", work_state: "in_review", page_url: "https://village.example/wall" });
      await seed({ id: "fb-1764842400000-rept0001", duplicate_of: root, submitted_by: "m-ben", status: "seen", work_state: null, judge_lane: null });
      const other = await seed({ id: "fb-1764842400000-left0001" });
      expect(await runFixDeskLive(deps(), [root, "fb-1764842400000-elsewhere"])).toBe("1 fix(es) live, 2 reporter(s) told");
      expect([(await row(root)).status, (await row(root)).work_state]).toEqual(["done", "live"]);
      expect((await row(other)).status).toBe("planned");
      expect(notices.map((n) => [n.userId, n.type, n.dedupeKey])).toEqual([
        ["m-ana", "feedback", `feedback:${root}:done`],
        ["m-ben", "feedback", "feedback:fb-1764842400000-rept0001:done"],
      ]);
      expect(notices[0].link).toBe(`/wall#report-${root}`);
      expect(notices[0].body).toContain("Is it fixed?");
      expect(await runFixDeskLive(deps(), [root])).toBe("nothing new is live");
      expect(notices).toHaveLength(2);
    });

    it("never marks a row whose line is absent, and a line for another village's report matches nothing here", async () => {
      const id = await seed();
      expect(await runFixDeskLive(deps(), [])).toBe("nothing landed");
      expect(await runFixDeskLive(deps(), ["fb-1700000000000-othervil", "not a line!", `${id}#1`])).toBe("nothing new is live");
      expect((await row(id)).status).toBe("planned");
      expect(notices).toEqual([]);
    });

    it("after a reopening, only the <id>#<n> line makes it live again, and it rings under a new key", async () => {
      const id = await seed({ id: "fb-1764842400000-reop0001", status: "planned", work_state: "reopened", reopen_count: 1 });
      expect(await runFixDeskLive(deps(), [id])).toBe("nothing new is live");
      expect((await row(id)).status).toBe("planned");
      expect(await runFixDeskLive(deps(), [id, `${id}#1`])).toBe("1 fix(es) live, 1 reporter(s) told");
      expect([(await row(id)).status, (await row(id)).work_state]).toEqual(["done", "live"]);
      expect(notices.map((n) => n.dedupeKey)).toEqual([`feedback:${id}:done:1`]);
    });
  });
});
