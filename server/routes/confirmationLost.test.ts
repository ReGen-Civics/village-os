/**
 * A CONFIRMATION LETTER THAT WENT AND WAS THEN LOST (shared/confirmationLetter.ts), over real HTTP, the real delivery-report
 * path and the scratch schema.
 *
 *   - the people who take applications through their steps hear it once for an application, whatever is reported after
 *   - no notice and no line says a name, an address or an answer; an application nobody may open has no reference either
 *   - an address that answered, a letter still on its way, a rehearsal and any other letter raise nothing
 *   - nothing is kept longer: the 48 hours stand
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
import { insertMessage, storeProviderEvent } from "../repos/commsMessages";
import { emailKeyOf } from "../../shared/comms/address";
import { insertNotification } from "../lib/notify";
import { processStoredReport } from "../lib/comms/webhook";
import { tidyOpenProposals, register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[confirmationLost] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01", endsOn: "2037-03-20" };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2037-01-01" };
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.test` });
/** On the onboarding team: holds the power to place people in roles. */
const FOUNDER = person("u-gc-founder", "Fern Oak");
/** Reads the desk (intake.moderate) and is not on the onboarding team. */
const MOD = person("u-gc-mod", "Mara Moss");
/** Places people in roles, and does not read the desk. */
const SEATER = person("u-gc-seater", "Sage Reed");
/** A member who may not read the desk. */
const OUTSIDER = person("u-gc-out", "Olly Out");
/** An agent ACCOUNT holding the desk's power. */
const AGENT = person("u-gc-agent", "Helper Bot");

describe.skipIf(!configured)("a confirmation letter that was lost, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  let second = "";

  const state = {
    viewer: null as string | null,
    sent: [] as OutgoingEmail[],
    answer: "sent" as PostResult["status"],
    admins: [] as Array<{ type: string; title: string; dedupeKey: string; link?: string }>,
    seated: [FOUNDER.id, SEATER.id],
  };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  /** The post office's row for one email that went, as a report finds it. */
  const ledger = async (email: OutgoingEmail) => {
    const id = `m-${++rows}`;
    const to = String(email.to.email);
    await insertMessage(pool, { id, idempotencyKey: email.idempotencyKey, contactId: null, userId: null, toEmail: to, emailKey: emailKeyOf(to), kind: "essential", origin: email.origin, subject: email.subject, templateKey: null, templateVersion: null, journeyKey: null, stepKey: null, enrollmentId: null, letterId: null, bodyHtml: null, bodyText: null, attachments: null, replyTo: null, status: "queued", skipReason: null, sendAfter: null, expiresAt: null } as any);
    await q("UPDATE comms_messages SET status = ?, provider_message_id = ?, sent_at = ?, created_at = NOW() + INTERVAL ? SECOND WHERE id = ?", [state.answer, `prov-${id}`, state.answer === "failed" ? null : new Date(), rows, id]);
    return id;
  };
  let rows = 0;
  let reports = 0;
  /** One report from the provider about the last email with this key's application, stored and applied as the webhook does. */
  const report = async (type: string, key: string, data: Record<string, unknown> = {}) => {
    const [m] = await q("SELECT provider_message_id FROM comms_messages WHERE idempotency_key LIKE ? ORDER BY created_at DESC LIMIT 1", [`${key}%`]);
    const id = `svix-${++reports}`;
    await storeProviderEvent(pool, { id, type, providerMessageId: m.provider_message_id, messageId: null, payload: { type, data: { email_id: m.provider_message_id, ...data } } });
    return processStoredReport(pool, id);
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const users = usersRepo(pool);
    for (const p of [FOUNDER, SEATER, MOD, OUTSIDER, AGENT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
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
        await ledger(email);
        return { status: state.answer } as PostResult;
      },
      governanceLifecycle: () => "public",
      notify: async (n: any) => {
        return insertNotification({ pool, memberById: async () => null, sendEmail: async () => ({ sent: false }) as any, origin: () => ORIGIN, projectName: () => "Test Village", isPresent: () => true }, n);
      },
      notifyAdmins: async (type: string, title: string, dedupeKey: string, link?: string) => void state.admins.push({ type, title, dedupeKey, link }),
      members: usersRepo(pool),
      firstName: (name: string) => String(name ?? "").trim().split(/\s+/)[0] ?? "",
      liveHoldersOf: async (cap: string) => (cap === "org.seat" ? state.seated : cap === "intake.moderate" ? [FOUNDER.id, MOD.id] : []),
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
    state.admins.length = 0;
    state.answer = "sent";
    state.seated = [FOUNDER.id, SEATER.id];
    for (const t of ["notifications", "comms_messages", "comms_provider_events", "comms_suppressions", "open_role_proposals"]) await q(`DELETE FROM ${t}`);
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

  const NAME = "Rowan Field";
  const TO = "rowan.field@applicants.example.test";
  const apply = async () => {
    const before = state.sent.length;
    const r = await call("POST", "/api/open-proposals", { name: NAME, email: TO, locale: "en", roles: [{ roleId: gate, note: "I keep books.", commitmentPct: 50 }, { roleId: second, note: "I grow food.", commitmentPct: 50 }], why: "I want to hold the money well.", aim: "A clear budget." });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mail = state.sent[before];
    return { id: mail.idempotencyKey.split(":")[1], mail, key: mail.idempotencyKey };
  };
  const notices = () => q("SELECT user_id, title, body, link, dedupe_key, words FROM notifications WHERE type = 'application_unconfirmed' ORDER BY user_id");
  const board = async (as: string) => (await call("GET", "/api/admin/gate-cards", undefined, as)).body;
  const noPerson = (said: unknown) => {
    const text = JSON.stringify(said);
    for (const secret of [NAME, "Rowan", TO, "rowan.field", "I keep books", "A clear budget"]) expect(text).not.toContain(secret);
  };

  it("a bounce after we said sent tells the people who decide applications, once, by the roles alone", async () => {
    const { id, key } = await apply();
    expect(await notices()).toEqual([]);
    expect((await board(MOD.id)).unseen).toEqual([]);

    await report("email.bounced", key, { bounce: { type: "Permanent", message: `No such user ${TO}` } });
    const told = await notices();
    expect(told.map((n) => n.user_id)).toEqual([FOUNDER.id, SEATER.id]);
    expect(told[0].title).toBe("The confirmation email for an application did not arrive: Lead Steward, Garden Keeper");
    expect(told[0].words).not.toBeNull();
    // The board opens for a desk's reader; somebody who only seats people is given no door that would refuse them.
    expect(told.map((n) => n.link)).toEqual(["/admin?place=gate&view=board", null]);
    noPerson(told.map(({ dedupe_key: _k, ...said }) => said));
    expect(JSON.stringify(told.map((n) => [n.title, n.body, n.link, n.words]))).not.toContain(id);

    const read = await board(MOD.id);
    expect(read.unseen).toEqual([{ roles: ["Lead Steward", "Garden Keeper"], lost: "bounced", clearsAt: expect.any(String) }]);
    const [row] = await q("SELECT created_at FROM open_role_proposals WHERE id = ?", [id]);
    expect(new Date(read.unseen[0].clearsAt).getTime() - new Date(row.created_at).getTime()).toBe(48 * 3_600_000);
    expect(read.letterLost).toEqual({});
    noPerson(read);
    expect(JSON.stringify(read)).not.toContain(id);
    // Nobody can open it, as before, and nobody outside the desk is told of it.
    expect((await call("GET", `/api/open-proposals/${id}`, undefined, FOUNDER.id)).status).toBe(404);
    expect((await call("GET", "/api/admin/gate-cards", undefined, OUTSIDER.id)).status).toBe(403);
    expect((await call("GET", "/api/admin/gate-cards", undefined, AGENT.id)).status).toBe(403);

    // A complaint later about the same letter tells nobody again.
    await report("email.complained", key);
    expect(await notices()).toHaveLength(2);
    expect((await board(MOD.id)).unseen[0].lost).toBe("spam");
  });

  it("says marked as spam for a complaint, because that letter arrived", async () => {
    const { key } = await apply();
    await report("email.complained", key);
    expect((await notices())[0].title).toContain("was marked as spam");
  });

  it("raises nothing once the address answered, for a letter on its way, for a rehearsal, or for another letter", async () => {
    const one = await apply();
    await report("email.delivered", one.key);
    await report("email.delivery_delayed", one.key);
    expect((await call("POST", "/api/open-proposals/confirm", { token: tokenOf(one.mail) })).status).toBe(200);
    await report("email.complained", one.key);
    expect(await notices()).toEqual([]);
    expect(await board(MOD.id)).toMatchObject({ unseen: [], letterLost: {} });

    await q("DELETE FROM open_role_proposals");
    const two = await apply();
    await q("UPDATE comms_messages SET status = 'rehearsed' WHERE idempotency_key = ?", [two.key]);
    await report("email.bounced", two.key, { bounce: { type: "Permanent" } });
    expect(await notices()).toEqual([]);
    await ledger({ idempotencyKey: `open-proposal:${two.id}:closed`, origin: "open_proposal.closed", to: { email: TO }, subject: "x" } as any);
    await report("email.bounced", `open-proposal:${two.id}:closed`, { bounce: { type: "Permanent" } });
    expect(await notices()).toEqual([]);
  });

  it("a kept application whose later letter bounces says so on its card, and the notice opens it", async () => {
    state.answer = "failed";
    const { id } = await apply();
    // Kept, and its letter is still to be tried again: nothing was lost yet.
    expect((await board(MOD.id)).letterLost).toEqual({});
    state.answer = "sent";
    await ledger({ idempotencyKey: `open-proposal:${id}:confirm-again:abc123`, origin: "open_proposal.confirm", to: { email: TO }, subject: "x" } as any);
    await report("email.bounced", `open-proposal:${id}:confirm-again`, { bounce: { type: "Permanent" } });
    expect(await board(MOD.id)).toMatchObject({ letterLost: { [id]: "bounced" }, unseen: [] });
    const told = await notices();
    expect(told.map((n) => n.link)).toEqual([`/open-proposals/${id}`, `/open-proposals/${id}`]);
    noPerson(told);
    // A later try on its way is what counts, not the one that came back.
    await ledger({ idempotencyKey: `open-proposal:${id}:confirm-again:def456`, origin: "open_proposal.confirm", to: { email: TO }, subject: "x" } as any);
    expect((await board(MOD.id)).letterLost).toEqual({});
  });

  it("tells the admins when nobody decides applications", async () => {
    state.seated = [];
    const { id, key } = await apply();
    await report("email.bounced", key, { bounce: { type: "Permanent" } });
    expect(state.admins).toEqual([{ type: "application_unconfirmed", title: expect.stringContaining("did not arrive"), dedupeKey: `op:${id}:confirm-lost:admins`, link: "/admin?place=gate&view=board" }]);
    noPerson(state.admins);
  });

  it("keeps nothing longer: 48 hours after it was sent it is cleared, and its line goes", async () => {
    const { id, key } = await apply();
    await report("email.bounced", key, { bounce: { type: "Permanent" } });
    const at = new Date((await q("SELECT created_at FROM open_role_proposals WHERE id = ?", [id]))[0].created_at).getTime();
    await tidyOpenProposals(pool, new Date(at + 47 * 3_600_000));
    expect((await board(MOD.id)).unseen).toHaveLength(1);
    await tidyOpenProposals(pool, new Date(at + 48 * 3_600_000 + 1000));
    expect(await q("SELECT id FROM open_role_proposals WHERE id = ?", [id])).toEqual([]);
    expect((await board(MOD.id)).unseen).toEqual([]);
  });
});
