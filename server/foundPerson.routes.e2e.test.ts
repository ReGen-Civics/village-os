/**
 * A PAYMENT, A SEAT AND A TITLE GO TO THE PERSON WHO WAS FOUND (server/lib/foundPerson.ts), over real HTTP against the
 * built server: what each door wrote carries the record's own id. A treasury's payment is in
 * server/circleTreasury.e2e.test.ts, and a venture's in server/lib/orgAccounts.test.ts.
 *
 * Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type { Pool } from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[foundPerson.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, never claimed by hand here.
const PORT = 20710 + (process.pid % 10);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "found-admin";
const PASSWORD = "FoundPerson123!";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: Pool;
let founder = { token: "", id: "" };
let ana = { token: "", id: "" };
let ben = { token: "", id: "" };
const serverLogs: string[] = [];

/** Ids are compared after the lookup. */
const sentAs = (id: string) => id.toUpperCase();

async function call(method: string, route: string, body?: unknown, token = founder.token): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* non-JSON stays visible through text */ }
  return { status: res.status, json, text };
}

const rows = async (sql: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: a readback on the scratch schema this suite provisioned

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", { name, email: `${slug}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"] }, "");
  expect(r.status, `${name} must register: ${r.text}`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the found person test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-found-"));
  // Before its Game starts a founder gives the steward's title and an admin the weights; the credits below come after.
  testDb = await provisionTestDb({ gameStarted: false });
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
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
      AUTH_TOKEN_SECRET: "found-person-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => serverLogs.push(String(d)));
  child.stderr?.on("data", (d) => serverLogs.push(String(d)));
  await waitForHealth({ base: BASE, logs: serverLogs, child });

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Found Founder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: PASSWORD }, "");
  founder = { token: String(setPw.json?.token ?? ""), id: String(setPw.json?.user?.id ?? "") };
  expect(founder.token, "the founder must hold a session").toBeTruthy();
  for (const module of ["governance", "library"]) {
    const on = await call("PUT", `/api/admin/modules/${module}/lifecycle`, { lifecycle: "members", examples: false });
    expect(on.status, `${module}: ${on.text}`).toBe(200);
  }
  ana = await register("Ana Marsh", "found-ana");
  ben = await register("Ben Alder", "found-ben");
  for (const who of [ana, ben]) expect(who.id, "control: an id has letters to it").not.toBe(sentAs(who.id));
}, 300_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  await testDb?.drop();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe.skipIf(!DB_CONFIGURED)("what is given goes to the person who was found", () => {
  it("a seat on the org chart, and no seat for an id that finds nobody", async () => {
    expect((await call("POST", "/api/admin/org/roles", { id: "found-tender", name: "Tender", aim: "Keep the paths clear." })).status).toBeLessThan(300);
    const seated = await call("POST", "/api/admin/org/roles/found-tender/holders", { userId: sentAs(ana.id) });
    expect(seated.status, seated.text).toBe(200);
    const nobody = await call("POST", "/api/admin/org/roles/found-tender/holders", { userId: "usr-nobody-by-this-id" });
    expect(nobody.status, nobody.text).toBe(404);
    expect(await rows("SELECT user_id, holder_key FROM org_role_assignments WHERE org_role_id = 'found-tender'")).toEqual([{ user_id: ana.id, holder_key: ana.id }]);
    expect(await rows("SELECT user_id FROM notifications WHERE type = 'role_appointed' AND title = 'You took up the role of Tender'")).toEqual([{ user_id: ana.id }]);
  });

  it("a recorded seat that is confirmed", async () => {
    expect((await call("POST", "/api/admin/org/roles", { id: "found-baker", name: "Baker", aim: "Bread for the long table." })).status).toBeLessThan(300);
    expect((await call("POST", "/api/admin/org/roles/found-baker/holders", { displayName: "Ben Alder" })).status).toBe(200);
    const [{ id }] = await rows("SELECT id FROM org_role_assignments WHERE org_role_id = 'found-baker'");
    const confirmed = await call("POST", `/api/org/seatings/${id}/claim/confirm`, { userId: sentAs(ben.id) });
    expect(confirmed.status, confirmed.text).toBe(200);
    expect(await rows("SELECT user_id, holder_key FROM org_role_assignments WHERE id = ?", [id])).toEqual([{ user_id: ben.id, holder_key: ben.id }]);
  });

  it("the steward's title", async () => {
    const made = await call("POST", "/api/governance/stewards", { userId: sentAs(ana.id), confirm: true });
    expect(made.status, made.text).toBe(200);
    expect((await call("GET", "/api/governance/stewards")).json?.stewards?.map((s: any) => s.userId)).toEqual([ana.id]);
  });

  it("voting weights, one by one and all at once", async () => {
    expect((await call("PUT", `/api/admin/governance/weights/${sentAs(ana.id)}`, { weight: 2, note: "Two seasons here." })).status).toBe(200);
    const bulk = await call("POST", "/api/admin/governance/weights/bulk", { note: "One pass for both.", changes: [{ userId: sentAs(ana.id), weight: 3 }, { userId: sentAs(ben.id), weight: 4 }] });
    expect(bulk.status, bulk.text).toBe(200);
    const weights = await rows("SELECT user_id, weight FROM governance_weights");
    expect(Object.fromEntries(weights.map((w) => [w.user_id, Number(w.weight)]))).toEqual({ [ana.id]: 3, [ben.id]: 4 });
  });

  it("credits given by hand, once the Game has started", async () => {
    await rows("INSERT INTO app_config (config_key, value) VALUES ('game-start', ?)", [JSON.stringify({ startedAt: new Date().toISOString(), ballotId: "e2e", startedBy: "e2e", note: "" })]);
    const r = await call("POST", "/api/admin/library/adjust", { userId: sentAs(ben.id), credits: 2 });
    expect(r.status, r.text).toBe(200);
    const accounts = await rows("SELECT id FROM ledger_accounts WHERE id = ?", [`mem:${ben.id}`]);
    expect(accounts, "one account, under the member's own id").toEqual([{ id: `mem:${ben.id}` }]);
  });

  it("nobody marks their own account as an agent's", async () => {
    const own = await call("PUT", `/api/admin/players/${sentAs(founder.id)}/agent`, { isAgent: true });
    expect(own.status, own.text).toBe(400);
    expect((await call("PUT", "/api/admin/players/usr-nobody-by-this-id/agent", { isAgent: true })).status).toBe(404);
    expect(await rows("SELECT id FROM users WHERE is_agent = 1")).toEqual([]);
  });
});
