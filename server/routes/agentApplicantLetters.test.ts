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
 *   - no applicant's address in any answer, refusals and faults included
 *   - a close leaves the records a person's own no leaves, and sends one letter: this one
 *   - a batch that stopped part way goes on with the same token, and the mail record says what went
 *   - a form somebody sent takes a reply only, from whoever both opens and answers forms; an investor's form takes none
 *   - the village's switch closes the tool; a letter still holding a brace is refused
 *   - what stands in the way, and what to know first, is said row by row
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AGENT_LETTER_BLOCK_WORDS, AGENT_LETTER_FLAG_WORDS, AGENT_LETTER_WORDS } from "../../shared/agentLetters";
import { emailKeyOf } from "../../shared/comms/address";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { redactToolResult, toolsFor, type RouteAnswer, type ToolContext } from "../lib/agentMcp";
import { OAUTH_DEFAULT_SCOPES, OAUTH_SCOPES } from "../lib/agentOAuth";
import { LETTER_TOOLS } from "../lib/agentMcpLetters";
import { createKeptLetterRows } from "../lib/agentLetterRows";
import { createConfirmSpendBook, mintConfirmToken, verifyConfirmToken } from "../lib/agentTokens";
import { escapeHtml } from "../lib/comms/mailer";
import { addSuppression } from "../lib/comms/suppressions";
import type { TransportMessage } from "../lib/comms/transport";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { loadVariables } from "../lib/variables";
import { listFormLetters } from "../repos/formLetters";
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
const DESK = person("u-desk", "Dell Rush"); // the forms desk opens for them, and they may not answer a form
const ANSWERER = person("u-answerer", "Ansa Fern"); // may answer forms, and the desk does not open for them
const ROBOT = person("u-robot", "Robin Bot"); // an agent account, seated in the welcoming role
const SENDER = "Test Village <hello@village.example.test>";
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
  /** The rows the server keeps between the two calls. A new one is a restart. */
  let keptRows = createKeptLetterRows();
  /** The two numbers each preview gave, by its token: what an agent carries into the second call. */
  const numbers = new Map<string, { letters: number; closes: number }>();
  const state = {
    viewer: FERN.id as string | null,
    open: true,
    provider: "ok" as "ok" | "refuses",
    ready: true,
    sender: SENDER,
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
  async function applied(o: { email?: string | null; name?: string; locale?: string | null; reviewFirst?: boolean; status?: string } = {}): Promise<string> {
    const ref = `op-${(++n).toString(16).padStart(20, "0")}`;
    const email = o.email === undefined ? `rowan${n}@applicant.test` : o.email;
    const at = new Date(Date.now() - 2 * 86_400_000);
    await insertOpenProposal(pool, { id: ref, name: o.name ?? "Rowan Field", email, emailKey: email ? emailKeyOf(email) : null, targetSeasonId: null, body: { roles: [{ roleId: gate, note: "" }], why: "I like gates.", ...(o.locale === null ? {} : { locale: o.locale ?? "en" }) } as any, confirmHash: `h${n}`, linkId: null, now: at });
    await q("UPDATE open_role_proposals SET status = ? WHERE id = ?", [o.status ?? "confirmed", ref]);
    await stampStep(pool, { ref, kind: "confirmed", at, detail: { roleIds: [gate], reviewFirst: o.reviewFirst === true } });
    return ref;
  }
  /** One form somebody sent. */
  async function form(o: { type?: string; name?: string | null; email?: unknown; status?: string; userId?: string; locale?: string } = {}): Promise<string> {
    const id = `1700000000000-f${++n}`;
    const data = { ...(o.name === null ? {} : { name: o.name ?? "Tam Hollis" }), ...(o.email === null ? {} : { email: o.email ?? `tam${n}@applicant.test` }), ...(o.locale ? { locale: o.locale } : {}), offer: "Carpentry" };
    await q("INSERT INTO submissions (id, type, data, status, user_id, submitted_at) VALUES (?, ?, ?, ?, ?, NOW())", [id, o.type ?? "work-with-us", JSON.stringify(data), o.status ?? "new", o.userId ?? null]);
    return `sub-${id}`;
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
    if (typeof args.confirmToken === "string" && !("letters" in args)) args = { ...args, ...numbers.get(args.confirmToken) };
    const ctx = {
      dispatch: (method: string, path: string, body?: unknown) => http_(method, path, body),
      mintConfirm: (tool: string, echo: unknown) => mintConfirmToken("test-secret", { action: `mcp:${tool}`, userId: holder, echo }), // module-review-ok: a fixture signing secret
      verifyConfirm: (tool: string, token: unknown, echo: unknown, opts?: { again?: boolean }) => {
        const c = verifyConfirmToken("test-secret", token, { action: `mcp:${tool}`, userId: holder, echo });
        if (!c.ok) return { ok: false, reason: c.reason, sentence: c.reason };
        return opts?.again === true || spendBook.spend(String(token)) ? { ok: true } : { ok: false, reason: "spent", sentence: "spent" };
      },
      applicantDataOpen: async () => state.open,
      scopes: ["applications.letters", "forms.letters"],
      letterRows: { keep: (t: string, rows: any) => keptRows.keep(holder, t, rows), take: (t: string) => keptRows.take(holder, t), drop: (t: string) => keptRows.drop(holder, t) },
      ...patch,
    } as unknown as ToolContext;
    const out: any = await LETTER_TOOLS[0]!.run(args, ctx);
    state.answers.push(JSON.stringify(out));
    if (out.ok && out.result.secondCall) numbers.set(out.result.confirmToken, { letters: out.result.secondCall.letters, closes: out.result.secondCall.closes });
    // Nothing the person must see is dropped on the way out.
    if (out.ok) expect(redactToolResult(out.result)).toEqual(JSON.parse(JSON.stringify(out.result)));
    return out;
  }
  const reply = (ref: string, over: Record<string, unknown> = {}) => ({ ref, act: "reply", ...LETTER, ...over });
  const close = (ref: string, over: Record<string, unknown> = {}) => ({ ref, act: "close", ...LETTER, ...over });
  /** Shown, then sent on the yes, the second call carrying no rows. */
  async function sendAll(rows: unknown[]) {
    const first = await send({ rows, ...APPROVAL });
    expect(first.ok, JSON.stringify(first)).toBe(true);
    return { first: first.result, second: await send({ ...APPROVAL, confirmToken: first.result.confirmToken }) };
  }
  const kindsOf = async (ref: string) => (await stepsOf(pool, ref)).map((s) => s.kind);
  const audits = (ref: string) => q("SELECT text, actor_user_id, actor_kind, audience FROM health_events WHERE entity_ref = ? AND kind = 'application.letter_by_agent' ORDER BY id", [ref]);

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const users = usersRepo(pool);
    for (const p of [FERN, WILLOW, ADMIN, OLLY, DESK, ANSWERER, ROBOT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-core', 'Core Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "al-role-gate", name: "Gate Keeper", seats: 4, circleId: "c-core", aim: "Open the gate." });
    welcome = await createOrgRole(pool, { id: "al-role-welcome", name: "Welcome Keeper", seats: 4, circleId: "c-core", aim: "Welcome people." });
    for (const u of [WILLOW, ROBOT]) await seatHolder(pool, welcome, { userId: u.id, seasonId: "s-now", termEndsAt: new Date("2036-12-01T00:00:00Z") });
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [ROBOT.id]);
    await q("UPDATE users SET role = 'admin' WHERE id = ?", [ADMIN.id]);
    await setVar("comms.send_rate_per_second", "50");
    await setVar("org.onboarding_role", welcome);

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        if (state.viewer && (cap !== "intake.moderate" || [ADMIN.id, ANSWERER.id, ROBOT.id].includes(state.viewer))) return true;
        res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      isAdmin: async () => [ADMIN.id, DESK.id, ROBOT.id].includes(String(state.viewer)),
      commsPostOffice: {
        getPool: () => pool,
        origin: () => "https://village.example.test",
        sender: () => state.sender,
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
    Object.assign(state, { viewer: FERN.id, open: true, provider: "ok", ready: true, sender: SENDER, mail: [], notices: [], answers: [], writes: [] });
    await setVar("agents.send_applicant_letters", "true");
  });

  describe("the yes", () => {
    it("shows every letter whole and sends nothing until the token comes back, then sends each once, word for word", async () => {
      const a = await applied();
      const b = await applied({ name: "Sky Reed" });
      const rows = [reply(a), reply(b, { body: "Hello Sky,\n\nThank you." })];
      const first = await send({ rows, ...APPROVAL });
      expect(first.result).toMatchObject({ confirmRequired: true, sent: false, mail: { from: SENDER, repliesTo: "hello@village.example.test", says: `Each letter comes from ${SENDER}. An answer goes to hello@village.example.test.` }, going: { reply: 2, close: 0 }, notGoing: 0 });
      expect(first.result.rows).toEqual([
        { row: 1, ref: a, first: "Rowan", act: "reply", language: "English", ...LETTER, goes: true },
        { row: 2, ref: b, first: "Sky", act: "reply", language: "English", subject: LETTER.subject, body: "Hello Sky,\n\nThank you.", goes: true },
      ]);
      expect([state.mail.length, state.writes.length]).toEqual([0, 0]);
      expect(await kindsOf(a)).toEqual(["confirmed"]);
      expect(await audits(a)).toEqual([]);

      const second = await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken });
      expect(second.result).toMatchObject({ written: true, counts: { sent: 2, skipped: 0, failed: 0, notTried: 0, notKnown: 0 } });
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
      expect((await send({ rows, ...APPROVAL, confirmToken: result.confirmToken })).result.counts.sent).toBe(2);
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

  describe("the second call carries no rows", () => {
    it("says two numbers first, needs both of them right, and sends what was shown", async () => {
      const rows = [reply(await applied()), close(await applied()), close(await applied())];
      const { result } = await send({ rows, ...APPROVAL });
      expect(result.secondCall).toEqual({ letters: 3, closes: 2, means: "3 letters go, and 2 of them close an application with a no." });
      const again = { ...APPROVAL, confirmToken: result.confirmToken };
      for (const wrong of [{ letters: 2, closes: 2 }, { letters: 3, closes: 0 }, { letters: 3 }, { letters: undefined }, { letters: "3", closes: 2 }]) {
        const out = await send({ ...again, ...wrong });
        expect([out.ok, out.detail], JSON.stringify(wrong)).toEqual([false, { code: "counts", letters: 3, closes: 2 }]);
        expect(out.error).toContain("letters 3, closes 2");
      }
      expect([state.mail.length, state.writes.length]).toEqual([0, 0]);
      const sent = await send({ ...again, letters: 3, closes: 2 });
      expect(sent.result.counts).toMatchObject({ sent: 3, skipped: 0 });
      expect(state.mail.map((m) => m.text)).toEqual([LETTER.body, LETTER.body, LETTER.body]);
    });

    it("says so when the rows are gone, after a restart or once the batch is finished, and sends nothing", async () => {
      const rows = [reply(await applied())];
      const { result } = await send({ rows, ...APPROVAL });
      const before = keptRows;
      keptRows = createKeptLetterRows();
      const gone = await send({ ...APPROVAL, confirmToken: result.confirmToken });
      expect([gone.ok, gone.detail]).toEqual([false, { code: "rows_gone" }]);
      expect(gone.error).toContain("This call sent nothing");
      expect([state.mail.length, state.writes.length]).toEqual([0, 0]);
      // The token still binds them, so the same rows sent whole go on.
      expect((await send({ rows, ...APPROVAL, confirmToken: result.confirmToken })).result.counts.sent).toBe(1);
      keptRows = before;
      expect((await send({ ...APPROVAL, confirmToken: result.confirmToken })).detail.counts).toMatchObject({ sent: 0, skipped: 1 });
      expect((await send({ ...APPROVAL, confirmToken: result.confirmToken })).detail.code).toBe("rows_gone");
      expect([state.mail.length, keptRows.size()]).toEqual([1, before.size()]);
    });

    it("refuses another person's token, with the rows or without them", async () => {
      const rows = [reply(await applied())];
      const { result } = await send({ rows, ...APPROVAL });
      const two = { letters: 1, closes: 0, confirmToken: result.confirmToken };
      state.viewer = WILLOW.id;
      expect((await send({ ...APPROVAL, ...two })).detail.code).toBe("rows_gone");
      expect((await send({ rows, ...APPROVAL, ...two })).detail.reason).toBe("wrong_holder");
      expect(state.mail).toEqual([]);
      state.viewer = FERN.id;
      expect((await send({ ...APPROVAL, ...two })).result.counts.sent).toBe(1);
    });

    it("refuses kept rows whose application moved, and trusts the token over what is kept", async () => {
      const ref = await applied();
      const { result } = await send({ rows: [reply(ref)], ...APPROVAL });
      // Rows changed where they are kept: the token does not bind them, so nothing goes.
      keptRows.keep(FERN.id, result.confirmToken, [{ ref, act: "reply", subject: LETTER.subject, body: "Something nobody was shown." }]);
      expect((await send({ ...APPROVAL, confirmToken: result.confirmToken })).detail.reason).toBe("echo_mismatch");
      keptRows.keep(FERN.id, result.confirmToken, [{ ref, act: "reply", ...LETTER }]);
      await q("UPDATE open_role_proposals SET email = 'moved@applicant.test' WHERE id = ?", [ref]);
      expect((await send({ ...APPROVAL, confirmToken: result.confirmToken })).detail.reason).toBe("echo_mismatch");
      expect(state.mail).toEqual([]);
    });
  });

  describe("each kind of letter has its own permission", () => {
    it("refuses the rows it was not given, before any route is asked, and goes on with the others", async () => {
      state.viewer = ADMIN.id;
      const rows = [reply(await applied()), reply(await form())];
      const calls: string[] = [];
      const only = (scopes: string[]) => ({ scopes, dispatch: async (m: any, path: string, body?: unknown) => (calls.push(path), http_(m, path, body)) }) as any;
      const first = await send({ rows, ...APPROVAL }, only(["applications.letters"]));
      expect(first.result.rows.map((x: any) => [x.goes, x.first, x.why ?? null])).toEqual([[true, "Rowan", null], [false, null, AGENT_LETTER_WORDS.needsForms]]);
      expect(first.result.secondCall).toMatchObject({ letters: 1, closes: 0 });
      const second = await send({ ...APPROVAL, confirmToken: first.result.confirmToken }, only(["applications.letters"]));
      expect(second.result.rows.map((x: any) => x.outcome)).toEqual(["sent", "skipped"]);
      expect(calls.filter((c) => c.includes("sub-"))).toEqual([]);
      // Granted in between, the same yes does not cover the form it was never shown for.
      const rows2 = [reply(await applied()), rows[1]!];
      const before = await send({ rows: rows2, ...APPROVAL }, only(["applications.letters"]));
      expect((await send({ ...APPROVAL, confirmToken: before.result.confirmToken })).detail.reason).toBe("echo_mismatch");
      const forms = await send({ rows, ...APPROVAL }, only(["forms.letters"]));
      expect(forms.result.rows.map((x: any) => x.why ?? null)).toEqual([AGENT_LETTER_WORDS.needsApplicants, null]);
      expect((await send({ rows, ...APPROVAL }, only([]))).result.rows.map((x: any) => x.goes)).toEqual([false, false]);
      expect((await send({ rows, ...APPROVAL }, { scopes: undefined })).result.rows.map((x: any) => x.goes)).toEqual([false, false]);
      expect(state.mail).toHaveLength(1);
    });

    it("either opens the tool, neither opens another, and neither is ticked for anybody", () => {
      for (const scope of ["applications.letters", "forms.letters"] as const) expect(toolsFor([scope]).map((t) => t.name)).toEqual(["send_applicant_letters"]);
      expect(toolsFor(["applications.move", "letters.draft", "applicants.read"]).map((t) => t.name)).not.toContain("send_applicant_letters");
      expect(OAUTH_SCOPES).toEqual(expect.arrayContaining(["applications.letters", "forms.letters"]));
      expect(OAUTH_DEFAULT_SCOPES.filter((x) => x.endsWith(".letters"))).toEqual([]);
    });
  });

  describe("never twice", () => {
    it("a used token, a new token for the same letter, and the same letter pressed at once each send nothing more", async () => {
      const ref = await applied();
      const rows = [reply(ref)];
      const { first } = await sendAll(rows);
      expect(state.mail).toHaveLength(1);
      const same = await send({ rows, ...APPROVAL, confirmToken: first.confirmToken });
      expect(same).toMatchObject({ ok: false, detail: { counts: { sent: 0, skipped: 1 }, rows: [{ ref, outcome: "skipped", says: AGENT_LETTER_BLOCK_WORDS.already_sent }] } });
      const again = await send({ rows, ...APPROVAL });
      expect(again.result.confirmToken).toBeUndefined();
      expect(again.result.rows[0]).toMatchObject({ goes: false, why: AGENT_LETTER_BLOCK_WORDS.already_sent });

      const other = await applied();
      const [x, y] = [await send({ rows: [reply(other)], ...APPROVAL }), await send({ rows: [reply(other)], ...APPROVAL })];
      const both = await Promise.all([x, y].map((s) => send({ rows: [reply(other)], ...APPROVAL, confirmToken: s.result.confirmToken })));
      expect(state.mail).toHaveLength(2);
      expect(both.filter((o) => o.ok && o.result.counts.sent === 1)).toHaveLength(1);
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

    it("a batch that stopped part way goes on with the same token: what the mail record holds is left alone, the rest goes", async () => {
      const refs = [await applied(), await applied({ reviewFirst: true }), await applied(), await applied()];
      const rows = [reply(refs[0]!), close(refs[1]!), close(refs[2]!), reply(refs[3]!)];
      const first = await send({ rows, ...APPROVAL });
      // The first three really happen; then the clock says the client is about to stop waiting.
      const real = Date.now;
      let acted = 0;
      const part = await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken }, {
        dispatch: async (method: any, path: string, body?: unknown) => {
          const r = await http_(method, path, body);
          if (method === "POST" && ++acted === 3) Date.now = () => real() + 60_000;
          return r;
        },
      }).finally(() => { Date.now = real; });
      expect(part.result.rows.map((x: any) => x.outcome)).toEqual(["sent", "closed_and_sent", "closed_and_sent", "not_tried"]);
      expect(part.result.counts).toEqual({ sent: 3, skipped: 0, failed: 0, notTried: 1, notKnown: 0 });
      expect(state.mail).toHaveLength(3);

      const rest = await send({ ...APPROVAL, confirmToken: first.result.confirmToken });
      expect(rest.result?.rows.map((x: any) => x.outcome), JSON.stringify(rest)).toEqual(["skipped", "skipped", "skipped", "sent"]);
      expect(rest.result.rows[1].says).toBe(AGENT_LETTER_BLOCK_WORDS.already_sent);
      expect(state.mail).toHaveLength(4);
      // The same yes covers the same rows and nothing else.
      expect((await send({ rows: [...rows, reply(await applied())], ...APPROVAL, confirmToken: first.result.confirmToken })).detail.reason).toBe("echo_mismatch");
      // With no token, a new preview marks what went, read from the record: a row taken out of it reads as unsent.
      const later = await send({ rows, ...APPROVAL });
      expect(later.result.rows.map((x: any) => x.why)).toEqual(Array(4).fill(AGENT_LETTER_BLOCK_WORDS.already_sent));
      await q("DELETE FROM comms_messages WHERE idempotency_key LIKE ?", [`open-proposal:${refs[0]}:personal:%`]);
      expect((await send({ rows, ...APPROVAL })).result.rows[0].goes).toBe(true);
    });

    it("a letter the provider refused marks nothing, says so, and is not tried again by itself", async () => {
      const ref = await applied();
      state.provider = "refuses";
      const { second } = await sendAll([reply(ref)]);
      expect(second).toMatchObject({ ok: false, detail: { counts: { failed: 1, sent: 0 } } });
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
      const [a, b] = [await applied(), await applied()];
      const rows = [reply(a), close(b)];
      const goes = async (viewer: string) => {
        state.viewer = viewer;
        return (await send({ rows, ...APPROVAL })).result.rows.map((r: any) => r.goes);
      };
      expect(await goes(OLLY.id)).toEqual([false, false]);
      expect(await goes(FERN.id)).toEqual([true, true]);
      expect(await goes(WILLOW.id)).toEqual([true, true]);
      // An admin sends from the Letters screen, and decides nothing by being an admin.
      expect(await goes(ADMIN.id)).toEqual([true, false]);
      const sent = await sendAll(rows);
      expect(sent.second.result.counts).toMatchObject({ sent: 1, skipped: 1 });
      expect((await readOpenProposal(pool, b))!.status).toBe("confirmed");
      expect(state.mail).toHaveLength(1);
    });

    it("refuses one's own application, and answers for one that is not there as for a stranger's", async () => {
      const own = await applied({ email: WILLOW.email });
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
      expect(((await http_("GET", `/api/governance/applications/${ref}/agent-letter?act=close`, undefined, false)).body as any).error).toBe("agent_door");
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

  });

  describe("what is said row by row", () => {
    it("names what stands in the way, leaves those rows alone and sends the others", async () => {
      await addSuppression(pool, "stop@applicant.test", "manual", "asked to stop");
      const rows = [reply(await applied({ email: null })), reply(await applied({ email: "stop@applicant.test" })), reply(await applied({ status: "declined" })), reply(await applied())];
      const { first, second } = await sendAll(rows);
      expect(first.rows.map((r: any) => r.why ?? null)).toEqual([AGENT_LETTER_BLOCK_WORDS.no_address, AGENT_LETTER_BLOCK_WORDS.suppressed, AGENT_LETTER_BLOCK_WORDS.decided, null]);
      expect(second.result.counts).toMatchObject({ skipped: 3, sent: 1 });
      // Each row left alone is named again, so nobody believes four went when one did.
      expect(second.result.rows.map((x: any) => [x.ref, x.outcome])).toEqual(rows.map((x, i) => [x.ref, i < 3 ? "skipped" : "sent"]));
      expect(state.mail).toHaveLength(1);
      state.ready = false;
      expect((await send({ rows: [reply(await applied())], ...APPROVAL })).result.rows[0].why).toBe(AGENT_LETTER_BLOCK_WORDS.mail_not_ready);
    });

    it("refuses a letter with a slot nobody filled in, naming the row and the slot, at the tool on both calls and at the route", async () => {
      const [a, b] = [await applied(), await applied()];
      for (const [slot, over] of [
        ["{first name}", { body: "Hi {first name}, thank you." }],
        ["{{name}}", { subject: "For {{name}}" }],
        ["{ nombre }", { body: "Hola { nombre }:" }],
        ["{", { body: "Hi { Rowan" }],
        ["[first name]", { body: "Hi [first name]," }],
        ["[Name]", { body: "Hi [Name]," }],
        ["[role]", { subject: "The [role] role" }],
        ["[nombre]", { body: "Hola [nombre]:" }],
        ["[primer nombre]", { body: "Hola [primer nombre]:" }],
        ["[su rol]", { body: "Para [su rol]." }],
      ] as const) {
        const rows = [reply(a), reply(b, over)];
        for (const token of [{}, { confirmToken: "any.token" }]) {
          const out = await send({ rows, ...APPROVAL, ...token });
          expect([out.ok, out.error], slot).toEqual([false, `Row 2: ${AGENT_LETTER_WORDS.placeholder(slot)}`]);
        }
        const direct = await http_("POST", `/api/governance/applications/${b}/agent-letter`, { act: "reply", ...LETTER, ...over, ...APPROVAL, shown: "x" });
        expect([direct.status, (direct.body as any).message], slot).toEqual([400, AGENT_LETTER_WORDS.placeholder(slot)]);
      }
      // CONTROL: brackets in an ordinary sentence pass.
      const plain = await send({ rows: [reply(a, { body: "We meet on Friday [or Saturday, if it rains]. Names [three so far] and roles are on the page [1]." })], ...APPROVAL });
      expect(plain.result.rows[0].goes).toBe(true);
      expect(state.mail).toEqual([]);
    });

    it("says once who the letters come from and where answers land, and says so when no sender is set", async () => {
      const ref = await applied();
      state.sender = "plain@village.example.test";
      const plain = await send({ rows: [reply(ref)], ...APPROVAL });
      expect(plain.result.mail).toEqual({ from: "plain@village.example.test", repliesTo: "plain@village.example.test", says: "Each letter comes from plain@village.example.test. An answer goes to plain@village.example.test." });
      // The letter itself carries that sender and no other reply address.
      await send({ rows: [reply(ref)], ...APPROVAL, confirmToken: plain.result.confirmToken });
      expect([state.mail[0]!.from, state.mail[0]!.replyTo ?? null]).toEqual(["plain@village.example.test", null]);
      state.sender = "";
      const none = await send({ rows: [reply(await applied())], ...APPROVAL });
      expect(none.result.mail).toEqual({ from: null, repliesTo: null, says: expect.stringContaining("no sender") });
      expect(none.result.rows[0]).toMatchObject({ goes: false, why: AGENT_LETTER_BLOCK_WORDS.mail_not_ready });
    });

    it("says the language kept on each application, and flags Spanish and a missing first name", async () => {
      const rows = [reply(await applied({ locale: "es" })), reply(await applied()), reply(await applied({ locale: null })), reply(await applied({ name: "" }))];
      const { result } = await send({ rows, ...APPROVAL });
      expect(result.rows.map((r: any) => [r.first, r.language, r.flags ?? []])).toEqual([
        ["Rowan", "Spanish", [AGENT_LETTER_FLAG_WORDS.writes_in_spanish]],
        ["Rowan", "English", []],
        ["Rowan", "not kept on the application", []],
        [null, "English", [AGENT_LETTER_FLAG_WORDS.no_first_name]],
      ]);
    });

    it("says when two rows go to one person, and when somebody was written to in the last day", async () => {
      const rows = [reply(await applied({ email: "same@applicant.test" })), reply(await applied({ email: "Same+two@applicant.test" })), reply(await applied())];
      const { first, second } = await sendAll(rows);
      expect(first.rows.map((r: any) => r.flags ?? [])).toEqual([[AGENT_LETTER_FLAG_WORDS.same_mailbox], [AGENT_LETTER_FLAG_WORDS.same_mailbox], []]);
      // Both go: the first letter to them never turns the second one away.
      expect(second.result.counts.sent).toBe(3);
      const later = await send({ rows: [reply(rows[2]!.ref, { body: "One more thing." })], ...APPROVAL });
      expect(later.result.rows[0].flags).toEqual([AGENT_LETTER_FLAG_WORDS.written_last_day, AGENT_LETTER_FLAG_WORDS.replied_before]);
    });

    it("refuses a call it cannot read, naming the row, and calls no route", async () => {
      const ref = await applied();
      for (const [rows, says] of [
        [[], "from 1 to 100"],
        [Array.from({ length: 101 }, () => reply(ref)), "from 1 to 100"],
        [[reply(ref), reply(ref)], "Row 2"],
        [[close("sub-1700000000000-x1")], "reply only"],
        [[reply("sub-1")], "ref is"],
        [[reply("sa-0123456789abcdef")], "sa-"],
        [[reply(ref, { subject: "" })], "Row 1"],
        [[reply(ref, { body: "x".repeat(5001) })], "Row 1"],
        [[{ ref, act: "invite", ...LETTER }], "act is"],
      ] as const) {
        const out = await send({ rows, ...APPROVAL });
        expect(out.error, says).toContain(says);
      }
      expect(state.answers.filter((a) => a.includes("view"))).toEqual([]);
    });
  });

  describe("a form somebody sent", () => {
    const formBefore = () => { state.viewer = ADMIN.id; };

    it("shows the reply, then sends it once, word for word, and records what the page's own press records", async () => {
      formBefore();
      const [work, quest] = [await form(), await form({ type: "quest-proposal", name: "Bea Lund", locale: "es" })];
      const rows = [reply(work), reply(quest)];
      const first = await send({ rows, ...APPROVAL });
      expect(first.result.rows.map((x: any) => [x.first, x.act, x.body, x.goes, x.language, x.flags ?? []])).toEqual([
        ["Tam", "reply", LETTER.body, true, "not kept on the application", []],
        ["Bea", "reply", LETTER.body, true, "Spanish", [AGENT_LETTER_FLAG_WORDS.writes_in_spanish]],
      ]);
      expect([state.mail.length, state.writes.length]).toEqual([0, 0]);
      const second = await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken });
      expect(second.result.counts).toMatchObject({ sent: 2, failed: 0 });
      expect(second.result.rows[0].says).toBe(AGENT_LETTER_WORDS.formSent);
      expect(state.mail.map((m) => [m.subject, m.text])).toEqual([[LETTER.subject, LETTER.body], [LETTER.subject, LETTER.body]]);
      expect((await stepsOf(pool, work)).map((x) => [x.kind, x.actorUserId])).toEqual([["wrote", ADMIN.id]]);
      // The form's own reader finds the letter by its key: who wrote, and that it went.
      expect((await listFormLetters(pool)).filter((l) => `sub-${l.formId}` === work)).toMatchObject([{ by: ADMIN.id, status: "sent" }]);
      expect(await q("SELECT status FROM submissions WHERE id = ?", [work.slice(4)])).toEqual([{ status: "new" }]);
      expect((await audits(work))[0]).toMatchObject({ actor_user_id: ADMIN.id, actor_kind: "agent", audience: "admin" });
      // Never twice, by the same yes or a new one.
      expect((await send({ rows, ...APPROVAL, confirmToken: first.result.confirmToken })).detail.counts).toMatchObject({ sent: 0, skipped: 2 });
      expect((await send({ rows, ...APPROVAL })).result.rows[0].why).toBe(AGENT_LETTER_BLOCK_WORDS.already_sent);
      expect(state.mail).toHaveLength(2);
    });

    it("needs both powers: opening the forms and answering them, and refuses an agent account that holds both", async () => {
      const ref = await form();
      for (const who of [DESK, ANSWERER, FERN, WILLOW, OLLY]) {
        state.viewer = who.id;
        const out = await send({ rows: [reply(ref)], ...APPROVAL });
        expect(out.result.rows[0], who.id).toMatchObject({ goes: false, first: null, why: AGENT_LETTER_WORDS.formNotAllowed });
        // The same answer for one that is not there: they learn nothing of which forms exist.
        expect((await send({ rows: [reply("sub-1700000000000-none")], ...APPROVAL })).result.rows[0].why, who.id).toBe(AGENT_LETTER_WORDS.formNotAllowed);
        const w = await http_("POST", `/api/governance/applications/${ref}/agent-letter`, { act: "reply", ...LETTER, ...APPROVAL, shown: "x" });
        expect(w.status, who.id).toBe(403);
      }
      state.viewer = ROBOT.id;
      const robot = await http_("POST", `/api/governance/applications/${ref}/agent-letter`, { act: "reply", ...LETTER, ...APPROVAL, shown: "x" });
      expect([robot.status, (robot.body as any).error]).toEqual([403, "agent_account"]);
      expect(state.mail).toEqual([]);
      formBefore();
      expect((await send({ rows: [reply(ref)], ...APPROVAL })).result.rows[0].goes).toBe(true);
    });

    it("leaves an investor's form and one's own to a person, and takes no close at the route either", async () => {
      formBefore();
      const rows = [reply(await form({ type: "investor-interest" })), reply(await form({ type: "investor" })), reply(await form({ userId: ADMIN.id }))];
      const out = await send({ rows, ...APPROVAL });
      expect(out.result.rows.map((x: any) => [x.goes, x.why])).toEqual([[false, AGENT_LETTER_WORDS.investorForm], [false, AGENT_LETTER_WORDS.investorForm], [false, AGENT_LETTER_WORDS.formOwn]]);
      const ref = await form();
      for (const [method, path, body] of [["GET", `?act=close&letter=${"a".repeat(32)}`, undefined], ["POST", "", { act: "close", ...LETTER, ...APPROVAL, shown: "x" }]] as const) {
        const w = await http_(method, `/api/governance/applications/${ref}/agent-letter${path}`, body);
        expect([w.status, (w.body as any).message], method).toEqual([400, AGENT_LETTER_WORDS.formReplyOnly]);
      }
      expect(state.mail).toEqual([]);
    });

    it("says what stands in the way and what to know first, beside applications in the same batch", async () => {
      formBefore();
      const wrote = await form();
      await sendAll([reply(wrote)]);
      state.mail.length = 0;
      const rows = [reply(await form({ email: null })), reply(await form({ email: "one@applicant.test, two@applicant.test" })), reply(await form({ status: "declined", name: null })), reply(wrote, { body: "One more thing." }), reply(await applied({ email: "both@applicant.test" })), reply(await form({ email: "both@applicant.test" }))];
      const { first, second } = await sendAll(rows);
      expect(first.rows.map((x: any) => x.why ?? x.flags)).toEqual([
        AGENT_LETTER_BLOCK_WORDS.no_address,
        AGENT_LETTER_BLOCK_WORDS.no_address,
        [AGENT_LETTER_FLAG_WORDS.no_first_name, AGENT_LETTER_FLAG_WORDS.form_answered],
        [AGENT_LETTER_FLAG_WORDS.written_last_day, AGENT_LETTER_FLAG_WORDS.form_replied_before],
        [AGENT_LETTER_FLAG_WORDS.same_mailbox],
        [AGENT_LETTER_FLAG_WORDS.same_mailbox],
      ]);
      expect(second.result.counts).toMatchObject({ sent: 4, skipped: 2, failed: 0 });
      expect(state.mail).toHaveLength(4);
    });

    it("a letter the provider refused is not called sent, and leaves no record that somebody wrote", async () => {
      formBefore();
      const ref = await form();
      state.provider = "refuses";
      const { second } = await sendAll([reply(ref)]);
      expect(second.detail.rows[0]).toMatchObject({ outcome: "failed", says: AGENT_LETTER_WORDS.notSent });
      expect(await stepsOf(pool, ref)).toEqual([]);
    });
  });

  it("warns, in its own words, that an app's approval box draws line breaks as they are sent", () => {
    expect(LETTER_TOOLS[0]!.description).toContain("BEFORE each call");
    expect(LETTER_TOOLS[0]!.description).toContain("every line break in a letter reads as \\n");
  });

  it("puts no applicant's address in any answer: shown, sent, closed, refused, failed or not found", async () => {
    const mine = [await applied(), await applied(), await applied({ email: "stop@applicant.test" }), await applied({ reviewFirst: true })];
    const rows = [reply(mine[0]!), close(mine[1]!), reply(mine[2]!), close(mine[3]!)];
    await sendAll(rows);
    await send({ rows, ...APPROVAL });
    state.provider = "refuses";
    await sendAll([reply(await applied()), close(await applied())]);
    for (const viewer of [OLLY.id, DESK.id, ADMIN.id, ROBOT.id, null]) {
      state.viewer = viewer;
      await send({ rows: [reply(await applied()), close(await applied()), reply(await form()), reply(await form({ email: null }))], ...APPROVAL });
    }
    expect(state.answers.length).toBeGreaterThan(20);
    expect(state.answers.filter((a) => /@|applicant\.test|%40/.test(a.split("hello@village.example.test").join("")))).toEqual([]);
    // Nor does the audit keep one.
    expect((await q("SELECT text FROM health_events WHERE kind = 'application.letter_by_agent'")).filter((r: any) => r.text.includes("@"))).toEqual([]);
    // CONTROL: the letters really did go to addresses.
    expect(state.mail.every((m) => JSON.stringify(m.to).includes("@"))).toBe(true);
  });
});
