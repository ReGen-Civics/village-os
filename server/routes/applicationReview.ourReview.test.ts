/**
 * OUR REVIEW BEFORE THE CONVERSATIONS (Phase A, lane A2), over real HTTP and
 * the S5 scratch schema. Same harness as applicationReview.test.ts.
 *
 * Pinned, each with a control:
 *   - with `org.review_before_conversations` on, nothing opens and nobody is
 *     asked until a decider answers our review
 *   - an invitation opens the first conversation only and sends a letter that
 *     lists the role's own conversations in order (60, 30, 30 here)
 *   - the not-invited letter thanks, says it is not personal, points to the
 *     village's way to stay close, quests and events, and closes it
 *   - ONE answer per application; only a decider answers, never their own
 *   - a role that names no conversations: the yes sends it to the circle, in one letter
 *   - with no booking link, the interviewer hears what the applicant was told
 *   - the setting is kept per application; off, the older path is untouched
 *   - the clock asks for our review by name, and stops once answered
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { makeApplicantTeller } from "../lib/applicantUpdates";
import { reviewClockTick } from "../lib/applicationReview";
import { loadVariables } from "../lib/variables";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { usersRepo } from "../repos/users";
import { register } from "./openProposals";
import { sourceHash, writeTranslation } from "../repos/contentTranslations";

const configured = testDbConfigured();
if (!configured) console.warn("[applicationReview.ourReview] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
const FOUNDER = person("u-founder", "Fern Oak");
const IA = person("u-ia", "Iva Alder");
const IB = person("u-ib", "Ivo Birch");
const IC = person("u-ic", "Ida Cedar");
const ID = person("u-id", "Ian Dogwood");
const OUTSIDER = person("u-outsider", "Olly Out");
const APPLICANT = person("u-applicant", "Rowan Field");
const SEAT_NOT_INTERVIEWER = person("u-seat", "Sage Seat");

describe.skipIf(!configured)("our review before the conversations, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let roleA = "";
  let roleB = "";
  let roleC = "";
  let roleD = "";
  let founderRole = "";

  const state = {
    viewer: null as string | null,
    powerHolders: [FOUNDER.id] as string[],
    sent: [] as OutgoingEmail[],
    answer: { status: "sent", messageId: "m-1" } as PostResult,
    notices: [] as Array<{ userId: string; type: string; title: string; body?: string | null; link?: string | null; dedupeKey: string }>,
    adminNotices: [] as Array<{ type: string; title: string; key: string }>,
  };

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const calendar = () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" });

  /** The listing lane adds these two columns in its own migration. This suite adds them to its scratch schema only when they are not there yet. */
  async function ensureRoleColumns() {
    const have = new Set((await q("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'org_roles'")).map((r: any) => String(r.c)));
    for (const col of ["conversations", "selection_criteria", "conversation_mode"]) if (!have.has(col)) await q(`ALTER TABLE org_roles ADD COLUMN ${col} text NULL`);
  }

  const setVar = async (key: string, value: string) => {
    await q("INSERT INTO game_variables (config_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key, value]);
    await loadVariables(pool);
  };
  const setting = async (on: boolean) => setVar("org.review_before_conversations", on ? "true" : "false");

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    await ensureRoleColumns();
    const users = usersRepo(pool);
    for (const p of [FOUNDER, IA, IB, IC, ID, OUTSIDER, APPLICANT, SEAT_NOT_INTERVIEWER]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0), ('c-core', 'Core Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "ar-role-lead", name: "Lead Steward", seats: 1, circleId: "c-core", aim: "Hold the money." });
    roleA = await createOrgRole(pool, { id: "ar-role-a", name: "Channel Role", seats: 1, circleId: "c-core", aim: "a" });
    roleB = await createOrgRole(pool, { id: "ar-role-b", name: "Data Role", seats: 1, circleId: "c-core", aim: "b" });
    roleC = await createOrgRole(pool, { id: "ar-role-c", name: "Build Role", seats: 1, circleId: "c-core", aim: "c" });
    roleD = await createOrgRole(pool, { id: "ar-role-d", name: "Anchor Role", seats: 1, circleId: "c-core", aim: "d" });
    founderRole = await createOrgRole(pool, { id: "ar-role-founder", name: "Founder", seats: 1, circleId: "c-core", aim: "Hold the village." });
    // A role held by an AI agent, in the same circle (D31). It is never asked to consent.
    const agentRole = await createOrgRole(pool, { id: "ar-role-agent", name: "Team Support Role", seats: 1, circleId: "c-core", aim: "Support the team." });
    const agentSeated = await seatHolder(pool, agentRole, { displayName: "Support Agent", isAgent: true, agentSlug: "support" });
    expect(agentSeated.ok).toBe(true);
    const until = new Date("2036-12-01T00:00:00Z");
    for (const [r, u] of [[roleA, IA], [roleB, IB], [roleC, IC], [roleD, ID], [founderRole, FOUNDER]] as const) await seatHolder(pool, r, { userId: u.id, seasonId: "s-now", termEndsAt: until });
    // The founding team's shape (lead, 11 Nov 2026): 60, then 30, then 30, the last the final approval. Data on the role, never in code.
    await q("UPDATE org_roles SET conversations = ?, selection_criteria = ? WHERE id = ?", [
      JSON.stringify([
        { roleId: roleA, minutes: 60, final: false },
        { roleId: roleB, minutes: 30, final: false },
        { roleId: roleC, minutes: 30, final: true },
      ]),
      JSON.stringify(["Reads a budget line by line"]),
      gate,
    ]);

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        const ok = !!state.viewer && (cap === "terms.read" ? true : state.viewer === FOUNDER.id);
        if (ok) return true;
        if (refusal) res.status(refusal.status).json(refusal.body);
        else res.status(state.viewer ? 403 : 401).json({ error: state.viewer ? "forbidden" : "auth_required" });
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
        return state.answer;
      },
      governanceLifecycle: () => "public",
      notify: async (n: any) => {
        state.notices.push(n);
        return { fresh: true };
      },
      notifyAdmins: async (type: string, title: string, key: string) => {
        state.adminNotices.push({ type, title, key });
      },
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async () => state.powerHolders,
      rolesCarrying: () => [{ id: founderRole, name: "Founder" }],
      loadRoleHolders: () => [{ roleId: founderRole, userId: FOUNDER.id }],
      seatCalendar: calendar,
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async (u: any) => (u.stageGranted ? String(u.stageGranted) : "guest"),
      recordStageEvent: async () => {},
      sessionsOn: () => false,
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
  });

  beforeEach(async () => {
    state.viewer = null;
    state.powerHolders = [FOUNDER.id];
    state.sent.length = 0;
    state.notices.length = 0;
    state.adminNotices.length = 0;
    await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
    await q("DELETE FROM seat_applications");
    await setting(true);
    await setVar("org.stay_close_name", "Friends of the Village");
    await setVar("org.stay_close_link", "/resident");
  });

  const call = async (method: string, path: string, body?: unknown, as: string | null = state.viewer) => {
    const before = state.viewer;
    state.viewer = as;
    try {
      const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as any };
    } finally {
      state.viewer = before;
    }
  };

  const tokenOf = (mail: OutgoingEmail) => {
    const line = mail.text.split("\n").find((l) => {
      try {
        return new URL(l.trim()).origin === new URL(ORIGIN).origin;
      } catch {
        return false;
      }
    }) as string;
    return new URL(line.trim()).searchParams.get("token") as string;
  };

  /** Send and confirm an application for the Lead Steward from `email`. Answers the id and what the confirm said. */
  const confirmed = async (email: string, roles: string[] = [gate], extra: Record<string, unknown> = {}) => {
    const before = state.sent.length;
    const r = await call(
      "POST",
      "/api/open-proposals",
      { name: "Rowan Field", email, roles: roles.map((roleId) => ({ roleId, note: "I keep books for a living." })), why: "I want to hold the money well.", aim: "A clear budget by the next moon.", ...extra },
      null,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mail = state.sent[before];
    const id = mail.idempotencyKey.split(":")[1];
    const ok = await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null);
    expect(ok.status).toBe(200);
    return { id, confirm: ok.body };
  };

  const interviews = (id: string) => q("SELECT id, position, interviewer_role_id, minutes, is_final, state FROM application_interviews WHERE application_ref = ? ORDER BY position", [id]);
  const stepKinds = async (id: string) => (await q("SELECT kind, subject FROM application_steps WHERE application_ref = ? ORDER BY id", [id])).map((s: any) => (s.subject ? `${s.kind}:${s.subject}` : s.kind));
  const asks = (id: string) => q("SELECT user_id FROM role_proposal_asks WHERE proposal_id = ? ORDER BY user_id", [id]);
  const entriesFor = (criteria: Array<{ id: string }>, level = "solid") => ({ entries: criteria.map((c) => ({ criterionId: c.id, level, evidence: `Heard it for ${c.id}.` })), gut: { answer: "yes", note: "" } });
  const cardOf = async (id: string, as: string) => call("GET", `/api/governance/applications/${id}/scorecards`, undefined, as);
  const score = async (id: string, ivId: number, as: string, level = "solid") => {
    const card = await cardOf(id, as);
    const criteria = card.body?.scorecards?.criteria ?? [{ id: "c1" }, { id: "c2" }, { id: "c3" }];
    return call("POST", `/api/governance/applications/${id}/interviews/${ivId}/score`, entriesFor(criteria, level), as);
  };
  const scoreAll = async (id: string) => {
    for (const [i, u] of [IA, IB, IC, ID].entries()) {
      const ivs = await interviews(id);
      const out = await score(id, Number(ivs[i].id), u.id);
      expect(out.status, JSON.stringify(out.body)).toBe(200);
    }
  };

  const statusOf = async (id: string) => {
    const mail = state.sent.find((m) => m.idempotencyKey.startsWith(`open-proposal-status:${id}`) || m.text.includes(`/application-status/${id}?token=`));
    const link = mail!.text.split(/\s+/).find((w) => w.includes(`/application-status/${id}?token=`))!;
    const token = new URL(link).searchParams.get("token")!;
    return call("GET", `/api/application-status/${id}?token=${encodeURIComponent(token)}`, undefined, null);
  };

  it("with our review first, NO conversation opens and nobody is asked to interview or consent until a decider invites", async () => {
    const { id } = await confirmed("review-first@example.test");
    expect((await interviews(id)).map((i: any) => i.state)).toEqual(["waiting", "waiting", "waiting"]);
    expect(state.notices.some((n) => n.type === "application_interview_turn")).toBe(false);
    expect(await asks(id)).toEqual([]);
    // The status page: received, our review (now), invitation, three conversations, decision, first cycle.
    const st = await statusOf(id);
    expect(st.status).toBe(200);
    expect(st.body.status.step).toBe("review");
    expect(st.body.status.reviewFirst).toBe(true);
    expect(st.body.status.path.map((p: any) => `${p.label}:${p.state}`)).toEqual([
      "Received:done",
      "Our review:now",
      "Invitation:later",
      "Conversation with Channel Role (60 minutes):later",
      "Conversation with Data Role (30 minutes):later",
      "Conversation with Build Role (30 minutes):later",
      "Decision:later",
      "First cycle:later",
    ]);
    // Before the invitation nothing is booked, so the booking line waits.
    expect(st.body.status.booking).toBeNull();
    // The decider page carries the review and the conversations in order; adopt and decline stand aside.
    const page = await call("GET", `/api/governance/open-proposals/${id}`, undefined, FOUNDER.id);
    expect(page.body.proposal.review).toEqual({
      stage: "review",
      conversations: [
        { roleId: roleA, role: "Channel Role", holders: ["Iva"], minutes: 60, booking: false },
        { roleId: roleB, role: "Data Role", holders: ["Ivo"], minutes: 30, booking: false },
        { roleId: roleC, role: "Build Role", holders: ["Ida"], minutes: 30, booking: false, final: true },
      ],
    });
    // Accept stands at every step, our review included (the lead, 30 Nov 2026); decline waits for the review's answer.
    expect(page.body.proposal.you).toMatchObject({ mayReview: true, mayAdopt: true, mayDecline: false });
    expect(page.body.proposal.beforeAdopt.skipped).toEqual(["review", "conversations", "anchor_circle"]);
    // Accepting asks first, naming the review it skips.
    const ask = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
    expect(ask.body).toMatchObject({ error: "skips_steps", skipped: ["review", "conversations", "anchor_circle"] });
    expect(ask.body.message).toContain("Our review hasn't answered yet.");
    expect((await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id)).body.error).toBe("review_first");
  });

  it("an invitation opens the FIRST conversation only, tells its holders, and sends the invitation letter listing the conversations in order", async () => {
    const { id } = await confirmed("invite@example.test");
    state.sent.length = 0;
    const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, { note: "We loved your budget." }, FOUNDER.id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    expect(out.body.emailed).toBe(true);
    // QA P4-3: the answer says the letter went.
    expect(out.body.letter).toEqual({ state: "sent" });
    expect((await interviews(id)).map((i: any) => i.state)).toEqual(["open", "waiting", "waiting"]);
    expect(state.notices.filter((n) => n.type === "application_interview_turn").map((n) => n.userId)).toEqual([IA.id]);
    const letter = state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:invited`)!;
    expect(letter.subject).toBe("An invitation to talk with Test Village");
    const lines = letter.text.split("\n");
    // Each conversation is named by its ROLE only, as a list (the lead, 27 Nov 2026: "Book with Ops/Community/Visionary"),
    // in order, with one total for all of them ("~90 min in all or longer if needed").
    const at = lines.indexOf("Your conversations, in order:");
    expect(lines.slice(at + 1, at + 4)).toEqual(["- A conversation with Channel Role", "- A conversation with Data Role", "- A final conversation with Build Role"]);
    const next = lines.indexOf("Next step:");
    expect(lines.slice(next + 1, next + 4).every((l: string) => l.startsWith("- ")), "the next step is a list").toBe(true);
    for (const person of ["Iva", "Ivo", "Ida", "Alder"]) expect(letter.text, "no holder's name").not.toContain(person);
    expect(letter.text).toContain("About 120 minutes in all, or longer if needed.");
    expect(letter.text).toContain("We loved your budget.");
    // The second answer is refused: one answer per application.
    const again = await call("POST", `/api/governance/open-proposals/${id}/not-invited`, {}, FOUNDER.id);
    expect(again.status).toBe(409);
    expect(again.body.error).toBe("already_answered");
    const st = await statusOf(id);
    expect(st.body.status.step).toBe("interview");
    expect(st.body.status.path.slice(0, 4).map((p: any) => p.state)).toEqual(["done", "done", "done", "now"]);
  });

  // THE INVITER'S ORDER (the lead, 11 Dec 2026: "I should be able to select which one to send them to do the interview
  // first"). Control: drop the `order` the route passes to inviteToConversations, and every line below that names Data
  // Role first fails.
  it("THE INVITER'S ORDER: Data Role first for this applicant opens Data Role, tells its holder, and the letter, status page, review step and timeline all follow it", async () => {
    // Channel Role has a booking link and Data Role none, so the panel warns and the letter must not offer Channel's link.
    await q("UPDATE org_roles SET booking_url = ? WHERE id = ?", ["https://cal.example.test/channel", roleA]);
    try {
    const { id } = await confirmed("order@example.test");
    const before = await call("GET", `/api/governance/open-proposals/${id}`, undefined, FOUNDER.id);
    expect(before.body.proposal.review.conversations.map((c: any) => `${c.role}:${c.booking}`)).toEqual(["Channel Role:true", "Data Role:false", "Build Role:false"]);
    // Whoever decides reads each role with its holder's first name (23 Dec 2026), and never a surname.
    expect(before.body.proposal.review.conversations.map((c: any) => c.holders)).toEqual([["Iva"], ["Ivo"], ["Ida"]]);
    state.sent.length = 0;
    const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, { order: [roleB, roleA] }, FOUNDER.id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    // The application's own rows: Data Role at 1 and open, Channel Role at 2, the final one still last.
    expect((await interviews(id)).map((i: any) => `${i.position}:${i.interviewer_role_id}:${i.state}`)).toEqual([`1:${roleB}:open`, `2:${roleA}:waiting`, `3:${roleC}:waiting`]);
    expect(state.notices.filter((n) => n.type === "application_interview_turn").map((n) => n.userId)).toEqual([IB.id]);
    // The role card keeps its own order.
    const [card] = await q("SELECT conversations FROM org_roles WHERE id = ?", [gate]);
    expect((typeof card.conversations === "string" ? JSON.parse(card.conversations) : card.conversations).map((c: any) => c.roleId)).toEqual([roleA, roleB, roleC]);
    // The letter: Data Role first, and with no booking link on Data Role, the no-link wording, never Channel Role's link.
    const letter = state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:invited`)!;
    const lines = letter.text.split("\n");
    const at = lines.indexOf("Your conversations, in order:");
    expect(lines.slice(at + 1, at + 4)).toEqual(["- A conversation with Data Role", "- A conversation with Channel Role", "- A final conversation with Build Role"]);
    expect(letter.text).not.toContain("cal.example.test/channel");
    // The review step keeps the order chosen; the status page walks it.
    const [step] = await q("SELECT detail_json FROM application_steps WHERE application_ref = ? AND kind = 'review'", [id]);
    expect(typeof step.detail_json === "string" ? JSON.parse(step.detail_json) : step.detail_json).toEqual({ answer: "invited", order: [roleB, roleA] });
    const st = await statusOf(id);
    expect(st.body.status.path.map((p: any) => p.label).filter((l: string) => l.startsWith("Conversation"))).toEqual([
      "Conversation with Data Role (30 minutes)",
      "Conversation with Channel Role (60 minutes)",
      "Conversation with Build Role (30 minutes)",
    ]);
    // The reviewers' page lists them in the same order, and the timeline names the first.
    const page = await call("GET", `/api/governance/open-proposals/${id}`, undefined, FOUNDER.id);
    expect(page.body.proposal.review.conversations.map((c: any) => c.role)).toEqual(["Data Role", "Channel Role", "Build Role"]);
    const { timelineFor } = await import("../lib/applicantTimeline");
    const story = (await timelineFor({ getPool: () => pool, nameOf: async () => "Fern" }, id, { withVotes: false }))!.entries as any[];
    expect(story.find((e) => e.event === "invited")).toMatchObject({ role: "Data Role" });
    expect(story.find((e) => e.event === "conversation_opened")).toMatchObject({ n: 1, role: "Data Role" });
    } finally {
      await q("UPDATE org_roles SET booking_url = NULL WHERE id = ?", [roleA]);
    }
  });

  it("THE INVITER'S ORDER is refused unless it names each movable conversation once, and a refusal writes nothing", async () => {
    const { id } = await confirmed("order-wrong@example.test");
    for (const order of [[roleB], [roleB, roleB], [roleB, roleA, roleD], [roleC, roleB, roleA], "Data Role first", [roleB, 7]]) {
      const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, { order }, FOUNDER.id);
      expect(out.status, JSON.stringify(order)).toBe(400);
      expect(["The order of the conversations is a list of the roles that hold them.", "The order names each of this application's conversations once, and no other."]).toContain(out.body.error);
      expect(["open.orderConversationsListRoles", "open.orderNamesEachConversationOnce"]).toContain(out.body.code);
    }
    // Nothing was written: the review still waits, and every conversation is where the card put it.
    expect(await stepKinds(id)).not.toContain("review");
    expect((await interviews(id)).map((i: any) => `${i.interviewer_role_id}:${i.state}`)).toEqual([`${roleA}:waiting`, `${roleB}:waiting`, `${roleC}:waiting`]);
    // Only a decider may reorder: anyone else is refused before the order is read.
    expect((await call("POST", `/api/governance/open-proposals/${id}/invite`, { order: [roleB, roleA] }, OUTSIDER.id)).status).toBe(403);
    expect((await interviews(id)).map((i: any) => i.interviewer_role_id)).toEqual([roleA, roleB, roleC]);
    // The card's own order, sent back, or with the final one at its end, is the card's order: nothing is recorded as chosen.
    const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, { order: [roleA, roleB, roleC] }, FOUNDER.id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    const [step] = await q("SELECT detail_json FROM application_steps WHERE application_ref = ? AND kind = 'review'", [id]);
    expect(typeof step.detail_json === "string" ? JSON.parse(step.detail_json) : step.detail_json).toEqual({ answer: "invited" });
    expect((await interviews(id)).map((i: any) => `${i.interviewer_role_id}:${i.state}`)).toEqual([`${roleA}:open`, `${roleB}:waiting`, `${roleC}:waiting`]);
  });

  it("REVIEWED FIRST (QA round 5): the second conversation opens only on a shortlist yes, so its link never goes out during Our review", async () => {
    const { id } = await confirmed("second-waits@example.test");
    expect((await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id)).status).toBe(200);
    const [first] = await interviews(id);
    state.sent.length = 0;
    expect((await score(id, Number(first.id), IA.id)).status).toBe(200);
    // Written up, not yet shortlisted: the second stays waiting, and no letter about it goes.
    expect((await interviews(id)).map((i: any) => i.state).slice(0, 2)).toEqual(["scored", "waiting"]);
    expect(state.sent.filter((m) => m.idempotencyKey.startsWith(`open-proposal:${id}:`))).toEqual([]);
    const shortlisted = await call("POST", `/api/governance/applications/${id}/shortlist`, { answer: "yes" }, FOUNDER.id);
    expect(shortlisted.status).toBe(200);
    expect((await interviews(id)).map((i: any) => i.state).slice(0, 2)).toEqual(["scored", "open"]);
    // QA P4-3: the shortlist's answer matches the mail door, whichever letter the opened conversation sent.
    const toThem = state.sent.filter((m) => m.to.email === "second-waits@example.test");
    expect(shortlisted.body.letter).toEqual(toThem.length ? { state: "sent" } : { state: "none" });
  });

  it("the not-invited letter is warm, names three ways to stay connected, and closes the application", async () => {
    const { id } = await confirmed("not-invited@example.test");
    const out = await call("POST", `/api/governance/open-proposals/${id}/not-invited`, {}, FOUNDER.id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    expect(out.body.letter).toEqual({ state: "sent" });
    const letter = state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:not-invited`)!;
    // The lead's words, 11 Dec 2026, in their order (shared/openProposalDecide.ts notInvitedLetter).
    expect(letter.subject).toBe("Thank you for your proposal to Test Village");
    expect(letter.text).toContain("Thank you for proposing to hold Lead Steward at Test Village, and for the time and heart you put into it. We read every word.");
    expect(letter.text).toContain("We're not inviting you to the conversations for this role this time. This isn't a no to you");
    expect(letter.text).toContain(`- Keep an eye on new roles. Roles open every season; Season of Roots begins 1 January 2037, and you're very welcome to propose again: ${ORIGIN}/roles`);
    // No gathering set, no events address and the events module off here: "one of our events", with no link.
    expect(letter.text).toContain("- Come and meet us. Come to one of our events, and get to know the people building Test Village.");
    expect(letter.text).toContain(`- Explore our ventures. If you'd like to bring your own gifts to Test Village in your own way, a venture may be an even better fit: ${ORIGIN}/roles#open-ventures`);
    expect(letter.text).toContain("We hope to see you on the land soon.");
    const row = (await q("SELECT status FROM open_role_proposals WHERE id = ?", [id]))[0];
    expect(row.status).toBe("declined");
    // Nothing ever opened, and nobody was asked.
    expect((await interviews(id)).map((i: any) => i.state)).toEqual(["waiting", "waiting", "waiting"]);
    expect(await asks(id)).toEqual([]);
    const st = await statusOf(id);
    expect(st.body.status.notInvited).toBe(true);
    expect(st.body.status.stayClose).toEqual({ name: "Friends of the Village", href: "/resident" });
    expect(st.body.status.nextSeason).toEqual({ name: "Season of Roots", startsOn: "2037-01-01" });
    expect(st.body.status.path.map((p: any) => p.label)).toEqual(["Received", "Our review"]);
    // CONTROL: an invitation after it is refused.
    expect((await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id)).status).toBe(409);
  });

  // THE GOODBYE, CHOSEN BESIDE THE ACT (the lead, 11 Dec 2026). Control: make goodbyeLanguage ignore `lang`, and the
  // Spanish lines below fail; drop the gathering or events setting from stayConnected, and their lines fail.
  it("the decider's language choice, the gathering, the events address and a long note shape the not-invited letter", async () => {
    await setVar("org.letter_gathering", "our weekly Wednesday potluck");
    await setVar("org.letter_events_link", "https://events.example.test/calendar");
    try {
      const { id } = await confirmed("goodbye-es@example.test");
      const note = `${"Gracias por su propuesta tan cuidadosa. ".repeat(30)}Fin.`;
      expect(note.length).toBeGreaterThan(600);
      const out = await call("POST", `/api/governance/open-proposals/${id}/not-invited`, { lang: "es", note }, FOUNDER.id);
      expect(out.status, JSON.stringify(out.body)).toBe(200);
      const letter = state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:not-invited`)!;
      expect(letter.subject).toBe("Gracias por su propuesta a Test Village");
      expect(letter.text).toContain("Acompáñenos en our weekly Wednesday potluck o en uno de nuestros eventos, y conozca a las personas que construyen Test Village: https://events.example.test/calendar");
      // The whole note, past the old 600, right after the thanks and before the reason.
      expect(letter.text).toContain("Fin.");
      expect(letter.text.indexOf("Gracias por su propuesta tan cuidadosa.")).toBeLessThan(letter.text.indexOf("Esta vez no le invitamos"));
      // A wrong language falls back to the applicant's own (English here).
      const { id: id2 } = await confirmed("goodbye-xx@example.test");
      expect((await call("POST", `/api/governance/open-proposals/${id2}/not-invited`, { lang: "fr" }, FOUNDER.id)).status).toBe(200);
      expect(state.sent.find((m) => m.idempotencyKey === `open-proposal:${id2}:not-invited`)!.subject).toBe("Thank you for your proposal to Test Village");
      // The decider's page starts the choice on the applicant's language.
      const { id: id3 } = await confirmed("goodbye-page@example.test");
      expect((await call("GET", `/api/governance/open-proposals/${id3}`, undefined, FOUNDER.id)).body.proposal.letterLanguage).toBe("en");
    } finally {
      await setVar("org.letter_gathering", "");
      await setVar("org.letter_events_link", "");
    }
  });

  // BOTH SIDES OF ONE CONVERSATION ARE TOLD THE SAME (23 Dec 2026). With no link the letter said "they write to you with times"
  // while the interviewer's bell said to book it from the applicant's ask, so each waited for the other.
  it("the interviewer's bell says what the applicant's letter says: write to them with times, or they book from your link", async () => {
    const bell = (id: string) => state.notices.filter((n) => n.type === "application_interview_turn" && n.dedupeKey.startsWith(`app:${id}:iv:`)) as Array<{ userId: string; title: string; body?: string | null; words?: { key: string } }>;
    const letterOf = (id: string) => state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:invited`)!.text;
    const { id } = await confirmed("no-link@example.test");
    expect((await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id)).status).toBe(200);
    expect(letterOf(id)).toContain("Channel Role. They write to you with times, and then you meet.");
    expect(bell(id).map((n) => [n.userId, n.words?.key, n.title])).toEqual([[IA.id, "application.timesWaiting", "Rowan is waiting for times from you, for a 60 minute conversation"]]);
    expect(bell(id)[0].body).toContain("they were told you will write with times");
    // The page says it too, to whoever reads it, and the interviewer's own next step is to write.
    const walk = async (ref: string, as: string) => (await call("GET", `/api/governance/applications/${ref}/walkthrough`, undefined, as)).body.walkthrough;
    expect((await walk(id, FOUNDER.id)).track).toMatchObject({ who: "Channel Role", turn: "writes", waits: "team" });
    expect((await walk(id, FOUNDER.id)).track.next).not.toMatch(/The applicant books/);
    expect((await walk(id, IA.id)).waiting).toEqual(["write_times"]);
    // CONTROL: with a link the applicant books it, and nothing is due from the interviewer until they have.
    await q("UPDATE org_roles SET booking_url = ? WHERE id = ?", ["https://cal.example.test/channel", roleA]);
    try {
      const { id: linked } = await confirmed("with-link@example.test");
      expect((await call("POST", `/api/governance/open-proposals/${linked}/invite`, {}, FOUNDER.id)).status).toBe(200);
      expect(letterOf(linked)).toContain("https://cal.example.test/channel");
      expect(bell(linked).map((n) => n.words?.key)).toEqual(["application.turnWaiting"]);
      expect((await walk(linked, IA.id)).track).toMatchObject({ who: "The applicant", turn: "books", waits: "applicant" });
      expect((await walk(linked, IA.id)).waiting).toEqual([]);
    } finally {
      await q("UPDATE org_roles SET booking_url = NULL WHERE id = ?", [roleA]);
    }
  });

  /*
   * A ROLE THAT NAMES NO CONVERSATIONS (23 Dec 2026). A yes sent two letters in one second: "your conversations are written
   * up, and your proposal is with the circle", and "an invitation to talk". The page then asked to shortlist what the circle
   * already had, and the last letter said the circle had consented when nobody had answered it.
   */
  describe("a role that names no conversations", () => {
    let garden = "";
    beforeAll(async () => {
      garden = await createOrgRole(pool, { id: "ar-role-garden", name: "Garden Role", seats: 6, circleId: "c-core", aim: "g" });
    });
    const lettersTo = (email: string) => state.sent.filter((m) => m.to.email === email);
    const walk = async (id: string, as: string = FOUNDER.id) => (await call("GET", `/api/governance/applications/${id}/walkthrough`, undefined, as)).body.walkthrough;
    /** Applies for the Garden Role and is answered yes. */
    const invited = async (email: string, body: Record<string, unknown> = {}) => {
      const { id } = await confirmed(email, [garden]);
      state.sent.length = 0;
      state.notices.length = 0;
      const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, body, FOUNDER.id);
      expect(out.status, JSON.stringify(out.body)).toBe(200);
      return { id, out: out.body };
    };

    it("our review's yes sends it to the circle in ONE letter, with our thanks and the note, and says nothing that did not happen", async () => {
      const { id, out } = await invited("garden@example.test", { note: "Loved your garden plan." });
      expect(out).toMatchObject({ stage: "agreement", emailed: true, said: [{ says: "toCircle.emailed" }], letter: { state: "sent" } });
      expect(out.message).toMatch(/^Sent to the circle\. One letter went by email/);
      const letters = lettersTo("garden@example.test");
      expect(letters.map((m) => m.idempotencyKey)).toEqual([`open-proposal:${id}:stage:agreement`]);
      expect(letters[0].text).toContain("Thank you for proposing to hold Garden Role. We read your proposal with care, and it is now with ");
      expect(letters[0].text).toContain("Loved your garden plan.");
      expect(letters[0].text).not.toMatch(/conversation|written up|invit/i);
      // The circle is asked, and is not told of conversations either.
      expect((await asks(id)).length).toBeGreaterThan(0);
      const asked = state.notices.filter((n) => n.type === "open_role_proposal_consent_ask");
      expect(asked.length).toBeGreaterThan(0);
      for (const n of asked) expect(n.body).not.toContain("The conversations are written up");
    });

    it("stands at Agreement: nobody is asked to shortlist it, and a shortlist sent anyway is refused", async () => {
      const { id } = await invited("garden-track@example.test");
      expect(await stepKinds(id)).toEqual(expect.arrayContaining(["review", "to_circle", "consent"]));
      const w = await walk(id);
      expect(w.track).toMatchObject({ now: "agreement", waits: "circle" });
      expect(w.track.stages.filter((s: any) => s.state === "skipped").map((s: any) => s.key)).toEqual(["references", "final_interview"]);
      expect(w.you.mayShortlist).toBe(false);
      expect(w.yourSteps).not.toContain("shortlist");
      const no = await call("POST", `/api/governance/applications/${id}/shortlist`, { answer: "no" }, FOUNDER.id);
      expect(no.status).toBe(409);
      expect(no.body.error).toBe("with_circle");
      expect(await stepKinds(id)).not.toContain("shortlist");
      const page = await call("GET", `/api/governance/open-proposals/${id}`, undefined, FOUNDER.id);
      expect(page.body.proposal.statusWords).toBe("With the circle");
      // CONTROL: with conversations named, the yes is an invitation, and the shortlist is still to be answered.
      const { id: talks } = await confirmed("garden-control@example.test", [gate]);
      expect((await call("POST", `/api/governance/open-proposals/${talks}/invite`, {}, FOUNDER.id)).body.stage).toBe("invited");
      expect((await walk(talks)).track.now).toBe("review");
      expect(await stepKinds(talks)).not.toContain("to_circle");
    });

    it("one already answered before the send was stamped reads the same", async () => {
      const { id } = await invited("garden-flight@example.test");
      await q("DELETE FROM application_steps WHERE application_ref = ? AND kind = 'to_circle'", [id]);
      expect((await walk(id)).track).toMatchObject({ now: "agreement", waits: "circle" });
    });

    it("the yes says the circle consented only when it did", async () => {
      const yes = async (email: string, consent: boolean) => {
        const { id } = await invited(email);
        if (consent) for (const a of await asks(id)) expect((await call("POST", `/api/governance/open-proposals/${id}/consent`, { answer: "consent", comment: "" }, a.user_id)).status).toBe(200);
        expect((await walk(id)).track).toMatchObject(consent ? { waits: "team", primary: "decide" } : { waits: "circle" });
        const out = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
        expect(out.status, JSON.stringify(out.body)).toBe(200);
        return lettersTo(email).at(-1)!.text;
      };
      const own = await yes("garden-own@example.test", false);
      expect(own).toContain("Test Village said yes to your proposal: we would love you to hold Garden Role. Welcome.");
      expect(own).not.toMatch(/consented/);
      expect(await yes("garden-consent@example.test", true)).toContain("The circle has consented: we would love you to hold Garden Role in Test Village. Welcome.");
    });

    it("says so when the letter did not go, still sends the proposal on, and the second try carries the same words and note", async () => {
      const { id } = await confirmed("garden-unsent@example.test", [garden]);
      state.answer = { status: "failed", reason: "bad_address" } as PostResult;
      try {
        const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, { note: "Come and see the orchard." }, FOUNDER.id);
        expect(out.status, JSON.stringify(out.body)).toBe(200);
        expect(out.body.emailed).toBe(false);
        expect(out.body.message).toMatch(/^Sent to the circle\..*Tell them yourself/);
        expect(out.body.message).not.toMatch(/One letter went/);
      } finally {
        state.answer = { status: "sent", messageId: "m-1" } as PostResult;
      }
      expect((await walk(id)).track.now).toBe("agreement");
      // The review clock's pass sends it again, once (server/lib/applicantStageLetters.ts `retryStageLetters`).
      const tell = makeApplicantTeller({ getPool: () => pool, members: usersRepo(pool), notify: async () => ({ fresh: true }), postEmail: async (email: OutgoingEmail) => { state.sent.push(email); return state.answer; }, projectName: () => "Test Village", siteUrl: () => ORIGIN } as any);
      state.sent.length = 0;
      expect(await tell.retry!([id])).toBe(1);
      expect(state.sent.map((m) => m.idempotencyKey)).toEqual([`open-proposal:${id}:stage:agreement:r1`]);
      expect(state.sent[0].text).toContain("Thank you for proposing to hold Garden Role.");
      expect(state.sent[0].text).toContain("Come and see the orchard.");
      expect(await tell.retry!([id])).toBe(0);
    });

    it("somebody who asked only to talk is invited to talk: there is no proposal for a circle yet", async () => {
      const { id } = await confirmed("garden-talk@example.test", [garden], { kind: "conversation" });
      state.sent.length = 0;
      const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id);
      expect(out.status, JSON.stringify(out.body)).toBe(200);
      expect(out.body.stage).toBe("invited");
      const letters = lettersTo("garden-talk@example.test");
      expect(letters.map((m) => m.idempotencyKey)).toEqual([`open-proposal:${id}:invited`]);
      expect(letters[0].text).toContain("We'll write to you with times");
      expect(letters[0].text).not.toMatch(/circle/i);
      expect(await asks(id)).toEqual([]);
      expect(await stepKinds(id)).not.toContain("to_circle");
    });
  });

  it("only a holder of the power to place people answers our review, and never on their own application", async () => {
    const { id } = await confirmed("who@example.test");
    const outsider = await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, OUTSIDER.id);
    expect(outsider.status).toBe(403);
    expect((await interviews(id)).map((i: any) => i.state)).toEqual(["waiting", "waiting", "waiting"]);
    const own = await confirmed(FOUNDER.email);
    expect((await call("POST", `/api/governance/open-proposals/${own.id}/invite`, {}, FOUNDER.id)).status).toBe(403);
  });

  it("CONTROL: with the setting off, the first conversation opens at confirm and the invite door has nothing to answer", async () => {
    await setting(false);
    const { id } = await confirmed("old-path@example.test");
    expect((await interviews(id)).map((i: any) => i.state)).toEqual(["open", "waiting", "waiting"]);
    const out = await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id);
    expect(out.status).toBe(409);
    expect(out.body.error).toBe("no_review");
  });

  it("an application keeps the path it confirmed under when the setting changes later", async () => {
    const { id } = await confirmed("kept@example.test");
    await setting(false);
    const st = await statusOf(id);
    expect(st.body.status.step).toBe("review");
    expect((await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id)).status).toBe(200);
  });

  it("the clock asks for our review by name and stops once it is answered", async () => {
    const { id } = await confirmed("clock@example.test");
    await q("UPDATE application_steps SET stamped_at = ? WHERE application_ref = ? AND kind = 'confirmed'", [new Date(Date.now() - 10 * 86_400_000), id]);
    const work: any = { getPool: () => pool, notify: async (n: any) => state.notices.push(n), notifyAdmins: async (type: string, title: string, key: string) => state.adminNotices.push({ type, title, key }), liveHoldersOf: async () => [], calendar, now: () => new Date(), members: usersRepo(pool) };
    await reviewClockTick(work);
    expect(state.adminNotices.some((n) => n.key === `app:${id}:reply-due` && n.title.includes("waits for our review"))).toBe(true);
    state.adminNotices.length = 0;
    await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id);
    await reviewClockTick(work);
    expect(state.adminNotices.some((n) => n.key.startsWith(`app:${id}:reply`))).toBe(false);
  });

  it("REHEARSAL FINDING 5: a Spanish applicant's letters name the roles and the conversations by their accepted Spanish names", async () => {
    const spanish: Array<[string, string, string]> = [
      [gate, "Lead Steward", "Custodio Principal"],
      [roleA, "Channel Role", "Rol de Canal"],
      [roleB, "Data Role", "Rol de Datos"],
      [roleC, "Build Role", "Rol de Obra"],
    ];
    for (const [refKey, english, text] of spanish) await writeTranslation(pool, { kind: "role_card", refKey, field: "name", locale: "es", text, sourceHash: sourceHash(english), status: "approved", by: FOUNDER.id });
    try {
      state.sent.length = 0;
      const { id } = await confirmed("es-names@example.test", [gate], { locale: "es" });
      const confirm = state.sent[0];
      expect(confirm.text).toContain("Custodio Principal");
      expect(confirm.text).not.toContain("Lead Steward");
      state.sent.length = 0;
      expect((await call("POST", `/api/governance/open-proposals/${id}/invite`, {}, FOUNDER.id)).status).toBe(200);
      const letter = state.sent.find((m) => m.idempotencyKey === `open-proposal:${id}:invited`)!;
      for (const [, english, text] of spanish) {
        expect(letter.text).toContain(text);
        expect(letter.text, `no English name: ${english}`).not.toContain(english);
      }
      // A role nobody translated keeps its English name, and an English applicant reads English.
      const { id: enId } = await confirmed("en-names@example.test", [gate], { locale: "en" });
      state.sent.length = 0;
      expect((await call("POST", `/api/governance/open-proposals/${enId}/invite`, {}, FOUNDER.id)).status).toBe(200);
      const en = state.sent.find((m) => m.idempotencyKey === `open-proposal:${enId}:invited`)!;
      expect(en.text).toContain("Lead Steward");
      expect(en.text).not.toContain("Custodio Principal");
    } finally {
      await q("DELETE FROM content_translations WHERE kind = 'role_card' AND locale = 'es'");
    }
  });
});
