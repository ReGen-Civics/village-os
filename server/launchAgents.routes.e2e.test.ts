/**
 * AN AGENT ACCOUNT NEVER GIVES A ROLE, NEVER HOLDS THE FOUNDER ROLE, IS NEVER
 * ON A LAUNCH ROLL AND NEVER VOTES (the composed review of train 150, blocker
 * 1: on an issuing village before its vote, an agent account gave itself the
 * founder role and its launch vote was recorded). And only a founder gives the
 * founder role (Rye, 2026-11-28), an admin who is not one never does.
 *
 * Round 2 (the coordinator, train 151's lead): an agent account is on no roll
 * and holds no delegation either way, and a founder is never marked an agent
 * account. An account marked before that refusal existed is written here by
 * fixture SQL, and it opens no launch vote.
 *
 * One issuing village walks it over HTTP against the built server. THE CASES
 * RUN IN ORDER: run the whole file, never a `-t` slice. Run `pnpm build`
 * first. Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { clearTheJourney, makeFounders } from "./db/launchGovernanceFixture";
import { TIER_FLOORS } from "../shared/governanceEngine";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  console.warn("[launchAgents.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");

/** This suite's port window. `scripts/check-e2e-ports.mjs` holds it apart from every other file's. */
const PORT = 12325 + (process.pid % 125); // the upper half of the ratify suite's window
const BASE = `http://localhost:${PORT}`;
const ADMIN = "launchagents-admin";
const PASSWORD = "LaunchAgentsTest123!";

/** The day this village began issuing, long before any vote. It must come out of the vote exactly as it went in. */
const ISSUING_SINCE = "2026-03-14T09:26:53Z";
const NOTE_0112 =
  "This village was already issuing tokens before the launch vote existed. Migration 0112 read that from the ledger and recorded the Game as started, with no ballot behind it.";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];

let founderToken = "";
let founderId = "";
let wrenToken = "";
let wrenId = "";
let idaToken = "";
let idaId = "";
let tamToken = "";
let tamId = "";

interface Answer { status: number; json: any }

async function call(
  method: string,
  route: string,
  opts: { body?: unknown; token?: string | null } = {},
): Promise<Answer> {
  const token = opts.token === undefined ? founderToken : opts.token;
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", {
    token: "",
    body: { name, email: `${slug}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"] },
  });
  expect(r.status, `${name} must register`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

/** Mark an account an agent's the way a village could before marking a founder was refused: by its row. */
const markedBeforeTheRefusal = async (id: string) => {
  await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
};

const voices = async (): Promise<number> => Number((await call("GET", "/api/admin/launch")).json?.vote?.membersWithAVoice);

/** Push a ballot's window into the past: the clock, never a status change. */
const expire = async (ballotId: string) => {
  await pool.query("UPDATE ballots SET closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = ?", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
};

/** The game-start document exactly as it stands, read raw. */
const gameStartRow = async (): Promise<any | null> => {
  const [rows] = await pool.query<any[]>("SELECT value FROM app_config WHERE config_key = 'game-start'"); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  if (!rows[0]) return null;
  return typeof rows[0].value === "string" ? JSON.parse(rows[0].value) : rows[0].value;
};

const launchBallots = async (): Promise<Array<{ id: string; status: string; title: string; unity: number; quorum: number; roll: number; doc: string }>> => {
  const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "SELECT id, status, title, unity_pct, quorum_pct, electorate_count, doc_markdown FROM ballots WHERE subject_type = 'village_launch' ORDER BY created_at, id",
  );
  return rows.map((r) => ({
    id: String(r.id), status: String(r.status), title: String(r.title), unity: Number(r.unity_pct), quorum: Number(r.quorum_pct),
    roll: Number(r.electorate_count), doc: String(r.doc_markdown ?? ""),
  }));
};

const rollOf = async (ballotId: string): Promise<string[]> => {
  const [rows] = await pool.query<any[]>("SELECT user_id FROM ballot_electorate WHERE ballot_id = ? ORDER BY user_id", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows.map((r) => String(r.user_id)).sort();
};

const vote = (ballotId: string, token: string, choice: string) =>
  call("POST", `/api/governance/ballots/${ballotId}/vote`, { token, body: { choice } });

const variable = async (key: string): Promise<string | null> => {
  const [rows] = await pool.query<any[]>("SELECT value FROM game_variables WHERE config_key = ?", [key]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows[0] ? String(rows[0].value) : null;
};

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) {
    throw new Error(`${DIST} is missing. Run \`pnpm build\` before the ratifying launch vote route test.`);
  }
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-launchagents-"));
  /*
   * NOT STARTED at boot, so the founder can build the village and name a
   * second founder the way a founder does. The 0112-shaped `game-start` row is
   * written in the first case, which is the moment this village becomes one
   * that was issuing before the vote existed.
   */
  testDb = await provisionTestDb({ gameStarted: false });
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned

  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      // No background scheduler: the five-minute governance job is not this suite's subject, and its first tick would run 28 jobs against the schema under test.
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "launchagents-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      FRONTEND_URL: BASE,
      VILLAGE_SECRETS_KEY: "2e".repeat(32), // module-review-ok: fixture sealing key, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });

  const boot = await call("POST", "/api/admin/bootstrap", {
    token: "",
    body: { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Mara Fenn" },
  });
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: "", body: { token: claim, password: PASSWORD } });
  founderToken = String(setPw.json?.token ?? "");
  founderId = String(setPw.json?.user?.id ?? "");
  expect(founderToken, "founder must hold a session").toBeTruthy();

  await clearTheJourney(call, { name: "Wealden" });

  const wren = await register("Wren Ashby", "wren");
  wrenToken = wren.token; wrenId = wren.id;
  const ida = await register("Ida Kestrel", "ida");
  idaToken = ida.token; idaId = ida.id;
  const tam = await register("Tam Reyes", "tam");
  tamToken = tam.token; tamId = tam.id;
  for (const id of [founderId, wrenId, idaId, tamId]) {
    const r = await call("PUT", `/api/admin/players/${id}/stage`, { body: { stageId: "member" } });
    expect(r.status, `${id} reaches member`).toBe(200);
  }
  // TWO founders, which is one short of the rule as shipped. Ida and Tam are members.
  await makeFounders(call, [wrenId]);
}, 240_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

let eliToken = "";
let eliId = "";
let launchBallot = "";

describe.skipIf(!DB_CONFIGURED)("an agent account on an issuing village, before its launch vote (train 150's review, blocker 1)", () => {
  it("the village is issuing and has no launch on record, and Eli is marked an agent account", async () => {
    await pool.query("INSERT INTO app_config (config_key, value) VALUES ('game-start', ?)", [ // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      JSON.stringify({ startedAt: ISSUING_SINCE, ballotId: null, startedBy: null, note: NOTE_0112 }),
    ]);
    expect((await call("GET", "/api/admin/launch")).json?.vote?.ratifying).toBe(true);
    const eli = await register("Eli Varden", "eli");
    eliToken = eli.token; eliId = eli.id;
    expect((await call("PUT", `/api/admin/players/${eliId}/stage`, { body: { stageId: "member" } })).status).toBe(200);
    expect((await call("PUT", `/api/admin/users/${eliId}/role`, { body: { role: "admin", addressUnprovedOk: true } })).status).toBe(200);
    const before = await voices();
    const marked = await call("PUT", `/api/admin/players/${eliId}/agent`, { body: { isAgent: true } });
    expect(marked.status, JSON.stringify(marked.json)).toBe(200);
    // AN AGENT ACCOUNT IS ON NO ROLL, the one every ordinary vote freezes included (round 2, B1).
    expect(await voices()).toBe(before - 1);
    // A fresh session, as the review signed in.
    const signedIn = await call("POST", "/api/auth/login", { token: "", body: { email: `eli-${PORT}@example.test`, password: PASSWORD } });
    if (signedIn.status === 200 && signedIn.json?.token) eliToken = String(signedIn.json.token);
  });

  it("AN AGENT ACCOUNT GIVES NO ROLE: not the founder role to itself, not to anybody, not any other access", async () => {
    const self = await call("PUT", `/api/admin/users/${eliId}/role`, { token: eliToken, body: { role: "founder", addressUnprovedOk: true } });
    expect(self.status, JSON.stringify(self.json)).toBe(403);
    expect(String(self.json?.error)).toBe("An agent account does not change anyone's role.");
    const other = await call("PUT", `/api/admin/users/${tamId}/role`, { token: eliToken, body: { role: "founder", addressUnprovedOk: true } });
    expect(other.status).toBe(403);
    const access = await call("PUT", `/api/admin/users/${tamId}/role`, { token: eliToken, body: { role: "admin", addressUnprovedOk: true } });
    expect(access.status).toBe(403);
    const [rows] = await pool.query<any[]>("SELECT id, role FROM users WHERE id IN (?, ?)", [eliId, tamId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(Object.fromEntries(rows.map((r) => [String(r.id), String(r.role)]))).toEqual({ [eliId]: "admin", [tamId]: "member" });
  });

  it("AND NEVER RECEIVES THE FOUNDER ROLE, even from a founder", async () => {
    const given = await call("PUT", `/api/admin/users/${eliId}/role`, { body: { role: "founder", addressUnprovedOk: true } });
    expect(given.status, JSON.stringify(given.json)).toBe(409);
    expect(String(given.json?.error)).toBe("An agent account cannot hold the founder role.");
  });

  it("ONLY A FOUNDER GIVES THE FOUNDER ROLE: an admin who is not one is refused, on an issuing village too", async () => {
    const admin = await register("Sol Marsh", "sol");
    expect((await call("PUT", `/api/admin/users/${admin.id}/role`, { body: { role: "admin", addressUnprovedOk: true } })).status).toBe(200);
    const byAdmin = await call("PUT", `/api/admin/users/${tamId}/role`, { token: admin.token, body: { role: "founder", addressUnprovedOk: true } });
    expect(byAdmin.status, JSON.stringify(byAdmin.json)).toBe(403);
    expect(String(byAdmin.json?.error)).toBe("Only a founder can give the founder role");
    // A founder may, with no second confirm.
    expect((await call("PUT", `/api/admin/users/${tamId}/role`, { body: { role: "founder", addressUnprovedOk: true } })).status).toBe(200);
  });

  it("AN AGENT ACCOUNT NEITHER HANDS ITS VOICE ON NOR HOLDS ANYBODY'S (round 2, B1)", async () => {
    const gives = await call("PUT", "/api/governance/delegation", { token: eliToken, body: { delegateId: tamId } });
    expect([400, 403], JSON.stringify(gives.json)).toContain(gives.status);
    const holds = await call("PUT", "/api/governance/delegation", { token: tamToken, body: { delegateId: eliId } });
    expect(holds.status, JSON.stringify(holds.json)).toBe(400);
    expect(String(holds.json?.error)).toBe("An agent account does not vote, so it neither hands its voice to anybody nor holds anybody's");
    const [rows] = await pool.query<any[]>("SELECT delegator_id FROM delegations WHERE delegator_id IN (?, ?)", [eliId, tamId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(rows).toEqual([]);
  });

  it("A FOUNDER IS NEVER MARKED AN AGENT ACCOUNT: refused, and the role and the flag stay as they were (round 2, B2)", async () => {
    expect((await call("PUT", `/api/admin/users/${idaId}/role`, { body: { role: "founder", addressUnprovedOk: true } })).status).toBe(200);
    const marked = await call("PUT", `/api/admin/players/${idaId}/agent`, { body: { isAgent: true } });
    expect(marked.status, JSON.stringify(marked.json)).toBe(409);
    expect(marked.json?.code).toBe("agent_holds_founder_role");
    const [rows] = await pool.query<any[]>("SELECT role, is_agent FROM users WHERE id = ?", [idaId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect({ role: String(rows[0].role), agent: Number(rows[0].is_agent ?? 0) }).toEqual({ role: "founder", agent: 0 });
  });

  it("AN AGENT ACCOUNT IS NEVER ON A LAUNCH ROLL, even one that holds the founder role", async () => {
    // Ida holds the founder role and is marked an agent account the way a village could before that was refused.
    await markedBeforeTheRefusal(idaId);
    const read = (await call("GET", "/api/admin/launch")).json;
    const names = (read?.vote?.founders ?? []).map((f: any) => String(f.id));
    expect(names).not.toContain(idaId);
    expect(names.sort()).toEqual([founderId, wrenId, tamId].sort());
    expect(read?.vote?.onTheRoll).toBe(3);
  });

  it("AN AGENT ACCOUNT HOLDING THE FOUNDER ROLE OPENS NO LAUNCH VOTE and names no slate (round 2, B2)", async () => {
    const asked = await call("POST", "/api/admin/launch/propose", { token: idaToken, body: { slate: [idaId] } });
    expect(asked.status, JSON.stringify(asked.json)).toBe(403);
    expect(String(asked.json?.error)).toBe("Asking the village to start its Game is a founder's act");
    expect(await launchBallots()).toEqual([]);
  });

  it("the vote opens on a roll of three people, with no agent on it", async () => {
    const asked = await call("POST", "/api/admin/launch/propose", { body: { slate: [founderId] } });
    expect(asked.status, JSON.stringify(asked.json)).toBe(200);
    const [rows] = await pool.query<any[]>("SELECT id FROM ballots WHERE subject_type = 'village_launch'"); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    launchBallot = String(rows[0].id);
    const [roll] = await pool.query<any[]>("SELECT user_id FROM ballot_electorate WHERE ballot_id = ?", [launchBallot]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(roll.map((r) => String(r.user_id)).sort()).toEqual([founderId, wrenId, tamId].sort());
  });

  it("AN AGENT ACCOUNT'S VOTE IS REFUSED on any ballot: off the roll, and on it", async () => {
    const off = await call("POST", `/api/governance/ballots/${launchBallot}/vote`, { token: idaToken, body: { choice: "yes" } });
    expect(off.status).toBe(409);
    // Wren is on the frozen roll. Marked an agent account after it opened (by her row: marking a founder is refused
    // now), her vote is refused too.
    await markedBeforeTheRefusal(wrenId);
    const signedIn = await call("POST", "/api/auth/login", { token: "", body: { email: `wren-${PORT}@example.test`, password: PASSWORD } });
    const token = signedIn.status === 200 && signedIn.json?.token ? String(signedIn.json.token) : wrenToken;
    const on = await call("POST", `/api/governance/ballots/${launchBallot}/vote`, { token, body: { choice: "yes" } });
    expect(on.status, JSON.stringify(on.json)).toBe(409);
    expect(String(on.json?.error)).toBe("An agent account does not vote. Votes are cast by the people of the village");
    const [votes] = await pool.query<any[]>("SELECT user_id FROM ballot_votes WHERE ballot_id = ?", [launchBallot]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(votes.map((v) => String(v.user_id))).not.toContain(wrenId);
    expect(votes.map((v) => String(v.user_id))).not.toContain(idaId);
  });

  it("THE CARD SAYS SO: Wren is named, two people can still answer, and three yeses are out of reach (round 2, the polish)", async () => {
    const read = (await call("GET", "/api/admin/launch")).json;
    expect(read?.vote?.openBallot?.id).toBe(launchBallot);
    expect(read?.vote?.openBallot?.silenced).toEqual(["Wren"]);
    expect(read?.vote?.openBallot?.canStillAnswer).toBe(2);
    expect(read?.vote?.openBallot?.cannotCarry).toBe(true);
  });
});

/*
 * A STOP THAT HOLDS (Rye, 28 Nov 2026, item 22: "Let's go with yes"; shared/agentStop.ts), through the built server.
 * A person stops an agent account: its keys and sessions end, it cannot sign in, it gets no new key, and a key that
 * somehow outlived the stop does not resolve. Only a person lifts it, and lifting opens nothing old.
 */
describe.skipIf(!DB_CONFIGURED)("a stop that holds", () => {
  it("stops an agent account at sign-in, the key mint and every key, until a person lifts it", async () => {
    const email = `stop-bot-${PORT}@example.test`;
    const bot = await register("Sorrel Bot", "stop-bot");
    const marked = await call("PUT", `/api/admin/players/${bot.id}/agent`, { body: { isAgent: true } });
    expect(marked.status, JSON.stringify(marked.json)).toBe(200);
    const mint = () => call("POST", "/api/agent/tokens", { token: bot.token, body: { name: "stop test", scopes: ["me.read"] } });
    const minted = await mint();
    expect(minted.status, JSON.stringify(minted.json)).toBe(200);
    const key = String(minted.json?.token ?? "");
    expect((await call("GET", "/api/agent/v1/me", { token: key })).status).toBe(200);

    // Never an agent's act, and never through the connector, even a person's.
    const viaConnector = await fetch(`${BASE}/api/admin/agent-accounts/${bot.id}/stop`, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${founderToken}`, "x-village-connector": "1" },
      body: JSON.stringify({ stop: true }),
    });
    expect(viaConnector.status).toBe(403);

    const stopped = await call("PUT", `/api/admin/agent-accounts/${bot.id}/stop`, { body: { stop: true, reason: "it kept retrying a refused path" } });
    expect(stopped.status, JSON.stringify(stopped.json)).toBe(200);
    expect(stopped.json?.tokensEnded).toBe(1);
    const record = (await call("GET", "/api/admin/agent-accounts")).json?.stops ?? [];
    expect(record.find((r: any) => r.userId === bot.id)).toMatchObject({ by: founderId, reason: "it kept retrying a refused path" });

    // Its session, its key, a new sign-in and a new key: all refused.
    expect((await call("GET", "/api/me/profile", { token: bot.token })).status).toBe(401);
    expect((await call("GET", "/api/agent/v1/me", { token: key })).status).toBe(401);
    const signIn = await call("POST", "/api/auth/login", { token: null, body: { email, password: PASSWORD } });
    expect(signIn.status).toBe(403);
    expect(signIn.json?.error).toBe("agent_stopped");

    // Marking the account as a person's again does NOT lift the stop (the coordinator, 30 Nov 2026): only its own route
    // lifts it, so nobody undoes a stop by accident.
    const unmarked = await call("PUT", `/api/admin/players/${bot.id}/agent`, { body: { isAgent: false } });
    expect(unmarked.status, JSON.stringify(unmarked.json)).toBe(200);
    expect(((await call("GET", "/api/admin/agent-accounts")).json?.stops ?? []).map((r: any) => r.userId)).toContain(bot.id);
    const stillStopped = await call("POST", "/api/auth/login", { token: null, body: { email, password: PASSWORD } });
    expect(stillStopped.status).toBe(403);
    expect(stillStopped.json?.error).toBe("agent_stopped");
    expect((await call("PUT", `/api/admin/players/${bot.id}/agent`, { body: { isAgent: true } })).status).toBe(200);

    // Lifted by a person: it signs in and mints again, and the key it held before the stop stays ended.
    expect((await call("PUT", `/api/admin/agent-accounts/${bot.id}/stop`, { body: { stop: false } })).status).toBe(200);
    const back = await call("POST", "/api/auth/login", { token: null, body: { email, password: PASSWORD } });
    expect(back.status, JSON.stringify(back.json)).toBe(200);
    bot.token = String(back.json?.token ?? "");
    expect((await call("GET", "/api/agent/v1/me", { token: key })).status).toBe(401);
    const again = await mint();
    expect(again.status).toBe(200);
    const fresh = String(again.json?.token ?? "");
    expect((await call("GET", "/api/agent/v1/me", { token: fresh })).status).toBe(200);

    // The stop itself holds a key, not only the revocation that comes with it: stopped by its row, the live key no longer resolves.
    await pool.query("UPDATE users SET agent_stopped_at = UTC_TIMESTAMP() WHERE id = ?", [bot.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const held = await call("GET", "/api/agent/v1/me", { token: fresh });
    expect(held.status).toBe(401);
    expect(held.json?.reason).toBe("stopped");
    // And its session, signed in after the lift and never ended: the session check reads the stops every few seconds.
    let status = 0;
    for (const end = Date.now() + 8_000; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) {
      status = (await call("GET", "/api/me/profile", { token: bot.token })).status;
      if (status === 401) break;
    }
    expect(status).toBe(401);
  });
});
