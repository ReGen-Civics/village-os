/**
 * A PLACE THAT HAS ENDED COUNTS FOR NOTHING, wherever a page asks who has it, over real HTTP against the built server.
 *
 * Tam's place among the Seed Keepers ended yesterday and Una's runs. The table keeps both rows, so Una is the control for
 * every answer about Tam. The statements that read the table are held by server/endedPlaces.guard.test.ts.
 *
 * Skips loudly without TEST_DATABASE_URL. Run `pnpm build` first.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type { Pool } from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { READERS } from "./lib/villageReaders";
import { holdersOfRoles } from "./repos/beingRepresentatives";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[endedPlaces.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
/** This suite's port window. `scripts/check-e2e-ports.mjs` holds it apart from every other file's. */
const PORT = 19880 + (process.pid % 10);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "ended-admin";
const PASSWORD = "EndedPlaces123!";
const KEEPERS = "seed-keepers";
const ended = new Date(Date.now() - 864e5);
const ahead = new Date(Date.now() + 30 * 864e5);

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: Pool;
let founderToken = "";
let tam = { token: "", id: "" };
let una = { token: "", id: "" };
const logs: string[] = [];

async function call(method: string, route: string, body?: unknown, token = founderToken): Promise<{ status: number; json: any; text: string }> {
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
const write = (sql: string, params: unknown[] = []) => pool.query(sql, params); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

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
      AUTH_TOKEN_SECRET: "ended-places-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });
}

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the ended places test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-ended-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  await startServer();

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Ended Founder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: PASSWORD }, "");
  founderToken = String(setPw.json?.token ?? "");
  expect(founderToken, "the founder must hold a session").toBeTruthy();
  const join = async (name: string, slug: string) => {
    const r = await call("POST", "/api/auth/register", { name, email: `${slug}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"] }, "");
    expect(r.status, `${name} must register: ${r.text}`).toBe(200);
    const id = String(r.json?.user?.id ?? "");
    expect((await call("PUT", `/api/admin/players/${id}/stage`, { stageId: "member" })).status).toBe(200);
    return { token: String(r.json?.token ?? ""), id };
  };
  tam = await join("Tam Reyes", "ended-tam");
  una = await join("Una Marsh", "ended-una");

  // The server starts anew over a place that ended yesterday, as after a night.
  await new Promise((gone) => { child!.once("exit", gone); child!.kill(); });
  await write("INSERT INTO roles (id, name, capabilities) VALUES (?,?,?)", [KEEPERS, "Seed Keepers", "[]"]);
  for (const [who, ends] of [[tam, ended], [una, ahead]] as const) await write("INSERT INTO role_holders (id, role_id, user_id, granted_by, term_ends_at) VALUES (?,?,?,?,?)", [`rh-${who.id}`.slice(0, 64), KEEPERS, who.id, "e2e", ends]);
  await write("INSERT INTO tools (id, name, purpose, url, category, visibility, role_ids) VALUES ('seed-ledger','Seed ledger','What is in the seed bank','https://example.test/seeds','other','roles',?)", [JSON.stringify([KEEPERS])]);
  await write("INSERT INTO library_items (id, name, credit_value, requires_role) VALUES ('seed-press','Seed press',0,?)", [KEEPERS]);
  await startServer();
  for (const module of ["library", "tools"]) {
    const on = await call("PUT", `/api/admin/modules/${module}/lifecycle`, { lifecycle: "public", examples: false });
    expect(on.status, `${module}: ${on.text}`).toBe(200);
  }
}, 300_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  await testDb?.drop();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe.skipIf(!DB_CONFIGURED)("a place that ended yesterday, beside one that runs", () => {
  it("the tools of the group are there for whoever is in it", async () => {
    const tools = async (token: string) => ((await call("GET", "/api/tools", undefined, token)).json?.tools ?? []).map((t: any) => t.id);
    expect(await tools(una.token)).toContain("seed-ledger");
    expect(await tools(tam.token)).not.toContain("seed-ledger");
  });

  it("and so is what the library keeps for the group", async () => {
    const eligible = async (token: string) => (await call("GET", "/api/library", undefined, token)).json?.mine?.eligible?.["seed-press"];
    expect(await eligible(una.token)).toBe(true);
    expect(await eligible(tam.token)).toBe(false);
    const no = await call("POST", "/api/library/items/seed-press/reserve", {}, tam.token);
    expect(no.status, no.text).toBe(403);
    expect(no.json?.code).toBe("library.reservedRole");
    expect((await call("POST", "/api/library/items/seed-press/reserve", {}, una.token)).status).not.toBe(403);
  });

  it("the profile and the sheet for leaving name the group for whoever is in it", async () => {
    const groups = async (token: string) => ((await call("GET", "/api/game/me", undefined, token)).json?.roles ?? []).map((r: any) => r.id);
    expect(await groups(una.token)).toContain(KEEPERS);
    expect(await groups(tam.token)).not.toContain(KEEPERS);
    const held = async (id: string) => ((await call("GET", `/api/admin/players/${id}/exit-state`)).json?.states ?? []).find((s: any) => s.domain === "roles")?.count;
    expect(await held(una.id)).toBe(1);
    expect(await held(tam.id)).toBe(0);
  });

  it("the guide's numbers and a being's representatives count one", async () => {
    const read = (key: string) => READERS.find((r) => r.key === key)!.read({ pool } as never) as Promise<any>;
    expect((await read("seats.vacant")).find((r: any) => r.role === "Seed Keepers")).toEqual({ role: "Seed Keepers", holders: 1 });
    const inAGroup = async () => (await read("members.summary")).holdingARole as number;
    const now = await inAGroup();
    await write("UPDATE role_holders SET term_ends_at = ? WHERE user_id = ?", [ahead, tam.id]);
    expect(await inAGroup(), "control: a place that runs is counted").toBe(now + 1);
    expect(await holdersOfRoles(pool, [KEEPERS], new Date())).toHaveLength(2);
    await write("UPDATE role_holders SET term_ends_at = ? WHERE user_id = ?", [ended, tam.id]);
    expect(await inAGroup()).toBe(now);
    expect(await holdersOfRoles(pool, [KEEPERS], new Date())).toEqual([una.id]);
  });

  it("an account whose place has ended can be marked as an agent's, and one that is in a group cannot", async () => {
    const mark = (id: string) => call("PUT", `/api/admin/players/${id}/agent`, { isAgent: true });
    expect((await mark(una.id)).status).toBe(409);
    const marked = await mark(tam.id);
    expect(marked.status, marked.text).toBe(200);
  });
});
