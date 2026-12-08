/**
 * THE LIFECYCLE DECIDES A VISITOR'S REACH (the lead, 7 Dec 2026), on the two doors in server/index.ts that
 * serve one module's rows from inside another module's answer:
 *
 *   GET /api/events/who-is-here   stays rows on the events page
 *   GET /api/profiles/:handle     library loans on a member's sheet (with "show my inventory" on)
 *   GET /api/network/published    what the village shares with peers (a plain 404 when closed, item 56)
 *
 * At `members` a visitor is refused (401, as `requireModule` answers) or the rows are left out; at `public`
 * a visitor gets them. A signed-in member gets them at both. The village's entrance dial is left off here,
 * so a caller with no session stands in for a visitor: the entrance decides who may knock, and these
 * doors decide what a knock reaches.
 *
 * Boots the BUILT server: run `pnpm build` first.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";

const DB_CONFIGURED = testDbConfigured();
const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs; 20750-20799 was the first clear stretch on 7 Dec 2026.
const PORT = 20750 + (process.pid % 50);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "visitor-reach-admin";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
let founderToken = "";
let anaToken = "";
let anaId = "";
let anaHandle = "";
let benToken = "";

async function call(method: string, route: string, body?: unknown, token = founderToken): Promise<{ status: number; json: any }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", { name, email: `${slug}-${PORT}@example.test`, password: "VisitorReach123!", paths: ["resident"] }, "");
  expect(r.status, `${name} must register`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

async function setLifecycle(id: string, lifecycle: string): Promise<void> {
  const r = await call("PUT", `/api/admin/modules/${id}/lifecycle`, { lifecycle });
  expect(r.status, `${id} must move to ${lifecycle}: ${JSON.stringify(r.json)}`).toBe(200);
}

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the visitor reach test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-visitor-reach-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 });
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
      AUTH_TOKEN_SECRET: "visitor-reach-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const logs: string[] = [];
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Reach Founder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  expect(claim, "bootstrap must return a claim link").toBeTruthy();
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: "VisitorReach123!" }, "");
  founderToken = String(setPw.json?.token ?? "");
  expect(founderToken, "founder must hold a session").toBeTruthy();

  const ana = await register("Ana Ruiz", "ana");
  anaToken = ana.token;
  anaId = ana.id;
  benToken = (await register("Ben Cole", "ben")).token;
  anaHandle = String((await call("GET", "/api/profile", undefined, anaToken)).json?.handle ?? "");
  expect(anaHandle, "Ana must have a handle").toBeTruthy();

  // Ana shows her inventory and has one live loan.
  expect((await call("PUT", "/api/me/privacy", { showInventory: true }, anaToken)).status).toBe(200);
  await pool.query( // module-review-ok: the suite's own scratch rows, one item and one loan
    "INSERT INTO library_items (id, name, status, credit_value, donor_user_id) VALUES ('li-reach-1', 'TEST ladder', 'checked_out', 5, ?)",
    [anaId],
  );
  await pool.query( // module-review-ok: the suite's own scratch rows, one item and one loan
    "INSERT INTO library_loans (id, item_id, user_id, status) VALUES ('ln-reach-1', 'li-reach-1', ?, 'active')",
    [anaId],
  );
  await setLifecycle("events", "public");
});

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("GET /api/events/who-is-here follows stays, not events", () => {
  it("stays at members: a visitor gets 401, a member gets the picture", async () => {
    await setLifecycle("stays", "members");
    const visitor = await call("GET", "/api/events/who-is-here", undefined, "");
    expect([visitor.status, visitor.json?.error]).toEqual([401, "auth_required"]);
    expect((await call("GET", "/api/events/who-is-here", undefined, benToken)).status).toBe(200);
  });

  it("stays at public: a visitor gets the picture", async () => {
    await setLifecycle("stays", "public");
    const visitor = await call("GET", "/api/events/who-is-here", undefined, "");
    expect(visitor.status).toBe(200);
    expect(visitor.json?.window).toBeTruthy();
  });

  it("stays at preview: a member gets 404 and an admin the picture", async () => {
    await setLifecycle("stays", "preview");
    expect((await call("GET", "/api/events/who-is-here", undefined, benToken)).status).toBe(404);
    expect((await call("GET", "/api/events/who-is-here")).status).toBe(200);
  });
});

describe.skipIf(!DB_CONFIGURED)("GET /api/profiles/:handle shows loans only to a reader who reaches the library", () => {
  const loans = async (token: string) => {
    const r = await call("GET", `/api/profiles/${anaHandle}`, undefined, token);
    expect(r.status).toBe(200);
    return (r.json?.inventory?.loans ?? []).map((l: any) => l.item);
  };

  it("library at members: a visitor sees no loan, a member sees it", async () => {
    await setLifecycle("library", "members");
    expect(await loans("")).toEqual([]);
    expect(await loans(benToken)).toEqual(["TEST ladder"]);
  });

  it("library at public: a visitor sees the loan", async () => {
    await setLifecycle("library", "public");
    expect(await loans("")).toEqual(["TEST ladder"]);
  });

  it("her own sheet carries the loan whatever the library's lifecycle", async () => {
    await setLifecycle("library", "preview");
    expect(await loans(anaToken)).toEqual(["TEST ladder"]);
    expect(await loans(benToken)).toEqual([]);
  });
});

describe.skipIf(!DB_CONFIGURED)("GET /api/network/published opens to a visitor or a peer only while the network is public", () => {
  it("members: a visitor gets a plain 404, a member gets the feed", async () => {
    await setLifecycle("network", "members");
    const visitor = await call("GET", "/api/network/published", undefined, "");
    expect([visitor.status, visitor.json?.error]).toEqual([404, "Not found"]);
    expect((await call("GET", "/api/network/published", undefined, benToken)).status).toBe(200);
  });

  it("public: a visitor gets the feed", async () => {
    await setLifecycle("network", "public");
    expect((await call("GET", "/api/network/published", undefined, "")).status).toBe(200);
  });

  it("preview: a member gets a plain 404", async () => {
    await setLifecycle("network", "preview");
    const member = await call("GET", "/api/network/published", undefined, benToken);
    expect([member.status, member.json?.error]).toEqual([404, "Not found"]);
  });
});
