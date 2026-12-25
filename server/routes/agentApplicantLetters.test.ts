/**
 * LETTERS TO APPLICANTS THROUGH A PERSON'S OWN AGENT (the lead, 24 Dec 2026), whole: the connector's real tool, over
 * real HTTP to the real routes behind the real door guard, the S5 scratch schema, and the real post office with a
 * provider that only records. Nothing here reaches anybody.
 *
 * Pinned:
 *   - no yes, no send: no quoted approval, or no token, and nothing is sent or changed
 *   - a changed row is refused, and so is one that moved under the person since it was shown
 *   - a retry sends nothing twice: the same token, a new token, two at once
 *   - an agent account is refused; a person who could not press the act is refused for that row alone
 *   - no address in any answer, refusals and faults included
 *   - a close leaves the records a person's own no leaves, and sends one letter: this one
 *   - mark_only sends nothing and keeps the day; the village's switch closes the tool
 *   - what stands in the way, and what to know first, is said row by row
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AGENT_LETTER_BLOCK_WORDS, AGENT_LETTER_FLAG_WORDS, AGENT_LETTER_WORDS } from "../../shared/agentLetters";
import { emailKeyOf } from "../../shared/comms/address";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { redactToolResult, type RouteAnswer, type ToolContext } from "../lib/agentMcp";
import { LETTER_TOOLS } from "../lib/agentMcpLetters";
import { createConfirmSpendBook, mintConfirmToken, verifyConfirmToken } from "../lib/agentTokens";
import { timelineFor } from "../lib/applicantTimeline";
import { escapeHtml } from "../lib/comms/mailer";
import { addSuppression } from "../lib/comms/suppressions";
import type { TransportMessage } from "../lib/comms/transport";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { loadVariables } from "../lib/variables";
import { stampStep, stepsOf } from "../repos/applicationReview";
import { insertOpenProposal, readOpenProposal } from "../repos/openProposals";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[agentApplicantLetters] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
const FERN = person("u-fern", "Fern Oak"); // holds the power to fill roles
const WILLOW = person("u-willow", "Willow Ash"); // holds the welcoming role
const ADMIN = person("u-admin", "Ada Elm"); // an admin with no such role
const OLLY = person("u-olly", "Olly Out"); // a member who could press none of it
const ROBOT = person("u-robot", "Robin Bot"); // an agent account, seated in the welcoming role
const APPROVAL = { approvedBy: "Fern", approvalNote: "Yes, send these letters to the people I named." };
const LETTER = { subject: "Your application", body: "Hello Rowan,\n\nThank you for writing to us. We read all of it.\n\nFern" };

describe.skipIf(!configured)("letters to applicants through a person's own agent, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let welcome = "";
  let n = 0;
  const spendBook = createConfirmSpendBook();
  const state = {
    viewer: FERN.id as string | null,
    open: true,
    provider: "ok" as "ok" | "refuses",
    ready: true,
    mail: [] as TransportMessage[],
    notices: [] as Array<{ userId: string; type: string; title: string }>,
    /** Every answer any route or the tool gave, to be read for an address. */
    answers: [] as string[],
    /** The connector's writes, by route. */
    writes: [] as string[],
  };

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const setVar = async (key: string, value: string) => {
    await q("INSERT INTO game_variables (config_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key, value]);
    await loadVariables(pool);
  };

  /** One outside application, confirmed two days ago. */
  async function applied(o: { email?: string | null; name?: string; reviewFirst?: boolean; status?: string } = {}): Promise<string> {
    const ref = `op-${(++n).toString(16).padStart(20, "0")}`;
    const email = o.email === undefined ? `rowan${n}@applicant.test` : o.email;
    const at = new Date(Date.now() - 2 * 86_400_000);
    await insertOpenProposal(pool, { id: ref, name: o.name ?? "Rowan Field", email, emailKey: email ? emailKeyOf(email) : null, targetSeasonId: null, body: { roles: [{ roleId: gate, note: "" }], why: "I like gates.", locale: "en" } as any, confirmHash: `h${n}`, linkId: null, now: at });
    await q("UPDATE open_role_proposals SET status = ? WHERE id = ?", [o.status ?? "confirmed", ref]);
    await stampStep(pool, { ref, kind: "confirmed", at, detail: { roleIds: [gate], reviewFirst: o.reviewFirst === true } });
    return ref;
  }
  /** A member's own application, waiting. */
  async function memberApplied(who: { id: string }, review = true): Promise<string> {
    const ref = `sa-${(++n).toString(16).padStart(16, "0")}`;
    const cols = await q("SELECT COLUMN_NAME AS c, DATA_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'seat_applications' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT IS NULL AND EXTRA NOT LIKE '%auto_increment%'");
    const given: Record<string, unknown> = { id: ref, candidate_user_id: who.id, status: "awaiting-holder" };
    for (const c of cols) if (!(c.c in given)) given[c.c] = c.t === "json" || c.c.endsWith("_json") || c.c === "seat_ids" ? "[]" : /int|decimal/.test(c.t) ? 0 : /time|date/.test(c.t) ? new Date() : who.id;
    await q(`INSERT INTO seat_applications (${Object.keys(given).map((k) => `\`${k}\``).join(",")}) VALUES (${Object.keys(given).map(() => "?").join(",")})`, Object.values(given));
    if (review) await stampStep(pool, { ref, kind: "confirmed", at: new Date(Date.now() - 86_400_000), detail: { roleIds: [gate], applicantUserId: who.id } });
    return ref;
  }

  async function http_(method: string, path: string, body?: unknown, connector = true): Promise<RouteAnswer> {
    if (connector && method !== "GET") state.writes.push(`${method} ${path}`);
    const r = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
      method,
      headers: { ...(connector ? { "x-village-connector": "1" } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    state.answers.push(text);
    return { status: r.status, body: JSON.parse(text) };
  }

  /** The tool as the connector runs it: the real token, the real spend book, the real redaction. */
  async function send(args: Record<string, unknown>, patch: Partial<ToolContext> = {}): Promise<any> {
    const holder = String(state.viewer);
    const ctx = {
      dispatch: (method: string, path: string, body?: unknown) => http_(method, path, body),
      mintConfirm: (tool: string, echo: unknown) => mintConfirmToken("test-secret", { action: `mcp:${tool}`, userId: holder, echo }), // module-review-ok: a fixture signing secret
      verifyConfirm: (tool: string, token: unknown, echo: unknown) => {
        const c = verifyConfirmToken("test-secret", token, { action: `mcp:${tool}`, userId: holder, echo });
        if (!c.ok) return { ok: false, reason: c.reason, sentence: c.reason };
        return spendBook.spend(String(token)) ? { ok: true } : { ok: false, reason: "spent", sentence: "spent" };
      },
      applicantDataOpen: async () => state.open,
      ...patch,
    } as unknown as ToolContext;
    const out: any = await LETTER_TOOLS[0]!.run(args, ctx);
    state.answers.push(JSON.stringify(out));
    // Nothing the person must see is dropped on the way out.
    if (out.ok) expect(redactToolResult(out.result)).toEqual(JSON.parse(JSON.stringify(out.result)));
    return out;
  }
  const reply = (ref: string, over: Record<string, unknown> = {}) => ({ ref, act: "reply", ...LETTER, ...over });
  const close = (ref: string, over: Record<string, unknown> = {}) => ({ ref, act: "close", ...LETTER, ...over });
  /** Shown, then sent on the yes. */
  async function sendAll(rows: unknown[]) {
    const first = await send({ rows, ...APPROVAL });
    expect(first.ok, JSON.stringify(first)).toBe(true);
    return { first: first.result, second: await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken }) };
  }
  const kindsOf = async (ref: string) => (await stepsOf(pool, ref)).map((s) => s.kind);
  const audits = (ref: string) => q("SELECT text, actor_user_id, actor_kind, audience FROM health_events WHERE entity_ref = ? AND kind = 'application.letter_by_agent' ORDER BY id", [ref]);

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const users = usersRepo(pool);
    for (const p of [FERN, WILLOW, ADMIN, OLLY, ROBOT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-core', 'Core Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "al-role-gate", name: "Gate Keeper", seats: 4, circleId: "c-core", aim: "Open the gate." });
    welcome = await createOrgRole(pool, { id: "al-role-welcome", name: "Welcome Keeper", seats: 4, circleId: "c-core", aim: "Welcome people." });
    for (const u of [WILLOW, ROBOT]) await seatHolder(pool, welcome, { userId: u.id, seasonId: "s-now", termEndsAt: new Date("2036-12-01T00:00:00Z") });
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [ROBOT.id]);
    await setVar("comms.send_rate_per_second", "50");
    await setVar("org.onboarding_role", welcome);

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any, _cap: string, refusal?: { status: number; body: unknown }) => {
        if (state.viewer) return true;
        res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      isAdmin: async () => state.viewer === ADMIN.id,
      commsPostOffice: {
        getPool: () => pool,
        origin: () => "https://village.example.test",
        sender: () => "Test Village <hello@village.example.test>",
        hasApiKey: () => state.ready,
        lifecycle: () => "public",
        transport: {
          name: "recorder",
          send: async (m: TransportMessage) => {
            if (state.provider === "refuses") return { ok: false, retryable: false, status: 422, error: "the provider said no" };
            state.mail.push(m);
            return { ok: true, providerId: `r-${state.mail.length}` };
          },
        },
      },
      deploymentOrigin: () => "https://village.example.test",
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: SEASON, seasons: [SEASON], timezone: "UTC" }),
      governanceLifecycle: () => "public",
      notify: async (x: any) => (state.notices.push(x), { fresh: true }),
      notifyAdmins: async () => {},
      members: usersRepo(pool),
      liveHoldersOf: async () => [FERN.id],
      rolesCarrying: () => [{ id: "r-founder", name: "Founder" }],
      loadRoleHolders: () => [{ roleId: "r-founder", userId: FERN.id }],
      seatCalendar: () => ({ seasons: [SEASON], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => {},
      sessionsOn: () => false,
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    Object.assign(state, { viewer: FERN.id, open: true, provider: "ok", ready: true, mail: [], notices: [], answers: [], writes: [] });
    await setVar("agents.send_applicant_letters", "true");
  });

  describe("the yes", () => {
    it("shows every letter whole and sends nothing until the token comes back, then sends each once, word for word", async () => {
      const a = await applied();
      const b = await applied({ name: "Sky Reed" });
      const rows = [reply(a), reply(b, { body: "Hello Sky,\n\nThank you." })];
      const first = await send({ rows, ...APPROVAL });
      expect(first.result).toMatchObject({ confirmRequired: true, sent: false, going: { reply: 2, close: 0, mark_only: 0 }, notGoing: 0 });
      expect(first.result.rows).toEqual([
        { row: 1, ref: a, first: "Rowan", act: "reply", ...LETTER, goes: true },
        { row: 2, ref: b, first: "Sky", act: "reply", subject: LETTER.subject, body: "Hello Sky,\n\nThank you.", goes: true },
      ]);
      expect([state.mail.length, state.writes.length]).toEqual([0, 0]);
      expect(await kindsOf(a)).toEqual(["confirmed"]);
      expect(await audits(a)).toEqual([]);

      const second = await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken });
      expect(second.result).toMatchObject({ written: true, became: { sent: 2 } });
      expect(state.mail.map((m) => [m.subject, m.text])).toEqual([[LETTER.subject, LETTER.body], [LETTER.subject, "Hello Sky,\n\nThank you."]]);
      const steps = await stepsOf(pool, a);
      expect(steps.map((s) => [s.kind, s.actorUserId])).toEqual([["confirmed", null], ["wrote", FERN.id], ["first_reply", FERN.id]]);
      expect(steps[2]!.detail).toEqual({ agent: APPROVAL });
      const line = await audits(a);
      expect(line).toHaveLength(1);
      expect(line[0]).toMatchObject({ actor_user_id: FERN.id, actor_kind: "agent", audience: "admin" });
      expect(line[0].text).toContain(APPROVAL.approvalNote);
    });

    it("does nothing without the person's quoted words, at the tool, at the guard and at the route", async () => {
      const ref = await applied();
      for (const bad of [{}, { approvedBy: "Fern" }, { approvalNote: "yes" }, { approvedBy: "Fern", approvalNote: "  " }]) {
        const out = await send({ rows: [reply(ref)], ...bad });
        expect(out.detail.code).toBe("approval_needed");
      }
      const direct = await http_("POST", `/api/governance/applications/${ref}/agent-letter`, { act: "reply", ...LETTER, shown: "x" });
      expect([direct.status, (direct.body as any).error]).toEqual([403, "person_only"]);
      // A made-up token is no yes either.
      expect((await send({ rows: [reply(ref)], ...APPROVAL, confirmToken: "made.up" })).ok).toBe(false);
      expect([state.mail.length, await kindsOf(ref)]).toEqual([0, ["confirmed"]]);
    });

    it("refuses the whole call when any row changed: the words, the act, the person, the order, one more, or the quote", async () => {
      const [a, b, c] = [await applied(), await applied(), await applied()];
      const rows = [reply(a), reply(b)];
      const { result } = await send({ rows, ...APPROVAL });
      for (const changed of [
        [reply(a), reply(b, { body: `${LETTER.body} P.S.` })],
        [reply(a), reply(b, { subject: "Other" })],
        [reply(a), close(b)],
        [reply(a), reply(c)],
        [reply(b), reply(a)],
        [reply(a)],
        [...rows, reply(c)],
      ]) {
        const out = await send({ rows: changed, ...APPROVAL, confirmToken: result.confirmToken });
        expect(out.detail?.reason, JSON.stringify(changed.map((x) => x.ref))).toBe("echo_mismatch");
      }
      expect((await send({ rows, approvedBy: "Fern", approvalNote: "Another yes.", confirmToken: result.confirmToken })).detail.reason).toBe("echo_mismatch");
      expect([state.mail.length, state.writes.length]).toEqual([0, 0]);
      // CONTROL: unchanged, the same token sends.
      expect((await send({ rows, ...APPROVAL, confirmToken: result.confirmToken })).result.became).toEqual({ sent: 2 });
    });

    it("refuses when the application moved since it was shown: another address, or decided", async () => {
      const a = await applied();
      const first = await send({ rows: [reply(a)], ...APPROVAL });
      await q("UPDATE open_role_proposals SET email = 'elsewhere@applicant.test', email_key = 'elsewhere@applicant.test' WHERE id = ?", [a]);
      expect((await send({ rows: [reply(a)], ...APPROVAL, confirmToken: first.result.confirmToken })).detail.reason).toBe("echo_mismatch");
      const b = await applied();
      const two = await send({ rows: [close(b)], ...APPROVAL });
      await q("UPDATE open_role_proposals SET status = 'withdrawn' WHERE id = ?", [b]);
      expect((await send({ rows: [close(b)], ...APPROVAL, confirmToken: two.result.confirmToken })).detail.reason).toBe("echo_mismatch");
      // And the route holds it alone, for a row that moves after the token was checked.
      const c = await applied();
      const moved = await http_("POST", `/api/governance/applications/${c}/agent-letter`, { act: "reply", ...LETTER, ...APPROVAL, shown: "not-what-was-shown" });
      expect([moved.status, (moved.body as any).error]).toEqual([409, "shown_changed"]);
      expect(state.mail).toEqual([]);
    });
  });

  describe("never twice", () => {
    it("a used token, a new token for the same letter, and the same letter pressed at once each send nothing more", async () => {
      const ref = await applied();
      const rows = [reply(ref)];
      const { first } = await sendAll(rows);
      expect(state.mail).toHaveLength(1);
      expect((await send({ rows, ...APPROVAL, confirmToken: first.confirmToken })).ok).toBe(false);
      const again = await send({ rows, ...APPROVAL });
      expect(again.result.confirmToken).toBeUndefined();
      expect(again.result.rows[0]).toMatchObject({ goes: false, why: AGENT_LETTER_BLOCK_WORDS.already_sent });

      const other = await applied();
      const [x, y] = [await send({ rows: [reply(other)], ...APPROVAL }), await send({ rows: [reply(other)], ...APPROVAL })];
      const both = await Promise.all([x, y].map((s) => send({ rows: [reply(other)], ...APPROVAL, confirmToken: s.result.confirmToken })));
      expect(state.mail).toHaveLength(2);
      expect(both.filter((o) => o.ok && o.result.became.sent === 1)).toHaveLength(1);
    });

    it("a lost answer is said as not known, and asking again finds the letter that went", async () => {
      const ref = await applied();
      const rows = [reply(ref)];
      const first = await send({ rows, ...APPROVAL });
      const lost = await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken }, {
        dispatch: async (method: any, path: string, body?: unknown) => {
          const r = await http_(method, path, body);
          if (method === "POST") throw new Error("timed out");
          return r;
        },
      });
      expect(lost.result.rows[0]).toMatchObject({ outcome: "unknown", says: AGENT_LETTER_WORDS.unknown });
      expect((await send({ rows, ...APPROVAL })).result.rows[0].why).toBe(AGENT_LETTER_BLOCK_WORDS.already_sent);
      expect(state.mail).toHaveLength(1);
    });

    it("a letter the provider refused marks nothing, says so, and is not tried again by itself", async () => {
      const ref = await applied();
      state.provider = "refuses";
      const { second } = await sendAll([reply(ref)]);
      expect(second).toMatchObject({ ok: false, detail: { became: { failed: 1 } } });
      expect(second.detail.rows[0].says).toBe(AGENT_LETTER_WORDS.notSent);
      expect(await kindsOf(ref)).toEqual(["confirmed"]);
      expect((await audits(ref)).map((l: any) => l.text)[1]).toContain("did not go");
      state.provider = "ok";
      expect((await send({ rows: [reply(ref)], ...APPROVAL })).result.rows[0].why).toBe(AGENT_LETTER_BLOCK_WORDS.tried_before);
    });
  });

  describe("who may", () => {
    it("refuses an agent account, whatever it holds, on the read and on the write", async () => {
      const ref = await applied();
      state.viewer = ROBOT.id;
      const out = await send({ rows: [reply(ref)], ...APPROVAL });
      expect(out.result.rows[0]).toMatchObject({ goes: false, first: null });
      const w = await http_("POST", `/api/governance/applications/${ref}/agent-letter`, { act: "reply", ...LETTER, ...APPROVAL, shown: "x" });
      expect([w.status, (w.body as any).error]).toEqual([403, "agent_account"]);
      expect(state.mail).toEqual([]);
    });

    it("asks each row by its own act's rule, and refuses a member who could press none of them", async () => {
      const [a, b, c] = [await applied(), await applied(), await applied()];
      const today = new Date().toISOString().slice(0, 10);
      const rows = [reply(a), close(b), { ref: c, act: "mark_only", on: today }];
      const goes = async (viewer: string) => {
        state.viewer = viewer;
        return (await send({ rows, ...APPROVAL })).result.rows.map((r: any) => r.goes);
      };
      expect(await goes(OLLY.id)).toEqual([false, false, false]);
      expect(await goes(FERN.id)).toEqual([true, true, true]);
      expect(await goes(WILLOW.id)).toEqual([true, true, true]);
      // An admin sends from the Letters screen, and neither presses the first reply's mark nor decides by being an admin.
      expect(await goes(ADMIN.id)).toEqual([true, false, false]);
      const sent = await sendAll(rows);
      expect(sent.second.result.became).toEqual({ sent: 1, skipped: 2 });
      expect((await readOpenProposal(pool, b))!.status).toBe("confirmed");
      expect(state.mail).toHaveLength(1);
    });

    it("refuses one's own application, and answers for one that is not there as for a stranger's", async () => {
      const own = await memberApplied(WILLOW);
      state.viewer = WILLOW.id;
      const out = await send({ rows: [reply(own), reply("op-ffffffffffffffffffff")], ...APPROVAL });
      expect(out.result.rows.map((r: any) => [r.goes, r.first])).toEqual([[false, null], [false, null]]);
      expect(out.result.rows[0].why).toBe(AGENT_LETTER_WORDS.own);
    });

    it("is closed until the Anchor's approval, while the village has it off, and to a person's own browser", async () => {
      const ref = await applied();
      state.open = false;
      expect((await send({ rows: [reply(ref)], ...APPROVAL })).detail.code).toBe("ai_agents_not_approved");
      expect(state.answers).toHaveLength(1);
      state.open = true;
      const first = await send({ rows: [reply(ref)], ...APPROVAL });
      await setVar("agents.send_applicant_letters", "false");
      expect((await send({ rows: [reply(ref)], ...APPROVAL, confirmToken: first.result.confirmToken })).detail.code).toBe("letters_off");
      const w = await http_("POST", `/api/governance/applications/${ref}/agent-letter`, { act: "reply", ...LETTER, ...APPROVAL, shown: "x" });
      expect((w.body as any).error).toBe("letters_off");
      await setVar("agents.send_applicant_letters", "true");
      expect(((await http_("GET", `/api/governance/applications/${ref}/agent-letter?act=mark_only`, undefined, false)).body as any).error).toBe("agent_door");
      expect(state.mail).toEqual([]);
    });
  });

  describe("close", () => {
    const recordsOf = async (ref: string) => {
      const p = (await q("SELECT status, decided_at IS NOT NULL AS decided, JSON_EXTRACT(body_json, '$.decidedWords') AS words, JSON_EXTRACT(body_json, '$.decidedAuthority') AS authority, JSON_EXTRACT(body_json, '$.note') AS note FROM open_role_proposals WHERE id = ?", [ref]))[0];
      const mail = (await q("SELECT idempotency_key AS k, kind, origin, status FROM comms_messages WHERE idempotency_key LIKE ?", [`open-proposal:${ref}:%`])).map((m: any) => ({ ...m, k: m.k.replace(ref, "REF") }));
      return { p, steps: (await stepsOf(pool, ref)).map((s) => ({ kind: s.kind, subject: s.subject, by: s.actorUserId, detail: s.detail })), mail };
    };

    it.each([
      ["the decision's own no", false, "decline", "declined"],
      ["our review's not-invited", true, "not-invited", "not-invited"],
    ])("%s: the same records as the person's own press, and one letter, this one", async (_name, reviewFirst, door, key) => {
      const [mine, theirs] = [await applied({ reviewFirst }), await applied({ reviewFirst })];
      const pressed = await http_("POST", `/api/governance/open-proposals/${mine}/${door}`, {}, false);
      expect(pressed.status, JSON.stringify(pressed.body)).toBe(200);
      const standard = state.mail.splice(0);
      expect(standard).toHaveLength(1);

      const { second } = await sendAll([close(theirs)]);
      expect(second.result.rows[0]).toMatchObject({ outcome: "closed_and_sent" });
      expect(await recordsOf(theirs)).toEqual(await recordsOf(mine));
      expect((await recordsOf(theirs)).mail).toEqual([{ k: `open-proposal:REF:${key}`, kind: "essential", origin: expect.stringContaining("open_proposal."), status: "sent" }]);
      expect(state.mail.map((m) => [m.subject, m.text])).toEqual([[LETTER.subject, LETTER.body]]);
      // CONTROL: the standard letter says something else.
      expect(standard[0]!.text).not.toBe(LETTER.body);
      expect((await audits(theirs))[0].text).toContain(APPROVAL.approvalNote);
    });

    it("leaves the page's own doors shut to an agent, quoting or not", async () => {
      const ref = await applied();
      for (const path of [`open-proposals/${ref}/decline`, `open-proposals/${ref}/not-invited`, `applications/${ref}/write`, `applications/${ref}/first-reply`]) {
        const r = await http_("POST", `/api/governance/${path}`, { ...APPROVAL, ...LETTER });
        expect([r.status, (r.body as any).error], path).toEqual([403, "person_only"]);
      }
      expect((await readOpenProposal(pool, ref))!.status).toBe("confirmed");
    });

    it("says plainly when the application closed and its letter did not go", async () => {
      const ref = await applied();
      state.provider = "refuses";
      const { second } = await sendAll([close(ref)]);
      expect(second.result.rows[0]).toMatchObject({ outcome: "closed_not_sent", says: AGENT_LETTER_WORDS.closedNotSent });
      expect((await readOpenProposal(pool, ref))!.status).toBe("declined");
    });

    it("refuses to close a member's application, which has no decline a person can press", async () => {
      const ref = await memberApplied(OLLY);
      const out = await send({ rows: [close(ref)], ...APPROVAL });
      expect(out.result.rows[0]).toMatchObject({ goes: false, why: AGENT_LETTER_BLOCK_WORDS.no_close_here });
    });
  });

  describe("what is said row by row", () => {
    it("mark_only sends nothing, keeps the day and who said it, and the story says it was answered elsewhere", async () => {
      const ref = await applied();
      const on = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const { second } = await sendAll([{ ref, act: "mark_only", on }]);
      expect(second.result.rows[0]).toMatchObject({ outcome: "marked", says: AGENT_LETTER_WORDS.marked });
      expect(state.mail).toEqual([]);
      const step = (await stepsOf(pool, ref)).find((s) => s.kind === "first_reply")!;
      expect([step.actorUserId, step.detail]).toEqual([FERN.id, { outside: true, on, agent: APPROVAL }]);
      const story = await timelineFor({ getPool: () => pool, nameOf: async () => FERN.name }, ref, { withVotes: false });
      const told = JSON.parse(JSON.stringify(story)).entries ?? (story as any);
      expect(JSON.stringify(told)).toContain('"answered_outside"');
      expect(JSON.stringify(told)).not.toContain('"first_reply"');
      const again = await send({ rows: [{ ref, act: "mark_only", on }], ...APPROVAL });
      expect(again.result.rows[0].why).toBe(AGENT_LETTER_BLOCK_WORDS.already_replied);
      for (const day of ["2001-01-01", new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)]) {
        const r = await send({ rows: [{ ref: await applied(), act: "mark_only", on: day }], ...APPROVAL });
        expect(r.result.rows[0].why, day).toBe(AGENT_LETTER_BLOCK_WORDS.day);
      }
    });

    it("names what stands in the way, leaves those rows alone and sends the others", async () => {
      await addSuppression(pool, "stop@applicant.test", "manual", "asked to stop");
      const rows = [reply(await applied({ email: null })), reply(await applied({ email: "stop@applicant.test" })), reply(await applied({ status: "declined" })), reply(await applied())];
      const { first, second } = await sendAll(rows);
      expect(first.rows.map((r: any) => r.why ?? null)).toEqual([AGENT_LETTER_BLOCK_WORDS.no_address, AGENT_LETTER_BLOCK_WORDS.suppressed, AGENT_LETTER_BLOCK_WORDS.decided, null]);
      expect(second.result.became).toEqual({ skipped: 3, sent: 1 });
      expect(state.mail).toHaveLength(1);
      state.ready = false;
      expect((await send({ rows: [reply(await applied())], ...APPROVAL })).result.rows[0].why).toBe(AGENT_LETTER_BLOCK_WORDS.mail_not_ready);
    });

    it("says when two rows go to one person, and when somebody was written to in the last day", async () => {
      const rows = [reply(await applied({ email: "same@applicant.test" })), reply(await applied({ email: "Same+two@applicant.test" })), reply(await applied())];
      const { first, second } = await sendAll(rows);
      expect(first.rows.map((r: any) => r.flags ?? [])).toEqual([[AGENT_LETTER_FLAG_WORDS.same_mailbox], [AGENT_LETTER_FLAG_WORDS.same_mailbox], []]);
      // Both go: the first letter to them never turns the second one away.
      expect(second.result.became).toEqual({ sent: 3 });
      const later = await send({ rows: [reply(rows[2]!.ref, { body: "One more thing." })], ...APPROVAL });
      expect(later.result.rows[0].flags).toEqual([AGENT_LETTER_FLAG_WORDS.written_last_day, AGENT_LETTER_FLAG_WORDS.replied_before]);
    });

    it("writes to a member about their own application, and marks it only where a reply is kept", async () => {
      const [kept, plain] = [await memberApplied(OLLY), await memberApplied(OLLY, false)];
      state.viewer = WILLOW.id;
      const { second } = await sendAll([reply(kept), reply(plain)]);
      expect(second.result.rows.map((r: any) => r.says)).toEqual([AGENT_LETTER_WORDS.sent, AGENT_LETTER_WORDS.sentUnmarked]);
      expect(state.mail).toHaveLength(2);
    });

    it("refuses a call it cannot read, naming the row, and calls no route", async () => {
      const ref = await applied();
      for (const [rows, says] of [
        [[], "from 1 to 100"],
        [Array.from({ length: 101 }, () => reply(ref)), "from 1 to 100"],
        [[reply(ref), reply(ref)], "Row 2"],
        [[reply("sub-123")], "sub-"],
        [[reply(ref, { subject: "" })], "Row 1"],
        [[reply(ref, { body: "x".repeat(5001) })], "Row 1"],
        [[{ ref, act: "invite", ...LETTER }], "act is"],
        [[{ ref, act: "mark_only", on: "2026-02-31" }], "YYYY-MM-DD"],
        [[{ ref, act: "mark_only", on: "2026-12-01", body: "hi" }], "sends nothing"],
      ] as const) {
        const out = await send({ rows, ...APPROVAL });
        expect(out.error, says).toContain(says);
      }
      expect(state.answers.filter((a) => a.includes("view"))).toEqual([]);
    });
  });

  it("puts no address in any answer: shown, sent, closed, refused, failed or not found", async () => {
    const mine = [await applied(), await applied(), await applied({ email: "stop@applicant.test" }), await applied({ reviewFirst: true })];
    const rows = [reply(mine[0]!), close(mine[1]!), reply(mine[2]!), close(mine[3]!), reply(await memberApplied(OLLY))];
    await sendAll(rows);
    await send({ rows, ...APPROVAL });
    state.provider = "refuses";
    await sendAll([reply(await applied()), close(await applied())]);
    for (const viewer of [OLLY.id, ADMIN.id, ROBOT.id, null]) {
      state.viewer = viewer;
      await send({ rows: [reply(await applied()), close(await applied())], ...APPROVAL });
    }
    expect(state.answers.length).toBeGreaterThan(20);
    expect(state.answers.filter((a) => /@|applicant\.test|%40/.test(a))).toEqual([]);
    // Nor does the audit keep one.
    expect((await q("SELECT text FROM health_events WHERE kind = 'application.letter_by_agent'")).filter((r: any) => r.text.includes("@"))).toEqual([]);
    // CONTROL: the letters really did go to addresses.
    expect(state.mail.every((m) => JSON.stringify(m.to).includes("@"))).toBe(true);
  });
});
