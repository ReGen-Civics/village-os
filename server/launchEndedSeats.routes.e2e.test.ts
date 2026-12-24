/**
 * A LAUNCH VOTE IN A VILLAGE WHOSE STEWARDS' PLACES ENDED YESTERDAY, over real HTTP against the built server.
 *
 * `role_holders` keeps the row when a term is over. At a launch such a place seats nobody already and stands in nobody's
 * way: everybody the proposal named who accepted is given the place again, holds what the vote says they hold, and reads it
 * in the running server. A founder the proposal did not name, and a member whose old place ended too, hold nothing.
 *
 * THE CASES RUN IN ORDER: run the whole file, never a `-t` slice. Run `pnpm build` first. Skips loudly without
 * TEST_DATABASE_URL. The writes one by one are in server/launchSeating.db.test.ts.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type { Pool } from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { clearTheJourney, makeFounders } from "./db/launchGovernanceFixture";
import { READ_AS_MEMBER_HEADER, READ_AS_MEMBER_VALUE } from "./lib/readAsMember";
import { HANDOVER_SET } from "../shared/capabilities";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[launchEndedSeats.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
/** This suite's port window. `scripts/check-e2e-ports.mjs` holds it apart from every other file's. */
const PORT = 20726 + (process.pid % 10);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "launchended-admin";
const PASSWORD = "LaunchEnded123!";
const STEWARD = "steward";
const YESTERDAY = new Date(Math.floor((Date.now() - 864e5) / 1000) * 1000);
const LONG_AGO = new Date(YESTERDAY.getTime() - 90 * 864e5);
/** The powers the launch gives the role. */
const OF_THE_ROLE = [...HANDOVER_SET].sort();

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: Pool;
const logs: string[] = [];
let mara = { token: "", id: "" };
let wren = { token: "", id: "" };
let ida = { token: "", id: "" };
let tam = { token: "", id: "" };

async function call(method: string, route: string, opts: { body?: unknown; token?: string | null; headers?: Record<string, string> } = {}): Promise<{ status: number; json: any }> {
  const token = opts.token === undefined ? mara.token : opts.token;
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...opts.headers },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rows = async (sql: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL and readbacks on the scratch schema this suite provisioned

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", { token: "", body: { name, email: `${slug}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"] } });
  expect(r.status, `${name} must register`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

async function startServer(): Promise<void> {
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb!.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "launchended-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      FRONTEND_URL: BASE,
      VILLAGE_SECRETS_KEY: "3c".repeat(32), // module-review-ok: fixture sealing key, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });
}

/** What this person may do through the roles they hold, read by the gate of the running server: an account's own standing is left out. */
const throughRoles = async (who: { token: string }): Promise<string[]> => {
  const r = await call("GET", "/api/me/capabilities", { token: who.token, headers: { [READ_AS_MEMBER_HEADER]: READ_AS_MEMBER_VALUE } });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return (r.json?.capabilities ?? []).filter((c: string) => (OF_THE_ROLE as readonly string[]).includes(c)).sort();
};
const steward = async (id: string): Promise<{ granted_by: string; runs: number } | null> => {
  const [r] = await rows("SELECT granted_by, term_ends_at > NOW() AS runs FROM role_holders WHERE role_id = ? AND user_id = ?", [STEWARD, id]);
  return r ? { granted_by: String(r.granted_by), runs: Number(r.runs) } : null;
};

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before this launch test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-launchended-"));
  testDb = await provisionTestDb({ gameStarted: false });
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  await startServer();

  const boot = await call("POST", "/api/admin/bootstrap", { token: "", body: { password: ADMIN, email: `mara-${PORT}@example.test`, name: "Mara Fenn" } });
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: "", body: { token: claim, password: PASSWORD } });
  mara = { token: String(setPw.json?.token ?? ""), id: String(setPw.json?.user?.id ?? "") };
  expect(mara.token, "the first founder must hold a session").toBeTruthy();
  await clearTheJourney(call, { name: "Wealden" });
  wren = await register("Wren Ashby", "wren");
  ida = await register("Ida Kestrel", "ida");
  tam = await register("Tam Reyes", "tam");
  for (const { id } of [mara, wren, ida, tam]) expect((await call("PUT", `/api/admin/players/${id}/stage`, { body: { stageId: "member" } })).status).toBe(200);
  await makeFounders(call, [wren.id, ida.id]);

  // The stewards of the season before, whose places all ended yesterday. The server starts anew over them, as after a night.
  await new Promise((gone) => { child!.once("exit", gone); child!.kill(); });
  await rows("INSERT INTO roles (id, name, description, capabilities) VALUES (?,?,?,?)", [STEWARD, "Steward", "Kept the village through the autumn.", JSON.stringify(["steward.veto"])]);
  for (const { id } of [mara, wren, ida, tam]) {
    await rows("INSERT INTO role_holders (id, role_id, user_id, granted_by, granted_at, term_ends_at) VALUES (?,?,?,?,?,?)", [`rh-autumn-${id}`.slice(0, 64), STEWARD, id, "first-days", LONG_AGO, YESTERDAY]);
    await rows("INSERT INTO role_holder_terms (id, role_id, user_id, term_started_at, term_ends_at) VALUES (?,?,?,?,?)", [`rht-autumn-${id}`.slice(0, 64), STEWARD, id, LONG_AGO, YESTERDAY]);
  }
  await startServer();
}, 300_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  await testDb?.drop();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

let ballot = "";
/** What each of them may do before the vote: a stage opens some of these keys to every member. */
const before = new Map<string, string[]>();

describe.skipIf(!DB_CONFIGURED)("the stewards' places ended yesterday, and today the village votes its launch", () => {
  it("control: before the vote nobody holds a steward's power through a role", async () => {
    for (const who of [mara, wren, ida, tam]) {
      before.set(who.id, await throughRoles(who));
      expect(before.get(who.id)).not.toContain("steward.veto");
    }
    // Nobody is seated, so all four read the same: what their stage opens.
    for (const who of [wren, ida, tam]) expect(before.get(who.id)).toEqual(before.get(mara.id));
    expect(before.get(mara.id)!.length).toBeLessThan(OF_THE_ROLE.length);
  });

  it("the vote names two of the three founders, both accept, and the third yes carries it", async () => {
    const asked = await call("POST", "/api/admin/launch/propose", { body: { slate: [mara.id, wren.id] } });
    expect(asked.status, JSON.stringify(asked.json)).toBe(200);
    [{ id: ballot }] = await rows("SELECT id FROM ballots WHERE subject_type = 'village_launch' AND status = 'open'");
    for (const who of [mara, wren]) {
      const yes = await call("POST", `/api/governance/ballots/${ballot}/vote`, { token: who.token, body: { choice: "yes", standsForSteward: true } });
      expect(yes.json, JSON.stringify(yes.json)).toMatchObject({ carried: false, standsForSteward: true });
    }
    const third = await call("POST", `/api/governance/ballots/${ballot}/vote`, { token: ida.token, body: { choice: "yes" } });
    expect(third.json?.carried, JSON.stringify(third.json)).toBe(true);
  });

  it("everybody the vote seated holds every power of the role, in the running server", async () => {
    for (const who of [mara, wren]) {
      expect(await steward(who.id)).toEqual({ granted_by: ballot, runs: 1 });
      expect(await throughRoles(who)).toEqual(OF_THE_ROLE);
    }
    const shelf = ((await call("GET", "/api/roles")).json as any[]).find((r) => r.id === STEWARD);
    expect(shelf?.holders?.map((h: any) => h.userId).sort()).toEqual([mara.id, wren.id].sort());
    expect((await call("GET", "/api/governance/stewards")).json?.stewards?.map((s: any) => s.userId).sort()).toEqual([mara.id, wren.id].sort());
  });

  it("whoever the vote did not name holds nothing, and their old place is as it ended", async () => {
    for (const who of [ida, tam]) {
      expect(await steward(who.id)).toEqual({ granted_by: "first-days", runs: 0 });
      expect(await throughRoles(who)).toEqual(before.get(who.id));
    }
  });

  it("both terms are in the history, and each steward was told once", async () => {
    for (const { id } of [mara, wren]) {
      const terms = await rows("SELECT ended_at, ended_by FROM role_holder_terms WHERE role_id = ? AND user_id = ? ORDER BY term_started_at", [STEWARD, id]);
      expect(terms.map((t) => [t.ended_at === null ? null : new Date(t.ended_at).getTime(), t.ended_by])).toEqual([[YESTERDAY.getTime(), null], [null, null]]);
      expect(await rows("SELECT title FROM notifications WHERE user_id = ? AND type = 'role_appointed'", [id])).toEqual([{ title: "The village started its Game, and you hold the Steward role" }]);
    }
  });
});
