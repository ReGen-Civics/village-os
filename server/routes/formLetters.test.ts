/**
 * WRITING BACK TO SOMEBODY WHO SENT A FORM, over real HTTP and the scratch schema (the lead, 24 Dec 2026;
 * shared/formLetter.ts). The four doors a letter to a form touches stand on one server, as server/index.ts mounts them:
 * the forms desk's letters, the queue a person sends from, the queue an agent drafts into, and the Gate's cards.
 *
 *   - the letter goes once, to the address on the form, signed by the person, and the card says who replied
 *   - whoever may not open the form, or may not answer it, is refused, and so is an investor's form to anyone who is not
 *     an admin or a founder, and a person's own form
 *   - an agent account and the connector send nothing; an agent's draft waits, and no answer it gets has the address
 *   - a letter that did not go is not called a reply; writing changes no form's status; applications are untouched
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { emailKeyOf } from "../../shared/comms/address";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { loadVariables } from "../lib/variables";
import { stampStep } from "../repos/applicationReview";
import { usersRepo } from "../repos/users";
import { register as registerAgentProposals } from "./agentProposals";
import { register as registerFormLetters } from "./formLetters";
import { registerGateCards } from "./gateCards";
import { register as registerLetterDrafts } from "./letterDrafts";

const configured = testDbConfigured();
if (!configured) console.warn("[formLetters] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

/** An admin; somebody in an admin group (the forms desk opens for them, with no admin role); a holder of the power to
 *  answer forms the desk does not open for; an admin of a village that holds that power itself; a member; an agent account. */
const ADMIN = { id: "u-admin", name: "Wren Alder", email: "wren@example.test" };
const GROUP = { id: "u-group", name: "Gale Moss", email: "gale@example.test" };
const MOD = { id: "u-mod", name: "Mo Reed", email: "mo@example.test" };
const READER = { id: "u-reader", name: "Ray Fenn", email: "ray@example.test" };
const MEMBER = { id: "u-member", name: "Ana Pike", email: "ana@example.test" };
const AGENT = { id: "u-agent", name: "Scribe", email: "scribe@example.test" };
const OPENS = new Set([ADMIN.id, GROUP.id, READER.id, AGENT.id]);
const ANSWERS = new Set([ADMIN.id, GROUP.id, MOD.id, AGENT.id]);

const WORK = "1700000000000-work1";
const IDEA = "1700000000000-idea1";
const INVEST = "1700000000000-inv01";
const QUESTION = "1700000000000-ask01";
const BLANK = "1700000000000-none1";
const MINE = "1700000000000-mine1";
const TO = "tam@forms.example.test";
const LETTER = { subject: "Your offer of work", body: "Thank you for writing. We would like to talk with you this week.", nonce: "nonce-000001" };

describe.skipIf(!configured)("a letter to somebody who sent a form, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  const state = { viewer: null as string | null, sent: [] as OutgoingEmail[], answer: "sent" as PostResult["status"], notices: 0 };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    await loadVariables(pool);
    const users = usersRepo(pool);
    for (const p of [ADMIN, GROUP, MOD, READER, MEMBER, AGENT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await q("UPDATE users SET role = 'admin' WHERE id IN (?)", [[ADMIN.id, READER.id, AGENT.id]]);
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]);

    const post = async (email: OutgoingEmail): Promise<PostResult> => {
      const [had] = await q("SELECT status FROM comms_messages WHERE idempotency_key = ?", [email.idempotencyKey]);
      if (had) return { status: "duplicate" } as PostResult;
      state.sent.push(email);
      await q("INSERT INTO comms_messages (id, idempotency_key, to_email, email_key, kind, origin, subject, status) VALUES (?, ?, ?, ?, 'essential', ?, ?, ?)", [`m-${state.sent.length}-${Date.now()}`, email.idempotencyKey, email.to.email, emailKeyOf(email.to.email), email.origin, email.subject, state.answer]);
      return { status: state.answer } as PostResult;
    };
    const app = express();
    app.use(express.json());
    const deps: any = {
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      getPool: () => pool,
      isAdmin: async () => OPENS.has(state.viewer ?? ""),
      overLimit: async () => false,
      members: usersRepo(pool),
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        if (cap === "intake.moderate" && ANSWERS.has(state.viewer ?? "")) return true;
        res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" });
        return false;
      },
      capabilityCtx: async (user: any) => ({ stageIndex: 99, stageIndexOf: () => 0, roleCapabilities: ANSWERS.has(String(user?.id)) ? ["intake.moderate"] : [], isAdmin: false }),
      liveHoldersOf: async () => [],
      notify: async () => ((state.notices += 1), { fresh: true }),
      projectName: () => "Test Village",
      deploymentOrigin: () => "https://village.example.test",
      escapeHtml,
      postEmail: post,
      isApplicant: async () => false,
      nameOf: async (id: string) => (await usersRepo(pool).byId(id))?.name ?? null,
    };
    registerFormLetters(app, deps);
    registerLetterDrafts(app, deps);
    registerAgentProposals(app, deps);
    registerGateCards(app, deps);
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
  });

  beforeEach(async () => {
    state.sent.length = 0;
    state.answer = "sent";
    state.notices = 0;
    for (const t of ["submissions", "application_steps", "comms_messages", "agent_proposals"]) await q(`DELETE FROM ${t}`);
    const form = (id: string, type: string, data: Record<string, unknown>, userId: string | null = null) => q("INSERT INTO submissions (id, type, data, status, user_id, submitted_at) VALUES (?, ?, ?, 'new', ?, NOW())", [id, type, JSON.stringify(data), userId]);
    await form(WORK, "work-with-us", { name: "Tam Hollis", email: TO, offer: "Carpentry" });
    await form(IDEA, "quest-proposal", { name: "Bea Lund", email: "bea@forms.example.test", locale: "es" });
    await form(INVEST, "investor-interest", { name: "Ivo Stone", email: "ivo@forms.example.test" });
    await form(QUESTION, "contact", { name: "Quin Marsh", email: "quin@forms.example.test" });
    await form(BLANK, "contact", { name: "No Address" });
    await form(MINE, "work-with-us", { name: ADMIN.name, email: ADMIN.email }, ADMIN.id);
  });

  const call = async (method: string, path: string, body: unknown, as: string | null, headers: Record<string, string> = {}) => {
    state.viewer = as;
    const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
      method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text || "null") as any };
  };
  const CONNECTOR = { "x-village-connector": "1" };
  const write = (id: string, as: string | null, l: Record<string, unknown> = LETTER, headers = {}) => call("POST", `/api/admin/submissions/${id}/write`, l, as, headers);
  const letters = (as: string | null) => call("GET", "/api/admin/submissions/letters", undefined, as);
  const draft = (id: string, as: string, headers = {}, kind = "reply") => call("POST", "/api/agent-proposals/letters", { applicationRef: `sub-${id}`, kind, subject: "Hello", body: "Thank you for writing to us. A person will read this first." }, as, headers);

  it("goes once, to the address on the form, signed by the person who wrote it, and the card says we replied", async () => {
    expect((await letters(ADMIN.id)).body.replies).toEqual({});
    const r = await write(WORK, ADMIN.id);
    expect(r.status, r.text).toBe(200);
    expect(r.body.letter).toEqual({ state: "sent" });
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]).toMatchObject({ to: { email: TO, name: "Tam" }, subject: LETTER.subject, origin: "form.personal", kind: "essential", idempotencyKey: `form:sub-${WORK}:personal:${LETTER.nonce}` });
    expect(state.sent[0].text).toContain(LETTER.body);
    expect(state.sent[0].text).toMatch(/^Tam,/);
    expect(state.sent[0].text).toContain("\n\nWren");
    // The same letter pressed again sends nothing more.
    expect((await write(WORK, ADMIN.id)).body).toMatchObject({ again: true, letter: { state: "sent", earlier: true } });
    expect(state.sent).toHaveLength(1);
    const read = await letters(ADMIN.id);
    expect(read.body.replies).toEqual({ [WORK]: { at: expect.any(String), by: "Wren", letter: "sent" } });
    expect(read.text).not.toContain("@");
    // Nothing else moved: the form is where it was, and nobody was notified.
    expect((await q("SELECT status FROM submissions WHERE id = ?", [WORK]))[0].status).toBe("new");
    expect(state.notices).toBe(0);
  });

  it("writes in the language the form was sent in", async () => {
    await write(IDEA, ADMIN.id);
    expect(state.sent[0].to.email).toBe("bea@forms.example.test");
    expect(state.sent[0].text).toMatch(/Con cariño/i);
  });

  it("is refused to whoever cannot open the form, or cannot answer it, or sent it, and tells them nothing", async () => {
    expect((await write(WORK, null)).status).toBe(401);
    for (const who of [MEMBER, MOD, READER]) expect((await write(WORK, who.id)).body, who.name).toMatchObject({ code: "form.letterNotAllowed" });
    // Whoever lacks either power cannot learn which forms exist.
    for (const who of [MEMBER, MOD, READER]) expect((await write("1700000000000-nope1", who.id)).status, who.name).toBe(403);
    expect((await write(MINE, ADMIN.id)).body).toMatchObject({ code: "form.letterOwn" });
    expect((await write(BLANK, ADMIN.id)).body).toMatchObject({ code: "form.letterNoAddress" });
    expect((await letters(MEMBER.id)).status).toBe(401);
    expect((await letters(MOD.id)).status).toBe(401);
    expect((await letters(READER.id)).body.mayWrite).toEqual([]);
    expect((await letters(ADMIN.id)).body.mayWrite.sort()).toEqual([IDEA, INVEST, QUESTION, WORK].sort());
    expect(state.sent).toEqual([]);
    expect(await q("SELECT id FROM application_steps")).toEqual([]);
  });

  it("keeps an investor's form to admins and founders, whatever else opens the desk", async () => {
    expect((await write(INVEST, GROUP.id)).status).toBe(403);
    expect((await letters(GROUP.id)).body.mayWrite).not.toContain(INVEST);
    expect((await write(WORK, GROUP.id)).status).toBe(200);
    expect((await write(INVEST, ADMIN.id)).status).toBe(200);
    // A record of that letter reaches nobody through the application board's own reads.
    const board = await call("GET", "/api/admin/gate-cards", undefined, MOD.id);
    expect(board.status).toBe(200);
    expect(board.text).not.toContain("sub-");
  });

  it("an agent account and the connector send nothing, whoever they act for", async () => {
    expect((await write(WORK, AGENT.id)).status).toBe(403);
    expect((await letters(AGENT.id)).status).toBe(403);
    expect((await write(WORK, ADMIN.id, LETTER, CONNECTOR)).status).toBe(403);
    await draft(WORK, ADMIN.id, CONNECTOR);
    const [{ id }] = await q("SELECT id FROM agent_proposals");
    expect((await call("POST", `/api/admin/letter-drafts/${id}/send`, {}, ADMIN.id, CONNECTOR)).status).toBe(403);
    expect(state.sent).toEqual([]);
  });

  it("an agent drafts for a person who could write it themselves, sees no address, and that person sends it", async () => {
    expect((await draft(WORK, AGENT.id)).status).toBe(403);
    for (const who of [MEMBER, MOD, READER]) expect((await draft(WORK, who.id, CONNECTOR)).status, who.name).toBe(404);
    expect((await draft(INVEST, GROUP.id, CONNECTOR)).status).toBe(404);
    expect((await draft(WORK, ADMIN.id, CONNECTOR, "decision")).status).toBe(400);
    const made = await draft(WORK, ADMIN.id, CONNECTOR);
    expect(made.status, made.text).toBe(200);
    expect(made.body.sent).toBe(false);
    expect(made.text).not.toContain("@");
    expect(state.sent).toEqual([]);
    expect((await letters(ADMIN.id)).body.replies).toEqual({});

    // The queue shows it only to somebody who could write to them, and sends it only for them.
    expect((await call("GET", "/api/admin/letter-drafts", undefined, READER.id)).body.letters).toEqual([]);
    const [l] = (await call("GET", "/api/admin/letter-drafts", undefined, ADMIN.id)).body.letters;
    expect(l).toMatchObject({ kind: "reply", subject: "Hello", to: { email: TO } });
    expect((await call("POST", `/api/admin/letter-drafts/${l.id}/send`, {}, READER.id)).status).toBe(404);
    expect((await call("POST", `/api/admin/letter-drafts/${l.id}/send`, {}, GROUP.id)).status).toBe(200);
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0].to.email).toBe(TO);
    expect((await letters(ADMIN.id)).body.replies[WORK]).toMatchObject({ by: "Gale", letter: "sent" });
  });

  it("a letter that did not go is not called a reply, and the next one that goes is", async () => {
    state.answer = "failed" as PostResult["status"];
    expect((await write(QUESTION, ADMIN.id)).body.letter.state).toBe("not_sent");
    expect((await letters(ADMIN.id)).body.replies[QUESTION].letter).toBe("not_sent");
    state.answer = "sent";
    await stampStep(pool, { ref: `sub-${WORK}`, kind: "wrote", subject: "never-posted", at: new Date(), actorUserId: ADMIN.id });
    expect((await letters(ADMIN.id)).body.replies[WORK].letter).toBe("not_sent");
    await write(QUESTION, ADMIN.id, { ...LETTER, nonce: "nonce-000002" });
    expect((await letters(ADMIN.id)).body.replies[QUESTION].letter).toBe("sent");
  });

  it("stands on the Gate's card and in its story, for whoever reads that card", async () => {
    await write(QUESTION, ADMIN.id);
    const inbound = await call("GET", "/api/admin/gate-cards/inbound", undefined, MOD.id);
    const card = inbound.body.tabs.questions.find((c: any) => c.id === QUESTION);
    expect(card.replied).toMatchObject({ by: "Wren", letter: "sent" });
    expect(inbound.text).not.toContain("@");
    const story = await call("GET", `/api/admin/gate-cards/sub-${QUESTION}/timeline`, undefined, MOD.id);
    expect(story.body.timeline.entries.map((e: any) => e.event)).toEqual(["submitted", "wrote_letter", "letter"]);
    expect(story.body.timeline.entries[1].by).toBe("Wren");
    expect(story.text).not.toContain(LETTER.body);
  });
});
