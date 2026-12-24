/**
 * PEOPLE'S VOTES AND COMMENTS ON THE GATE'S CARDS (Rye, 29 Nov 2026), over real HTTP and the S5 scratch schema.
 *
 * Pinned, each with the reason:
 *   - an agent account sees no cards, cannot vote, cannot comment and sees no vote count; a write through the
 *     connector is refused (voting and writing about an applicant is a person's act)
 *   - a vote changes the order and NOTHING else: no stage, no letter, no conversation, no notice
 *   - one person's second vote replaces their first (one row), and "none" takes it away
 *   - only the onboarding team sees totals (Rye, 30 Nov 2026); another card reader sees the order alone
 *   - comments are people's notes: kept, signed with a first name, removed only by their writer, and never emailed
 *   - both go with the application's review and with an erased member
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole } from "../lib/orgChart";
import { usersRepo } from "../repos/users";
import { clearReviewOf, forgetMemberReview } from "../repos/applicationReview";
import { votesAcross, votesForRole } from "../../shared/gateCards";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[gateCards] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
/** On the onboarding team: holds the power to place people in roles. */
const FOUNDER = person("u-gc-founder", "Fern Oak");
/** Reads the desk (intake.moderate) and is not on the onboarding team. */
const MOD = person("u-gc-mod", "Mara Moss");
/** A member who may not read the desk. */
const OUTSIDER = person("u-gc-out", "Olly Out");
/** An agent ACCOUNT holding the desk's power. */
const AGENT = person("u-gc-agent", "Helper Bot");

describe.skipIf(!configured)("the Gate's cards: votes and comments, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let second = "";

  const state = {
    viewer: null as string | null,
    sent: [] as OutgoingEmail[],
    notices: [] as Array<{ userId: string; type: string }>,
  };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const users = usersRepo(pool);
    for (const p of [FOUNDER, MOD, OUTSIDER, AGENT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-gc', 'Core Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "gc-role-lead", name: "Lead Steward", seats: 1, circleId: "c-gc", aim: "Hold the money." });
    second = await createOrgRole(pool, { id: "gc-role-garden", name: "Garden Keeper", seats: 1, circleId: "c-gc", aim: "Tend the beds." });

    const app = express();
    // As server/index.ts mounts it: a comment holds a whole call, and one past the limit is refused in words, never by size.
    app.use(express.json({ limit: "1mb" }));
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any, cap: string, refusal?: { status: number; body: unknown }) => {
        const v = state.viewer;
        const ok = !!v && (cap === "terms.read" || (cap === "intake.moderate" && (v === FOUNDER.id || v === MOD.id || v === AGENT.id)) || v === FOUNDER.id);
        if (ok) return true;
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
      notify: async (n: any) => {
        state.notices.push(n);
        return { fresh: true };
      },
      notifyAdmins: async () => {},
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async (cap: string) => (cap === "org.seat" ? [FOUNDER.id] : []),
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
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
    state.sent.length = 0;
    state.notices.length = 0;
  });

  const call = async (method: string, path: string, body?: unknown, as: string | null = null, headers: Record<string, string> = {}) => {
    state.viewer = as;
    try {
      const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
        method,
        headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as any };
    } finally {
      state.viewer = null;
    }
  };

  const tokenOf = (mail: OutgoingEmail) => {
    const line = mail.text.split("\n").find((l) => /https:\/\/village\.example\.test\//.test(l)) as string;
    return new URL(/(https:\/\/\S+)/.exec(line)![1]).searchParams.get("token") as string;
  };

  const confirmed = async (email: string, name = "Rowan Field") => {
    const before = state.sent.length;
    const r = await call("POST", "/api/open-proposals", { name, email, locale: "en", roles: [{ roleId: gate, note: "I keep books." }], why: "I want to hold the money well.", aim: "A clear budget." }, null);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mail = state.sent[before];
    const id = mail.idempotencyKey.split(":")[1];
    expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
    state.sent.length = 0;
    state.notices.length = 0;
    return id;
  };

  const cards = (as: string) => call("GET", "/api/admin/gate-cards", undefined, as);
  // A vote is for one role application (0464): a test proposal's one role, or '' for a card that names none.
  const vote = (ref: string, v: string, as: string, headers: Record<string, string> = {}, role: string = ref.startsWith("op-") ? gate : "") => call("POST", `/api/admin/gate-cards/${ref}/vote`, { vote: v, role }, as, headers);
  const comment = (ref: string, body: string, as: string, headers: Record<string, string> = {}) => call("POST", `/api/admin/gate-cards/${ref}/comments`, { body }, as, headers);

  it("an agent account sees no cards, cannot vote, cannot comment and sees no count", async () => {
    const id = await confirmed("gc-agent@example.test");
    expect((await vote(id, "up", FOUNDER.id)).status).toBe(200);
    const read = await cards(AGENT.id);
    expect(read.status).toBe(403);
    expect(read.body).toEqual({ error: "agent_account", message: expect.any(String) });
    expect((await vote(id, "up", AGENT.id)).status).toBe(403);
    expect((await comment(id, "A note.", AGENT.id)).status).toBe(403);
    expect((await call("GET", `/api/admin/gate-cards/${id}/comments`, undefined, AGENT.id)).status).toBe(403);
    expect(await q("SELECT user_id FROM gate_card_role_votes WHERE application_ref = ?", [id])).toEqual([{ user_id: FOUNDER.id }]);
    expect(await q("SELECT id FROM gate_card_comments WHERE application_ref = ?", [id])).toEqual([]);
    // A person's own agent through the connector may not write either: a vote and a comment are a person's.
    expect((await vote(id, "down", MOD.id, { "x-village-connector": "1" })).status).toBe(403);
    expect((await comment(id, "Through the connector.", MOD.id, { "x-village-connector": "1" })).status).toBe(403);
    // And a member who may not read the desk sees nothing.
    // Signed in, and not on the team: a 403 with the sentence, never "auth_required" (applications drive, 30 Nov 2026).
    expect(await cards(OUTSIDER.id)).toMatchObject({ status: 403, body: { error: "not_the_team" } });
    expect((await vote(id, "up", OUTSIDER.id)).status).toBe(403);
  });

  it("a vote changes the order and nothing else: no stage, no letter, no conversation, no notice", async () => {
    const a = await confirmed("gc-order-a@example.test", "Ana First");
    const b = await confirmed("gc-order-b@example.test", "Ben Second");
    const snapshot = async () => ({
      steps: await q("SELECT application_ref, kind, subject FROM application_steps WHERE application_ref IN (?) ORDER BY id", [[a, b]]),
      interviews: await q("SELECT application_ref, position, state FROM application_interviews WHERE application_ref IN (?) ORDER BY id", [[a, b]]),
      proposals: await q("SELECT id, status FROM open_role_proposals WHERE id IN (?) ORDER BY id", [[a, b]]),
    });
    const before = await snapshot();
    const r0 = (await cards(FOUNDER.id)).body.cards;
    expect(r0[a]?.rank ?? 0).toBe(r0[b]?.rank ?? 0);
    expect((await vote(b, "up", FOUNDER.id)).status).toBe(200);
    expect((await vote(b, "up", MOD.id)).status).toBe(200);
    expect((await vote(a, "down", MOD.id)).status).toBe(200);
    const r1 = (await cards(FOUNDER.id)).body.cards;
    expect(votesForRole(r1[b], gate)!.rank).toBeGreaterThan(votesForRole(r1[a], gate)!.rank);
    // Nothing else moved.
    expect(await snapshot()).toEqual(before);
    expect(state.sent).toEqual([]);
    expect(state.notices).toEqual([]);
  });

  it("one person's second vote replaces their first, and none takes it away", async () => {
    const id = await confirmed("gc-twice@example.test");
    expect((await vote(id, "up", MOD.id)).body).toEqual({ success: true, vote: "up", role: gate });
    expect((await vote(id, "down", MOD.id)).body).toEqual({ success: true, vote: "down", role: gate });
    expect(await q("SELECT vote FROM gate_card_role_votes WHERE application_ref = ? AND user_id = ?", [id, MOD.id])).toEqual([{ vote: -1 }]);
    expect(votesForRole((await cards(FOUNDER.id)).body.cards[id], gate)).toMatchObject({ up: 0, down: 1 });
    expect(votesForRole((await cards(MOD.id)).body.cards[id], gate)!.mine).toBe("down");
    expect((await vote(id, "none", MOD.id)).status).toBe(200);
    expect(await q("SELECT vote FROM gate_card_role_votes WHERE application_ref = ?", [id])).toEqual([]);
    expect((await vote(id, "sideways", MOD.id)).status).toBe(400);
  });

  describe("A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026, 2.2)", () => {
    /** A proposal for both roles, confirmed, as the public form sends one. */
    const forBoth = async (email: string) => {
      const before = state.sent.length;
      const r = await call("POST", "/api/open-proposals", { name: "Tam Two", email, locale: "en", roles: [{ roleId: gate, note: "Books.", commitmentPct: 50 }, { roleId: second, note: "Beds.", commitmentPct: 50 }], why: "I want to help.", aim: "Both, gladly." }, null);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const mail = state.sent[before];
      const id = mail.idempotencyKey.split(":")[1];
      expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(mail) }, null)).status).toBe(200);
      state.sent.length = 0;
      state.notices.length = 0;
      return id;
    };

    it("counts a vote on one role for that role alone", async () => {
      const id = await forBoth("gc-two-roles@example.test");
      expect((await vote(id, "up", MOD.id, {}, gate)).status).toBe(200);
      expect((await vote(id, "down", FOUNDER.id, {}, second)).status).toBe(200);
      const read = (await cards(FOUNDER.id)).body.cards[id];
      expect(votesForRole(read, gate)).toMatchObject({ up: 1, down: 0, mine: "none" });
      expect(votesForRole(read, second)).toMatchObject({ up: 0, down: 1, mine: "down" });
      expect(votesForRole(read, gate)!.rank).toBeGreaterThan(votesForRole(read, second)!.rank);
      // The same person may vote each role differently, and each stays its own.
      expect((await vote(id, "down", MOD.id, {}, second)).status).toBe(200);
      const again = (await cards(MOD.id)).body.cards[id];
      expect(votesForRole(again, gate)!.mine).toBe("up");
      expect(votesForRole(again, second)!.mine).toBe("down");
    });

    it("a card that stands once adds up its roles' votes, and a vote from before is counted once", async () => {
      const id = await forBoth("gc-added-up@example.test");
      const across = async (as: string) => votesAcross((await cards(as)).body.cards[id], [gate, second]);
      expect((await vote(id, "up", FOUNDER.id, {}, gate)).status).toBe(200);
      expect(await across(FOUNDER.id)).toEqual({ up: 1, down: 0, mine: null });
      expect((await vote(id, "up", FOUNDER.id, {}, second)).status).toBe(200);
      expect(await across(FOUNDER.id)).toEqual({ up: 2, down: 0, mine: "up" });
      // With only votes by role the roles say it all, and no sum is sent.
      expect((await cards(FOUNDER.id)).body.cards[id]).not.toHaveProperty("sum");
      // A vote from before stands on both roles beside the founder's two: three in all, and never four.
      await q("INSERT INTO gate_card_votes (application_ref, user_id, vote, updated_at) VALUES (?, ?, 1, NOW(3))", [id, MOD.id]);
      expect(await across(FOUNDER.id)).toEqual({ up: 3, down: 0, mine: "up" });
      // A reader the totals are not served to gets no sum, and their own vote alone.
      expect((await cards(MOD.id)).body.cards[id]).not.toHaveProperty("sum");
      expect(await across(MOD.id)).toEqual({ up: 0, down: 0, mine: "up" });
    });

    it("refuses a role the application is not for, and a vote with no role on a card that names roles", async () => {
      const id = await forBoth("gc-wrong-role@example.test");
      expect((await vote(id, "up", MOD.id, {}, "gc-role-not-asked")).body).toMatchObject({ error: "role" });
      expect((await vote(id, "up", MOD.id, {}, "")).status).toBe(400);
      expect((await vote(id, "up", MOD.id, {}, "../bad")).status).toBe(400);
      expect(await q("SELECT id FROM gate_card_role_votes WHERE application_ref = ?", [id])).toEqual([]);
    });

    it("lets a vote from before count for every role until that person votes on a role, and keeps a none there", async () => {
      const id = await forBoth("gc-from-before@example.test");
      await q("INSERT INTO gate_card_votes (application_ref, user_id, vote, updated_at) VALUES (?, ?, 1, NOW(3))", [id, MOD.id]);
      let read = (await cards(FOUNDER.id)).body.cards[id];
      expect(votesForRole(read, gate)).toMatchObject({ up: 1 });
      expect(votesForRole(read, second)).toMatchObject({ up: 1 });
      // A vote on one role stands in front of it there, and only there.
      expect((await vote(id, "down", MOD.id, {}, gate)).status).toBe(200);
      read = (await cards(FOUNDER.id)).body.cards[id];
      expect(votesForRole(read, gate)).toMatchObject({ up: 0, down: 1 });
      expect(votesForRole(read, second)).toMatchObject({ up: 1, down: 0 });
      // None on a role is kept as a 0, so the vote from before does not come back there.
      expect((await vote(id, "none", MOD.id, {}, gate)).status).toBe(200);
      read = (await cards(FOUNDER.id)).body.cards[id];
      expect(votesForRole(read, gate)).toMatchObject({ up: 0, down: 0 });
      expect(await q("SELECT vote FROM gate_card_role_votes WHERE application_ref = ? AND role_id = ?", [id, gate])).toEqual([{ vote: 0 }]);
      // The vote from before itself is never moved or rewritten.
      expect(await q("SELECT vote FROM gate_card_votes WHERE application_ref = ?", [id])).toEqual([{ vote: 1 }]);
      // The history names the role each change was for.
      expect(await q("SELECT role_id, action FROM gate_card_vote_history WHERE application_ref = ? ORDER BY id", [id])).toEqual([
        { role_id: gate, action: "changed" },
        { role_id: gate, action: "withdrawn" },
      ]);
    });
  });

  it("only the onboarding team sees totals; another reader of the cards sees the order alone", async () => {
    const id = await confirmed("gc-totals@example.test");
    await vote(id, "up", FOUNDER.id);
    const team = await cards(FOUNDER.id);
    expect(team.body.totals).toBe(true);
    expect(votesForRole(team.body.cards[id], gate)).toMatchObject({ up: 1, down: 0, mine: "up" });
    const other = await cards(MOD.id);
    expect(other.body.totals).toBe(false);
    expect(votesForRole(other.body.cards[id], gate)!.rank).toBeGreaterThan(0);
    expect(other.body.cards[id]).not.toHaveProperty("up");
    expect(other.body.cards[id]).not.toHaveProperty("down");
    expect(JSON.stringify(other.body)).not.toMatch(/"(up|down)":/);
  });

  it("comments are people's notes: kept, signed with a first name, removed only by their writer, never emailed", async () => {
    const id = await confirmed("gc-notes@example.test");
    const c = await comment(id, "Warm on the call. Ask about the harvest dates.", MOD.id);
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect((await comment(id, "   ", MOD.id)).status).toBe(400);
    expect((await comment(id, "x".repeat(200_001), MOD.id)).status).toBe(400);
    const read = await call("GET", `/api/admin/gate-cards/${id}/comments`, undefined, FOUNDER.id);
    expect(read.body.comments).toEqual([{ id: c.body.id, by: "Mara", body: "Warm on the call. Ask about the harvest dates.", at: expect.any(String), mine: false, stage: "review" }]);
    expect((await cards(FOUNDER.id)).body.cards[id].comments).toBe(1);
    // Only the writer removes it.
    expect((await call("DELETE", `/api/admin/gate-cards/${id}/comments/${c.body.id}`, undefined, FOUNDER.id)).status).toBe(404);
    expect((await call("DELETE", `/api/admin/gate-cards/${id}/comments/${c.body.id}`, undefined, MOD.id)).status).toBe(200);
    expect(state.sent).toEqual([]);
    expect(state.notices).toEqual([]);
  });

  it("4b: each note says the step it was written at, read from the stamps already kept (the lead, 30 Nov 2026)", async () => {
    const id = await confirmed("gc-stage@example.test");
    const early = await comment(id, "Read it twice. Strong on the land.", MOD.id);
    const later = await comment(id, "References look warm.", MOD.id);
    // A test placing the notes and one stamp on a timeline, so each falls in a known step.
    const [[c]] = (await pool.query("SELECT stamped_at AS at FROM application_steps WHERE application_ref = ? AND kind = 'confirmed'", [id])) as any; // module-review-ok: a test reading its own fixture's stamp
    const at = (s: number) => new Date(new Date(c.at).getTime() + s * 1000);
    await q("UPDATE gate_card_comments SET created_at = ? WHERE id = ?", [at(10), early.body.id]);
    // The shortlist said yes at +20s: with no conversation before the final, References and proposal begins there.
    await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, actor_user_id, detail_json) VALUES (?, 'shortlist', 'yes-1', ?, ?, ?)", [id, at(20), MOD.id, JSON.stringify({ answer: "yes" })]);
    await q("UPDATE gate_card_comments SET created_at = ? WHERE id = ?", [at(30), later.body.id]);
    const read = await call("GET", `/api/admin/gate-cards/${id}/comments`, undefined, FOUNDER.id);
    const stageOf = new Map((read.body.comments as any[]).map((x) => [x.id, x.stage]));
    expect(stageOf.get(early.body.id)).toBe("review");
    expect(stageOf.get(later.body.id)).toBe("references");
  });

  // ── One applicant's timeline (the lead, 30 Nov 2026: "track every point of interaction in this process") ──

  const timeline = (ref: string, as: string) => call("GET", `/api/admin/gate-cards/${ref}/timeline`, undefined, as);
  const events = (body: any) => (body?.timeline?.entries ?? []).map((e: any) => e.event);

  it("the timeline tells the story in order, from what is recorded, with who did what", async () => {
    const id = await confirmed("gc-story@example.test", "Sol Story");
    // The team's first reply, as the path's own button sends it.
    expect((await call("POST", `/api/governance/applications/${id}/first-reply`, {}, FOUNDER.id)).status).toBe(200);
    await comment(id, "Warm, and clear about the books.", MOD.id);
    // A letter the post office recorded for this application, as it records one (no address or words read back).
    await q(
      "INSERT INTO comms_messages (id, idempotency_key, to_email, email_key, kind, origin, subject, status, skip_reason, created_at) VALUES (?, ?, ?, ?, 'essential', 'open_proposal.update', 'We have your proposal', 'skipped', 'not_configured', NOW(3))",
      [`m-${id}`, `open-proposal:${id}:update:first_reply`, "gc-story@example.test", "gc-story@example.test"],
    );
    const r = await timeline(id, FOUNDER.id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.timeline.first).toBe("Sol");
    const ev = events(r.body);
    expect(ev.slice(0, 2)).toEqual(["submitted", "confirmed"]);
    expect(ev).toEqual(expect.arrayContaining(["first_reply", "commented", "letter"]));
    const entries = r.body.timeline.entries as any[];
    expect(entries.find((e) => e.event === "first_reply")).toMatchObject({ actor: "person", by: "Fern" });
    expect(entries.find((e) => e.event === "commented")).toMatchObject({ actor: "person", by: "Mara" });
    expect(entries.find((e) => e.event === "letter")).toMatchObject({ letter: "first_reply", letterState: "not_sent", letterWhy: "not_set_up" });
    expect(entries.find((e) => e.event === "submitted")).toMatchObject({ actor: "applicant" });
    // In time order, to the second (some records keep whole seconds), and the letter after the reply that sent it.
    const secs = entries.map((e) => Math.floor(Date.parse(e.at) / 1000));
    expect([...secs].sort((a, b) => a - b)).toEqual(secs);
    expect(ev.indexOf("letter")).toBeGreaterThan(ev.indexOf("first_reply"));
    // Never the content: no comment's words, no address.
    const raw = JSON.stringify(r.body);
    expect(raw).not.toContain("Warm, and clear");
    expect(raw).not.toContain("gc-story@example.test");
  });

  it("THE WALK OF 30 NOV: with no conversation set, the story never says every conversation is written up; two letters in one second keep their order", async () => {
    const id = await confirmed("gc-walk@example.test", "Wren Walk");
    const interviews = await q("SELECT id FROM application_interviews WHERE application_ref = ?", [id]);
    // Two letters in the same second whose random ids sort against their order: the confirmation, then where it stands.
    await q("DELETE FROM comms_messages WHERE idempotency_key LIKE ?", [`open-proposal:${id}:%`]);
    for (const [mid, key] of [["m-zz", `open-proposal:${id}:confirm`], ["m-aa", `open-proposal:${id}:update:status`]] as const) {
      await q(
        "INSERT INTO comms_messages (id, idempotency_key, to_email, email_key, kind, origin, subject, status, skip_reason, created_at) VALUES (?, ?, ?, ?, 'essential', 'open_proposal.update', 'A letter', 'skipped', 'not_configured', '2026-11-30 09:00:00')",
        [`${mid}-${id}`, key, "gc-walk@example.test", "gc-walk@example.test"],
      );
    }
    const entries = (await timeline(id, FOUNDER.id)).body.timeline.entries as any[];
    const ev = entries.map((e) => e.event);
    if (interviews.length === 0) {
      expect(ev).toContain("no_conversations");
      expect(ev).not.toContain("conversations_done");
    } else {
      expect(ev).not.toContain("no_conversations");
    }
    expect(entries.filter((e) => e.event === "letter").map((e) => e.letter)).toEqual(["confirm", "status"]);
  });

  it("a decision names the person who decided it in the story (recorded from 30 Nov 2026 on)", async () => {
    const id = await confirmed("gc-story-decided@example.test", "Dana Decided");
    const out = await call("POST", `/api/governance/open-proposals/${id}/decline`, {}, FOUNDER.id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    const entries = (await timeline(id, MOD.id)).body.timeline.entries as any[];
    expect(entries.find((e) => e.event === "declined")).toMatchObject({ actor: "person", by: "Fern" });
    // The decider rides on the step's actor only, which clearing the review takes off.
    const [step] = await q("SELECT actor_user_id, detail_json FROM application_steps WHERE application_ref = ? AND kind = 'decided'", [id]);
    expect(step.actor_user_id).toBe(FOUNDER.id);
    expect(JSON.parse(step.detail_json)).toEqual({ how: "declined" });
  });

  it("who decided, who booked and who made an invitation again leave with an erased member, and all of them when the review is cleared", async () => {
    const id = await confirmed("gc-story-forget@example.test");
    const at = new Date();
    // The three kinds of step this change records, each naming a person as its actor.
    await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, actor_user_id, detail_json) VALUES (?, 'decided', '', ?, ?, ?), (?, 'booked', '1:1', ?, ?, ?), (?, 'reissued', '1', ?, ?, NULL)", [
      id, at, FOUNDER.id, JSON.stringify({ how: "declined" }),
      id, at, MOD.id, JSON.stringify({ position: 1, at: at.toISOString(), by: "team" }),
      id, at, MOD.id,
    ]);
    const actors = async () => (await q("SELECT kind, actor_user_id FROM application_steps WHERE application_ref = ? AND kind IN ('decided', 'booked', 'reissued') ORDER BY kind", [id])).map((r: any) => [r.kind, r.actor_user_id]);
    // An erased member: their name leaves the steps they took; nobody else's does.
    await forgetMemberReview(pool, MOD.id, new Date());
    expect(await actors()).toEqual([["booked", null], ["decided", FOUNDER.id], ["reissued", null]]);
    // No id rides in a detail either.
    const details = (await q("SELECT detail_json FROM application_steps WHERE application_ref = ? AND kind IN ('decided', 'booked')", [id])).map((r: any) => String(r.detail_json));
    for (const d of details) {
      expect(d).not.toContain(FOUNDER.id);
      expect(d).not.toContain(MOD.id);
    }
    // The review cleared: every actor goes.
    await clearReviewOf(pool, [id], new Date());
    expect(await actors()).toEqual([["booked", null], ["decided", null], ["reissued", null]]);
    // And the story then names nobody for them.
    const entries = (await timeline(id, FOUNDER.id)).body.timeline.entries as any[];
    for (const ev of ["declined", "conversation_booked", "invitation_remade"]) expect(entries.find((e) => e.event === ev)).toMatchObject({ by: null });
  });

  it("the timeline answers only the card's readers: an agent account, a plain member and a stranger get nothing", async () => {
    const id = await confirmed("gc-story-who@example.test");
    expect((await timeline(id, AGENT.id)).status).toBe(403);
    expect((await timeline(id, OUTSIDER.id)).status).toBe(403);
    expect((await call("GET", `/api/admin/gate-cards/${id}/timeline`, undefined, null)).status).toBe(401);
    expect((await timeline(id, MOD.id)).status).toBe(200);
    expect((await timeline("op-00000000000000000000", FOUNDER.id)).status).toBe(404);
  });

  it("a vote's direction stands in the timeline only for the onboarding team; another card reader sees no vote", async () => {
    const id = await confirmed("gc-story-votes@example.test");
    await vote(id, "up", MOD.id);
    const team = (await timeline(id, FOUNDER.id)).body.timeline.entries as any[];
    expect(team.find((e) => e.event === "voted")).toMatchObject({ by: "Mara", vote: "up" });
    const other = (await timeline(id, MOD.id)).body.timeline.entries as any[];
    expect(other.some((e) => e.event === "voted")).toBe(false);
  });

  it("nobody votes or comments on their own application, whichever spelling of its reference is used", async () => {
    const sa = "sa-gcownref00000001";
    await q(
      "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status, created_at, answers) VALUES (?, ?, ?, ?, '{}', REPEAT('0', 64), '2029-01-01 00:00:00', 'awaiting-holder', '2026-11-01 10:00:00', '{}')",
      [sa, MOD.id, MOD.id, JSON.stringify([gate])],
    );
    for (const ref of [sa, `sa-${sa}`]) {
      expect((await vote(ref, "up", MOD.id, {}, gate)).status, ref).toBe(403);
      expect((await comment(ref, "TEST: my own.", MOD.id)).status, ref).toBe(403);
    }
    // CONTROL: another reader of the cards votes on it.
    expect((await vote(sa, "up", FOUNDER.id, {}, gate)).status).toBe(200);
    // Gone again, so the cases after this one read only their own applications.
    await q("DELETE FROM gate_card_votes WHERE application_ref = ?", [sa]);
    await q("DELETE FROM seat_applications WHERE id = ?", [sa]);
  });

  it("a member's application tells its story too: who offered terms, the reply, and who put it to the village's vote", async () => {
    const sa = "sa-gcstory0000000001";
    const counterOffer = {
      revisions: [{ at: "2026-11-02T10:00:00.000Z", byId: FOUNDER.id, by: "Fern Oak", changes: [{ key: "term", from: "a season", to: "two seasons" }] }],
      replies: { term: { choice: "accept", note: "", rev: 1, at: "2026-11-03T10:00:00.000Z" } },
    };
    await q(
      "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status, created_at, answers) VALUES (?, ?, ?, '[]', '{}', REPEAT('0', 64), '2029-01-01 00:00:00', 'voting', '2026-11-01 10:00:00', ?)",
      [sa, OUTSIDER.id, OUTSIDER.id, JSON.stringify({ counterOffer })],
    );
    await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, actor_user_id) VALUES (?, 'to_village', '', '2026-11-04 10:00:00.000', ?)", [sa, FOUNDER.id]);
    const r = await timeline(sa, FOUNDER.id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const entries = r.body.timeline.entries as any[];
    expect(entries.map((e) => e.event)).toEqual(["submitted", "terms_offered", "terms_answered", "put_to_vote"]);
    expect(entries[0]).toMatchObject({ actor: "applicant" });
    expect(entries[1]).toMatchObject({ actor: "person", by: "Fern", n: 1 });
    expect(entries[3]).toMatchObject({ actor: "person", by: "Fern" });
  });

  it("ONE PERSON, BOTH DOORS (U9): the open proposal's story leads to the member's own application, and back, by the invitation they used", async () => {
    const id = await confirmed("gc-both-doors@example.test", "Bea Doors");
    const sa = "sa-gcbothdoors00000001";
    await q("INSERT INTO member_invites (id, token_hash, inviter_user_id, created_at, used_at, used_by_user_id) VALUES (?, REPEAT('a', 64), ?, '2026-11-05 10:00:00', '2026-11-06 10:00:00', ?)", [`inv-open-${id}`, FOUNDER.id, MOD.id]);
    await q(
      "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status, created_at) VALUES (?, ?, ?, '[]', '{}', REPEAT('0', 64), '2029-01-01 00:00:00', 'awaiting-holder', '2026-11-08 10:00:00')",
      [sa, MOD.id, MOD.id],
    );
    const open = (await timeline(id, FOUNDER.id)).body.timeline.entries as any[];
    expect(open.find((e) => e.event === "applied_as_member")).toMatchObject({ other: sa, actor: "applicant" });
    const member = (await timeline(sa, FOUNDER.id)).body.timeline.entries as any[];
    expect(member.map((e) => e.event)).toEqual(["came_by_proposal", "submitted"]);
    expect(member.find((e) => e.event === "came_by_proposal")).toMatchObject({ other: id, at: "2026-11-06T10:00:00.000Z" });
    // Somebody who came by no proposal has no such line.
    await q(
      "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status, created_at) VALUES ('sa-gcnoproposal000001', ?, ?, '[]', '{}', REPEAT('0', 64), '2029-01-01 00:00:00', 'awaiting-holder', '2026-11-08 10:00:00')",
      [OUTSIDER.id, OUTSIDER.id],
    );
    const other = (await timeline("sa-gcnoproposal000001", FOUNDER.id)).body.timeline.entries as any[];
    expect(other.some((e) => e.event === "came_by_proposal")).toBe(false);
  });

  it("U8: a seat adopted with a later start stands in the story on the day it began; a seating renewed from before does not", async () => {
    const sa = "sa-gcseatbegan0000001";
    await q(
      "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status, created_at, decided_at, adopted_ref) VALUES (?, ?, ?, '[]', '{}', REPEAT('0', 64), '2029-01-01 00:00:00', 'adopted', '2026-11-10 10:00:00', '2026-11-12 10:00:00', ?)",
      [sa, OUTSIDER.id, OUTSIDER.id, FOUNDER.id],
    );
    await q("INSERT INTO org_role_assignments (id, org_role_id, user_id, holder_key, started_at, application_id) VALUES ('ora-gc-began', ?, ?, ?, '2026-12-01 00:00:00', ?)", [gate, OUTSIDER.id, `${OUTSIDER.id}:began`, sa]);
    await q("INSERT INTO org_role_assignments (id, org_role_id, user_id, holder_key, started_at, application_id) VALUES ('ora-gc-renewed', ?, ?, ?, '2026-01-01 00:00:00', ?)", [gate, OUTSIDER.id, `${OUTSIDER.id}:renewed`, sa]);
    const entries = (await timeline(sa, FOUNDER.id)).body.timeline.entries as any[];
    expect(entries.map((e) => e.event)).toEqual(["submitted", "adopted", "seat_began"]);
    expect(entries[2]).toMatchObject({ at: "2026-12-01T00:00:00.000Z", role: "Lead Steward", actor: "applicant" });
  });

  it("U12: the cards read carries when each application last took a step, for the waiting filter, and nothing of the step", async () => {
    const id = await confirmed("gc-last-step@example.test");
    const steps = await q("SELECT MAX(stamped_at) AS at FROM application_steps WHERE application_ref = ?", [id]);
    const read = await cards(MOD.id);
    expect(read.status).toBe(200);
    expect(read.body.lastStep[id]).toBe(new Date(steps[0].at).toISOString());
    expect(Object.values(read.body.lastStep).every((v) => typeof v === "string")).toBe(true);
  });

  it("WRITE TO <NAME> (the lead, 30 Nov 2026): a holder writes in their own words, the post office sends it once, and the story says who wrote, never what", async () => {
    const id = await confirmed("gc-write@example.test", "Wren Write");
    const write = (body: unknown, as: string | null) => call("POST", `/api/governance/applications/${id}/write`, body, as);
    const letter = { subject: "A question about your proposal", body: "PRIVATE-LETTER-WORDS Could you say more about the books?", nonce: "nonce-write-0001" };
    state.sent.length = 0;
    // Who may: the power to fill roles here (or the welcoming role). A reader of the desk who holds neither may not; nor a stranger, nor an agent.
    expect((await write(letter, MOD.id)).status).toBe(403);
    expect((await write(letter, OUTSIDER.id)).status).toBe(403);
    expect((await write(letter, AGENT.id)).status).toBe(403);
    expect((await write(letter, null)).status).toBe(401);
    expect(state.sent).toEqual([]);
    // A press that is not a letter says which part is missing, and sends nothing.
    expect((await write({ ...letter, subject: "" }, FOUNDER.id)).body.error).toBe("subject");
    expect((await write({ ...letter, body: " " }, FOUNDER.id)).body.error).toBe("body");
    expect((await write({ ...letter, nonce: "x" }, FOUNDER.id)).body.error).toBe("nonce");
    expect(state.sent).toEqual([]);

    const out = await write(letter, FOUNDER.id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    expect(out.body).toMatchObject({ success: true, again: false });
    expect(state.sent).toHaveLength(1);
    const mail = state.sent[0];
    expect(mail.idempotencyKey).toBe(`open-proposal:${id}:personal:nonce-write-0001`);
    expect(mail.to.email).toBe("gc-write@example.test");
    expect(mail.subject).toBe("A question about your proposal");
    expect(mail.text).toContain("Could you say more about the books?");
    expect(mail.text).toContain("Fern");
    // The same letter pressed again is written once: the same key, so the post office sends nothing twice.
    const again = await write(letter, FOUNDER.id);
    expect(again.body).toMatchObject({ again: true });
    expect(state.sent.map((m) => m.idempotencyKey)).toEqual([mail.idempotencyKey, mail.idempotencyKey]);
    expect(await q("SELECT kind, subject, actor_user_id, detail_json FROM application_steps WHERE application_ref = ? AND kind = 'wrote'", [id])).toEqual([{ kind: "wrote", subject: "nonce-write-0001", actor_user_id: FOUNDER.id, detail_json: null }]);

    const story = (await timeline(id, MOD.id)).body.timeline;
    expect(story.entries.find((e: any) => e.event === "wrote_letter")).toMatchObject({ actor: "person", by: "Fern" });
    expect(JSON.stringify(story)).not.toContain("PRIVATE-LETTER-WORDS");
  });

  it("refuses a card that is not there", async () => {
    expect((await vote("op-00000000000000000000", "up", FOUNDER.id)).status).toBe(404);
    expect((await vote("not-a-ref", "up", FOUNDER.id)).status).toBe(404);
  });

  it("U3: the story keeps each change to a vote (cast, changed, taken off) for the team, and a pressed-again vote adds nothing", async () => {
    const id = await confirmed("gc-vote-history@example.test");
    await vote(id, "up", MOD.id);
    await vote(id, "up", MOD.id);
    await vote(id, "down", MOD.id);
    await vote(id, "none", MOD.id);
    await vote(id, "none", MOD.id);
    expect(await q("SELECT action, vote FROM gate_card_vote_history WHERE application_ref = ? ORDER BY id", [id])).toEqual([
      { action: "cast", vote: 1 },
      { action: "changed", vote: -1 },
      { action: "withdrawn", vote: null },
    ]);
    const team = ((await timeline(id, FOUNDER.id)).body.timeline.entries as any[]).filter((e) => /vot/.test(e.event));
    expect(team.map((e) => [e.event, e.by, e.vote ?? null])).toEqual([
      ["voted", "Mara", "up"],
      ["vote_changed", "Mara", "down"],
      ["vote_withdrawn", "Mara", null],
    ]);
    // Another card reader still sees no vote at all.
    const other = (await timeline(id, MOD.id)).body.timeline.entries as any[];
    expect(other.some((e) => /vot/.test(e.event))).toBe(false);
  });

  it("U4: a removed comment says who removed it and when, never its words", async () => {
    const id = await confirmed("gc-removed@example.test");
    const made = await comment(id, "Words that go.", MOD.id);
    expect(made.status).toBe(200);
    const cid = made.body.comment?.id ?? made.body.id;
    expect((await call("DELETE", `/api/admin/gate-cards/${id}/comments/${cid}`, undefined, MOD.id)).status).toBe(200);
    expect(await q("SELECT kind, removed_by FROM application_removals WHERE application_ref = ?", [id])).toEqual([{ kind: "comment", removed_by: MOD.id }]);
    const entries = (await timeline(id, MOD.id)).body.timeline.entries as any[];
    expect(entries.find((e) => e.event === "comment_removed")).toMatchObject({ by: "Mara", actor: "person" });
    expect(JSON.stringify(entries)).not.toContain("Words that go");
  });

  it("U3 and U4: the vote history and the removals go with the application's review, and with a member who is erased", async () => {
    const id = await confirmed("gc-history-gone@example.test");
    await vote(id, "up", MOD.id);
    await vote(id, "up", FOUNDER.id);
    const c = await comment(id, "To remove.", MOD.id);
    await call("DELETE", `/api/admin/gate-cards/${id}/comments/${c.body.comment?.id ?? c.body.id}`, undefined, MOD.id);
    const f = await comment(id, "Also to remove.", FOUNDER.id);
    await call("DELETE", `/api/admin/gate-cards/${id}/comments/${f.body.comment?.id ?? f.body.id}`, undefined, FOUNDER.id);
    await forgetMemberReview(pool, MOD.id, new Date());
    expect(await q("SELECT user_id FROM gate_card_vote_history WHERE application_ref = ?", [id])).toEqual([{ user_id: FOUNDER.id }]);
    expect(await q("SELECT removed_by FROM application_removals WHERE application_ref = ?", [id])).toEqual([{ removed_by: FOUNDER.id }]);
    await clearReviewOf(pool, [id], new Date());
    expect(await q("SELECT id FROM gate_card_vote_history WHERE application_ref = ?", [id])).toEqual([]);
    expect(await q("SELECT id FROM application_removals WHERE application_ref = ?", [id])).toEqual([]);
  });

  it("votes and comments go with the application's review, and with a member who is erased", async () => {
    const id = await confirmed("gc-gone@example.test");
    await vote(id, "up", MOD.id);
    await comment(id, "A note.", MOD.id);
    await vote(id, "up", FOUNDER.id);
    await forgetMemberReview(pool, MOD.id, new Date());
    expect(await q("SELECT user_id FROM gate_card_role_votes WHERE application_ref = ?", [id])).toEqual([{ user_id: FOUNDER.id }]);
    expect(await q("SELECT id FROM gate_card_comments WHERE application_ref = ?", [id])).toEqual([]);
    await comment(id, "Another.", FOUNDER.id);
    await clearReviewOf(pool, [id], new Date());
    expect(await q("SELECT id FROM gate_card_role_votes WHERE application_ref = ?", [id])).toEqual([]);
    expect(await q("SELECT id FROM gate_card_comments WHERE application_ref = ?", [id])).toEqual([]);
  });

  it("THE INBOUND TABS (the lead, 30 Nov 2026): forms by tab with the same tools; Investors for admins and founders only", async () => {
    const add = (id: string, type: string, status: string, userId: string | null, name: string) =>
      q("INSERT INTO submissions (id, type, status, data, user_id, user_name, submitted_at) VALUES (?, ?, ?, ?, ?, ?, '2026-11-20 10:00:00')", [id, type, status, JSON.stringify({ name, email: `${id}@example.test` }), userId, null]);
    await add("1764000000001-qaaaa", "contact", "new", OUTSIDER.id, "Quinn Ask");
    await add("1764000000002-qbbbb", "visit-inquiry", "declined", null, "Gone Away");
    await add("1764000000003-jcccc", "membership-508", "in-conversation", OUTSIDER.id, "Jo Join");
    await add("1764000000004-idddd", "investor-interest", "reviewing", null, "Ivy Invest");
    await q("UPDATE users SET role = 'founder' WHERE id = ?", [FOUNDER.id]);
    try {
      // The board's reader who is not an admin: Questions and Joining, never Investors.
      const mod = await call("GET", "/api/admin/gate-cards/inbound", undefined, MOD.id);
      expect(mod.status).toBe(200);
      expect(Object.keys(mod.body.tabs).sort()).toEqual(["joining", "questions"]);
      // The desk's reader holds the power the move route asks, so the board offers moves.
      expect(mod.body.mayMove).toBe(true);
      // The forms desk is an admin's or a founder's: the board does not send this reader to a page that refuses them.
      expect(mod.body.mayOpen).toBe(false);
      // A declined form has left the board; a card carries no contact details.
      expect(mod.body.tabs.questions).toEqual([{ ref: "sub-1764000000001-qaaaa", id: "1764000000001-qaaaa", type: "contact", name: "Quinn Ask", arrived: "2026-11-20T10:00:00.000Z", status: "new", member: true, next: "reviewing", toldOnNext: true }]);
      expect(JSON.stringify(mod.body)).not.toContain("@example.test");
      // Accepting a membership letter admits a member: never a move from the board.
      expect(mod.body.tabs.joining[0]).toMatchObject({ ref: "sub-1764000000003-jcccc", next: null, toldOnNext: false });
      // A founder (a person) reads Investors too; an agent reads none.
      const founder = await call("GET", "/api/admin/gate-cards/inbound", undefined, FOUNDER.id);
      expect(founder.body.tabs.investors.map((c: any) => c.ref)).toEqual(["sub-1764000000004-idddd"]);
      expect(founder.body).toMatchObject({ mayMove: true, mayOpen: true });
      // How each investor reached the village, so "Let them in" is offered only where a key would open the page (the
      // lead, 2 Dec 2026): an address nobody proved, one the entrance proved, and an account. Only on investor interest.
      expect(founder.body.tabs.investors[0].reached).toBe("unproven");
      await q("INSERT INTO submissions (id, type, status, data, user_id, user_name, submitted_at) VALUES (?, 'investor-interest', 'new', ?, NULL, NULL, '2026-11-21 10:00:00')", ["1764000000006-ieeee", JSON.stringify({ name: "Paz Proven", identity: "visitor", provenEmail: "paz@example.test" })]);
      await add("1764000000007-iffff", "investor-interest", "new", OUTSIDER.id, "Ola Account");
      const reached = (await call("GET", "/api/admin/gate-cards/inbound", undefined, FOUNDER.id)).body.tabs.investors.map((c: any) => [c.name, c.reached]);
      expect(Object.fromEntries(reached)).toEqual({ "Ivy Invest": "unproven", "Paz Proven": "proven", "Ola Account": "account" });
      expect("reached" in founder.body.tabs.questions[0]).toBe(false);
      await q("DELETE FROM submissions WHERE id IN ('1764000000006-ieeee', '1764000000007-iffff')");
      // A form that is one of Sera's tasks carries its task id, so a reason kept on the card is told to Sera as the
      // forms desk tells it (FormActs.tsx); never the form's words or address. A form with none carries none.
      await q("INSERT INTO submissions (id, type, status, data, user_id, user_name, submitted_at) VALUES (?, 'contact', 'new', ?, NULL, NULL, '2026-11-22 10:00:00')", ["1764000000008-qgggg", JSON.stringify({ name: "Sid Sera", email: "sid@example.test", seraTaskId: "st-0451" })]);
      const withTask = (await call("GET", "/api/admin/gate-cards/inbound", undefined, MOD.id)).body.tabs.questions;
      expect(Object.fromEntries(withTask.map((c: any) => [c.name, c.seraTaskId ?? null]))).toEqual({ "Quinn Ask": null, "Sid Sera": "st-0451" });
      expect(JSON.stringify(withTask)).not.toContain("@example.test");
      await q("DELETE FROM submissions WHERE id = '1764000000008-qgggg'");
      expect((await call("GET", "/api/admin/gate-cards/inbound", undefined, AGENT.id)).status).toBe(403);
      expect((await call("GET", "/api/admin/gate-cards/inbound", undefined, OUTSIDER.id)).status).toBe(403);

      // The same tools: a vote, a comment and the story on a form's card.
      expect((await vote("sub-1764000000001-qaaaa", "up", MOD.id)).status).toBe(200);
      expect((await comment("sub-1764000000001-qaaaa", "Worth a call.", MOD.id)).status).toBe(200);
      expect((await cards(MOD.id)).body.cards["sub-1764000000001-qaaaa"]).toMatchObject({ rank: 1, comments: 1 });
      const story = await call("GET", "/api/admin/gate-cards/sub-1764000000001-qaaaa/timeline", undefined, FOUNDER.id);
      expect(story.status).toBe(200);
      expect(story.body.timeline.first).toBe("Quinn");
      expect(story.body.timeline.entries.map((e: any) => e.event)).toEqual(["submitted", "voted", "commented"]);
      // Nobody votes on a form they sent themselves; a form that is not there is not a card.
      expect((await vote("sub-1764000000003-jcccc", "up", OUTSIDER.id)).status).toBe(403);
      expect((await vote("sub-1764000000009-zzzzz", "up", MOD.id)).status).toBe(404);

      // An investor's card is nobody's but the admins' and founders': no vote, comment, story or rank for anyone else.
      expect((await vote("sub-1764000000004-idddd", "up", FOUNDER.id)).status).toBe(200);
      expect((await vote("sub-1764000000004-idddd", "up", MOD.id)).status).toBe(404);
      expect((await comment("sub-1764000000004-idddd", "A note.", MOD.id)).status).toBe(404);
      expect((await call("GET", "/api/admin/gate-cards/sub-1764000000004-idddd/comments", undefined, MOD.id)).status).toBe(404);
      expect((await call("GET", "/api/admin/gate-cards/sub-1764000000004-idddd/timeline", undefined, MOD.id)).status).toBe(404);
      expect((await cards(MOD.id)).body.cards["sub-1764000000004-idddd"]).toBeUndefined();
      expect((await cards(FOUNDER.id)).body.cards["sub-1764000000004-idddd"]).toMatchObject({ rank: 1 });
    } finally {
      await q("UPDATE users SET role = 'member' WHERE id = ?", [FOUNDER.id]);
    }
  });
});
