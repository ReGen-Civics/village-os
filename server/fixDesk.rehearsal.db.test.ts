/**
 * THE FIX DESK, REHEARSED END TO END (docs/FIX_DESK_SPEC.md; the review of the composed tree, 4 Dec 2026).
 *
 * Rye, 4 Dec 2026, the ask: "Features and bugs automation pipeline and a super easy and joyful process for submitting
 * it on both mobile and desktop." Seven pieces build it. Each has its own tests; this file is the proof that they MEET:
 * one database, one walk through the whole loop, through the real route handlers and the real jobs, in order.
 *
 * WHAT IS REAL: every route (`register` from server/routes/feedback.ts, fixDeskIntake.ts and fixDeskOrders.ts, mounted on
 * one Express app over real HTTP), the judge (`runFixDeskJudge`), the live job (`runFixDeskLive`), the watch
 * (`runFixDeskWatch`, over crashes written by the crash route's own `recordSighting`), the relay
 * (`relayFeedback`), the dials (`setVariable`, the real write path), the desk key (`putSecret`, sealed), the migration,
 * the screenshot strip and the picture folder.
 *
 * WHAT IS STOOD IN, and why:
 *   - the model, at the engine's wire (`wireAssistant`, as server/lib/fixDeskJudge.db.test.ts does), so every call still
 *     goes through the real `callAssistant`;
 *   - the network door the relay dials out through (`guardedFetchJson`), because it refuses this machine's own address by
 *     design and the hub is somebody else's server; it records what would have been sent and sends nothing;
 *   - who is signed in (`authedUser`, `isAdmin`) and the notification spine (`notify`) are the app's dependencies, given
 *     as the route tests give them: a header names the member, and every notice is recorded so each step can assert it.
 *
 * The steps run in order and share one state: each `it` continues the story the one before it left.
 */
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import sharp from "sharp";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** What the relay would have sent to the hub. The network door only: nothing else about the relay is replaced. */
const relayed: unknown[] = [];
vi.mock("./lib/toolcheck", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/toolcheck")>();
  return {
    ...real,
    guardedFetchJson: async (_url: string, _ms: number, init: { body: unknown }) => {
      relayed.push(init.body);
      return {};
    },
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { register as registerFeedback } from "./routes/feedback";
import { register as registerIntake } from "./routes/fixDeskIntake";
import { register as registerOrders } from "./routes/fixDeskOrders";
import { wireAssistant } from "./lib/assistant";
import { feedbackShotsDir, relayFeedback } from "./lib/feedback";
import { runFixDeskJudge, type JudgeDeps } from "./lib/fixDeskJudge";
import { DESK_KEY_HAS_SPACES, fixDeskTokenWriteRefusal, runFixDeskLive } from "./lib/fixDeskOrders";
import { loadVariables, setVariable } from "./lib/variables";
import { runFixDeskWatch } from "./lib/fixDeskWatch";
import { TRIAGE_DEFAULTS } from "./lib/crashTriage";
import { recordSighting } from "./repos/clientCrashes";
import { readWatchNote } from "../shared/fixDeskWatch";
import { fromFeedback } from "../shared/reviewInbox";
import { loadSecrets, putSecret, secretValue } from "./lib/secrets";
import { FIX_ORDER_KEYS } from "../shared/fixDeskOrders";

const configured = testDbConfigured();
if (!configured) console.warn("[fixDesk.rehearsal.db] TEST_DATABASE_URL not set - the rehearsal SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example";
const HUB = "https://hub.example/ingest";
/*
 * The desk key, written the way the founder's Integrations card now tells them to (server/routes/fixDeskOrders.ts,
 * FIX_DESK_CARD): a long random string with no spaces, 32 characters or more.
 *
 * WHAT THIS REHEARSAL FOUND (4 Dec 2026), and how it was settled: the card used to suggest "a sentence only you would
 * write" and the save-time check accepted one, while the desk's door reads the key with `bearerOf`
 * (`^Bearer\s+(\S+)\s*$`), which a bearer value with a space can never match: every builder call answered 401. The
 * coordinator's ruling: the door stays strict, and a key with a space is refused where the founder saves it
 * (`fixDeskTokenWriteRefusal`, DESK_KEY_HAS_SPACES), with words that say what to do. Step 1 asserts that refusal.
 */
const DESK_KEY = "a-long-random-string-only-the-founder-holds-2026";
const SPACED_KEY = "a long phrase only the founder would write, 2026";
const SECRETS_ENV = { ...process.env, VILLAGE_SECRETS_KEY: "cd".repeat(32) } as NodeJS.ProcessEnv;
const AT = Date.parse("2026-12-04T10:00:00.000Z");

/** The page's state at the press, as the browser sends it, with a door code in the trail that must never be kept. */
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
  trail: ["/door/K7Q2ZP", "/quests"],
  capturedAt: "2026-12-04T10:00:00.000Z",
  cookie: "sid=never-kept",
};

const ANA_WORDS = "The quest list stops scrolling halfway down on my phone, and the last quests cannot be reached.";
const BEN_WORDS = "On my phone the quest list freezes and I cannot get to the bottom quests at all.";
const BRIEF = "The quest list stops scrolling on phones\nOn /quests/q-12 the list stops scrolling halfway on a phone. Done looks like: the whole list scrolls to the last quest.";

/** What the stubbed model answers, by which call it is. Each step sets it. */
type ModelReply = { text: string } | { fail: number };
let model: { intake: ModelReply; sort: (message: string) => ModelReply; repeat: (message: string) => ModelReply };
const modelCalls: Array<{ kind: "intake" | "sort" | "repeat"; message: string }> = [];

const sorted = (o: Record<string, unknown> = {}) => ({ text: JSON.stringify({ lane: "yellow", note: "Changes how one page behaves on a phone.", brief: BRIEF, wordsSuffice: false, ...o }) });

describe.skipIf(!configured)("the fix desk, rehearsed end to end on one database", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const notices: any[] = [];
  const usage: string[] = [];
  const uploadsDir = path.join(os.tmpdir(), `fixdesk-rehearsal-${process.pid}`, "uploads");
  const saved = { frontend: process.env.FRONTEND_URL, hub: process.env.FEEDBACK_HUB_URL };
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: reads of the S5 scratch schema this suite provisioned, never a production table
  const row = async (id: string) => (await q("SELECT * FROM `feedback_items` WHERE `id` = ?", [id]))[0];
  const judgeDeps = (): JudgeDeps => ({
    getPool: () => pool,
    notify: async (n: any) => {
      notices.push(n);
      return { inserted: true };
    },
    noteUsage: async (mode: string) => void usage.push(mode),
    timeoutMs: 2_000,
  });
  const liveDeps = () => ({ getPool: () => pool, notify: judgeDeps().notify });

  /** One request. `as` signs that member in; `admin` lets them through the admin check; `key` is the builder's desk key. */
  function call(p: string, init: { method?: string; as?: string; admin?: boolean; json?: unknown; form?: FormData; key?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.key) headers.authorization = `Bearer ${init.key}`;
    if (init.admin) headers["x-admin"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined) }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  async function dial(key: string, value: string) {
    const r = await setVariable(pool, key, value);
    expect(r.ok, `${key}=${value}: ${(r as { error?: string }).error ?? ""}`).toBe(true);
  }
  async function send(as: string | undefined, o: { title: string; detail: string; page: string; context?: unknown; picture?: Buffer }): Promise<string> {
    const form = new FormData();
    form.append("kind", "bug");
    form.append("title", o.title);
    form.append("detail", o.detail);
    form.append("pageUrl", `${ORIGIN}${o.page}`);
    if (o.context) form.append("context", JSON.stringify(o.context));
    if (o.picture) form.append("screenshot", new Blob([new Uint8Array(o.picture)], { type: "image/png" }), "shot.png");
    const r = await call("/api/feedback", { method: "POST", as, form });
    expect(r.status, await r.clone().text()).toBe(200);
    return String((await r.json()).id);
  }
  const keysSince = (from: number) => notices.slice(from).map((n) => n.dedupeKey);

  // The story's own state, carried from step to step.
  let ana = "";
  let ben = "";
  let foundersGreen = "";
  let foundersRed = "";

  beforeAll(async () => {
    process.env.FRONTEND_URL = ORIGIN;
    process.env.FEEDBACK_HUB_URL = HUB;
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    await loadVariables(pool);
    for (const [id, name, role] of [
      ["m-ana", "Ana Lucia", "member"],
      ["m-ben", "Ben Okafor", "member"],
      ["m-founder", "Faye Root", "founder"],
      ["m-admin", "Ada Mills", "admin"],
    ] as const) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`) VALUES (?,?,?,'x',?)", [id, name, `${id}@examples.invalid`, role]);
    }
    wireAssistant({
      villageKey: () => "village-key",
      rateLimited: async () => false,
      fetchImpl: (async (_u: string, init: any) => {
        const body = JSON.parse(init.body);
        const system = String(body.system ?? "");
        const message = String(body.messages?.[0]?.content ?? "");
        const kind = system.startsWith("You are the village's guide") ? "intake" : system.startsWith("You compare one report") ? "repeat" : "sort";
        modelCalls.push({ kind, message });
        const reply = kind === "intake" ? model.intake : kind === "repeat" ? model.repeat(message) : model.sort(message);
        if ("fail" in reply) return { ok: false, status: reply.fail, json: async () => ({}), text: async () => "" };
        return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: reply.text }], stop_reason: "end_turn" }), text: async () => "" };
      }) as unknown as typeof fetch,
    });

    const app = express();
    app.use(express.json());
    const authedUser = async (req: any) => {
      const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
      if (!m) return null;
      return (await q("SELECT `id`, `role` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null;
    };
    registerFeedback(app, {
      isAdmin: async (req: any) => req.headers["x-admin"] === "1",
      authedUser,
      getPool: () => pool,
      notify: judgeDeps().notify,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir,
    } as never);
    registerIntake(app, {
      authedUser,
      clientIp: () => "203.0.113.9",
      overLimit: async () => false,
      getPool: () => pool,
      noteAssistantUsage: async (mode: string) => void usage.push(mode),
      timeoutMs: 2_000,
    } as never);
    registerOrders(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "198.51.100.7",
      uploadsDir,
      deskToken: () => secretValue("fix_desk_token", SECRETS_ENV),
    });
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    for (const [k, v] of [["FRONTEND_URL", saved.frontend], ["FEEDBACK_HUB_URL", saved.hub]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    wireAssistant({ villageKey: () => "", rateLimited: async () => false });
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
    fs.rmSync(path.dirname(uploadsDir), { recursive: true, force: true });
  });

  it("1. the dials go on: the fix desk, the relay, pictures for builders, and a desk key of 32 characters or more", async () => {
    await dial("feedback.fix_desk", "true");
    await dial("feedback.builders_see_pictures", "true");
    await dial("platform.feedback_relay", "true");
    expect(DESK_KEY.length).toBeGreaterThanOrEqual(32);
    // A key written as a sentence is refused where the founder saves it, with the sentence that says what to do; the
    // key the founder then makes, with no spaces, saves.
    expect(fixDeskTokenWriteRefusal("fix_desk_token", SPACED_KEY)).toBe(DESK_KEY_HAS_SPACES);
    expect(DESK_KEY_HAS_SPACES).toBe("A desk key cannot have spaces in it. Join the words with dashes, or use a password manager's generator, and make it at least 32 characters.");
    expect(fixDeskTokenWriteRefusal("fix_desk_token", DESK_KEY)).toBeNull();
    await loadSecrets(pool, SECRETS_ENV, { readOnly: true });
    await putSecret(pool, "fix_desk_token", DESK_KEY, "rehearsal", SECRETS_ENV);
    expect(secretValue("fix_desk_token", SECRETS_ENV)).toBe(DESK_KEY);
    const config = await (await call("/api/feedback/config")).json();
    expect(config).toMatchObject({ relayOn: true, buildersSeePicture: true });
  });

  it("2. a member sends a report with the page's state and a picture: the row holds the sanitised context the server stamped, and the picture's promise", async () => {
    const picture = await sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 9, g: 90, b: 60 } } }).png().toBuffer();
    ana = await send("m-ana", { title: "Quest list will not scroll", detail: ANA_WORDS, page: "/quests/q-12", context: CONTEXT, picture });
    const r = await row(ana);
    const ctx = JSON.parse(r.context_json);
    expect(ctx.path).toBe("/quests/q-12");
    // The door code in the trail is blanked, the address in the error scrubbed, the cookie dropped, the server's stamp beside it.
    expect(ctx.trail).toEqual(["/door/…", "/quests"]);
    expect(r.context_json).not.toContain("K7Q2ZP");
    expect(r.context_json).not.toContain("ana@example.org");
    expect(r.context_json).not.toContain("never-kept");
    expect(ctx.server.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Number(r.picture_to_builders)).toBe(1);
    expect(Number(r.may_relay)).toBe(1);
    expect(r.screenshot_file).toMatch(/^feedbackshot-/);
    expect(fs.existsSync(path.join(feedbackShotsDir(uploadsDir), r.screenshot_file))).toBe(true);
    expect(r.page_url).toBe(`${ORIGIN}/quests/q-12`);
    expect([r.status, r.judge_lane, r.judged_at]).toEqual(["new", null, null]);
    expect(notices).toEqual([]);
  });

  it("3. the guide's route answers the read-back, and with the model failing it answers the fallback with 200", async () => {
    model = { intake: { text: JSON.stringify({ kind: "bug", title: "Quest list will not scroll", understood: "You opened the quests on your phone. The list stopped halfway.", questions: ["Which phone?"] }) }, sort: () => sorted(), repeat: () => ({ text: "{\"duplicateOf\": null}" }) };
    const ok = await call("/api/feedback/understand", { method: "POST", as: "m-ana", json: { words: ANA_WORDS, pagePath: "/quests/q-12" } });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ kind: "bug", title: "Quest list will not scroll", understood: "You opened the quests on your phone. The list stopped halfway.", questions: ["Which phone?"] });
    model.intake = { fail: 500 };
    const down = await call("/api/feedback/understand", { method: "POST", as: "m-ana", json: { words: ANA_WORDS, pagePath: "/quests/q-12" } });
    expect(down.status).toBe(200);
    expect(await down.json()).toEqual({ fallback: true });
    expect(usage.filter((m) => m === "fixIntake")).toHaveLength(2);
    expect(notices).toEqual([]);
  });

  it("4. the judge sorts it yellow with a work order; it waits; an admin who is not a founder accepts it, and the reporter is told with a link to their page", async () => {
    model.sort = () => sorted();
    const s = await runFixDeskJudge(judgeDeps());
    expect(s).toMatchObject({ judged: 1, accepted: 0, linked: 0, left: 1 });
    let r = await row(ana);
    expect([r.status, r.judge_lane, r.work_brief]).toEqual(["new", "yellow", BRIEF]);
    expect(r.judged_at).not.toBeNull();
    expect(notices).toEqual([]);
    // The sorting call saw this report only, fenced as data, and never the reporter's name.
    expect(modelCalls.filter((c) => c.kind === "sort")).toHaveLength(1);
    expect(modelCalls.some((c) => c.message.includes("Ana Lucia") || c.message.includes("m-ana"))).toBe(false);

    const res = await call(`/api/admin/feedback/${ana}/accept`, { method: "POST", as: "m-admin", admin: true });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await res.json()).toEqual({ success: true, queued: true, told: 1 });
    r = await row(ana);
    expect([r.status, r.work_state, r.accepted_how, r.accepted_by]).toEqual(["planned", "queued", "person", "m-admin"]);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ userId: "m-ana", type: "feedback", dedupeKey: `feedback:${ana}:accepted` });
    expect(notices[0].link).toBe(`/quests/q-12#report-${ana}`);
  });

  it("5. a second member sends the same thing; the repeat call links it; Your reports shows them a count and never the first member's words", async () => {
    const from = notices.length;
    ben = await send("m-ben", { title: "Quests freeze on my phone", detail: BEN_WORDS, page: "/quests/q-12", context: CONTEXT });
    model.repeat = (message) => ({ text: JSON.stringify({ duplicateOf: message.includes(ana) ? ana : null }) });
    const calls = modelCalls.length;
    const s = await runFixDeskJudge(judgeDeps());
    expect(s).toMatchObject({ linked: 1, judged: 0 });
    const made = modelCalls.slice(calls);
    expect(made.map((c) => c.kind)).toEqual(["repeat"]);
    // The repeat call saw the open report's title and id; nothing it can say sets a lane or writes an order.
    expect(made[0].message).toContain(ana);
    const r = await row(ben);
    expect([r.duplicate_of, r.judge_lane, r.work_brief, r.status]).toEqual([ana, null, null, "new"]);

    const mine = await (await call("/api/feedback/mine", { as: "m-ben" })).json();
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({ id: ben, words: BEN_WORDS, status: "planned", workState: "queued", others: 1 });
    const text = JSON.stringify(mine);
    for (const never of [ANA_WORDS, "Ana Lucia", "m-ana", ana]) expect(text, never).not.toContain(never);
    expect(keysSince(from)).toEqual([]);
  });

  it("6. a founder's fresh green report is accepted with nobody pressing; a founder's report on a money page ends red and waits", async () => {
    const from = notices.length;
    foundersGreen = await send("m-founder", { title: "Wall heading typo", detail: "The heading on the gratitude wall says Gratitdue.", page: "/wall" });
    foundersRed = await send("m-founder", { title: "Purchase button label", detail: "The purchase button label is cut off on the store page.", page: "/store/purchase" });
    const calls = modelCalls.length;
    model.sort = (message) => (message.includes("Wall heading typo") ? sorted({ lane: "green", wordsSuffice: true, brief: "Fix the wall heading\nThe gratitude wall heading is misspelled. Done looks like: it reads Gratitude." }) : sorted({ lane: "green", wordsSuffice: true, brief: "Fix the purchase label\nThe label is cut off." }));
    const s = await runFixDeskJudge(judgeDeps());
    expect(s).toMatchObject({ judged: 2, accepted: 1 });
    // A founder's report is never sent to the repeat call.
    expect(modelCalls.slice(calls).map((c) => c.kind)).toEqual(["sort", "sort"]);
    const g = await row(foundersGreen);
    expect([g.judge_lane, g.status, g.work_state, g.accepted_how, g.accepted_by]).toEqual(["green", "planned", "queued", "founder", null]);
    const red = await row(foundersRed);
    expect([red.judge_lane, red.status, red.work_state]).toEqual(["red", "new", null]);
    expect(red.judge_note).toContain("money page");
    expect(keysSince(from)).toEqual([`feedback:${foundersGreen}:accepted`]);
  });

  it("7. a builder with the desk key lists the orders (the contract's keys, no reporter, no words), claims one, a second claim answers 409, fetches the picture, and reports it in review", async () => {
    const from = notices.length;
    const listed = await call("/api/fix-desk/orders?state=queued", { key: DESK_KEY });
    expect(listed.status, await listed.clone().text()).toBe(200);
    const { orders } = await listed.json();
    expect(orders.map((o: any) => o.id).sort()).toEqual([ana, foundersGreen].sort());
    for (const o of orders) expect(Object.keys(o).sort()).toEqual([...FIX_ORDER_KEYS].sort());
    const text = JSON.stringify(orders);
    for (const never of [ANA_WORDS, BEN_WORDS, "Ana Lucia", "Faye Root", "m-ana", "m-founder", "m-admin", "K7Q2ZP", "ana@example.org"]) expect(text, never).not.toContain(never);
    const anasOrder = orders.find((o: any) => o.id === ana);
    expect(anasOrder).toMatchObject({ state: "queued", lane: "yellow", kind: "bug", brief: BRIEF, pagePath: "/quests/q-12", hasPicture: true, acceptedHow: "person" });
    expect(anasOrder.title).toBe("The quest list stops scrolling on phones");

    const claim = await call(`/api/fix-desk/orders/${ana}/claim`, { method: "POST", key: DESK_KEY, json: { by: "github:owner/repo#12" } });
    expect(claim.status).toBe(200);
    expect((await claim.json()).order).toMatchObject({ id: ana, state: "claimed", claimedBy: "github:owner/repo#12" });
    const second = await call(`/api/fix-desk/orders/${ana}/claim`, { method: "POST", key: DESK_KEY, json: { by: "someone-else" } });
    expect(second.status).toBe(409);

    const pic = await call(`/api/fix-desk/orders/${ana}/picture`, { key: DESK_KEY });
    expect(pic.status).toBe(200);
    expect(String(pic.headers.get("cache-control"))).toContain("private");
    expect(String(pic.headers.get("cache-control"))).toContain("no-store");
    expect((await pic.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const rep = await call(`/api/fix-desk/orders/${ana}/report`, { method: "POST", key: DESK_KEY, json: { state: "in_review", ref: "owner/repo#12" } });
    expect(rep.status).toBe(200);
    const r = await row(ana);
    expect([r.status, r.work_state, r.work_ref]).toEqual(["planned", "in_review", "owner/repo#12"]);
    expect(keysSince(from)).toEqual([]);
  });

  it("8. the landed list gains the report's id: the live job marks it live once and tells BOTH reporters; a second run tells nobody", async () => {
    const from = notices.length;
    const line = await runFixDeskLive(liveDeps(), [ana]);
    expect(line).toBe("1 fix(es) live, 2 reporter(s) told");
    const r = await row(ana);
    expect([r.status, r.work_state]).toEqual(["done", "live"]);
    expect(keysSince(from)).toEqual([`feedback:${ana}:done`, `feedback:${ben}:done`]);
    expect(notices.slice(from).map((n) => n.userId)).toEqual(["m-ana", "m-ben"]);
    expect(notices[from].link).toBe(`/quests/q-12#report-${ana}`);
    expect(notices[from + 1].link).toBe(`/quests/q-12#report-${ben}`);
    expect(await runFixDeskLive(liveDeps(), [ana])).toBe("nothing new is live");
    expect(notices.length).toBe(from + 2);
  });

  it("9. the reporter says Not yet; Build it again re-queues it and frees the claim; the landed line <id>#1 makes it live again, they are told a second time and say it is fixed", async () => {
    const from = notices.length;
    const notYet = await call(`/api/feedback/${ana}/verdict`, { method: "POST", as: "m-ana", json: { fixed: false, words: "Still stops halfway on my phone." } });
    expect(await notYet.json()).toEqual({ success: true, verdict: "not_fixed", reopened: true });
    let r = await row(ana);
    expect([r.status, r.work_state, Number(r.reopen_count)]).toEqual(["planned", "reopened", 1]);

    const again = await call(`/api/admin/feedback/${ana}/requeue`, { method: "POST", as: "m-admin", admin: true });
    expect(again.status, await again.clone().text()).toBe(200);
    r = await row(ana);
    expect([r.status, r.work_state, r.work_ref, r.claimed_by, r.claimed_at]).toEqual(["planned", "queued", null, null, null]);
    const requeueKeys = keysSince(from);
    expect(requeueKeys).toHaveLength(2);
    expect(requeueKeys.every((k) => /^feedback:.+:again:\d+$/.test(k))).toBe(true);

    const beforeLive = notices.length;
    // The landed file holds both lines by then (merge=union), the first fix's and the second's.
    expect(await runFixDeskLive(liveDeps(), [ana, `${ana}#1`])).toBe("1 fix(es) live, 2 reporter(s) told");
    expect(keysSince(beforeLive)).toEqual([`feedback:${ana}:done:1`, `feedback:${ben}:done:1`]);
    r = await row(ana);
    expect([r.status, r.work_state, r.reporter_verdict]).toEqual(["done", "live", null]);
    const fixed = await call(`/api/feedback/${ana}/verdict`, { method: "POST", as: "m-ana", json: { fixed: true } });
    expect(await fixed.json()).toEqual({ success: true, verdict: "fixed", reopened: false });
    expect((await row(ana)).reporter_verdict).toBe("fixed");
  });

  it("9b. the watch: the live fix's page records more crashes after it went live than before, the job flags it once with both numbers, the board lists it as waiting, and Seen clears it for good", async () => {
    // live_at was written by the database's own NOW() in step 9; every time here is read back from it, never from a calendar.
    const liveMs = Number((await q("SELECT UNIX_TIMESTAMP(`live_at`) AS s FROM `feedback_items` WHERE `id` = ?", [ana]))[0].s) * 1000;
    const crash = (atMs: number, i: number) =>
      recordSighting(pool, { message: "list is undefined", frames: [], browser: "Safari 17 iOS", route: "/quests/q-12", visitor: `rehearsal${i}`.padEnd(16, "0").slice(0, 16), now: new Date(atMs) }, TRIAGE_DEFAULTS);
    await crash(liveMs - 10 * 3_600_000, 0);
    for (let i = 1; i <= 4; i++) await crash(liveMs + i * 1_000, i);
    const watch = (afterMs: number) => runFixDeskWatch({ getPool: () => pool, now: () => new Date(liveMs + afterMs) });
    const from = notices.length;
    expect(await watch(10 * 60_000)).toMatchObject({ flagged: 1 });
    expect(readWatchNote((await row(ana)).watch_note)).toEqual({ v: 1, page: "/quests/q-12", before: 1, after: 4 });
    const listed = (await (await call("/api/admin/feedback", { as: "m-admin", admin: true })).json()).items;
    expect(fromFeedback({ items: listed }).map((i) => i.key)).toContain(`feedback:${ana}`);
    // It tells nobody and moves nothing: the status stays live.
    expect(keysSince(from)).toEqual([]);
    expect([(await row(ana)).status, (await row(ana)).work_state]).toEqual(["done", "live"]);

    const seen = await call(`/api/admin/feedback/${ana}/watch-seen`, { method: "POST", as: "m-admin", admin: true });
    expect(await seen.json()).toEqual({ success: true, seen: true });
    for (let i = 5; i <= 12; i++) await crash(liveMs + i * 1_000, i);
    expect(await watch(20 * 60_000)).toMatchObject({ flagged: 0 });
    const r = await row(ana);
    expect(r.watch_note).toBeNull();
    expect(r.watch_at).not.toBeNull();
  });

  it("10. Who helped: the first member with one live and one said-fixed, the second with one also-reported", async () => {
    const res = await call("/api/admin/feedback/helpers", { as: "m-admin", admin: true });
    expect(res.status).toBe(200);
    const { people } = await res.json();
    const byId = new Map(people.map((p: any) => [p.userId, p]));
    expect(byId.get("m-ana")).toMatchObject({ name: "Ana Lucia", sent: 1, accepted: 1, live: 1, confirmed: 1, alsoReported: 0 });
    expect(byId.get("m-ben")).toMatchObject({ name: "Ben Okafor", sent: 1, accepted: 0, live: 0, confirmed: 0, alsoReported: 1 });
    expect(byId.get("m-founder")).toMatchObject({ sent: 2, accepted: 1, live: 0 });
  });

  it("11. the hub relay's payload carries exactly the keys it had before the feature, and nothing the desk added", async () => {
    relayed.length = 0;
    const r = await relayFeedback(pool, HUB, { instanceId: "i-rehearsal", version: "1.4.46", build: "dev", name: "Hollow Oak" });
    expect(r.sent).toBe(4);
    const payload = relayed[0] as { instance: unknown; items: Record<string, unknown>[] };
    expect(Object.keys(payload)).toEqual(["instance", "items"]);
    for (const item of payload.items) expect(Object.keys(item)).toEqual(["localId", "kind", "title", "detail", "pageUrl", "fingerprint", "createdAt"]);
    const text = JSON.stringify(payload);
    for (const never of ["m-ana", "m-ben", "Ana Lucia", "feedbackshot", "K7Q2ZP", BRIEF.split("\n")[0], "Still stops halfway", "owner/repo#12", "queued", "yellow"]) {
      expect(text, never).not.toContain(never);
    }
  });

  it("12. with feedback.fix_desk off: the desk API is a bare 404, the judge reads nothing, and reports still arrive and are triaged by hand", async () => {
    await dial("feedback.fix_desk", "false");
    const off = await call("/api/fix-desk/orders?state=queued", { key: DESK_KEY });
    expect(off.status).toBe(404);
    expect(await off.json()).toEqual({ error: "Not found" });
    const calls = modelCalls.length;
    const s = await runFixDeskJudge({ ...judgeDeps(), getPool: () => { throw new Error("the judge read the database while the desk was off"); } });
    expect(s.off).toBe(true);
    expect(modelCalls.length).toBe(calls);

    const from = notices.length;
    const late = await send("m-ben", { title: "Map pins overlap", detail: "Two pins on the map sit on top of each other near the well.", page: "/map" });
    expect(Number((await row(late)).picture_to_builders)).toBe(0);
    expect((await call(`/api/admin/feedback/${late}`, { method: "PUT", as: "m-admin", admin: true, json: { status: "seen" } })).status).toBe(200);
    const accepted = await call(`/api/admin/feedback/${late}/accept`, { method: "POST", as: "m-admin", admin: true });
    expect(await accepted.json()).toEqual({ success: true, queued: false, told: 1 });
    const r = await row(late);
    expect([r.status, r.work_state, r.judge_lane]).toEqual(["planned", null, null]);
    expect(keysSince(from)).toEqual([`feedback:${late}:seen`, `feedback:${late}:accepted`]);
  });
});
