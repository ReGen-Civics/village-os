/**
 * The village connector over HTTP (addendum v6, B4). Boots the BUILT server
 * against a scratch schema, because the one thing a fake dispatch cannot
 * prove is that a tool's route really runs AS THE HOLDER through the
 * loopback, with every gate in between.
 *
 *   1. A token with no connector scope is refused; GET answers 405.
 *   2. initialize names the village; tools/list follows the token's scopes.
 *   3. get_my_moon returns the holder's own board, the same tasks the web
 *      route returns, and says the moon review is not open.
 *   4. mark_my_task writes nothing on the first call, then presses the board
 *      exactly once on the confirm, with an event recorded for each call; a
 *      replay of the same token writes nothing.
 *   5. One member's token never reaches another member's board.
 *
 * Order-dependent: run the whole file, never a -t slice.
 */
import { DEFAULT_AGENT_ADMIN_PATHS, SHIPPED_AGENT_READS } from "../shared/agentAdmin";
import { AI_APPROVAL_DOC } from "../shared/agentProposals";
import { MCP_TOOLS } from "./lib/agentMcp";
import { openStaged } from "./repos/suggestionStaging";
import { amountDetector, amountsIn, digitsOf, figuresIn, isReadCall, sampleArgs, type AmountHit } from "./testkit/amountWords";
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { sweepCamp } from "./lib/camp";
import { forgetLapsedGuestLists } from "./repos/agentWriteConfirmations";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  // eslint-disable-next-line no-console
  console.warn("[agentMcp.routes] TEST_DATABASE_URL not set: DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");
/** A window no other suite takes (6500-6559, checked by scripts/check-e2e-ports.mjs). */
const PORT = 6500 + (process.pid % 60);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "agent-mcp-admin";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];

let founderToken = "";
let ana = { token: "", id: "" };
let ben = { token: "", id: "" };
let anaVat = "";
let anaReadVat = "";
let benVat = "";
let calendarVat = "";
let taskId = "";
let wren = { token: "", id: "" };
let wrenVat = "";
let wrenCircle = "no-circle";
const sql = (text: string, params: unknown[] = []) => pool.query(text, params); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
/** US$731,904.62 a moon: a figure nothing else in this file holds. */
const PAY_MINOR = 73_190_462;
let detectAmount = amountDetector();
const readCalls = MCP_TOOLS.map((t) => ({ tool: t, args: sampleArgs(t) })).filter((c) => isReadCall(c.tool, c.args));

async function call(method: string, route: string, body?: unknown, token = founderToken): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

let rpcId = 0;
const mcp = (token: string, method: string, params?: unknown) =>
  call("POST", "/api/agent/v1/mcp", { jsonrpc: "2.0", id: ++rpcId, method, ...(params === undefined ? {} : { params }) }, token);
const tool = (token: string, name: string, args: Record<string, unknown> = {}) => mcp(token, "tools/call", { name, arguments: args });

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", { name, email: `${slug}-${PORT}@example.test`, password: "AgentTest123!", paths: ["resident"] }, "");
  expect(r.status, `${name} must register`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

async function mint(token: string, scopes: string[]): Promise<string> {
  const r = await call("POST", "/api/agent/tokens", { name: `mcp ${scopes.join(" ")}`, scopes }, token);
  expect(r.status, `minting ${scopes.join(", ")}: ${r.text}`).toBe(200);
  const v = String(r.json?.token ?? "");
  expect(v.startsWith("vat_")).toBe(true);
  return v;
}

/**
 * Every read tool, and every GET the connector has in every village (the shipped list and the reads it always has),
 * with `vat`. Fails on a figure with a currency in any value or key, and on the pay's digits however they are grouped.
 * A figure beside a token's name is handed back with its place: a member's own count of tokens is words they typed,
 * so it is printed for a person to read.
 */
async function walkReads(vat: string): Promise<{ called: number; tokenHits: AmountHit[] }> {
  const listed = [...DEFAULT_AGENT_ADMIN_PATHS.paths, ...SHIPPED_AGENT_READS].filter((e) => e.method === "GET").map((e) => e.path.replace(":circleId", wrenCircle).replace(":id", "r-paid-water"));
  const calls = [...readCalls.map((c) => ({ name: c.tool.name, args: c.args })), ...listed.map((path) => ({ name: "admin_request", args: { method: "GET", path } as Record<string, unknown> }))];
  const tokenHits: AmountHit[] = [];
  for (const c of calls) {
    const what = c.name === "admin_request" ? `admin_request ${String(c.args.path)}` : c.name;
    const r = await tool(vat, c.name, c.args);
    expect(r.status, `${what}: ${r.text.slice(0, 200)}`).toBe(200);
    const result = r.json.result;
    for (const copy of [result.structuredContent, JSON.parse(result.content[0].text)]) {
      const hits = amountsIn(copy, detectAmount);
      expect(hits.filter((h) => h.kind === "currency"), what).toEqual([]);
      expect(figuresIn(copy, [PAY_MINOR]), `${what} answers the pay's digits`).toEqual([]);
      tokenHits.push(...hits.filter((h) => h.kind === "token").map((h) => ({ ...h, at: `${what}: ${h.at}` })));
    }
  }
  return { called: calls.length, tokenHits };
}
const sayTokenHits = (hits: AmountHit[]) => {
  // eslint-disable-next-line no-console
  if (hits.length) console.warn(`[agentMcp.routes] a figure beside a token's name, for a person to read:\n${hits.map((h) => `  ${h.at}: ${h.text}`).join("\n")}`);
};

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the connector test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-mcp-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the e2e harness against the scratch schema, as every e2e suite holds
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "agent-mcp-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      PLATFORM_ASSISTANT_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Connector Founder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  expect(claim, "bootstrap must return a claim link").toBeTruthy();
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: "AgentTest123!" }, "");
  founderToken = String(setPw.json?.token ?? "");
  expect(founderToken).toBeTruthy();

  ana = await register("Ana Ruiz", "ana");
  ben = await register("Ben Ortiz", "ben");
  for (const m of [ana, ben]) expect((await call("PUT", `/api/admin/players/${m.id}/stage`, { stageId: "member" })).status).toBe(200);

  // Ana puts one task on her own board, the way the web does.
  const made = await call("POST", "/api/member-tasks/me", { title: "Water the seedlings" }, ana.token);
  expect(made.status, `Ana adds a task: ${made.text}`).toBe(201);
  taskId = String(made.json?.task?.id ?? "");
  expect(taskId).toBeTruthy();

  anaVat = await mint(ana.token, ["moon.read", "tasks.write"]);
  anaReadVat = await mint(ana.token, ["moon.read"]);
  benVat = await mint(ben.token, ["moon.read", "tasks.write"]);
  calendarVat = await mint(ana.token, ["calendar.read"]);
}, 180_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("the village connector", () => {
  it("counts a whole batch of letters as one write, and answers no letter without its rows' own gates", async () => {
    const REF = "op-00000000000000000abc";
    const on = await call("PUT", "/api/admin/modules/governance/lifecycle", { lifecycle: "members" });
    expect(on.status, on.text).toBe(200);
    await pool.query("INSERT INTO app_config (config_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [AI_APPROVAL_DOC, JSON.stringify({ approved: true, by: { userId: "u-anchor", name: "Anchor" }, at: "2026-12-01T00:00:00.000Z" })]); // module-review-ok: fixture SQL on the scratch schema
    await pool.query("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES (?, 'Rowan Field', 'rowan@applicant.test', 'rowan@applicant.test', 'confirmed', ?, 'h', NOW())", [REF, JSON.stringify({ roles: [], why: "x", locale: "en" })]); // module-review-ok: fixture SQL on the scratch schema
    const rows = [REF, "op-00000000000000000abd", "op-00000000000000000abe"].map((ref) => ({ ref, act: "reply", subject: "Hello", body: "Thank you." }));
    const args = { rows, approvedBy: "Fern", approvalNote: "Yes, send these." };
    const founderVat = await mint(founderToken, ["applications.letters"]);
    const list = await mcp(founderVat, "tools/list");
    expect(list.json.result.tools.map((t: any) => t.name)).toEqual(["send_applicant_letters"]);
    // Twenty batches of three are twenty writes: a row counted by itself would stop the seventh.
    for (let i = 0; i < 19; i++) expect((await tool(founderVat, "send_applicant_letters", args)).status, `batch ${i + 1}`).toBe(200);
    const last = await tool(founderVat, "send_applicant_letters", args);
    // An admin may write from Letters, so the first row reads as theirs; this server has no mail, and says so. The others are nobody's.
    expect(last.json.result.structuredContent.rows.map((r: any) => [r.first, r.goes])).toEqual([["Rowan", false], [null, false], [null, false]]);
    expect(last.json.result.structuredContent.rows[0].why).toContain("cannot send email yet");
    expect(last.text).not.toContain("applicant.test");
    const over = await tool(founderVat, "send_applicant_letters", args);
    expect([over.status, over.json.error]).toEqual([429, "agent_rate_limited"]);
    // Ben could press none of it.
    const his = await tool(await mint(ben.token, ["applications.letters"]), "send_applicant_letters", args);
    expect(his.json.result.structuredContent.rows[0]).toMatchObject({ first: null, goes: false });
    // A form: its own permission opens the tool, and the founder may open and answer it, so only this server's missing mail stands in the way.
    await pool.query("INSERT INTO submissions (id, type, data, status, submitted_at) VALUES ('1700000000000-e2e1', 'work-with-us', ?, 'new', NOW())", [JSON.stringify({ name: "Tam Hollis", email: "tam@applicant.test" })]); // module-review-ok: fixture SQL on the scratch schema
    const formRow = { ...args, rows: [{ ...rows[0], ref: "sub-1700000000000-e2e1" }, rows[0]] };
    const formVat = await mint(founderToken, ["forms.letters"]);
    const forms = await tool(formVat, "send_applicant_letters", formRow);
    expect(forms.json.result.structuredContent.rows.map((r: any) => r.first)).toEqual(["Tam", null]);
    expect(forms.json.result.structuredContent.rows.map((r: any) => r.why)).toEqual([expect.stringContaining("cannot send email yet"), expect.stringContaining("not given letters to applicants")]);
    expect(forms.text).not.toContain("applicant.test");
    expect((await call("PUT", "/api/admin/modules/governance/lifecycle", { lifecycle: "off" })).status).toBe(200);
  });

  it("refuses a token with no connector scope, and answers GET with 405", async () => {
    const r = await mcp(calendarVat, "tools/list");
    expect(r.status).toBe(403);
    expect(r.json.error).toBe("agent_scope_missing");
    const g = await call("GET", "/api/agent/v1/mcp", undefined, anaVat);
    expect(g.status).toBe(405);
    const none = await mcp("", "tools/list");
    expect(none.status).toBe(401);
    expect(String(none.json.message)).toContain("/nest");
  });

  it("initializes, and lists tools by the token's scopes", async () => {
    const init = await mcp(anaVat, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.status).toBe(200);
    expect(init.json.result.protocolVersion).toBe("2025-06-18");
    expect(typeof init.json.result.serverInfo.name).toBe("string");
    const note = await call("POST", "/api/agent/v1/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }, anaVat);
    expect(note.status).toBe(202);

    const readOnly = await mcp(anaReadVat, "tools/list");
    expect(readOnly.json.result.tools.map((t: any) => t.name)).toEqual(["get_my_moon", "get_my_seats", "get_season"]);
    const both = await mcp(anaVat, "tools/list");
    expect(both.json.result.tools.map((t: any) => t.name)).toContain("mark_my_task");
  });

  it("reads the holder's own board through the holder's own route", async () => {
    const r = await tool(anaVat, "get_my_moon");
    expect(r.status).toBe(200);
    expect(r.json.result.isError).toBe(false);
    const out = r.json.result.structuredContent;
    expect(out.moon).toBeNull();
    const web = await call("GET", "/api/member-tasks/me", undefined, ana.token);
    expect(out.board.open.map((t: any) => t.id)).toEqual(web.json.open.map((t: any) => t.id));
    expect(out.board.open.map((t: any) => t.id)).toContain(taskId);

    const seats = await tool(anaVat, "get_my_seats");
    expect(seats.json.result.isError).toBe(false);
  });

  it("never reaches another member's board", async () => {
    const r = await tool(benVat, "get_my_moon");
    expect(r.json.result.structuredContent.board.open.map((t: any) => t.id)).not.toContain(taskId);
    const press = await tool(benVat, "mark_my_task", { taskId, action: "done" });
    expect(press.json.result.isError).toBe(true);
  });

  it("presses the board once, only after the confirm, and records each call", async () => {
    const before = await pool.query<any[]>("SELECT COUNT(*) AS n FROM health_events WHERE kind = 'agent_mcp'");
    const asked = await tool(anaVat, "mark_my_task", { taskId, action: "done" });
    expect(asked.json.result.isError).toBe(false);
    const { confirmToken, echo } = asked.json.result.structuredContent;
    expect(echo).toMatchObject({ taskId, action: "done", from: "open" });
    const still = await call("GET", "/api/member-tasks/me", undefined, ana.token);
    expect(still.json.open.map((t: any) => t.id)).toContain(taskId);

    const done = await tool(anaVat, "mark_my_task", { taskId, action: "done", confirmToken });
    expect(done.json.result.isError, done.text).toBe(false);
    const after = await call("GET", "/api/member-tasks/me", undefined, ana.token);
    expect(after.json.done.map((t: any) => t.id)).toContain(taskId);

    const replay = await tool(anaVat, "mark_my_task", { taskId, action: "done", confirmToken });
    expect(replay.json.result.isError).toBe(true);

    const [[n]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM health_events WHERE kind = 'agent_mcp'");
    expect(Number(n.n) - Number((before[0] as any)[0].n)).toBe(3);
  });

  it("puts no session or token value in any answer", () => {
    for (const line of logs) expect(line).not.toContain(anaVat);
  });
});

describe.skipIf(!DB_CONFIGURED)("the Operations agent (B6)", () => {
  let agent = { token: "", id: "" };
  let agentVat = "";

  it("is an admin account marked as an agent's, which a person marks", async () => {
    agent = await register("Claude (Operations agent)", "ops-agent");
    expect((await call("PUT", `/api/admin/users/${agent.id}/role`, { role: "admin", addressUnprovedOk: true })).status).toBe(200);
    const marked = await call("PUT", `/api/admin/players/${agent.id}/agent`, { isAgent: true });
    expect(marked.status, marked.text).toBe(200);
    const login = await call("POST", "/api/auth/login", { email: `ops-agent-${PORT}@example.test`, password: "AgentTest123!" }, "");
    expect(login.status, login.text).toBe(200);
    agent.token = String(login.json?.token ?? "");
    const listed = await call("GET", "/api/admin/agent-accounts");
    expect(listed.json.agents).toContain(agent.id);
  });

  it("gives the admin scope only to an admin", async () => {
    const refused = await call("POST", "/api/agent/tokens", { name: "nope", scopes: ["admin"] }, ana.token);
    expect(refused.status).toBe(400);
    agentVat = await mint(agent.token, ["admin"]);
  });

  it("holds no role (check 54)", async () => {
    const role = await call("POST", "/api/admin/org/roles", { name: "Treasury keeper" });
    expect(role.status, role.text).toBe(200);
    const roleId = String(role.json?.id ?? role.json?.role?.id ?? "");
    expect(roleId).toBeTruthy();
    const termEndsOn = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const seat = await call("POST", `/api/admin/org/roles/${roleId}/holders`, { userId: agent.id, termEndsOn });
    expect(seat.status, seat.text).toBeGreaterThanOrEqual(400);
    const [rows] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM org_role_assignments WHERE user_id = ?", [agent.id]);
    expect(Number(rows[0].n)).toBe(0);
    // A person can still be seated there, so the refusal is the agent's alone.
    const person = await call("POST", `/api/admin/org/roles/${roleId}/holders`, { userId: ben.id, termEndsOn });
    expect(person.status, person.text).toBe(200);
  });

  it("is an admin that the money and approval keys still refuse, through its own session", async () => {
    // The person admin reads the treasurer's list; the agent admin, with its own session, does not.
    const person = await call("GET", "/api/cash-owed/queue");
    expect(person.status, person.text).toBe(200);
    const asAgent = await call("GET", "/api/cash-owed/queue", undefined, agent.token);
    expect(asAgent.status, asAgent.text).toBeGreaterThanOrEqual(401);
    expect(asAgent.status).toBeLessThan(500);
  });

  it("calls an allowed admin path as itself, writing only on the confirm (check 52)", async () => {
    const read = await tool(agentVat, "admin_request", { method: "GET", path: "/api/admin/member-tasks/access" });
    expect(read.json.result.isError, read.text).toBe(false);

    const args = { method: "PUT", path: `/api/admin/member-tasks/access/${ben.id}`, body: { on: false }, summary: "Turn off member tasks for Ben. Nothing else changes." };
    const asked = await tool(agentVat, "admin_request", args);
    expect(asked.json.result.structuredContent.confirmRequired).toBe(true);
    const still = await call("GET", "/api/member-tasks/me", undefined, ben.token);
    expect(still.status).toBe(200);
    const done = await tool(agentVat, "admin_request", { ...args, confirmToken: asked.json.result.structuredContent.confirmToken });
    expect(done.json.result.isError, done.text).toBe(false);
    // The same token again writes nothing, though nothing about the echo moved.
    const replay = await tool(agentVat, "admin_request", { ...args, confirmToken: asked.json.result.structuredContent.confirmToken });
    expect(replay.json.result.isError, replay.text).toBe(true);
    expect(replay.json.result.structuredContent.detail.reason).toBe("spent");
    const off = await call("GET", "/api/member-tasks/me", undefined, ben.token);
    expect(off.json?.on === false || off.status === 403, off.text).toBe(true);

    // Three calls inside one second share a created_at, so compare the states as a set of counts.
    const [rows] = await pool.query<any[]>("SELECT state FROM agent_actions WHERE actor_user_id = ?", [agent.id]);
    expect(rows.map((r: any) => r.state).sort()).toEqual(["asked", "done", "done", "refused"]);
    // STAGING ADDS NO SECOND APPROVAL (lane 5, the coordinator, 25 Nov 2026): an admin_request write lands on its own
    // confirm, as before, and never passes through the review engine's staging.
    expect(await openStaged(pool as any)).toEqual([]);
  });

  it("takes the summary from body.summary, for a client that connected before the summary argument", async () => {
    const args = { method: "PUT", path: `/api/admin/member-tasks/access/${ben.id}`, body: { on: true, summary: "Turn member tasks back on for Ben." } };
    const asked = await tool(agentVat, "admin_request", args);
    expect(asked.json.result.isError, asked.text).toBe(false);
    expect(asked.json.result.structuredContent.summary).toBe("Turn member tasks back on for Ben.");
    expect(asked.json.result.structuredContent.echo.body).toEqual({ on: true });
    const done = await tool(agentVat, "admin_request", { ...args, confirmToken: asked.json.result.structuredContent.confirmToken });
    expect(done.json.result.isError, done.text).toBe(false);
    const on = await call("GET", "/api/member-tasks/me", undefined, ben.token);
    expect(on.status, on.text).toBe(200);
  });

  it("reads the same path through admin_read, announced as a read, with the record and the audit line kept", async () => {
    // What a client reads to decide whether to ask its person first: admin_read says it only reads.
    const list = await mcp(agentVat, "tools/list");
    const hints = Object.fromEntries(list.json.result.tools.map((t: any) => [t.name, t.annotations]));
    expect(hints.admin_read).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(hints.admin_request).toMatchObject({ readOnlyHint: false, destructiveHint: true });

    const viaRequest = await tool(agentVat, "admin_request", { method: "GET", path: "/api/admin/member-tasks/access" });
    const read = await tool(agentVat, "admin_read", { path: "/api/admin/member-tasks/access" });
    expect(read.json.result.isError, read.text).toBe(false);
    expect(read.json.result.structuredContent).toEqual(viaRequest.json.result.structuredContent);

    // A write sent to it is refused in words naming admin_request, and Ben's board stays as it was.
    const write = await tool(agentVat, "admin_read", { method: "PUT", path: `/api/admin/member-tasks/access/${ben.id}`, body: { on: false } });
    expect(write.json.result.isError, write.text).toBe(true);
    expect(write.json.result.structuredContent.detail.code).toBe("read_only");
    expect(write.json.result.structuredContent.error).toContain("admin_request");
    expect((await call("GET", "/api/member-tasks/me", undefined, ben.token)).status).toBe(200);

    const [rows] = await pool.query<any[]>("SELECT method, state FROM agent_actions WHERE actor_user_id = ? AND tool = 'admin_read'", [agent.id]); // module-review-ok: the test reads the record it asserts, on the scratch schema
    expect(rows.map((r: any) => `${r.method} ${r.state}`).sort()).toEqual(["GET done", "PUT refused"]);
    // The connector's audit line, which a read of an admin path has always left, worded as a read.
    const [lines] = await pool.query<any[]>("SELECT text FROM health_events WHERE kind = 'agent_mcp' AND actor_user_id = ? AND text LIKE 'admin_read through the connector%'", [agent.id]); // module-review-ok: the test reads the audit line it asserts, on the scratch schema
    expect(lines.map((l: any) => String(l.text).split("): ")[1]?.split(",")[0]).sort()).toEqual(["read", "refused"]);
  });

  it("refuses what is always a person's, for the agent and through the agent's own session (check 53)", async () => {
    const erase = await tool(agentVat, "admin_request", { method: "DELETE", path: `/api/admin/players/${ana.id}` });
    expect(erase.json.result.structuredContent.detail.code).toBe("always_a_person");
    expect((await pool.query<any[]>("SELECT COUNT(*) AS n FROM users WHERE id = ? AND email LIKE 'ana-%'", [ana.id]))[0][0].n).toBe(1);
    const widen = await tool(agentVat, "admin_request", { method: "PUT", path: "/api/admin/agent-admin-paths", body: { paths: [] } });
    expect(widen.json.result.structuredContent.detail.code).toBe("always_a_person");
    const ownFlag = await tool(agentVat, "admin_request", { method: "PUT", path: `/api/admin/users/${agent.id}/role`, body: { role: "member" } });
    expect(ownFlag.json.result.isError).toBe(true);
    // With its own session, the agent account still may not change the list or mark accounts.
    const bySession = await call("PUT", "/api/admin/agent-admin-paths", { document: { paths: [] } }, agent.token);
    expect(bySession.status).toBe(403);
    // And a person may not save a list that names an always-a-person path.
    const saved = await call("PUT", "/api/admin/agent-admin-paths", { document: { paths: [{ method: "DELETE", path: "/api/admin/players/:id", confirm: "agent", label: "x" }] } });
    expect(saved.status).toBe(400);
  });
});

describe.skipIf(!DB_CONFIGURED)("Sera's agent (B7)", () => {
  let seraAgent = { token: "", id: "" };
  let seraVat = "";
  let actionId = "";

  it("is an agent account that is not an admin, and only it may hold sera.undoable (check 58)", async () => {
    seraAgent = await register("Sera (Saberra agent)", "sera-agent");
    expect((await call("PUT", `/api/admin/players/${seraAgent.id}/agent`, { isAgent: true })).status).toBe(200);
    expect((await call("POST", "/api/agent/tokens", { name: "nope", scopes: ["sera.undoable"] }, ana.token)).status).toBe(400);
    expect((await call("POST", "/api/agent/tokens", { name: "nope", scopes: ["sera.undoable"] })).status).toBe(400);
    seraVat = await mint(seraAgent.token, ["sera.undoable"]);
    const listed = await mcp(seraVat, "tools/list");
    expect(listed.json.result.tools.map((t: any) => t.name)).toEqual(["link_sera_person", "suggest_task", "set_board_access", "draft_agenda_item", "suggest_moon_item", "undo_sera_action"]);
    // Not an admin, so the admin scope stays closed to it.
    expect((await call("POST", "/api/agent/tokens", { name: "nope", scopes: ["admin"] }, seraAgent.token)).status).toBe(400);
  });

  it("suggests a task that lands on the member's board and notifies nobody", async () => {
    const [[before]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM notifications");
    const r = await tool(seraVat, "suggest_task", { userId: ana.id, title: "Check the water tank" });
    expect(r.json.result.isError, r.text).toBe(false);
    actionId = String(r.json.result.structuredContent.actionId);
    const board = await call("GET", "/api/member-tasks/me", undefined, ana.token);
    expect(board.json.open.map((t: any) => t.title)).toContain("Check the water tank");
    const [[after]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM notifications");
    expect(Number(after.n)).toBe(Number(before.n));
  });

  it("is listed for stewards and undone by one (check 59, the list and the Undo)", async () => {
    const listed = await call("GET", "/api/admin/agent-actions?scope=sera.undoable");
    expect(listed.json.actions.map((a: any) => a.id)).toContain(actionId);
    const undone = await call("POST", `/api/admin/agent-actions/${actionId}/undo`, {});
    expect(undone.status, undone.text).toBe(200);
    const board = await call("GET", "/api/member-tasks/me", undefined, ana.token);
    expect(board.json.open.map((t: any) => t.title)).not.toContain("Check the water tank");
    expect((await call("POST", `/api/admin/agent-actions/${actionId}/undo`, {})).status).toBe(409);
  });

  it("names the member each action touched, for the steward's list", async () => {
    const listed = await call("GET", "/api/admin/agent-actions?scope=sera.undoable");
    expect(listed.json.actions.find((a: any) => a.id === actionId)?.subjectName).toBe("Ana Ruiz");
  });

  it("acts on no other agent account, and its token ends when a person marks it a person's again", async () => {
    const other = await register("Another bot", "other-bot");
    expect((await call("PUT", `/api/admin/players/${other.id}/agent`, { isAgent: true })).status).toBe(200);
    const r = await tool(seraVat, "suggest_task", { userId: other.id, title: "Nothing" });
    expect(r.json.result.isError).toBe(true);
    expect((await call("PUT", `/api/admin/players/${seraAgent.id}/agent`, { isAgent: false })).status).toBe(200);
    expect((await mcp(seraVat, "tools/list")).status).toBe(401);
  });
});

describe.skipIf(!DB_CONFIGURED)("signing a connector in with OAuth (B4, check 33)", () => {
  const { createHash, randomBytes } = require("crypto") as typeof import("crypto");
  const pkce = () => {
    const verifier = randomBytes(32).toString("base64url");
    return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
  };
  const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
  let clientId = "";
  let cara = { token: "", id: "" };

  const token = (form: Record<string, string>) =>
    fetch(`${BASE}/api/agent/v1/oauth/token`, { // module-review-ok: the test client dialling the built server on localhost
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

  async function allow(member: { token: string }, challenge: string, extra: Record<string, unknown> = {}) {
    const r = await call("POST", "/api/agent/oauth/authorize", { clientId, redirectUri: REDIRECT, state: "st-1", codeChallenge: challenge, codeChallengeMethod: "S256", scopes: ["moon.read", "tasks.write"], decision: "allow", ...extra }, member.token);
    expect(r.status, r.text).toBe(200);
    return new URL(r.json.redirect);
  }

  it("publishes the metadata and points a 401 at it", async () => {
    const pr = await call("GET", "/.well-known/oauth-protected-resource", undefined, "");
    expect(pr.json.resource).toMatch(/\/api\/agent\/v1\/mcp$/);
    const as = await call("GET", "/.well-known/oauth-authorization-server", undefined, "");
    expect(as.json.code_challenge_methods_supported).toEqual(["S256"]);
    const res = await fetch(`${BASE}/api/agent/v1/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }); // module-review-ok: the test client dialling the built server on localhost
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("registers a public client", async () => {
    const r = await call("POST", "/api/agent/v1/oauth/register", { client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }, "");
    expect(r.status, r.text).toBe(201);
    clientId = r.json.client_id;
    const bad = await call("POST", "/api/agent/v1/oauth/register", { redirect_uris: ["http://evil.example/cb"] }, "");
    expect(bad.status).toBe(400);
  });

  it("shows the consent page what is asked, and never sends a member to an unregistered address", async () => {
    const r = await call("GET", `/api/agent/oauth/request?client_id=${clientId}&redirect_uri=${encodeURIComponent(REDIRECT)}`, undefined, ana.token);
    expect(r.json.clientName).toBe("Claude");
    expect(r.json.scopes.map((s: any) => s.scope)).not.toContain("admin");
    // Only the scopes that open a connector tool are offered.
    expect(r.json.scopes.map((s: any) => s.scope)).toEqual(["moon.read", "moon.write", "tasks.write", "moon.review", "roles.read", "roles.propose", "letters.draft", "applicants.read", "onboarding.write", "settings.propose", "listing.propose", "pages.propose", "map.propose", "sessions.write", "consent.answer", "applications.move", "applications.notes", "applications.letters", "forms.letters"]);
    // Ticked by default: reading the moon, and adding agenda items (the lead, 7 Dec 2026). Every other write is opt-in.
    expect(r.json.scopes.filter((s: any) => s.ticked).map((s: any) => s.scope)).toEqual(["moon.read", "sessions.write"]);
    // An admin is offered the admin scope too, never ticked.
    const asAdmin = await call("GET", `/api/agent/oauth/request?client_id=${clientId}&redirect_uri=${encodeURIComponent(REDIRECT)}`);
    expect(asAdmin.json.scopes.find((s: any) => s.scope === "admin")).toMatchObject({ ticked: false, write: true });
    const foreign = await call("POST", "/api/agent/oauth/authorize", { clientId, redirectUri: "https://evil.example/cb", decision: "allow", codeChallenge: "x", codeChallengeMethod: "S256", scopes: ["moon.read"] }, ana.token);
    expect(foreign.status).toBe(400);
    const refused = await call("POST", "/api/agent/oauth/authorize", { clientId, redirectUri: REDIRECT, state: "s", decision: "deny" }, ana.token);
    expect(new URL(refused.json.redirect).searchParams.get("error")).toBe("access_denied");
  });

  it("refuses a code without PKCE", async () => {
    const back = await allow(ana, "", { codeChallengeMethod: "plain" });
    expect(back.searchParams.get("error")).toBe("invalid_request");
    expect(back.searchParams.get("code")).toBeNull();
  });

  it("exchanges a code once for a vat_ token that counts against the day's mints and works on the connector", async () => {
    const [[before]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM agent_tokens WHERE user_id = ?", [ana.id]);
    const { verifier, challenge } = pkce();
    const back = await allow(ana, challenge);
    expect(back.searchParams.get("state")).toBe("st-1");
    const code = back.searchParams.get("code")!;
    const wrong = await token({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: pkce().verifier });
    expect(wrong.json.error).toBe("invalid_grant");
    const ok = await token({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: verifier });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json.access_token.startsWith("vat_")).toBe(true);
    expect(ok.json.scope).toBe("moon.read tasks.write");
    const again = await token({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: verifier });
    expect(again.json.error).toBe("invalid_grant");
    const [[after]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM agent_tokens WHERE user_id = ?", [ana.id]);
    expect(Number(after.n) - Number(before.n)).toBe(1);
    const listed = await mcp(ok.json.access_token, "tools/list");
    expect(listed.json.result.tools.map((t: any) => t.name)).toContain("mark_my_task");
  });

  it("answers invalid_client for a client it never registered", async () => {
    const r = await token({ grant_type: "authorization_code", code: "x", client_id: "nobody", redirect_uri: REDIRECT, code_verifier: pkce().verifier });
    expect(r.status).toBe(401);
    expect(r.json.error).toBe("invalid_client");
  });

  it("gives the client back its state whole, and replaces its own token when it signs in again", async () => {
    // A member of their own: Ana has spent most of the day's mints by now.
    const dana = await register("Dana Vega", "dana-oauth");
    const longState = "s".repeat(900);
    const first = pkce();
    const back = await allow(dana, first.challenge, { state: longState });
    expect(back.searchParams.get("state")).toBe(longState);
    const a = await token({ grant_type: "authorization_code", code: back.searchParams.get("code")!, client_id: clientId, redirect_uri: REDIRECT, code_verifier: first.verifier });
    expect(a.status).toBe(200);
    const second = pkce();
    const back2 = await allow(dana, second.challenge);
    const b = await token({ grant_type: "authorization_code", code: back2.searchParams.get("code")!, client_id: clientId, redirect_uri: REDIRECT, code_verifier: second.verifier });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
    expect((await mcp(a.json.access_token, "tools/list")).status).toBe(401);
    expect((await mcp(b.json.access_token, "tools/list")).status).toBe(200);
  });

  it("ends with the member's sessions: a code allowed before, and a token minted before, both stop", async () => {
    cara = await register("Cara Diaz", "cara-oauth");
    const first = pkce();
    const back = await allow(cara, first.challenge);
    const minted = await token({ grant_type: "authorization_code", code: back.searchParams.get("code")!, client_id: clientId, redirect_uri: REDIRECT, code_verifier: first.verifier });
    expect(minted.status).toBe(200);
    const second = pkce();
    const pending = (await allow(cara, second.challenge)).searchParams.get("code")!;
    expect((await call("POST", `/api/admin/users/${cara.id}/revoke-sessions`, {})).status).toBe(200);
    expect((await mcp(minted.json.access_token, "tools/list")).status).toBe(401);
    const late = await token({ grant_type: "authorization_code", code: pending, client_id: clientId, redirect_uri: REDIRECT, code_verifier: second.verifier });
    expect(late.json.error).toBe("invalid_grant");
  });
});

describe.skipIf(!DB_CONFIGURED)("the connector's transport guards", () => {
  const raw = (body: string, headers: Record<string, string> = {}) =>
    fetch(`${BASE}/api/agent/v1/mcp`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body }); // module-review-ok: the test client dialling the built server on localhost

  it("answers a body that is not JSON with a JSON-RPC parse error", async () => {
    const r = await raw("{not json", { Authorization: `Bearer ${anaVat}` });
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe(-32700);
  });

  it("refuses a page on another site, and lets a server and its own site through", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
    expect((await raw(body, { Authorization: `Bearer ${anaVat}`, Origin: "https://evil.example" })).status).toBe(403);
    expect((await raw(body, { Authorization: `Bearer ${anaVat}`, Origin: BASE })).status).toBe(200);
    expect((await raw(body, { Authorization: `Bearer ${anaVat}` })).status).toBe(200);
  });

  it("says invalid_token for a token that failed, nothing for none sent, and insufficient_scope for a 403", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const none = await raw(body);
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).not.toContain("error=");
    const bad = await raw(body, { Authorization: "Bearer vat_not-a-real-token" });
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).toContain('error="invalid_token"');
    const ok = await raw(body, { Authorization: `Bearer ${anaVat}` });
    expect(ok.headers.get("www-authenticate")).toBeNull();
    const narrow = await raw(body, { Authorization: `Bearer ${calendarVat}` });
    expect(narrow.status).toBe(403);
    expect(narrow.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });
});

describe.skipIf(!DB_CONFIGURED)("a member whose terms carry pay, through every read", () => {
  it("is seated with paid terms while the moon review is on, and reads the figure on their own page", async () => {
    const on = await call("PUT", "/api/admin/modules/moon-review/lifecycle", { lifecycle: "members", examples: false });
    expect(on.status, on.text).toBe(200);
    // The detector also reads this village's own names for its tokens, as its registry holds them.
    const [tokens] = await sql("SELECT `name` FROM `tokens`");
    detectAmount = amountDetector((tokens as unknown as Array<{ name: unknown }>).map((r) => String(r.name ?? "")));
    wren = await register("Wren Alder", "wren-paid");
    expect((await call("PUT", `/api/admin/players/${wren.id}/stage`, { stageId: "member" })).status).toBe(200);
    // An admin, so one token can hold every scope a read tool asks for.
    expect((await call("PUT", `/api/admin/users/${wren.id}/role`, { role: "admin", addressUnprovedOk: true })).status).toBe(200);
    const login = await call("POST", "/api/auth/login", { email: `wren-paid-${PORT}@example.test`, password: "AgentTest123!" }, "");
    expect(login.status, login.text).toBe(200);
    wren.token = String(login.json?.token ?? "");
    // The three rows server/lib/moonReview.test.ts gives a paid member: a role, an adopted application whose terms carry
    // pay, and the seating that names it. Dates are counted from today, so the seating covers the open moon.
    await sql("INSERT INTO `org_roles` (`id`, `name`, `accountabilities`) VALUES ('r-paid-water', 'Water keeper', ?)", [JSON.stringify(["Keep the water clean"])]);
    await sql(
      "INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `settings_json`, `settings_hash`, `term_ends_at`, `status`) VALUES ('app-paid-wren', ?, ?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 180 DAY), 'adopted')",
      [wren.id, wren.id, JSON.stringify(["a-paid-wren"]), JSON.stringify({ v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: PAY_MINOR, per: "moon" } }), "0".repeat(64)],
    );
    await sql(
      "INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`, `started_at`, `application_id`) VALUES ('a-paid-wren', 'r-paid-water', 'member', ?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY), 'app-paid-wren')",
      [wren.id, wren.id],
    );
    // The member's own page does read the figure, in words and as a number, so the walk below has something to find.
    const web = await call("GET", "/api/me/moon", undefined, wren.token);
    expect(web.status, web.text).toBe(200);
    expect(web.json.invoiceNeeded).toBe(true);
    expect(digitsOf(PAY_MINOR).test(web.text)).toBe(true);
    expect(amountsIn(web.json, detectAmount).filter((h) => h.kind === "currency").length).toBeGreaterThan(0);
    expect(figuresIn(web.json, [PAY_MINOR]).length).toBeGreaterThan(0);
    wrenCircle = String((await call("GET", "/api/sessions", undefined, wren.token)).json?.circles?.[0]?.id ?? "no-circle");
    wrenVat = await mint(wren.token, Array.from(new Set(readCalls.map((c) => c.tool.scope))));
  });

  it("answers no figure with a currency in any value or key, and none of the pay's digits", async () => {
    expect(readCalls.length).toBeGreaterThanOrEqual(14);
    const walked = await walkReads(wrenVat);
    // The read tools, and the three shipped GETs and four standing reads every village's agent has.
    expect(walked.called).toBeGreaterThanOrEqual(readCalls.length + 7);
    sayTokenHits(walked.tokenHits);
    // The moon did come back, with what is no amount: the invoice as where it stands, its two days and what stands in the way of sending it.
    const moon = (await tool(wrenVat, "get_my_moon")).json.result.structuredContent.moon;
    expect(moon).toMatchObject({ invoiceNeeded: true, invoice: { status: "draft", expectedOn: null, paidOn: null } });
    expect(Object.keys(moon.invoice).sort()).toEqual(["expectedOn", "paidOn", "sendRefusal", "status", "statusLine"]);
  });
});

describe.skipIf(!DB_CONFIGURED)("a camp set up by the operations role's agent, with one yes (the lead, 29 Dec 2026)", () => {
  const GUEST = { name: "Gale Winterbourne", email: "gale.winterbourne@example.test" };
  const day = (n: number) => new Date(Date.now() + (200 + n) * 86_400_000).toISOString().slice(0, 10);
  const says = { approvedBy: `The lead, for ${GUEST.name}`, approvalNote: `Set it all up, with ${GUEST.name} on it, ${GUEST.email}.` };
  const start = { summary: "Start the winter camp.", method: "POST", path: "/api/camp/desk/start", body: { title: "Winter Camp", startsOn: day(0), endsOn: day(4), words: { contact: "Nia: +000 0000 0000" }, ...says } };
  const setUp = {
    summary: `Switch the camp on for admins, start it and bring in ${GUEST.name} and the list.`,
    writes: [
      { summary: "Switch the camp on, for admins only.", method: "PUT", path: "/api/admin/modules/camp/lifecycle", body: { lifecycle: "preview", examples: false, ...says } },
      start,
      { summary: `Bring in ${GUEST.name} and the list.`, method: "POST", path: "/api/camp/desk/import", body: { file: { plan: [{ day: day(0), text: "Arrive." }], people: [{ ...GUEST, decision: "invite" }, { name: "Finn Moss" }] }, ...says } },
    ],
  };
  let vat = "";
  let founderId = "";
  const run = async (name: string, args: Record<string, unknown>) => {
    const r = await tool(vat, name, args);
    if (!r.json?.result) throw new Error(`${name} answered ${r.status}: ${r.text}`);
    return r.json.result;
  };
  /** Every table but the camp's own, read whole: whether any still holds these words. */
  const heldOutside = async (words: string): Promise<string[]> => {
    const [tables] = await pool.query<any[]>("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME NOT LIKE 'camp%'"); // module-review-ok: the scratch schema this suite provisioned, read to prove a guest is kept nowhere else
    const held: string[] = [];
    for (const { t } of tables) {
      const [rows] = await pool.query<any[]>(`SELECT * FROM \`${t}\``); // module-review-ok: as above
      if (JSON.stringify(rows).toLowerCase().includes(words.toLowerCase())) held.push(t);
    }
    return held;
  };

  it("is refused while full access is off", async () => {
    vat = await mint(founderToken, ["admin"]);
    founderId = String(((await sql("SELECT id FROM users WHERE email = ?", [`founder-${PORT}@example.test`]))[0] as any[])[0].id);
    const r = await run("admin_request", start);
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.detail?.code ?? r.content[0].text).toMatch(/always_a_person|a person's to read and to change/);
  });

  it("asks one yes that shows the list, writes nothing before it, and then sets the camp up", async () => {
    await sql("INSERT INTO org_roles (id, circle_id, name) VALUES ('r-ops-camp', 'c-ops-camp', 'Operations Lead Steward')");
    await sql("INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key) VALUES ('a-ops-camp', 'r-ops-camp', 'member', ?, ?)", [founderId, founderId]);
    expect((await call("PUT", "/api/admin/agent-accounts/full-access", { roleId: "r-ops-camp" })).status).toBe(200);

    const first = (await run("admin_batch", setUp)).structuredContent;
    expect(first, JSON.stringify(first).slice(0, 400)).toMatchObject({ confirmRequired: true, personYes: { status: "waiting" } });
    const card = (await call("GET", "/api/agent/confirmations")).json.waiting.find((w: any) => w.id === first.personYes.id);
    expect(card.detail.writes[2].body.file.people[0]).toMatchObject(GUEST);
    const early = await run("admin_batch", { ...setUp, confirmToken: first.confirmToken });
    expect(early.isError).toBe(true);
    expect((await call("GET", "/api/camp/desk")).status).toBe(404);

    expect((await call("POST", `/api/agent/confirmations/${first.personYes.id}/confirm`)).status).toBe(200);
    const done = (await run("admin_batch", { ...setUp, confirmToken: first.confirmToken })).structuredContent;
    expect(done, JSON.stringify(done).slice(0, 600)).toMatchObject({ written: true });
    expect(done.made.map((m: any) => m.index)).toEqual([0, 1, 2]);

    // The camp stands, for an admin only, and nobody was written to or given a way in.
    const desk = (await call("GET", "/api/camp/desk")).json;
    expect(desk).toMatchObject({ title: "Winter Camp", people: expect.arrayContaining([expect.objectContaining({ name: GUEST.name, decision: "invite" })]) });
    expect((await call("GET", "/api/camp/door", undefined, "")).status).toBe(404);
    expect((await call("GET", "/api/camp/desk", undefined, ana.token)).status).toBe(404);
  });

  it("reads nothing back, changes nobody already there, and gathers nothing unrelated, and nobody is asked", async () => {
    const gale = (await call("GET", "/api/camp/desk")).json.people.find((p: any) => p.name === GUEST.name);
    // What a guest writes to the hosts only stays with them, with open reads too (the second reader, 30 Dec 2026).
    expect((await call("PUT", "/api/admin/agent-accounts/full-access/reads-open", { on: true })).status).toBe(200);
    for (const path of ["/api/camp/desk", "/api/camp/desk/private", "/api/camp/me"]) expect((await run("admin_request", { method: "GET", path })).isError, path).toBe(true);
    const listed = await call("PUT", "/api/admin/agent-admin-paths", { paths: [{ method: "GET", path: "/api/camp/desk/private", confirm: "agent", label: "x" }] });
    expect(listed.status, "a saved list cannot open it").not.toBe(200);
    const refused: Array<[string, string, Record<string, unknown>]> = [
      ["PATCH", `people/${gale.id}`, { email: "somebody.else@example.test" }], ["PATCH", `people/${gale.id}`, { reply: "cant" }], ["DELETE", `people/${gale.id}`, {}],
      ["POST", `people/${gale.id}/link`, {}], ["POST", `people/${gale.id}/send`, {}], ["PUT", "settings", { startsOn: "2026-01-05", endsOn: "2026-01-08" }], ["PUT", "settings", { words: { purpose: "" }, desk: { replyTo: "whoever.else@example.test" } }], ["PUT", `days/${day(0)}`, { text: "" }], ["POST", "people", { name: "New Guest" }], ["POST", "blocks", { day: day(0), start: 540, end: 600, title: "New" }],
    ];
    for (const [method, path, body] of refused) expect((await run("admin_request", { summary: "Change something on the camp's desk.", method, path: `/api/camp/desk/${path}`, body: { ...body, ...says } })).isError, `${method} ${path}`).toBe(true);
    const mixed = await run("admin_batch", { summary: "Bring in a list and change a setting.", writes: [{ summary: "Bring in one more list.", method: "POST", path: "/api/camp/desk/import", body: { file: { people: [{ name: "New Guest" }] }, ...says } }, { summary: "Change how many days ahead the calendar shows.", method: "PUT", path: "/api/admin/variables/events.upcoming_days", body: { value: 30, ...says } }] });
    expect(mixed.isError).toBe(true);
    expect((await call("GET", "/api/agent/confirmations")).json.waiting).toEqual([]);
  });

  it("refuses a named read on the built server, and a HEAD leaves no audit row, through the connector or by hand", async () => {
    const rows = async (like: string) => Number(((await sql("SELECT COUNT(*) AS n FROM health_events WHERE kind = 'audit' AND text LIKE ?", [like]))[0] as any[])[0].n);
    // Full access is on with reads open here. A read the rule names is refused, and the read beside it answers.
    const named = await run("admin_request", { method: "GET", path: "/api/admin/comms/settings" });
    expect([named.isError, named.structuredContent?.detail?.code]).toEqual([true, "always_a_person"]);
    expect((await run("admin_request", { method: "GET", path: "/api/admin/modules" })).isError).toBe(false);

    const heads = await rows("HEAD %");
    const change = `PUT /api/admin/players/${ben.id}/stage`;
    const changes = await rows(change);
    for (const path of ["/api/admin/modules", "/api/admin/variables"]) {
      expect((await run("admin_request", { method: "HEAD", path })).isError, path).toBe(false);
      expect((await call("HEAD", path)).status, path).toBe(200);
    }
    // A change made after them still leaves its row. Once that row is there, the rows before it have had their time.
    expect((await call("PUT", `/api/admin/players/${ben.id}/stage`, { stageId: "member" })).status).toBe(200);
    for (let i = 0; i < 50 && (await rows(change)) === changes; i++) await new Promise((r) => setTimeout(r, 100));
    expect(await rows(change)).toBe(changes + 1);
    expect(await rows("HEAD %")).toBe(heads);
  });

  it("changes the camp's words with one yes, from what they say now, and reads no more than those words", async () => {
    // A fresh token: one makes 20 writes an hour, and this suite is near it.
    vat = await mint(founderToken, ["admin"]);
    const texts = async () => (await run("admin_request", { method: "GET", path: "/api/camp/desk/words" })).structuredContent.texts as { where: string; now: string }[];
    const was = (await texts()).find((x) => x.where === "title")!.now;
    expect(JSON.stringify(await texts())).not.toMatch(new RegExp(`${GUEST.name}|@example|000 0000`));
    const write = { summary: "Rename the camp.", method: "PATCH", path: "/api/camp/desk/words", body: { changes: [{ where: "title", was, now: "Riverside Camp" }], ...says } };
    const asked = (await run("admin_request", write)).structuredContent;
    expect((await texts()).find((x) => x.where === "title")!.now, "nothing before the yes").toBe(was);
    expect((await call("GET", "/api/agent/confirmations")).json.waiting[0].detail.writes[0].body).toEqual({ changes: [{ where: "title", was, now: "Riverside Camp" }] });
    expect((await call("POST", `/api/agent/confirmations/${asked.personYes.id}/confirm`)).status).toBe(200);
    expect((await run("admin_request", { ...write, confirmToken: asked.confirmToken })).structuredContent.answer).toMatchObject({ ok: true, changed: 1 });
    expect((await call("GET", "/api/camp/desk")).json.title).toBe("Riverside Camp");
  });

  it("sets the camp's schedule with one yes, from the week as it stands, and reads nothing of a guest's or of a place", async () => {
    const [walk, open] = [{ day: day(0), start: 540, end: 600, title: "Land walk", place: "Gate code 4711" }, { day: day(1), start: 600, end: 660, title: "Open time", kind: "open" }];
    for (const b of [walk, open]) expect((await call("POST", "/api/camp/desk/blocks", b)).status).toBe(200);
    // A guest's session stands in the open time.
    const [ids, camps] = [(await call("GET", "/api/camp/desk")).json.blocks as { id: string; title: string }[], (await sql("SELECT id FROM camps"))[0] as { id: string }[]];
    await sql("INSERT INTO camp_offers (id, camp_id, kind, title, text, state) VALUES ('co-gale', ?, 'offer', ?, ?, 'placed')", [camps[0]!.id, `Songs with ${GUEST.name}`, GUEST.email]);
    await sql("UPDATE camp_blocks SET offer_id = 'co-gale' WHERE id = ?", [ids.find((b) => b.title === "Open time")!.id]);
    const read = async () => (await run("admin_request", { method: "GET", path: "/api/camp/desk/schedule" })).structuredContent.times as Record<string, unknown>[];
    const stood = await read();
    expect(stood).toMatchObject([{ start: "09:00", title: "Land walk", hasOffer: false, placeMark: expect.stringMatching(/^[\w-]{12}$/) }, { start: "10:00", title: "Open time", hasOffer: true, placeMark: "" }]);
    expect(JSON.stringify(stood)).not.toMatch(new RegExp(`${GUEST.name}|Songs|@example|4711|co-gale|cb-`));

    const { hasOffer: _o, placeMark: _p, ...stays } = stood[1]!;
    const now = [stays, { day: day(2), start: "7:30", end: "8:30", kind: "held", title: "Morning movement", titleEs: "Movimiento", text: "", textEs: "" }];
    const write = { summary: "Set the week as we said on the call.", method: "PUT", path: "/api/camp/desk/schedule", body: { was: stood, now, ...says } };
    const asked = (await run("admin_request", write)).structuredContent;
    expect(await read(), "nothing before the yes").toEqual(stood);
    expect((await call("GET", "/api/agent/confirmations")).json.waiting[0].detail.writes[0].body, "the card holds all of it").toEqual({ was: stood, now });
    expect((await call("POST", `/api/agent/confirmations/${asked.personYes.id}/confirm`)).status).toBe(200);
    expect((await run("admin_request", { ...write, confirmToken: asked.confirmToken })).structuredContent.answer).toMatchObject({ ok: true, kept: 1, changed: 0, added: 1, removed: 1 });
    expect((await read()).map((x) => [x.start, x.title, x.hasOffer])).toEqual([["10:00", "Open time", true], ["07:30", "Morning movement", false]]);
    const [[kept]] = (await sql("SELECT detail_json, approval_note FROM agent_write_confirmations WHERE id = ?", [asked.personYes.id])) as any;
    expect(kept, "a settled approval lets go of what it carried").toEqual({ detail_json: null, approval_note: null });
  });

  it("writes down the answers guests gave by email with one yes, over none that is there, and asks again for the next", async () => {
    const people = async () => ((await call("GET", "/api/camp/desk")).json.people as any[]).map((p) => [p.name, p.reply, p.days]);
    const before = await people();
    expect(before).toContainEqual([GUEST.name, "", []]);
    // Finn has no yes yet. The days come in the order the email said them.
    const replies = [{ name: GUEST.name.toLowerCase(), reply: "coming", days: [day(1), day(0)] }, { name: "Finn Moss", reply: "cant", days: [] }];
    const write = { summary: `Write down that ${GUEST.name} comes on two days.`, method: "PUT", path: "/api/camp/desk/replies", body: { replies, ...says } };
    const asked = (await run("admin_request", write)).structuredContent;
    expect((await run("admin_request", { ...write, confirmToken: asked.confirmToken })).isError, "no yes yet").toBe(true);
    expect(await people(), "nothing before the yes").toEqual(before);
    const card = (await call("GET", "/api/agent/confirmations")).json.waiting[0];
    expect(card.detail.writes[0].body, "the card holds all of it").toEqual({ replies });
    expect(card.platformSays).toContain("only for people with no answer yet");
    expect((await call("POST", `/api/agent/confirmations/${asked.personYes.id}/confirm`)).status).toBe(200);
    expect((await run("admin_request", { ...write, confirmToken: asked.confirmToken })).structuredContent.answer).toEqual({ ok: true, saved: 1, notSaved: ["Finn Moss"] });
    const after = before.map((p) => (p[0] === GUEST.name ? [GUEST.name, "coming", [day(0), day(1)]] : p));
    expect(await people()).toEqual(after);

    // A yes is for one write. The same list again, as an agent that looks every day would send it, waits for another.
    expect((await run("admin_request", { ...write, confirmToken: asked.confirmToken })).structuredContent.detail.code, "the yes is spent").toBe("person_yes_missing");
    const next = (await run("admin_request", write)).structuredContent;
    expect(next).toMatchObject({ confirmRequired: true, personYes: { status: "waiting" } });
    expect(next.personYes.id).not.toBe(asked.personYes.id);
    expect((await run("admin_request", { ...write, confirmToken: next.confirmToken })).isError).toBe(true);
    expect((await call("POST", `/api/agent/confirmations/${next.personYes.id}/decline`)).status).toBe(200);
    expect(await people()).toEqual(after);
    const [[kept]] = (await sql("SELECT summary, detail_json, approval_note FROM agent_write_confirmations WHERE id = ?", [asked.personYes.id])) as any;
    expect(kept, "a settled approval lets go of what it carried").toEqual({ summary: expect.stringContaining("write down answers guests gave by email"), detail_json: null, approval_note: null });

    // Somebody answers while the card waits for its yes. Theirs stands, and the agent hears who was left out.
    const id = ((await call("GET", "/api/camp/desk")).json.people as any[]).find((p) => p.name === GUEST.name).id;
    const answer = async (reply: string, days: string[]) => expect((await call("PATCH", `/api/camp/desk/people/${id}`, { reply, days })).status).toBe(200);
    await answer("", []);
    const late = (await run("admin_request", write)).structuredContent;
    await answer("cant", []);
    expect((await call("POST", `/api/agent/confirmations/${late.personYes.id}/confirm`)).status).toBe(200);
    expect((await run("admin_request", { ...write, confirmToken: late.confirmToken })).structuredContent.answer).toEqual({ ok: true, saved: 0, notSaved: replies.map((r) => r.name) });
    expect(await people()).toContainEqual([GUEST.name, "cant", []]);
    await answer("coming", [day(0), day(1)]);
    expect(await people()).toEqual(after);
  });

  it("gives no address to somebody already on the list", async () => {
    const again = { summary: "Bring in one more list.", method: "POST", path: "/api/camp/desk/import", body: { file: { people: [{ name: "finn moss", email: "whoever.else@example.test" }, { name: "Ivy Brook", decision: "invite", invited: true, emailed: true, reply: "coming", days: [day(0)] }] }, ...says } };
    const first = (await run("admin_request", again)).structuredContent;
    expect((await call("POST", `/api/agent/confirmations/${first.personYes.id}/confirm`)).status).toBe(200);
    expect((await run("admin_request", { ...again, confirmToken: first.confirmToken })).structuredContent.answer).toMatchObject({ added: 1, updated: 0 });
    const [rows] = await sql("SELECT email FROM camp_people WHERE name = 'Finn Moss'");
    expect(rows).toEqual([{ email: null }]);
    // What a guest answered, and who wrote to them, is never an agent's to state.
    const ivy = (await call("GET", "/api/camp/desk")).json.people.find((p: any) => p.name === "Ivy Brook");
    expect(ivy).toMatchObject({ decision: "invite", reply: "", days: [], invited: false, emailed: false });
  });

  it("keeps the guest nowhere but in the camp, whether the yes was used, a no, or never pressed", async () => {
    const one = { summary: `Add ${GUEST.name} again.`, method: "POST", path: "/api/camp/desk/import", body: { file: { people: [GUEST] }, ...says } };
    const no = (await run("admin_request", one)).structuredContent;
    expect(await heldOutside(GUEST.email)).toEqual(["agent_write_confirmations"]);
    expect((await call("POST", `/api/agent/confirmations/${no.personYes.id}/decline`)).status).toBe(200);
    expect(await heldOutside(GUEST.email)).toEqual([]);

    await run("admin_request", { ...one, summary: `Add ${GUEST.name} a third time.` });
    await sql("UPDATE agent_write_confirmations SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE status = 'waiting'");
    expect(await forgetLapsedGuestLists(pool)).toBe(1);
    expect(await forgetLapsedGuestLists(pool)).toBe(0);

    // A token writes twenty times an hour, and this suite needs a few more.
    vat = await mint(founderToken, ["admin"]);
    // An agent that types a guest where the path goes, and one that names the desk in a sentence about something else.
    await run("admin_request", { summary: "Change this guest.", method: "PATCH", path: `/api/camp/desk/people/${GUEST.name.replace(" ", "-")}`, body: { note: "x", ...says } });
    const plain = { summary: "Show thirty days ahead (/api/camp/desk).", method: "PUT", path: "/api/admin/variables/events.upcoming_days", body: { value: 30, approvedBy: "The lead", approvalNote: "Yes, thirty days." } };
    const asked = (await run("admin_request", plain)).structuredContent;
    expect((await call("POST", `/api/agent/confirmations/${asked.personYes.id}/confirm`)).status).toBe(200);
    expect((await run("admin_request", { ...plain, confirmToken: asked.confirmToken })).isError ?? false).toBe(false);
    // A sentence cut in the middle of an emoji is JSON to JavaScript and not to MySQL: No, Yes and the daily job go on as before.
    const cut = { ...plain, summary: `${"a".repeat(399)}\u{1F331} and on.` };
    const odd = (await run("admin_request", { ...cut, body: { ...cut.body, value: 32 } })).structuredContent;
    expect((await call("POST", `/api/agent/confirmations/${odd.personYes.id}/decline`)).status).toBe(200);
    const again = (await run("admin_request", cut)).structuredContent;
    expect((await call("POST", `/api/agent/confirmations/${again.personYes.id}/confirm`)).status).toBe(200);
    const done = await run("admin_request", { ...cut, confirmToken: again.confirmToken });
    expect(done.isError ?? false, JSON.stringify(done)).toBe(false);
    await run("admin_request", { ...cut, body: { ...cut.body, value: 31 } });
    await sql("UPDATE agent_write_confirmations SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE status = 'waiting'");
    await sweepCamp(pool);
    await sql("DELETE FROM agent_write_confirmations WHERE id IN (?)", [[odd.personYes.id, again.personYes.id]]);
    const [kept] = await sql("SELECT summary, approval_note, detail_json FROM agent_write_confirmations WHERE id = ?", [asked.personYes.id]);
    expect((kept as any[])[0]).toMatchObject({ summary: plain.summary, approval_note: "Yes, thirty days.", detail_json: expect.stringContaining("upcoming_days") });
    await sql("DELETE FROM agent_write_confirmations WHERE id = ?", [asked.personYes.id]);

    for (const words of [GUEST.email, GUEST.name, "+000 0000 0000"]) expect(await heldOutside(words), words).toEqual([]);
    expect(logs.join("")).not.toMatch(/winterbourne/i);
    // What is kept says which change, who decided and when.
    const [rows] = await sql("SELECT status, summary, decided_by_user_id FROM agent_write_confirmations WHERE status = 'spent'");
    // One for each of these, and two for the answers given by email.
    expect(rows).toHaveLength(6);
    for (const words of ["3 changes", "bring in a prepared camp", "change the camp's own words", "set the times of the schedule", "write down answers guests gave by email"]) expect(rows).toContainEqual({ status: "spent", summary: expect.stringContaining(words), decided_by_user_id: founderId });
    expect((await call("PUT", "/api/admin/agent-accounts/full-access", { roleId: null })).status).toBe(200);
  });
});
