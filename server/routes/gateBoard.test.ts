/**
 * THE GATE BOARD'S STATUS LINE, STAMPS AND ARCHIVE (the lead, 11 Dec 2026; shared/gateBoard.ts), over real HTTP and the
 * S5 scratch schema.
 *
 * Pinned, each with the reason:
 *   - the cards read carries each card's latest step by kind, and the desk's stage says the next act and who it waits on
 *   - a decided proposal is served with its outcome, who decided, and its letter: waiting until the post office has
 *     sent it, sent once it has (the stamp waits on the letter)
 *   - Remove ARCHIVES: decided cards only, only for whoever may decide, never through the connector, and nothing else
 *     moves (the proposal, its steps and its letters stay whole); archived: false brings it back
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
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[gateBoard] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
/** On the onboarding team: holds the power to place people in roles. */
const FOUNDER = person("u-gb-founder", "Fern Oak");
/** Reads the desk (intake.moderate) and is not on the onboarding team. */
const MOD = person("u-gb-mod", "Mara Moss");
/** A member who may not read the desk. */
const OUTSIDER = person("u-gb-out", "Olly Out");
/** An agent ACCOUNT holding the desk's power. */
const AGENT = person("u-gb-agent", "Helper Bot");

describe.skipIf(!configured)("the Gate board's status line, stamps and archive, on a real schema", () => {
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
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-gb', 'Core Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "gb-role-lead", name: "Lead Steward", seats: 1, circleId: "c-gb", aim: "Hold the money." });
    second = await createOrgRole(pool, { id: "gb-role-garden", name: "Garden Keeper", seats: 1, circleId: "c-gb", aim: "Tend the beds." });

    const app = express();
    app.use(express.json());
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

  const decidedRead = (as: string) => call("GET", "/api/admin/gate-cards/decided", undefined, as);
  const archive = (refs: unknown, archived: boolean, as: string, headers: Record<string, string> = {}) => call("POST", "/api/admin/gate-cards/archive", { refs, archived }, as, headers);
  /** A decision as the decide routes leave it: the status, the time, and the decided step with who pressed. */
  const decide = async (id: string, status: "adopted" | "declined" | "withdrawn", actor: string | null) => {
    await q("UPDATE open_role_proposals SET status = ?, decided_at = NOW() WHERE id = ?", [status, id]);
    await q("INSERT INTO application_steps (application_ref, kind, subject, actor_user_id, detail_json) VALUES (?, 'decided', '', ?, ?)", [id, actor, JSON.stringify({ how: status, ...(actor ? {} : { byApplicant: true }) })]);
  };
  const posted = (key: string, status: string) =>
    q("INSERT INTO comms_messages (id, idempotency_key, to_email, email_key, kind, origin, subject, status) VALUES (?, ?, 'a@example.test', 'a@example.test', 'essential', 'open_proposal.declined', 'S', ?)", [`m-${key.slice(-24)}-${status}`, key, status]);

  it("the cards read carries each card's latest step, and the desk says the next act and who it waits on", async () => {
    const id = await confirmed("gb-latest@example.test");
    const read = await call("GET", "/api/admin/gate-cards", undefined, FOUNDER.id);
    expect(read.status).toBe(200);
    // The last step stamped (a confirmation stamps "confirmed", then "consent" where the circle is asked at once).
    const [last] = await q("SELECT kind FROM application_steps WHERE application_ref = ? AND kind NOT IN ('stage_mail', 'cleared') ORDER BY id DESC LIMIT 1", [id]);
    expect(read.body.latest[id]).toEqual({ kind: last.kind, at: expect.any(String) });
    expect(["confirmed", "consent"]).toContain(last.kind);
    const desk = await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id);
    const row = desk.body.proposals.find((p: any) => p.id === id);
    expect(row.stage).toMatchObject({ primary: "first_reply", waits: "team" });
  });

  it("the desk says the day the role's review opens, or opened, and how many conversations there are", async () => {
    const id = await confirmed("gb-window@example.test", "Wim Window");
    const stage = async () => (await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id)).body.proposals.find((p: any) => p.id === id).stage;
    // No role of theirs names a day, and this one names no conversations: our review's yes would send it to the circle.
    expect(await stage()).toMatchObject({ opens: null, talks: 0, waits: "team" });
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const closesOn = (d: string) => q("UPDATE application_steps SET detail_json = JSON_SET(detail_json, '$.applyBy', ?) WHERE application_ref = ? AND kind = 'confirmed'", [d, id]);
    // Still to come (a week after applications close, ruling 17): the act is there, and nothing waits on the team yet.
    await closesOn(day(10));
    const ahead = await stage();
    expect(ahead).toMatchObject({ waits: "day", primary: "first_reply" });
    expect(Date.parse(ahead.opens)).toBeGreaterThan(Date.now());
    // Opened: the day stays on the card, because the days it has waited are counted from it.
    await closesOn(day(-30));
    const past = await stage();
    expect(past.waits).toBe("team");
    expect(past.opens.slice(0, 10)).toBe(day(-23));
  });

  it("a decided proposal is served with its stamp, who decided, and a letter that is waiting until it is sent", async () => {
    const no = await confirmed("gb-declined@example.test", "Dana Declined");
    const left = await confirmed("gb-withdrawn@example.test", "Wes Withdrew");
    const open = await confirmed("gb-open@example.test", "Otto Open");
    await decide(no, "declined", FOUNDER.id);
    await decide(left, "withdrawn", null);
    const r = await decidedRead(MOD.id);
    expect(r.status).toBe(200);
    const byRef = new Map<string, any>(r.body.cards.map((c: any) => [c.ref, c]));
    expect(byRef.has(open)).toBe(false);
    expect(byRef.get(no)).toMatchObject({ name: "Dana Declined", outcome: "declined", decidedBy: "Fern", letter: "waiting", archived: null, decidedAt: expect.any(String) });
    expect(byRef.get(left)).toMatchObject({ outcome: "withdrawn", decidedBy: "applicant", letter: "waiting" });
    // A letter that did not go keeps it waiting; one that went stamps it.
    await posted(`open-proposal:${no}:declined`, "failed");
    expect((await decidedRead(MOD.id)).body.cards.find((c: any) => c.ref === no).letter).toBe("waiting");
    await posted(`open-proposal:${left}:update:withdrawn`, "sent");
    expect((await decidedRead(MOD.id)).body.cards.find((c: any) => c.ref === left).letter).toBe("sent");
    // A member who may not read the desk reads none of it.
    expect((await decidedRead(OUTSIDER.id)).status).toBe(403);
    expect((await decidedRead(AGENT.id)).status).toBe(403);
    // Only a decider is told they may remove.
    expect((await decidedRead(FOUNDER.id)).body.mayRemove).toBe(true);
    expect((await decidedRead(MOD.id)).body.mayRemove).toBe(false);
  });

  it("Remove archives decided cards only, for a decider only, keeps the whole record, and brings them back", async () => {
    const a = await confirmed("gb-arch-a@example.test", "Ava Archive");
    const b = await confirmed("gb-arch-b@example.test", "Bo Archive");
    const live = await confirmed("gb-arch-live@example.test", "Lou Live");
    await decide(a, "adopted", FOUNDER.id);
    await decide(b, "declined", FOUNDER.id);
    const record = async () => ({
      proposals: await q("SELECT id, status, name, email, decided_at FROM open_role_proposals WHERE id IN (?) ORDER BY id", [[a, b]]),
      steps: await q("SELECT application_ref, kind, actor_user_id FROM application_steps WHERE application_ref IN (?) ORDER BY id", [[a, b]]),
    });
    const before = await record();
    // Not a decider: refused. Through the connector: refused. A card still in review: refused. Nonsense: refused.
    expect(await archive([a], true, MOD.id)).toMatchObject({ status: 403, body: { error: "not_a_decider" } });
    expect((await archive([a], true, FOUNDER.id, { "x-village-connector": "1" })).status).toBe(403);
    expect(await archive([a, live], true, FOUNDER.id)).toMatchObject({ status: 409, body: { error: "not_decided" } });
    expect((await archive(["../x"], true, FOUNDER.id)).status).toBe(400);
    expect((await archive([], true, FOUNDER.id)).status).toBe(400);
    expect((await decidedRead(FOUNDER.id)).body.cards.filter((c: any) => c.archived)).toEqual([]);
    // Many at once.
    expect(await archive([a, b], true, FOUNDER.id)).toMatchObject({ status: 200, body: { success: true, archived: true, changed: [a, b] } });
    const after = (await decidedRead(FOUNDER.id)).body.cards;
    expect(after.find((c: any) => c.ref === a).archived).toEqual({ by: FOUNDER.id, at: expect.any(String) });
    expect(after.find((c: any) => c.ref === b).archived).not.toBeNull();
    // ARCHIVE, NEVER ERASURE: the proposal, its name and address, and its steps are exactly as they were.
    expect(await record()).toEqual(before);
    // Pressed twice: nothing changes the second time.
    expect((await archive([a], true, FOUNDER.id)).body.changed).toEqual([]);
    // Brought back.
    expect((await archive([a], false, FOUNDER.id)).body.changed).toEqual([a]);
    const back = (await decidedRead(FOUNDER.id)).body.cards;
    expect(back.find((c: any) => c.ref === a).archived).toBeNull();
    expect(back.find((c: any) => c.ref === b).archived).not.toBeNull();
  });

  /*
   * MOVE ON, DONE OFFLINE (the lead, 11 Dec 2026): straight to Agreement, the steps before recorded as done offline, with
   * who and when, and NOTHING sent. The decision stays its own press and sends its own letter.
   */
  const move = (id: string, as: string, to: unknown = "agreement") => call("POST", `/api/governance/open-proposals/${id}/move-offline`, { to }, as);
  const moveBack = (id: string, as: string) => call("POST", `/api/governance/open-proposals/${id}/move-offline/undo`, {}, as);
  const deskRow = async (id: string) => (await call("GET", "/api/admin/open-proposals", undefined, FOUNDER.id)).body.proposals.find((p: any) => p.id === id);

  it("moves a proposal straight to Agreement offline: recorded with who, nothing sent, and the decision still its own press", async () => {
    const id = await confirmed("gb-offline@example.test", "Sam Offline");
    const before = (await deskRow(id)).stage.key;
    expect(before).not.toBe("agreement");
    // Only whoever may decide; only to the decision.
    expect((await move(id, MOD.id)).status).toBe(403);
    expect((await move(id, FOUNDER.id, "references")).status).toBe(400);
    const r = await move(id, FOUNDER.id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ success: true, to: "agreement", sent: false });
    expect(r.body.skipped).toContain(before);
    // NOTHING SENT: no letter, no bell.
    expect(state.sent).toEqual([]);
    expect(state.notices).toEqual([]);
    const [step] = await q("SELECT actor_user_id, detail_json FROM application_steps WHERE application_ref = ? AND kind = 'offline_to'", [id]);
    expect(step.actor_user_id).toBe(FOUNDER.id);
    expect(JSON.parse(step.detail_json)).toMatchObject({ to: "agreement", from: before, skipped: r.body.skipped });
    // The desk: at Agreement, moved, waiting on the team (never the circle).
    // `jumpedFrom`: the one column a drag back may land on (the lead, 11 Dec 2026: drag to any column).
    expect((await deskRow(id)).stage).toMatchObject({ key: "agreement", jumped: true, jumpedFrom: before, waits: "team", primary: "decide" });
    expect((await move(id, FOUNDER.id)).status).toBe(409);
    // The decide panel names no skipped step: they were done offline.
    const page = await call("GET", `/api/governance/open-proposals/${id}`, undefined, FOUNDER.id);
    expect(page.body.proposal.beforeAdopt.skipped).toEqual([]);
    // The decision is its own press, with no "accept anyway" tick, and its letter goes.
    const adopted = await call("POST", `/api/governance/open-proposals/${id}/adopt`, {}, FOUNDER.id);
    expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
    expect(state.sent.map((m) => m.origin)).toContain("open_proposal.adopted");
    // Decided: no offline move either way.
    expect((await moveBack(id, FOUNDER.id)).status).toBe(409);
  });

  it("Back undoes an offline move, sends nothing, and lets the Agreement letter go again later", async () => {
    const id = await confirmed("gb-offline-back@example.test", "Bea Back");
    const before = (await deskRow(id)).stage.key;
    expect((await moveBack(id, FOUNDER.id)).body.error).toBe("not_moved");
    expect((await move(id, FOUNDER.id)).status).toBe(200);
    expect(await q("SELECT subject FROM application_steps WHERE application_ref = ? AND kind = 'stage_mail'", [id])).toEqual([{ subject: "agreement:0" }]);
    expect((await moveBack(id, MOD.id)).status).toBe(403);
    const r = await moveBack(id, FOUNDER.id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ back: true, sent: false });
    expect(state.sent).toEqual([]);
    const row = await deskRow(id);
    expect(row.stage.key).toBe(before);
    expect(row.stage.jumped).toBeUndefined();
    expect(await q("SELECT subject FROM application_steps WHERE application_ref = ? AND kind = 'stage_mail'", [id])).toEqual([]);
    // Both kept on the record, in order.
    expect((await q("SELECT kind FROM application_steps WHERE application_ref = ? AND kind LIKE 'offline%' ORDER BY id", [id])).map((x: any) => x.kind)).toEqual(["offline_to", "offline_undo"]);
    const story = await call("GET", `/api/admin/gate-cards/${id}/timeline`, undefined, FOUNDER.id);
    expect(story.body.timeline.entries.filter((e: any) => e.event === "moved_offline" || e.event === "offline_undone").map((e: any) => [e.event, e.by])).toEqual([["moved_offline", "Fern"], ["offline_undone", "Fern"]]);
  });
});
