/**
 * AN APPLICATION FROM AN ADDRESS THIS DEVICE ALREADY PROVED (the lead's Q4, 7 Dec 2026), over real HTTP and the
 * scratch schema. The device confirmed a code sent to that address at the entrance, so the application is confirmed
 * as it is sent: the same transaction and follow-on as the emailed link (the circle asked, the status link made and
 * mailed), and no confirmation email. Another address, or no proved address, waits for its link as before.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { OPEN_WORDS } from "../../shared/openProposals";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole } from "../lib/orgChart";
import { usersRepo } from "../repos/users";
import { SMOKE_DOMAIN, SMOKE_HEADER } from "../lib/smokeTest";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[openProposals.provedAddress] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01", endsOn: "2099-03-20", goals: [] };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2098-12-31" };

describe.skipIf(!configured)("an application from an address this device already proved", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  const state = { sent: [] as OutgoingEmail[], answer: { status: "sent", messageId: "m-1" } as PostResult };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "opp-role-gate", name: "Gate Keeper", seats: 2, circleId: "c-land", aim: "Open the gate at dawn." });
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any) => {
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      authedUser: async () => null,
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => "https://village.example.test",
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
      // The entrance's answer, by a header the test sets: the address this device proved, or none.
      verifiedAddress: async (req: any) => (typeof req.headers["x-proved"] === "string" ? req.headers["x-proved"] : null),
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

  beforeEach(() => {
    state.sent.length = 0;
    state.answer = { status: "sent", messageId: "m-1" };
  });

  const proposal = (email: string, roleId: string, over: Record<string, unknown> = {}) => ({
    name: "Rowan Field",
    email,
    roles: [{ roleId, note: "I open gates for a living." }],
    why: "I live up the road and the gate is always shut.",
    aim: "The gate opens at dawn every day.",
    ...over,
  });
  const post = async (path: string, body: unknown, proved?: string, extra: Record<string, string> = {}) => {
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(proved ? { "x-proved": proved } : {}), ...extra }, body: JSON.stringify(body) }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any };
  };
  const rowsFor = (email: string) => q("SELECT id, status FROM open_role_proposals WHERE email = ? ORDER BY created_at, id", [email]);
  const tokenOf = (email: OutgoingEmail) => new URL(/https?:\/\/\S+confirm\?token=\S+/.exec(email.text ?? "")?.[0] ?? "http://x").searchParams.get("token");

  const confirmLinks = () => state.sent.filter((e) => /confirm\?token=/.test(e.text ?? ""));

  it("confirms at once from the proved address, in any case, mails the status link, and sends no confirmation link", async () => {
    const r = await post("/api/open-proposals", proposal("Fern.Proved@example.test", gate), "fern.proved@example.test");
    expect(r.status).toBe(200);
    expect(r.body).toEqual(expect.objectContaining({ sent: true, confirmed: true, email: "Fern.Proved@example.test", message: OPEN_WORDS.confirmed }));
    expect(String(r.body.statusPath)).toMatch(/^\/application-status\/op-[0-9a-f]+\?token=/);
    expect(Array.isArray(r.body.steps)).toBe(true);
    // No address to confirm, so the first step says it has arrived, never "the moment you confirm your address" (the lead, 8 Dec 2026).
    expect(r.body.steps[0]).toEqual(expect.objectContaining({ key: "received", when: "Your proposal has reached us." }));
    // This device proved the address, so the profile it opens shows the proposal, and the page may say so.
    expect(r.body.inProfile).toBe(true);
    expect((await rowsFor("Fern.Proved@example.test")).map((x: any) => x.status)).toEqual(["confirmed"]);
    expect(confirmLinks()).toEqual([]);
    expect(state.sent.map((e) => e.origin)).toContain("open_proposal.status");
  });

  it("waits for its link when the application names another address than the one proved", async () => {
    const r = await post("/api/open-proposals", proposal("ash.other@example.test", gate), "fern.proved@example.test");
    expect(r.status).toBe(200);
    expect(r.body.confirmed).toBeUndefined();
    expect(r.body).toEqual(expect.objectContaining({ sent: true, message: OPEN_WORDS.sent("ash.other@example.test") }));
    expect((await rowsFor("ash.other@example.test")).map((x: any) => x.status)).toEqual(["unconfirmed"]);
    expect(confirmLinks()).toHaveLength(1);
  });

  it("waits for its link when the device proved no address", async () => {
    const r = await post("/api/open-proposals", proposal("wren.unproved@example.test", gate));
    expect(r.status).toBe(200);
    expect(r.body.confirmed).toBeUndefined();
    expect((await rowsFor("wren.unproved@example.test")).map((x: any) => x.status)).toEqual(["unconfirmed"]);
    expect(confirmLinks()).toHaveLength(1);
    // The emailed link still confirms, with the same answer as before.
    const c = await post("/api/open-proposals/confirm", { token: tokenOf(confirmLinks()[0]) });
    expect(c.status).toBe(200);
    expect(c.body).toEqual(expect.objectContaining({ confirmed: true, message: OPEN_WORDS.confirmed }));
    expect(String(c.body.statusPath)).toMatch(/^\/application-status\//);
    // The page is read after the link was pressed, so the proposal is here and "Received" says so (23 Dec 2026).
    expect(c.body.steps[0]).toEqual(expect.objectContaining({ key: "received", when: "Your proposal has reached us." }));
  });

  it("leaves a release smoke test as it was: removed at once, never confirmed, even from a proved address", async () => {
    const TOKEN = "smoke-token-0123456789abcdef"; // module-review-ok: a fixture token for a scratch-schema test server, never a real credential
    const before = process.env.SMOKE_TEST_TOKEN;
    process.env.SMOKE_TEST_TOKEN = TOKEN;
    try {
      const email = `run${SMOKE_DOMAIN}`;
      const r = await post("/api/open-proposals", proposal(email, gate), email, { [SMOKE_HEADER]: TOKEN });
      expect(r.status).toBe(200);
      expect(r.body).toEqual(expect.objectContaining({ sent: true, test: true }));
      expect(r.body.confirmed).toBeUndefined();
      expect(await rowsFor(email)).toEqual([]);
      expect(state.sent).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.SMOKE_TEST_TOKEN;
      else process.env.SMOKE_TEST_TOKEN = before;
    }
  });
});
