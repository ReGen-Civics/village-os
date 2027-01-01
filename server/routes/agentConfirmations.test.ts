/**
 * A PERSON'S YES, PRESSED IN THE APP (shared/agentWriteConfirm.ts), over real HTTP and the scratch schema.
 *
 *   - the holder reads their own waiting yeses, and nobody else's
 *   - only the holder presses, in their own session: never the connector, an agent token or an agent account
 *   - a press decides once; a lapsed or decided yes cannot be pressed
 *   - the yes is spent once, and only after a Yes
 *   - erasing the holder removes their rows
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { usersRepo } from "../repos/users";
import { forgetAgentForMember } from "../repos/memberAgent";
import { askConfirmation, liveConfirmation, spendConfirmation } from "../repos/agentWriteConfirmations";
import { register } from "./agentConfirmations";

const configured = testDbConfigured();
if (!configured) console.warn("[agentConfirmations] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ANA = { id: "u-ana", name: "Ana Reed", email: "ana@example.test" };
const BEN = { id: "u-ben", name: "Ben Moss", email: "ben@example.test" };
const BOT = { id: "u-bot", name: "Ops agent", email: "bot@example.test" };

describe.skipIf(!configured)("a person's yes, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  const state = { viewer: null as string | null };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    const users = usersRepo(pool);
    for (const p of [ANA, BEN, BOT]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [BOT.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    const app = express();
    app.use(express.json());
    register(app, {
      authedUser: async () => (state.viewer ? await usersRepo(pool).byId(state.viewer) : null),
      getPool: () => pool,
      overLimit: async () => false,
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
    await pool.query("DELETE FROM agent_write_confirmations"); // module-review-ok: resetting the scratch schema between cases
  });

  const call = async (method: string, path: string, as: string | null, headers: Record<string, string> = {}) => {
    state.viewer = as;
    const res = await fetch(`${base}${path}`, { method, headers }); // module-review-ok: a test calling its own local server, never an outside host
    return { status: res.status, body: (await res.json()) as any };
  };

  const ask = (holder = ANA.id, hash = "a".repeat(64)) =>
    askConfirmation(pool, {
      holderUserId: holder, tokenId: "t-1", tool: "admin_request", kind: "full_access", method: "PUT", path: "/api/admin/faqs/steward", echoHash: hash,
      summary: "Replace the steward pathway's questions and answers.", platformSays: "A change made with the operations role's full access",
      detail: null, agentSays: { by: "The lead", note: "Yes, replace them." }, ttlMs: 10 * 60_000,
    });

  it("asks once per write, and the holder reads only their own, without the echo or the key", async () => {
    const one = await ask();
    const again = await ask();
    expect(again.fresh).toBe(false);
    expect(again.row.id).toBe(one.row.id);
    await ask(BEN.id, "b".repeat(64));
    const mine = await call("GET", "/api/agent/confirmations", ANA.id);
    expect(mine.status).toBe(200);
    expect(mine.body.waiting.map((w: any) => w.id)).toEqual([one.row.id]);
    expect(mine.body.waiting[0]).toMatchObject({ summary: "Replace the steward pathway's questions and answers.", agentSays: { by: "The lead" } });
    expect(JSON.stringify(mine.body)).not.toMatch(/echoHash|holderUserId|t-1/);
  });

  it("only the holder presses, in their own session: never the connector, an agent token or an agent account", async () => {
    const { row } = await ask();
    expect((await call("POST", `/api/agent/confirmations/${row.id}/confirm`, null)).status).toBe(401);
    const other = await call("POST", `/api/agent/confirmations/${row.id}/confirm`, BEN.id);
    expect(other.status).toBe(404);
    const viaConnector = await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id, { "x-village-connector": "1" });
    expect(viaConnector.status).toBe(403);
    expect(viaConnector.body.error).toBe("person_only");
    const { row: botRow } = await ask(BOT.id, "c".repeat(64));
    expect((await call("POST", `/api/agent/confirmations/${botRow.id}/confirm`, BOT.id)).status).toBe(403);
    expect((await call("GET", "/api/agent/confirmations", BOT.id)).status).toBe(403);
    expect((await liveConfirmation(pool, ANA.id, "admin_request", "a".repeat(64)))?.status).toBe("waiting");
    // Control: the holder's own press decides it.
    const yes = await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id);
    expect(yes.status).toBe(200);
    expect((await liveConfirmation(pool, ANA.id, "admin_request", "a".repeat(64)))).toMatchObject({ status: "confirmed", decidedBy: ANA.id });
  });

  it("a press decides once, a No is never spent, and a Yes is spent once", async () => {
    const { row } = await ask();
    expect(await spendConfirmation(pool, row.id)).toBe(false);
    expect((await call("POST", `/api/agent/confirmations/${row.id}/decline`, ANA.id)).status).toBe(200);
    expect((await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id)).status).toBe(409);
    expect(await spendConfirmation(pool, row.id)).toBe(false);
    const { row: two } = await ask(ANA.id, "d".repeat(64));
    expect((await call("POST", `/api/agent/confirmations/${two.id}/confirm`, ANA.id)).status).toBe(200);
    expect(await spendConfirmation(pool, two.id)).toBe(true);
    expect(await spendConfirmation(pool, two.id)).toBe(false);
  });

  it("a Yes to what was asked again counts, though the same write had a No in that very second", async () => {
    const states = ["waiting", "confirmed", "declined"] as const;
    const found = () => liveConfirmation(pool, ANA.id, "admin_request", "a".repeat(64), states);
    // Ids are random, so several rounds stand a No on each side of the Yes, all asked in one second.
    for (let i = 0; i < 8; i++) {
      const { row } = await ask();
      expect((await call("POST", `/api/agent/confirmations/${row.id}/decline`, ANA.id)).status).toBe(200);
      expect((await found())?.status, "a No alone is read as one").toBe("declined");
    }
    const { row: last } = await ask();
    await pool.query("UPDATE agent_write_confirmations SET created_at = ? WHERE holder_user_id = ?", ["2027-01-01 00:43:09", ANA.id]); // module-review-ok: the clock, never a status change
    expect(await found()).toMatchObject({ id: last.id, status: "waiting" });
    expect((await call("POST", `/api/agent/confirmations/${last.id}/confirm`, ANA.id)).status).toBe(200);
    expect(await found()).toMatchObject({ id: last.id, status: "confirmed" });
  });

  it("a move on is never pressed here: its own card's Yes runs it, and its No is the same No (the lead, 15 Dec 2026)", async () => {
    const move = (hash: string) =>
      askConfirmation(pool, {
        holderUserId: ANA.id, tokenId: "t-1", tool: "move_applications_on", kind: "move_on", method: "POST", path: "/api/governance/applications/op-0123456789abcdef0123/move-on", echoHash: hash,
        summary: "Move Rowan on to References and proposal", platformSays: "Rowan gets the References and proposal letter: it asks for their references.",
        detail: { move: { ref: "op-0123456789abcdef0123", first: "Rowan", from: "review", to: "references", says: "Rowan gets the References and proposal letter: it asks for their references." } }, agentSays: null, ttlMs: 10 * 60_000,
      });
    const { row } = await move("e".repeat(64));
    const listed = await call("GET", "/api/agent/confirmations", ANA.id);
    expect(listed.body.waiting[0]).toMatchObject({ kind: "move_on", detail: { move: { first: "Rowan", to: "references" } } });
    const plain = await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id);
    expect(plain.status).toBe(409);
    expect(plain.body.error).toBe("press_on_card");
    expect((await liveConfirmation(pool, ANA.id, "move_applications_on", "e".repeat(64)))?.status).toBe("waiting");
    expect((await call("POST", `/api/agent/confirmations/${row.id}/decline`, ANA.id)).status).toBe(200);
  });

  it("a Yes stays good for an hour from the press, however long it waited, and the agent's fresh ask finds the same yes", async () => {
    const { row } = await ask();
    // It waited fifty minutes for the press: still pressable, and good for an hour from the press, not from the ask.
    await pool.query("UPDATE agent_write_confirmations SET created_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 50 MINUTE), expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE id = ?", [row.id]); // module-review-ok: the clock, never a status change
    expect((await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id)).status).toBe(200);
    const [left] = await pool.query<any[]>("SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), expires_at) AS m FROM agent_write_confirmations WHERE id = ?", [row.id]); // module-review-ok: reading the scratch schema this suite provisioned
    expect(Number(left[0].m)).toBeGreaterThanOrEqual(58);
    // The agent's token has lapsed by now; asking again for the same write finds the same, pressed yes to bind a fresh one to.
    const again = await ask();
    expect(again).toMatchObject({ fresh: false, row: { id: row.id, status: "confirmed" } });
    expect(await spendConfirmation(pool, row.id)).toBe(true);
  });

  it("a pressed Yes past its hour is gone: not found, never spent", async () => {
    const { row } = await ask();
    expect((await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id)).status).toBe(200);
    await pool.query("UPDATE agent_write_confirmations SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = ?", [row.id]); // module-review-ok: the clock, never a status change
    expect(await liveConfirmation(pool, ANA.id, "admin_request", "a".repeat(64), ["waiting", "confirmed", "declined"])).toBeNull();
    expect(await spendConfirmation(pool, row.id)).toBe(false);
    // The agent asks again: a new yes, waiting.
    expect(await ask()).toMatchObject({ fresh: true, row: { status: "waiting" } });
  });

  it("a lapsed yes cannot be pressed, and is no longer listed", async () => {
    const { row } = await ask();
    await pool.query("UPDATE agent_write_confirmations SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = ?", [row.id]); // module-review-ok: the clock, never a status change
    expect((await call("GET", "/api/agent/confirmations", ANA.id)).body.waiting).toEqual([]);
    expect((await call("POST", `/api/agent/confirmations/${row.id}/confirm`, ANA.id)).status).toBe(409);
  });

  it("erasing the holder removes their rows", async () => {
    await ask();
    await forgetAgentForMember(pool, ANA.id);
    const [rows] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM agent_write_confirmations WHERE holder_user_id = ?", [ANA.id]); // module-review-ok: reading the scratch schema this suite provisioned
    expect(Number(rows[0].n)).toBe(0);
  });
});
