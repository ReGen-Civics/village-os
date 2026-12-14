/**
 * A CIRCLE CONSENTS BETWEEN MEETINGS, END TO END: over real HTTP and the S5
 * scratch schema (docs/CIRCLE_CONSENT_DESIGN.md).
 *
 * What is pinned:
 *
 *   - the anchor circle is the one the org chart marks; its live member
 *     holders are asked once each, the proposer, agents and lapsed terms never;
 *   - each asked person gets a bell notice, a task in their own list, and an
 *     ask row; "reached" waits for the mail service's acceptance of that
 *     notice's email, and a bounce takes it back;
 *   - consent, advise, object (with a reason) and a call that pauses the clock
 *     until it is held; everyone saying yes settles at once;
 *   - at the close, reached silence counts apart from the human yes; silence
 *     never closes a tagged proposal; somebody not reached keeps it unsettled,
 *     and it goes onto the circle's agenda;
 *   - an amendment opens round 2, asks again and starts the window again;
 *   - every outcome is written once: the timeline's Hub record, the Sera
 *     outbox row, read back through the Hub's own key, naming roles only;
 *   - an agent account is refused, and a person's assistant may answer
 *     (recorded as such) but never send;
 *   - erasure keeps the role and loses the person.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { register } from "./circleConsent";
import { sendDigest, sweep } from "../lib/circleConsent";
import { forgetConsentMember } from "../repos/circleConsent";
import { CONSENT_COPY, NOTICE_TYPE } from "../../shared/circleConsent";

const configured = testDbConfigured();
if (!configured) console.warn("[circleConsent] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const H = 3600_000;
const HUB_KEY = "k".repeat(32);
const PROPOSER = "u-prop";
const A = "u-a";
const B = "u-b";
const C = "u-c";
const AGENT = "u-agent";
const LAPSED = "u-lapsed";
const OUTSIDER = "u-out";
const NAMES: Record<string, string> = { [PROPOSER]: "Pat Proposer", [A]: "Ana", [B]: "Ben", [C]: "Cy", [AGENT]: "Helper Agent", [LAPSED]: "Lou", [OUTSIDER]: "Oli" };

describe.skipIf(!configured)("a circle consents between meetings, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  const state = { viewer: PROPOSER as string | null, viaAgent: false, now: new Date("2026-12-01T12:00:00Z"), trial: true, sessionsOn: true };
  let noticeNo = 0;

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  const deps = () => ({
    pool,
    notify: async (input: any) => {
      const id = `n-${++noticeNo}`;
      try {
        await q("INSERT INTO notifications (id, user_id, type, title, body, link, dedupe_key) VALUES (?,?,?,?,?,?,?)", [id, input.userId, input.type, input.title, input.body ?? null, input.link ?? null, input.dedupeKey]);
        return { fresh: true, id };
      } catch {
        return { fresh: false };
      }
    },
  });

  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { // module-review-ok: a test calling its own local server, never an outside host
      method,
      headers: { "content-type": "application/json", ...(state.viaAgent ? { "x-village-connector": "1" } : {}), ...(path.includes("/hub/") ? { authorization: `Bearer ${HUB_KEY}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: (await r.json().catch(() => null)) as any };
  };
  const as = (id: string | null, viaAgent = false) => {
    state.viewer = id;
    state.viaAgent = viaAgent;
  };
  const sweepNow = () =>
    sweep({ ...deps(), now: state.now, timeZone: "UTC", lapse: { currentSeasonId: null, cadence: "never", now: state.now }, trial: state.trial, windowHours: 48, sessionsOn: state.sessionsOn });
  /** The mail service accepted (or bounced) the email of this person's notice for this proposal. */
  const mail = async (proposalId: string, userId: string, how: "sent" | "bounced") => {
    const [n] = await q("SELECT notification_id FROM consent_asks WHERE proposal_id = ? AND user_id = ? ORDER BY round DESC LIMIT 1", [proposalId, userId]);
    const key = `notify:${n.notification_id}`;
    await q("DELETE FROM comms_messages WHERE idempotency_key = ?", [key]);
    await q(
      "INSERT INTO comms_messages (id, idempotency_key, user_id, to_email, email_key, kind, origin, subject, status, sent_at, bounced_at) VALUES (?,?,?,?,?,'notices','notify.immediate','s',?,?,?)",
      [`m-${key}`, key, userId, `${userId}@example.test`, `${userId}@example.test`, how, state.now, how === "bounced" ? state.now : null],
    );
  };
  const reachAll = async (id: string) => {
    for (const u of [A, B, C]) await mail(id, u, "sent");
    await sweepNow();
  };
  const sendOne = async (extra: Record<string, unknown> = {}) => {
    as(PROPOSER);
    const r = await call("POST", "/api/consent", { title: "Fence the orchard", what: "A fence around the young trees.", why: "Deer.", proposerRoleId: "r-ops", ...extra });
    expect(r.status).toBe(201);
    return String(r.body.id);
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    for (const [id, name] of Object.entries(NAMES)) await q("INSERT INTO users (id, name, email, password_hash, paths) VALUES (?, ?, ?, 'x', '[]')", [id, name, `${id}@example.test`]);
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT]);
    await q("INSERT INTO circles (id, name, aliases, is_example, is_anchor) VALUES ('c-anchor', 'Anchor Circle', '[]', 0, 1), ('c-ops', 'Operations Circle', '[]', 0, 0)");
    await q(
      "INSERT INTO org_roles (id, circle_id, name) VALUES ('r-ops', 'c-ops', 'Operations Steward'), ('r-a1', 'c-anchor', 'Land Keeper'), ('r-a2', 'c-anchor', 'Finance Keeper'), ('r-a3', 'c-anchor', 'Care Keeper'), ('r-a4', 'c-anchor', 'Agent Seat'), ('r-a5', 'c-anchor', 'Old Seat'), ('r-a6', 'c-anchor', 'Proposer Anchor Seat')",
    );
    const seat = (id: string, role: string, user: string, extra = "") =>
      q(`INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key${extra ? ", term_ends_at" : ""}) VALUES (?, ?, 'member', ?, ?${extra ? ", ?" : ""})`, extra ? [id, role, user, user, extra] : [id, role, user, user]);
    await seat("as-ops", "r-ops", PROPOSER);
    await seat("as-a1", "r-a1", A);
    await seat("as-a2", "r-a2", B);
    await seat("as-a2b", "r-a3", B); // two seats, asked once
    await seat("as-a3", "r-a3", C);
    await seat("as-a4", "r-a4", AGENT);
    await seat("as-a5", "r-a5", LAPSED, "2026-01-01 00:00:00");
    await seat("as-a6", "r-a6", PROPOSER);

    const app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      if (state.viaAgent) req.agentToken = { id: "t" };
      next();
    });
    register(app, {
      authedUser: async () => (state.viewer ? { id: state.viewer, name: NAMES[state.viewer] } : null),
      isAdmin: async () => false,
      hasMembership: (u: any) => u.id !== OUTSIDER,
      getPool: () => pool,
      overLimit: async () => false,
      notify: (i: any) => deps().notify(i),
      members: { all: async () => Object.entries(NAMES).map(([id, name]) => ({ id, name })), byId: async (id: string) => ({ id, name: NAMES[id] }) } as any,
      lapse: () => ({ currentSeasonId: null, cadence: "never" }),
      timeZone: () => "UTC",
      boolVar: () => state.trial,
      numberVar: () => 48,
      hubKey: () => HUB_KEY,
      now: () => state.now,
      governanceLifecycle: () => "members",
      sessionsOn: () => state.sessionsOn,
    } as any);
    // A route that throws says why, so a 500 here is never a mystery.
    app.use((err: any, _req: any, res: any, _next: any) => {
      console.error("[circleConsent test] route threw:", err?.sqlMessage ?? err?.message ?? err);
      res.status(500).json({ error: "threw", message: String(err?.sqlMessage ?? err?.message ?? err) });
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise((r) => server?.close(r));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    as(PROPOSER);
    state.now = new Date(state.now.getTime() + 30 * 24 * H);
    state.trial = true;
  });

  it("asks the anchor circle's live member holders once each, with a notice and a task", async () => {
    as(PROPOSER);
    const start = await call("GET", "/api/consent/start");
    expect(start.body).toMatchObject({ trial: true, windowHours: 48, circle: { name: "Anchor Circle" }, askedCount: 3 });
    const id = await sendOne();
    const asks = await q("SELECT user_id, role_id FROM consent_asks WHERE proposal_id = ? ORDER BY user_id", [id]);
    expect(asks.map((a: any) => a.user_id)).toEqual([A, B, C]);
    const notices = await q("SELECT user_id, type FROM notifications WHERE dedupe_key LIKE ?", [`cp:${id}:1:ask:%`]);
    expect(notices.map((n: any) => n.type)).toEqual([NOTICE_TYPE, NOTICE_TYPE, NOTICE_TYPE]);
    // THE STORED ENGLISH, word for word (`words` rides beside it and is held by the gate).
    const asked = await q("SELECT user_id, type, title, body, link, dedupe_key FROM notifications WHERE dedupe_key LIKE ? ORDER BY user_id", [`cp:${id}:1:ask:%`]);
    expect(asked.map((n: any) => [n.user_id, n.type, n.title, n.link, n.dedupe_key])).toEqual([A, B, C].map((u) => [u, "consent_ask", "Consent asked: Fence the orchard", `/governance/consent/${id}`, `cp:${id}:1:ask:${u}`]));
    for (const n of asked) expect(n.body).toMatch(/^Anchor Circle is asked to consent, advise, object or ask for a call by .+\.$/);
    const tasks = await q("SELECT user_id, status FROM member_tasks WHERE source = 'consent' AND external_id = ?", [`${id}:1`]);
    expect(tasks).toHaveLength(3);
    // Nobody is reached until the mail service accepts the email.
    await sweepNow();
    expect((await q("SELECT COUNT(*) AS n FROM consent_asks WHERE proposal_id = ? AND reached_at IS NOT NULL", [id]))[0].n).toBe(0);
    await mail(id, A, "sent");
    await sweepNow();
    expect((await q("SELECT user_id FROM consent_asks WHERE proposal_id = ? AND reached_at IS NOT NULL", [id])).map((r: any) => r.user_id)).toEqual([A]);
    await mail(id, A, "bounced");
    await sweepNow();
    expect((await q("SELECT COUNT(*) AS n FROM consent_asks WHERE proposal_id = ? AND reached_at IS NOT NULL", [id]))[0].n).toBe(0);
  });

  it("refuses a member with no seat, an agent account, a person's assistant sending, and an answer from somebody not asked", async () => {
    as(OUTSIDER);
    expect((await call("POST", "/api/consent", { title: "t", what: "w", proposerRoleId: "r-ops" })).status).toBe(403);
    as(AGENT);
    expect((await call("GET", "/api/consent")).body.error).toBe("agent_account");
    as(PROPOSER, true);
    expect((await call("POST", "/api/consent", { title: "t", what: "w", proposerRoleId: "r-ops" })).body.error).toBe("person_only");
    const id = await sendOne();
    as(LAPSED);
    expect((await call("POST", `/api/consent/${id}/answer`, { answer: "consent" })).body.message).toBe(CONSENT_COPY.notAsked);
    as(PROPOSER);
    expect((await call("POST", "/api/consent", { title: "t", what: "w", proposerRoleId: "r-a1" })).body.error).toBe("not_your_seat");
  });

  it("consents at once when everyone says yes, and keeps the record for the Hub", async () => {
    const id = await sendOne();
    as(A);
    expect((await call("POST", `/api/consent/${id}/answer`, { answer: "consent" })).body.settled).toBeNull();
    as(B, true); // B's own assistant answers with B's yes
    expect((await call("POST", `/api/consent/${id}/answer`, { answer: "advise", comment: "Use local timber." })).status).toBe(200);
    as(C);
    const last = await call("POST", `/api/consent/${id}/answer`, { answer: "consent" });
    expect(last.body.settled).toBe("consented");
    const [p] = await q("SELECT status, yes_count, silence_count, decided_words, trial FROM consent_proposals WHERE id = ?", [id]);
    expect(p).toMatchObject({ status: "consented", yes_count: 3, silence_count: 0, trial: 1 });
    expect(p.decided_words).toMatch(/^Trial: Consented on .* by Anchor Circle: 3 people said yes$/);
    expect((await q("SELECT by_agent FROM consent_asks WHERE proposal_id = ? AND user_id = ?", [id, B]))[0].by_agent).toBe(1);
    expect((await q("SELECT COUNT(*) AS n FROM member_tasks WHERE external_id = ? AND status = 'done'", [`${id}:1`]))[0].n).toBe(3);
    // The Sera outbox, once, and the Hub's read with its own key.
    const out = await q("SELECT feedback_id, payload FROM member_task_outbox WHERE kind = 'consent_outcome' AND feedback_id = ?", [`cp:${id}:1:consented`]);
    expect(out).toHaveLength(1);
    as(null);
    const hub = await call("GET", "/api/consent/hub/outcomes?after=0");
    const rec = hub.body.records.find((r: any) => r.proposalId === id);
    expect(rec).toMatchObject({ outcome: "consented", trial: true, counts: { humanYes: 3, bySilence: 0, advised: 1 }, proposerRole: "Operations Steward" });
    const text = JSON.stringify(rec);
    for (const n of Object.values(NAMES)) expect(text).not.toContain(n);
    for (const u of [A, B, C, PROPOSER]) expect(text).not.toContain(u);
    // Without the key, nothing.
    const r = await fetch(`${base}/api/consent/hub/outcomes`); // module-review-ok: a test calling its own local server, never an outside host
    expect(r.status).toBe(401);
    // Answers are closed once it settled.
    as(A);
    expect((await call("POST", `/api/consent/${id}/answer`, { answer: "object", comment: "x" })).status).toBe(409);
  });

  it("counts reached silence apart from the yes, at the close", async () => {
    const id = await sendOne();
    await reachAll(id);
    as(A);
    await call("POST", `/api/consent/${id}/answer`, { answer: "consent" });
    state.now = new Date(state.now.getTime() + 49 * H);
    expect(await sweepNow()).toContain("1 round(s) settled");
    const [p] = await q("SELECT status, yes_count, silence_count FROM consent_proposals WHERE id = ?", [id]);
    expect(p).toMatchObject({ status: "consented", yes_count: 1, silence_count: 2 });
  });

  it("never closes a tagged proposal on silence, and an unsettled one goes onto the circle's agenda", async () => {
    const id = await sendOne({ clearYes: ["money"] });
    await reachAll(id);
    as(A);
    await call("POST", `/api/consent/${id}/answer`, { answer: "consent" });
    state.now = new Date(state.now.getTime() + 49 * H);
    await sweepNow();
    const [p] = await q("SELECT status, silence_count, agenda_library_id FROM consent_proposals WHERE id = ?", [id]);
    expect(p).toMatchObject({ status: "lapsed", silence_count: 0 });
    expect(p.agenda_library_id).not.toBeNull();
    const [item] = await q("SELECT circle_id FROM live_session_library WHERE id = ?", [p.agenda_library_id]);
    expect(item.circle_id).toBe("c-anchor");
  });

  it("consents on reached silence alone by default, and keeps the record's yes at zero", async () => {
    const id = await sendOne();
    await reachAll(id);
    state.now = new Date(state.now.getTime() + 49 * H);
    await sweepNow();
    expect((await q("SELECT status, yes_count, silence_count, is_high_priority FROM consent_proposals WHERE id = ?", [id]))[0]).toMatchObject({ status: "consented", yes_count: 0, silence_count: 3, is_high_priority: 0 });
    as(null);
    const rec = (await call("GET", "/api/consent/hub/outcomes?after=0")).body.records.find((r: any) => r.proposalId === id);
    expect(rec).toMatchObject({ highPriority: false, counts: { humanYes: 0, bySilence: 3 } });
  });

  it("does not consent on silence alone when the proposer marked it high priority", async () => {
    const id = await sendOne({ highPriority: true });
    await reachAll(id);
    state.now = new Date(state.now.getTime() + 49 * H);
    await sweepNow();
    expect((await q("SELECT status, silence_count, is_high_priority, agenda_library_id FROM consent_proposals WHERE id = ?", [id]))[0]).toMatchObject({ status: "lapsed", silence_count: 0, is_high_priority: 1 });
    as(null);
    const rec = (await call("GET", "/api/consent/hub/outcomes?after=0")).body.records.find((r: any) => r.proposalId === id);
    expect(rec).toMatchObject({ highPriority: true, outcome: "lapsed" });
    // One person's yes is enough, with the rest reached and silent.
    const two = await sendOne({ highPriority: true });
    await reachAll(two);
    as(A);
    await call("POST", `/api/consent/${two}/answer`, { answer: "consent" });
    state.now = new Date(state.now.getTime() + 49 * H);
    await sweepNow();
    expect((await q("SELECT status, yes_count, silence_count FROM consent_proposals WHERE id = ?", [two]))[0]).toMatchObject({ status: "consented", yes_count: 1, silence_count: 2 });
  });

  it("never counts the silence of somebody the message did not reach", async () => {
    const id = await sendOne();
    await mail(id, A, "sent");
    await mail(id, B, "sent");
    await sweepNow(); // C is never reached
    as(A);
    await call("POST", `/api/consent/${id}/answer`, { answer: "consent" });
    state.now = new Date(state.now.getTime() + 49 * H);
    await sweepNow();
    expect((await q("SELECT status FROM consent_proposals WHERE id = ?", [id]))[0].status).toBe("lapsed");
  });

  it("pauses the clock for a call until it is held", async () => {
    const id = await sendOne();
    await reachAll(id);
    as(A);
    await call("POST", `/api/consent/${id}/answer`, { answer: "consent" });
    as(B);
    await call("POST", `/api/consent/${id}/answer`, { answer: "call", comment: "Can we talk?" });
    const asked = await q("SELECT user_id, type, title, body, link FROM notifications WHERE dedupe_key LIKE ?", [`cp:${id}:1:call:${B}:%`]);
    expect(asked).toEqual([{ user_id: PROPOSER, type: "consent_update", title: "A call is asked for: Fence the orchard", body: "Paused for a call. The clock starts again when the call is marked held.", link: `/governance/consent/${id}` }]);
    state.now = new Date(state.now.getTime() + 60 * H);
    await sweepNow();
    expect((await q("SELECT status FROM consent_proposals WHERE id = ?", [id]))[0].status).toBe("open");
    as(PROPOSER);
    const view = await call("GET", `/api/consent/${id}`);
    expect(view.body.proposal.paused).toBe(true);
    expect((await call("POST", `/api/consent/${id}/call-held`)).status).toBe(200);
    // 60 hours paused: the window still has the 48 it had, less nothing used, so 47 more hours is not enough...
    state.now = new Date(state.now.getTime() + 47 * H);
    await sweepNow();
    expect((await q("SELECT status FROM consent_proposals WHERE id = ?", [id]))[0].status).toBe("open");
    // ...and two more is.
    state.now = new Date(state.now.getTime() + 2 * H);
    await sweepNow();
    expect((await q("SELECT status, yes_count, silence_count FROM consent_proposals WHERE id = ?", [id]))[0]).toMatchObject({ status: "consented", yes_count: 1, silence_count: 2 });
    const outcome = await q("SELECT type, title, link, dedupe_key FROM notifications WHERE dedupe_key LIKE ? AND user_id = ?", [`cp:${id}:1:outcome:%`, PROPOSER]);
    expect(outcome).toEqual([{ type: "consent_update", title: "Consent outcome: Fence the orchard", link: `/governance/consent/${id}`, dedupe_key: `cp:${id}:1:outcome:${PROPOSER}` }]);
  });

  it("lets an objection stand, then an amendment opens round 2 and asks everyone again", async () => {
    const id = await sendOne();
    as(A);
    expect((await call("POST", `/api/consent/${id}/answer`, { answer: "object" })).body.field).toBe("comment");
    await call("POST", `/api/consent/${id}/answer`, { answer: "object", comment: "Deer jump this height." });
    expect((await q("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND type = 'consent_update'", [PROPOSER]))[0].n).toBeGreaterThan(0);
    const objection = await q("SELECT user_id, type, title, body, link FROM notifications WHERE dedupe_key LIKE ?", [`cp:${id}:1:object:${A}:%`]);
    expect(objection).toEqual([{ user_id: PROPOSER, type: "consent_update", title: "An objection to your proposal: Fence the orchard", body: "Read the reason, then amend the proposal or withdraw it.", link: `/governance/consent/${id}` }]);
    state.now = new Date(state.now.getTime() + 49 * H);
    await sweepNow();
    expect((await q("SELECT status, outcome FROM consent_proposals WHERE id = ?", [id]))[0]).toMatchObject({ status: "objected", outcome: "objected" });
    as(A);
    expect((await call("POST", `/api/consent/${id}/amend`, { title: "t", what: "w" })).status).toBe(403);
    as(PROPOSER);
    const amended = await call("POST", `/api/consent/${id}/amend`, { title: "Fence the orchard, taller", what: "A two metre fence." });
    expect(amended.body).toEqual({ round: 2, asked: 3 });
    const [p] = await q("SELECT round, status, title FROM consent_proposals WHERE id = ?", [id]);
    expect(p).toMatchObject({ round: 2, status: "open", title: "Fence the orchard, taller" });
    expect((await q("SELECT COUNT(*) AS n FROM consent_asks WHERE proposal_id = ? AND round = 2 AND answer IS NULL", [id]))[0].n).toBe(3);
    expect((await q("SELECT COUNT(*) AS n FROM notifications WHERE dedupe_key LIKE ?", [`cp:${id}:2:ask:%`]))[0].n).toBe(3);
    const again = await q("SELECT DISTINCT type, title FROM notifications WHERE dedupe_key LIKE ?", [`cp:${id}:2:ask:%`]);
    expect(again).toEqual([{ type: "consent_ask", title: "Amended, consent asked again: Fence the orchard, taller" }]);
    // Everyone who was asked reads the timeline, the objection's reason with it.
    as(C);
    const v = await call("GET", `/api/consent/${id}`);
    expect(v.body.proposal.timeline.some((e: any) => e.kind === "answer" && e.body?.comment === "Deer jump this height.")).toBe(true);
    // Somebody who was never asked reads roles and counts, no names.
    as(LAPSED);
    const outside = await call("GET", `/api/consent/${id}`);
    expect(outside.body.proposal.timeline).toEqual([]);
    expect(outside.body.proposal.asks.every((a: any) => a.name === null)).toBe(true);
  });

  it("is withdrawn by its proposer and closes the tasks", async () => {
    const id = await sendOne();
    as(PROPOSER);
    expect((await call("POST", `/api/consent/${id}/withdraw`)).status).toBe(200);
    expect((await q("SELECT status FROM consent_proposals WHERE id = ?", [id]))[0].status).toBe("withdrawn");
    expect((await q("SELECT COUNT(*) AS n FROM member_tasks WHERE external_id = ? AND status = 'open'", [`${id}:1`]))[0].n).toBe(0);
    expect((await call("POST", `/api/consent/${id}/withdraw`)).status).toBe(409);
  });

  it("sends the daily digest once a day, from the morning, to people with open asks", async () => {
    // Only this case's proposal is open: the earlier cases leave some open.
    await q("UPDATE consent_proposals SET status = 'withdrawn' WHERE status = 'open'");
    const id = await sendOne();
    as(A);
    await call("POST", `/api/consent/${id}/answer`, { answer: "consent" });
    const at = (iso: string) => ({ ...deps(), now: new Date(iso), timeZone: "UTC", lapse: { currentSeasonId: null, cadence: "never" }, trial: true, windowHours: 48, sessionsOn: true });
    const day = new Date(state.now.getTime() + H).toISOString().slice(0, 10);
    expect(await sendDigest(at(`${day}T05:00:00Z`))).toBeUndefined();
    const first = await sendDigest(at(`${day}T09:00:00Z`));
    expect(first).toMatch(/consent digest/);
    expect(await sendDigest(at(`${day}T15:00:00Z`))).toBeUndefined();
    const got = await q("SELECT user_id FROM notifications WHERE dedupe_key LIKE ?", [`cp-digest:${day}:%`]);
    const who = got.map((r: any) => r.user_id);
    expect(who).toEqual(expect.arrayContaining([B, C]));
    expect(who).not.toContain(A);
    const one = await q("SELECT type, title, body, link FROM notifications WHERE dedupe_key = ?", [`cp-digest:${day}:${B}`]);
    expect(one).toEqual([{ type: "consent_update", title: "1 proposal is waiting on your answer", body: expect.stringMatching(/^Fence the orchard \(.+\)$/), link: `/governance/consent/${id}` }]);
  });

  it("the digest says how many wait when more than one does, and links to the list", async () => {
    await q("UPDATE consent_proposals SET status = 'withdrawn' WHERE status = 'open'");
    await sendOne();
    await sendOne();
    const at = (iso: string) => ({ ...deps(), now: new Date(iso), timeZone: "UTC", lapse: { currentSeasonId: null, cadence: "never" }, trial: true, windowHours: 48, sessionsOn: true });
    const day = new Date(state.now.getTime() + 25 * H).toISOString().slice(0, 10);
    await sendDigest(at(`${day}T09:00:00Z`));
    const many = await q("SELECT type, title, link FROM notifications WHERE dedupe_key = ?", [`cp-digest:${day}:${B}`]);
    expect(many).toEqual([{ type: "consent_update", title: "2 proposals are waiting on your answer", link: "/governance/decisions#consent" }]);
  });

  it("forgets a member who leaves and keeps the role they answered from", async () => {
    const id = await sendOne();
    as(C);
    await call("POST", `/api/consent/${id}/answer`, { answer: "advise", comment: "My own words." });
    await forgetConsentMember(pool, C);
    expect((await q("SELECT COUNT(*) AS n FROM consent_asks WHERE user_id = ?", [C]))[0].n).toBe(0);
    const kept = await q("SELECT role_id, comment FROM consent_asks WHERE proposal_id = ? AND user_id LIKE 'gone-%'", [id]);
    expect(kept).toEqual([{ role_id: "r-a3", comment: null }]);
    expect((await q("SELECT COUNT(*) AS n FROM consent_events WHERE body LIKE '%My own words%'"))[0].n).toBe(0);
  });
});
