/**
 * A NOTE AND A COMMENT HOLD A WHOLE CONVERSATION (the lead, 23 Dec 2026), over real HTTP and the S5 scratch schema. Every
 * call here is invented.
 *
 * What is pinned:
 *   - 200,000 characters of Spanish, line breaks and accents, go through the server's own request limit and come back
 *     whole from the database, the last line included, in both boxes
 *   - one character more is refused in words that say how far over it is, and nothing is written
 *   - three whole calls on one application leave the page's answer small: each goes as its opening and its length
 *   - the door that serves the rest answers whoever may read the note, and gives the applicant, a stranger and somebody
 *     who stepped out exactly what a file's door gives them
 *   - the guide's own read (`?text=whole`) carries every word, to the same reader and to nobody else
 *   - a long note goes with the member who wrote it and with the application's review
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { WHOLE_CALL_MAX } from "../../shared/wholeCall";
import { inventedCall, LAST_LINE } from "../../shared/wholeCall.fixture";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { loadVariables } from "../lib/variables";
import { clearReviewOf, forgetMemberReview } from "../repos/applicationReview";
import { usersRepo } from "../repos/users";
import { badgeGate, giveBadge } from "../testkit/badgeGate";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[longNotes] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
/** Holds the power to place people in roles, and reads the Gate's desk. */
const FOUNDER = person("u-ln-founder", "Fern Oak");
/** Hold the role that holds the first conversation; the second of them steps out in one case. */
const IA = person("u-ln-ia", "Iva Alder");
const STEPS_OUT = person("u-ln-steps-out", "Sol Aside");
/** Holds a role with no part in the application. */
const IB = person("u-ln-ib", "Ivo Birch");
const OUTSIDER = person("u-ln-out", "Olly Out");
/** Wears the welcome guide's badge and holds no role in the application. */
const GUIDE = person("u-ln-guide", "Gale Guide");
/** An agent ACCOUNT with the desk's power. */
const AGENT = person("u-ln-agent", "Helper Bot");
/** Applies with a signed-in account, holds the conversation's own role, and reads the Gate's desk. */
const APPLICANT = { id: "u-ln-applicant", name: "Ada Apply", email: "long-applicant@example.test" };

describe.skipIf(!configured)("notes and comments that hold a whole conversation, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "longnotes-"));
  const state = { viewer: null as string | null, sent: [] as OutgoingEmail[] };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const users = usersRepo(pool);
    for (const p of [FOUNDER, IA, STEPS_OUT, IB, OUTSIDER, GUIDE, AGENT, APPLICANT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]);
    await giveBadge(pool, "b-ln-guide", ["applicants.read"], [GUIDE.id], FOUNDER.id);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-ln', 'Core Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "ln-role-lead", name: "Lead Steward", seats: 1, circleId: "c-ln", aim: "Hold the money." });
    const ops = await createOrgRole(pool, { id: "ln-role-ops", name: "Operations Role", seats: 3, circleId: "c-ln", aim: "Hold operations." });
    const other = await createOrgRole(pool, { id: "ln-role-data", name: "Data Role", seats: 1, circleId: "c-ln", aim: "Hold data." });
    const until = new Date("2036-12-01T00:00:00Z");
    for (const [r, u] of [[ops, IA], [ops, STEPS_OUT], [ops, APPLICANT], [other, IB]] as const) await seatHolder(pool, r, { userId: u.id, seasonId: "s-now", termEndsAt: until });
    await q("UPDATE org_roles SET conversations = ? WHERE id = ?", [JSON.stringify([{ roleId: ops, minutes: 30, final: false }]), gate]);
    await loadVariables(pool);

    const app = express();
    // Exactly as server/index.ts mounts it: what fits here fits there.
    app.use(express.json({ limit: "1mb" }));
    const desk = new Set([FOUNDER.id, AGENT.id, APPLICANT.id]);
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      proposalFileDir: path.join(dataDir, "private-proposal-files"),
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        const v = state.viewer;
        if (v && (cap === "terms.read" || (cap === "intake.moderate" && desk.has(v)) || v === FOUNDER.id)) return true;
        if (refusal) res.status(refusal.status).json(refusal.body);
        else res.status(v ? 403 : 401).json({ error: v ? "forbidden" : "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        return { status: "sent", messageId: "m-1" } as PostResult;
      },
      governanceLifecycle: () => "public",
      notify: async () => ({ fresh: true }),
      notifyAdmins: async () => {},
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async () => [FOUNDER.id],
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => {},
      sessionsOn: () => false,
      mayAct: badgeGate(() => pool, () => state.viewer),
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
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    state.viewer = null;
    state.sent.length = 0;
  });

  const call = async (method: string, p: string, body?: unknown, as: string | null = null) => {
    state.viewer = as;
    try {
      const res = await fetch(`${base}${p}`, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); // module-review-ok: a test calling its own local server, never an outside host
      const text = await res.text();
      return { status: res.status, text, body: (text.startsWith("{") ? JSON.parse(text) : null) as any, headers: res.headers };
    } finally {
      state.viewer = null;
    }
  };
  const sendFile = async (p: string, as: string) => {
    state.viewer = as;
    try {
      const fd = new FormData();
      fd.append("kind", "transcript");
      fd.append("file", new Blob(["Every word."], { type: "text/plain" }), "call.txt");
      const res = await fetch(`${base}${p}`, { method: "POST", body: fd }); // module-review-ok: a test calling its own local server, never an outside host
      return { status: res.status, body: (await res.json().catch(() => null)) as any };
    } finally {
      state.viewer = null;
    }
  };

  const confirmed = async (email: string) => {
    const before = state.sent.length;
    const r = await call("POST", "/api/open-proposals", { name: "Rowan Field", email, locale: "en", roles: [{ roleId: gate, note: "I keep books." }], why: "I want to hold the money well.", aim: "A clear budget." });
    expect(r.status, r.text).toBe(200);
    const mail = state.sent[before]!;
    const link = /(https:\/\/village\.example\.test\/\S+)/.exec(mail.text)![1]!;
    const id = mail.idempotencyKey.split(":")[1]!;
    expect((await call("POST", "/api/open-proposals/confirm", { token: new URL(link).searchParams.get("token") })).status).toBe(200);
    return id;
  };
  const app = (id: string) => `/api/governance/applications/${id}`;
  const card = (id: string) => `/api/admin/gate-cards/${id}/comments`;
  const interviewOf = async (id: string) => Number((await q("SELECT id FROM application_interviews WHERE application_ref = ? ORDER BY position LIMIT 1", [id]))[0].id);
  const note = async (id: string, body: string, as: string = IA.id) => call("POST", `${app(id)}/interviews/${await interviewOf(id)}/notes`, { body }, as);
  const notesRead = async (id: string, as: string, query = "") => {
    const w = await call("GET", `${app(id)}/walkthrough${query}`, undefined, as);
    return { ...w, notes: (w.body?.walkthrough?.conversations?.[0]?.notes ?? []) as any[] };
  };

  const WHOLE = inventedCall(WHOLE_CALL_MAX, "es");

  it("keeps the longest note whole: 200,000 characters of Spanish through the server's own request limit, the last line included", async () => {
    const id = await confirmed("long-note@example.test");
    const saved = await note(id, WHOLE);
    expect(saved.status, saved.text).toBe(200);
    const [row] = await q("SELECT body, CHAR_LENGTH(body) AS chars FROM application_conversation_notes WHERE application_ref = ?", [id]);
    expect(Number(row.chars)).toBe(WHOLE_CALL_MAX);
    expect(row.body === WHOLE, "every character, in order").toBe(true);
    // One character more: refused in words, with how far over it is, and nothing is written.
    const over = await note(id, `${WHOLE}.`);
    expect([over.status, over.body.error]).toEqual([400, "too_long"]);
    expect(over.body.message).toContain("That is 1 character more than one note holds");
    expect(over.body.message).toContain("Nothing was saved and nothing was cut");
    expect(await q("SELECT COUNT(*) AS n FROM application_conversation_notes WHERE application_ref = ?", [id])).toEqual([{ n: 1 }]);
  });

  it("keeps the longest comment whole in its widened column, and refuses one character more in words", async () => {
    const id = await confirmed("long-comment@example.test");
    const saved = await call("POST", card(id), { body: WHOLE }, FOUNDER.id);
    expect(saved.status, saved.text).toBe(200);
    const [row] = await q("SELECT body FROM gate_card_comments WHERE application_ref = ?", [id]);
    expect(row.body === WHOLE, "every character, in order").toBe(true);
    // CONTROL: the column this replaced held 65,535 bytes, a third of it.
    expect(Buffer.byteLength(WHOLE, "utf8")).toBeGreaterThan(3 * 65_535);
    const over = await call("POST", card(id), { body: `${WHOLE}.` }, FOUNDER.id);
    expect([over.status, over.body.error]).toEqual([400, "too_long"]);
    expect(over.body.message).toContain("Put the rest in a second comment");
    const empty = await call("POST", card(id), { body: "  " }, FOUNDER.id);
    expect([empty.status, empty.body.error]).toEqual([400, "comment"]);
    expect(await q("SELECT COUNT(*) AS n FROM gate_card_comments WHERE application_ref = ?", [id])).toEqual([{ n: 1 }]);
  });

  it("three whole calls leave the page's answer small: an opening and a length each, a short note whole", async () => {
    const id = await confirmed("long-three@example.test");
    const alone = (await notesRead(id, FOUNDER.id)).text.length;
    for (let i = 0; i < 3; i++) expect((await note(id, inventedCall(65_000 + i))).status).toBe(200);
    expect((await note(id, "Warm and clear about the books.")).status).toBe(200);
    const read = await notesRead(id, FOUNDER.id);
    expect(read.notes).toHaveLength(4);
    expect(read.text.length - alone).toBeLessThan(6_000);
    expect(read.text).not.toContain(LAST_LINE.en);
    for (const n of read.notes.slice(0, 3)) {
      expect(n.body.endsWith("…")).toBe(true);
      expect(n.rest).toEqual({ href: `${app(id)}/conversation-notes/${n.id}/text`, chars: expect.any(Number) });
    }
    expect(read.notes[0].rest.chars).toBe(65_000);
    expect(read.notes[3]).toMatchObject({ body: "Warm and clear about the books." });
    expect(read.notes[3].rest).toBeUndefined();
    // CONTROL: the guide's own read asks for every word, and gets the three calls.
    const whole = await notesRead(id, FOUNDER.id, "?text=whole");
    expect(whole.text.length).toBeGreaterThan(195_000);
    expect(whole.notes.slice(0, 3).every((n) => n.body.endsWith(LAST_LINE.en) && !n.rest)).toBe(true);

    // The card's comments, the same way.
    for (let i = 0; i < 3; i++) expect((await call("POST", card(id), { body: inventedCall(65_000 + i) }, FOUNDER.id)).status).toBe(200);
    const list = await call("GET", card(id), undefined, FOUNDER.id);
    expect(list.text.length).toBeLessThan(4_000);
    expect(list.body.comments.map((c: any) => c.rest)).toEqual(list.body.comments.map((c: any, i: number) => ({ href: `${card(id)}/${c.id}`, chars: 65_000 + i })));
    expect((await call("GET", `${card(id)}?text=whole`, undefined, FOUNDER.id)).body.comments.every((c: any) => c.body.endsWith(LAST_LINE.en))).toBe(true);
  });

  it("the rest of a note opens for its readers, whole; the applicant, a stranger and somebody who stepped out get exactly a file's answer", async () => {
    const id = await confirmed(APPLICANT.email);
    const said = inventedCall(65_000);
    expect((await note(id, said)).status).toBe(200);
    expect((await sendFile(`${app(id)}/interviews/${await interviewOf(id)}/notes`, IA.id)).status).toBe(200);
    // Before stepping out, Sol reads it as the role's other holder does.
    const notes = (await notesRead(id, STEPS_OUT.id)).notes;
    const text = notes.find((n) => n.kind === "text").rest.href as string;
    const file = notes.find((n) => n.kind === "transcript").fileHref as string;
    for (const who of [IA, STEPS_OUT, FOUNDER, GUIDE]) {
      const r = await call("GET", text, undefined, who.id);
      expect([r.status, r.body?.body === said], who.name).toEqual([200, true]);
      expect(r.headers.get("cache-control"), who.name).toBe("private, no-store");
    }
    expect((await call("POST", `${app(id)}/recuse`, { reason: "We are family." }, STEPS_OUT.id)).status).toBe(200);
    for (const who of [APPLICANT, STEPS_OUT, IB, OUTSIDER]) {
      const theirs = await call("GET", text, undefined, who.id);
      const aFile = await call("GET", file, undefined, who.id);
      expect([theirs.status, theirs.text], who.name).toEqual([aFile.status, aFile.text]);
      expect(theirs.status, who.name).toBe(404);
      // Asking for every word on the page itself is no way round it.
      expect((await notesRead(id, who.id, "?text=whole")).text, who.name).not.toContain("Speaker 1");
    }
    expect((await call("GET", text)).status).toBe(401);
    expect((await call("GET", text, undefined, AGENT.id)).status).toBe(403);
    // The door is this note's alone: a file, another application and a number that is nothing are not there.
    const fileRow = notes.find((n) => n.kind === "transcript").id;
    const elsewhere = await confirmed("long-elsewhere@example.test");
    for (const p of [`${app(id)}/conversation-notes/${fileRow}/text`, text.replace(id, elsewhere), `${app(id)}/conversation-notes/0/text`, `${app(id)}/conversation-notes/abc/text`]) {
      expect((await call("GET", p, undefined, FOUNDER.id)).status, p).toBe(404);
    }
  });

  it("the rest of a comment opens for the card's readers; never for the applicant, somebody outside the desk or an agent account", async () => {
    await q("UPDATE open_role_proposals SET status = 'withdrawn', email_key = NULL WHERE email = ?", [APPLICANT.email]);
    const id = await confirmed(APPLICANT.email);
    const said = inventedCall(65_000, "es");
    const made = await call("POST", card(id), { body: said }, FOUNDER.id);
    expect(made.status, made.text).toBe(200);
    const door = `${card(id)}/${made.body.id}`;
    const read = await call("GET", door, undefined, FOUNDER.id);
    expect([read.status, read.body.body === said]).toEqual([200, true]);
    // The applicant reads the desk here, and still not this.
    expect((await call("GET", door, undefined, APPLICANT.id)).status).toBe(404);
    expect((await call("GET", door, undefined, OUTSIDER.id)).status).toBe(403);
    expect((await call("GET", door, undefined, AGENT.id)).status).toBe(403);
    expect((await call("GET", door)).status).toBe(401);
    const elsewhere = await confirmed("long-other-card@example.test");
    for (const p of [`${card(elsewhere)}/${made.body.id}`, `${card(id)}/0`, `${card(id)}/nothing`, `${card(id)}/999999999`]) expect((await call("GET", p, undefined, FOUNDER.id)).status, p).toBe(404);
  });

  it("the list of a card's comments asks what the door to one of them asks, by the page's read and by the guide's; and the page offers no part it would leave empty", async () => {
    await q("UPDATE open_role_proposals SET status = 'withdrawn', email_key = NULL WHERE email = ?", [APPLICANT.email]);
    // The proposal's own page asks the one gate who works the desk.
    await giveBadge(pool, "b-ln-desk", ["intake.moderate"], [APPLICANT.id, FOUNDER.id], FOUNDER.id);
    const own = await confirmed(APPLICANT.email);
    const other = await confirmed("long-somebody-else@example.test");
    for (const id of [own, other]) expect((await call("POST", card(id), { body: "Ask about the harvest dates." }, FOUNDER.id)).status).toBe(200);
    const seen = async (id: string, as: string) => [
      (await call("GET", card(id), undefined, as)).status,
      (await call("GET", `${card(id)}?text=whole`, undefined, as)).status,
      (await call("GET", `/api/governance/open-proposals/${id}`, undefined, as)).body?.proposal?.you?.readsTeamNotes,
    ];
    expect(await seen(own, APPLICANT.id)).toEqual([404, 404, false]);
    // CONTROL: the same reader reads somebody else's card, and another reader reads this one.
    expect(await seen(other, APPLICANT.id)).toEqual([200, 200, true]);
    expect(await seen(own, FOUNDER.id)).toEqual([200, 200, true]);
  });

  it("a long note goes with the member who wrote it, and with the application's review", async () => {
    const id = await confirmed("long-gone@example.test");
    expect((await note(id, inventedCall(65_000), STEPS_OUT.id)).status).toBe(200);
    expect((await note(id, inventedCall(65_000), IA.id)).status).toBe(200);
    expect((await call("POST", card(id), { body: inventedCall(65_000) }, FOUNDER.id)).status).toBe(200);
    const left = async () => [
      (await q("SELECT author_user_id AS who FROM application_conversation_notes WHERE application_ref = ?", [id])).map((r: any) => r.who),
      (await q("SELECT author_user_id AS who FROM gate_card_comments WHERE application_ref = ?", [id])).map((r: any) => r.who),
    ];
    await forgetMemberReview(pool, STEPS_OUT.id, new Date());
    expect(await left()).toEqual([[IA.id], [FOUNDER.id]]);
    await clearReviewOf(pool, [id], new Date());
    expect(await left()).toEqual([[], []]);
  });
});
