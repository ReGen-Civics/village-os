/**
 * THE NEUTRAL AI NOTE (the lead, 8 Dec 2026; shared/applicantNote.ts, server/lib/applicantNote.ts), over real HTTP and
 * the scratch schema, with a fake model that records exactly what it was sent.
 *
 * What is pinned:
 *
 *   - Off by default: no note, no model call.
 *   - On, for a person reviewing: the note, its disclaimer, the facts it may not read, and the same facts for everyone
 *     proposing for that role, in the order they arrived.
 *   - The model is sent the role card and the application's own words and nothing else: no address, no photo, no link,
 *     no vote, no comment.
 *   - A note whose own words judge is never kept or shown.
 *   - Written once per version: asked again unchanged, no model call; changed, written again.
 *   - Never through the connector, never to anybody outside the gate.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { NOTE_WORDS } from "../../shared/applicantNote";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole } from "../lib/orgChart";
import { readOpenProposal } from "../repos/openProposals";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[applicantNote] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const GOOD = {
  facts: [
    { fact: "experience", status: "stated", words: "\"I kept the north gate for six years\"" },
    { fact: "availability", status: "unclear", words: "mornings, \"most weeks\"" },
  ],
  missing: ["No start date is given."],
  questions: ["Which days could you open the gate?"],
};
const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01", endsOn: "2099-03-20", goals: [] };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2098-12-31" };


describe.skipIf(!configured)("the neutral AI note, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let dir = "";
  const state = { sent: [] as OutgoingEmail[], answer: { status: "sent", messageId: "m-1" } as PostResult, admin: false, free: null as number | null, user: null as { id: string; role: string } | null, on: false, asked: [] as Array<{ system: string; message: string }>, reply: GOOD, keyReady: true };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "applicant-note-"));
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "opd-role-gate", name: "Gate Keeper", seats: 2, circleId: "c-land", aim: "Open the gate at dawn." });
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any) => {
        if (state.admin) return true;
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      authedUser: async () => state.user,
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return state.answer;
      },
      governanceLifecycle: () => "public",
      notify: async () => ({ fresh: true }),
      notifyAdmins: async () => undefined,
      members: usersRepo(pool),
      liveHoldersOf: async () => [],
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => undefined,
      proposalFileDir: dir,
      boolVar: (k: string) => (k === "gate.ai_note" ? state.on : false),
      noteKeyReady: () => state.keyReady,
      noteAsk: async (system: string, message: string) => {
        state.asked.push({ system, message });
        return JSON.stringify(state.reply);
      },
      // The real volume, unless a case fills it.
      freeBytes: async (d: string) => (state.free === null ? (await fs.promises.statfs(fs.existsSync(d) ? d : os.tmpdir()).then((s) => Number(s.bavail) * Number(s.bsize))) : state.free),
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
    if (dir) await fs.promises.rm(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    state.sent.length = 0;
    state.answer = { status: "sent", messageId: "m-1" };
    state.admin = false;
    state.free = null;
    state.user = null;
    state.on = false;
    state.asked = [];
    state.reply = GOOD;
    state.keyReady = true;
  });

  let n = 0;
  /** A confirmed TEST application for the gate role, arriving `daysAgo` days ago. */
  const applies = async (name: string, daysAgo: number, why = "I live up the road and the gate is always shut.") => {
    const id = `op-${crypto.randomBytes(10).toString("hex")}`;
    const at = new Date(Date.now() - daysAgo * 86_400_000);
    const email = `note.test${++n}@example.test`;
    await q("INSERT INTO open_role_proposals (id, name, email, email_key, status, target_season_id, body_json, confirm_hash, created_at, confirmed_at) VALUES (?, ?, ?, ?, 'confirmed', 's-next', ?, 'h', ?, ?)", [
      id, name, email, email,
      JSON.stringify({ roles: [{ roleId: gate, note: "TEST: I can open at dawn." }], why, aim: "The gate opens at dawn.", photo: { id: "ph-0123456789abcdef", kind: "webp", size: 10, sha256: "a".repeat(64) }, socials: ["https://social.example.test/private-handle"], about: { story: "PRIVATE STORY" } }),
      at, at,
    ]);
    return id;
  };
  const get = async (url: string, headers: Record<string, string> = {}) => {
    const res = await fetch(`${base}${url}`, { headers }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
  const asReviewer = () => {
    state.admin = true;
    state.user = { id: "u-admin-note", role: "admin" };
  };

  it("ships off: no note and no model call", async () => {
    const id = await applies("Ana Test", 3);
    asReviewer();
    expect(await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`)).toEqual({ status: 404, body: { error: "off" } });
    expect(state.asked).toEqual([]);
  });

  it("on, for a person reviewing: the note with its disclaimer, and everyone for the role in the order they arrived", async () => {
    await q("UPDATE open_role_proposals SET status = 'withdrawn' WHERE status = 'confirmed'");
    const late = await applies("Cy Later", 1);
    const early = await applies("Bo Earlier", 9);
    const mid = await applies("Ana Middle", 4);
    state.on = true;
    asReviewer();
    const r = await get(`/api/admin/open-proposals/${late}/ai-note?role=${gate}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.disclaimer).toBe(NOTE_WORDS.disclaimer);
    expect(r.body.note.note.facts.find((f: any) => f.fact === "experience")).toEqual({ fact: "experience", status: "stated", words: '"I kept the north gate for six years"' });
    expect(r.body.note.version).toMatch(/^v-[0-9a-f]{16}$/);
    // The table: arrival order, never sorted any other way, the asked-for application among them.
    expect(r.body.table.map((x: any) => x.ref)).toEqual([early, mid, late]);
    expect(r.body.table.map((x: any) => x.name)).toEqual(["Bo", "Ana", "Cy"]);
  });

  it("writes a note for the opened applicant alone; the others stand as not written until someone opens them (the lead, note 107)", async () => {
    await q("UPDATE open_role_proposals SET status = 'withdrawn' WHERE status = 'confirmed'");
    const a = await applies("Gil First", 5);
    const b = await applies("Hal Second", 3);
    const c = await applies("Ivy Third", 1);
    state.on = true;
    asReviewer();
    const r = await get(`/api/admin/open-proposals/${b}/ai-note?role=${gate}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.available).toBe(true);
    // One call, carrying only the opened applicant's words.
    expect(state.asked).toHaveLength(1);
    expect(state.asked[0].message).toContain("Hal");
    for (const other of ["Gil", "Ivy"]) expect(state.asked[0].message).not.toContain(other);
    const facts = new Map((r.body.table as any[]).map((x) => [x.ref, x.facts]));
    expect(facts.get(b)).not.toBeNull();
    expect(facts.get(a)).toBeNull();
    expect(facts.get(c)).toBeNull();
    expect((await readOpenProposal(pool, a))?.body.aiNotes).toBeUndefined();
    // Opening another writes that one alone; the first one's row now reads the stored note, with no new call for it.
    const r2 = await get(`/api/admin/open-proposals/${c}/ai-note?role=${gate}`);
    expect(state.asked).toHaveLength(2);
    expect(state.asked[1].message).toContain("Ivy");
    const facts2 = new Map((r2.body.table as any[]).map((x) => [x.ref, x.facts]));
    expect(facts2.get(b)).not.toBeNull();
    expect(facts2.get(c)).not.toBeNull();
    expect(facts2.get(a)).toBeNull();
  });

  it("only the village's own key: with none set, no call, no note, and the answer says it is not available (the lead, note 106)", async () => {
    const id = await applies("Jo Test", 2);
    state.on = true;
    state.keyReady = false;
    asReviewer();
    const r = await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.available).toBe(false);
    expect(r.body.note).toBeNull();
    expect(state.asked).toEqual([]);
    expect((await readOpenProposal(pool, id))?.body.aiNotes).toBeUndefined();
  });

  it("sends the model the role card and the application's own words, and nothing of the person besides", async () => {
    const id = await applies("Ana Test", 2);
    state.on = true;
    asReviewer();
    await q("INSERT INTO gate_card_votes (application_ref, user_id, vote) VALUES (?, 'u-voter', 1)", [id]).catch(() => undefined);
    await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`);
    const mine = state.asked.find((a) => a.message.includes("Ana"));
    expect(mine).toBeTruthy();
    const sent = JSON.parse(mine!.message);
    expect(Object.keys(sent).sort()).toEqual(["application", "roleCard"]);
    expect(Object.keys(sent.application).sort()).toEqual(["aim", "firstName", "noteForThisRole", "why"]);
    expect(sent.application.firstName).toBe("Ana");
    for (const never of ["example.test", "ph-0123456789abcdef", "private-handle", "PRIVATE STORY", "u-voter", "Test"]) expect(mine!.message).not.toContain(never);
    // The instructions forbid judging in so many words.
    expect(mine!.system).toContain("Never vote, score, rank, rate, recommend, shortlist");
  });

  it("a note whose own words judge is never kept or shown", async () => {
    const id = await applies("Dee Test", 2);
    state.on = true;
    asReviewer();
    state.reply = { ...GOOD, questions: ["She is the strongest of the group, so ask about start dates?"] };
    const r = await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`);
    expect(r.status).toBe(200);
    expect(r.body.note).toBeNull();
    expect((await readOpenProposal(pool, id))?.body.aiNotes).toBeUndefined();
    expect(JSON.stringify(r.body)).not.toContain("strongest");
  });

  it("is written once per version: unchanged, no model call; the application changed, written again", async () => {
    await q("UPDATE open_role_proposals SET status = 'withdrawn' WHERE status = 'confirmed'");
    const id = await applies("Eli Test", 2);
    state.on = true;
    asReviewer();
    await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`);
    expect(state.asked).toHaveLength(1);
    const first = (await readOpenProposal(pool, id))!.body.aiNotes![gate];
    await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`);
    expect(state.asked).toHaveLength(1);
    await q("UPDATE open_role_proposals SET body_json = JSON_SET(body_json, '$.why', 'A new why.') WHERE id = ?", [id]);
    await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`);
    expect(state.asked).toHaveLength(2);
    expect((await readOpenProposal(pool, id))!.body.aiNotes![gate].version).not.toBe(first.version);
  });

  it("never through the connector, and never to anybody outside the gate", async () => {
    const id = await applies("Fay Test", 2);
    state.on = true;
    expect((await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`)).status).toBe(401);
    asReviewer();
    expect((await get(`/api/admin/open-proposals/${id}/ai-note?role=${gate}`, { "x-village-connector": "1" })).status).toBe(404);
    expect(state.asked).toEqual([]);
  });
});
