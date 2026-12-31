/**
 * THE MAIL PROVIDER'S SETUP IS AN ADMIN'S (the lead, 23 Dec 2026), through the built server.
 *
 * The routes that set the provider up (the From line, the sending domain and its checks, what the key may do, and
 * delivery reports with their signing secret) ask `isAdmin`, with `operator.secrets` named for each in ROUTE_POWERS,
 * as `PUT /api/admin/integrations/:key` does. A person who runs the mail (`comms.manage` from a seat, no admin) keeps
 * everything else: the settings read, Pause all and the rehearsal inbox, a test to themselves, the Overview, letters,
 * journeys, words and the sent mail. Their settings answer carries none of the provider's details. An agent account
 * reaches none of it.
 *
 * Boots dist/index.js against a throwaway schema like every routes suite, and skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { startFakeResend } from "./testkit/fakeResend";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  // eslint-disable-next-line no-console
  console.warn("[commsSetupGate.routes] TEST_DATABASE_URL not set — DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs.
const PORT = 20705 + (process.pid % 40);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = "comms-setup-gate-admin";
const PW = "CommsSetupGate123!";
/** A TEST key's last four, which only an admin's settings answer may carry. */
const TAIL = "QZ7W";

let child: ChildProcess | undefined;
let fake: Awaited<ReturnType<typeof startFakeResend>> | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let founderToken = "";
let holderToken = "";
let agentToken = "";
const serverLogs: string[] = [];

async function call(method: string, route: string, body?: unknown, token = founderToken): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialing the server under test on localhost
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

const must = <R extends { status: number; text: string }>(r: R, what: string): R => {
  expect(r.status, `${what}: ${r.text.slice(0, 300)}`).toBeLessThan(300);
  return r;
};

/** The provider's setup: each route, probed with a body that does nothing for a person the gate lets in. */
const SETUP: ReadonlyArray<[string, string, unknown?]> = [
  ["PUT", "/api/admin/comms/settings/sender", {}],
  ["GET", "/api/admin/comms/settings/domain"],
  ["POST", "/api/admin/comms/settings/domain", {}],
  ["POST", "/api/admin/comms/settings/domain/verify", {}],
  ["POST", "/api/admin/comms/settings/domain/confirm", {}],
  ["POST", "/api/admin/comms/settings/key-rights", {}],
  ["POST", "/api/admin/comms/settings/webhook", {}],
  ["PUT", "/api/admin/comms/settings/webhook", { secret: "" }],
];

/** The village's everyday mail: each route a person who runs the mail keeps. */
const EVERYDAY: ReadonlyArray<[string, string, unknown?]> = [
  ["GET", "/api/admin/comms/settings"],
  ["PUT", "/api/admin/comms/settings", { paused: false }],
  ["POST", "/api/admin/comms/settings/test", {}],
  ["GET", "/api/admin/comms/overview"],
  ["GET", "/api/admin/comms/letters"],
  ["GET", "/api/admin/comms/journeys"],
  ["GET", "/api/admin/comms/words"],
  ["GET", "/api/admin/comms/messages"],
  ["POST", "/api/admin/comms/messages/no-such-message/cancel", {}],
];

const refused = (status: number) => status === 401 || status === 403;

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the comms setup gate test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-comms-setup-gate-"));
  testDb = await provisionTestDb();
  // The mail provider is the repository's fake, so no probe reaches a real one.
  fake = await startFakeResend({ apiKey: `re_test_comms_setup_gate_${TAIL}` });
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
      AUTH_TOKEN_SECRET: "comms-setup-gate-token-secret", // module-review-ok: a throwaway value for the spawned scratch server, never a real credential
      RESEND_API_KEY: "",
      RESEND_API_BASE: fake.url,
      ANTHROPIC_API_KEY: "",
      VILLAGE_SECRETS_KEY: "1f".repeat(32), // module-review-ok: fixture sealing key, same as every e2e suite
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => serverLogs.push(String(d)));
  child.stderr?.on("data", (d) => serverLogs.push(String(d)));
  await waitForHealth({ base: BASE, logs: serverLogs, child });

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Test Founder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  expect(claim, "bootstrap must return a claim link").toBeTruthy();
  founderToken = String((await call("POST", "/api/auth/set-password", { token: claim, password: PW }, "")).json?.token ?? "");
  expect(founderToken, "founder must hold a session").toBeTruthy();

  must(await call("PUT", "/api/admin/modules/comms/lifecycle", { lifecycle: "members" }), "comms on");
  // A TEST provider key, so an answer that carried its last four would show it.
  must(await call("PUT", "/api/admin/integrations/resend_api_key", { value: `re_test_comms_setup_gate_${TAIL}` }), "a TEST key");
  // A Power group that runs the mail, on a seat.
  const group = must(await call("POST", "/api/admin/roles", { name: "Comms and joining", purpose: "TEST: runs the village's mail and welcomes the people joining." }), "group");
  const gid = String(group.json?.role?.id ?? "");
  must(await call("PUT", `/api/admin/roles/${gid}/capabilities`, { capabilities: ["comms.manage"], grantedEscalations: ["comms.manage"] }), "group powers");
  must(await call("POST", "/api/admin/org/roles", { id: "comms-steward", name: "Comms Steward", aim: "TEST: keep the village's mail flowing.", seats: 2 }), "seat");
  must(await call("PUT", "/api/admin/org-roles/comms-steward/power-groups", { roleIds: [gid] }), "seat carries the group");

  const member = async (name: string, handle: string): Promise<{ id: string; token: string }> => {
    const r = must(await call("POST", "/api/auth/register", { name, email: `${handle}-${PORT}@example.test`, password: PW, paths: ["resident"] }, ""), `register ${handle}`);
    const who = { id: String(r.json?.user?.id ?? ""), token: String(r.json?.token ?? "") };
    must(await call("PUT", `/api/admin/players/${who.id}/stage`, { stageId: "member" }), `${handle} a member`);
    return who;
  };
  const via = await member("Test Via", "test-via");
  must(await call("POST", "/api/admin/org/roles/comms-steward/holders", { userId: via.id }), "Via seated");
  holderToken = via.token;
  // An agent account, then an attempt to seat it on the same seat. The village may refuse the seating; either way the
  // account must reach none of the mail's routes.
  const bot = await member("Test Bot", "test-bot");
  must(await call("PUT", `/api/admin/players/${bot.id}/agent`, { isAgent: true }), "marked an agent account");
  await call("POST", "/api/admin/org/roles/comms-steward/holders", { userId: bot.id });
  agentToken = bot.token;
}, 240_000);

afterAll(async () => {
  child?.kill();
  await fake?.close();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("the mail provider's setup is an admin's, and the everyday mail stays with whoever runs it", () => {
  it("refuses the person who runs the mail, not an admin, on every setup route", async () => {
    for (const [method, route, body] of SETUP) {
      const r = await call(method, route, body, holderToken);
      expect(refused(r.status), `${method} ${route} answered ${r.status} ${r.text.slice(0, 200)}`).toBe(true);
    }
  });

  it("lets the person who runs the mail through every everyday route", async () => {
    for (const [method, route, body] of EVERYDAY) {
      const r = await call(method, route, body, holderToken);
      expect(refused(r.status), `${method} ${route} answered ${r.status} ${r.text.slice(0, 200)}`).toBe(false);
      expect(r.status, `${method} ${route} answered ${r.status} ${r.text.slice(0, 200)}`).toBeLessThan(500);
    }
  });

  it("lets an admin through every setup route and every everyday route", async () => {
    for (const [method, route, body] of [...SETUP, ...EVERYDAY]) {
      const r = await call(method, route, body, founderToken);
      expect(refused(r.status), `${method} ${route} answered ${r.status} ${r.text.slice(0, 200)}`).toBe(false);
    }
  });

  it("an agent account reaches none of it, whether or not the seat took it", async () => {
    for (const [method, route, body] of [...SETUP, ...EVERYDAY]) {
      const r = await call(method, route, body, agentToken);
      expect(refused(r.status), `${method} ${route} answered ${r.status} ${r.text.slice(0, 200)}`).toBe(true);
    }
  });

  it("the settings answer for the person who runs the mail leaves the provider's details out, and an admin's keeps them", async () => {
    const theirs = must(await call("GET", "/api/admin/comms/settings", undefined, holderToken), "their read").json;
    expect(theirs.key).toEqual({ configured: true });
    expect(Object.keys(theirs.webhook).sort()).toEqual(["configured", "lastReportAt"]);
    for (const k of ["domainId", "domainConfirmedBy", "webhookConnectedBy", "webhookId", "keyRights", "keyRightsFor"]) expect(theirs.settings, k).not.toHaveProperty(k);
    expect(theirs).not.toHaveProperty("secretsKeySet");
    expect(JSON.stringify(theirs)).not.toContain(TAIL);
    // What their pages read is all there.
    expect(Array.isArray(theirs.checklist) && theirs.checklist.length > 0).toBe(true);
    expect(theirs.checklist.find((i: any) => i.key === "api-key")?.done).toBe(true);
    expect(typeof theirs.settings.paused).toBe("boolean");
    expect(Array.isArray(theirs.settings.rehearsalTo)).toBe(true);
    expect(Array.isArray(theirs.holders)).toBe(true);
    expect(theirs).toHaveProperty("sender");
    expect(theirs).toHaveProperty("testEmail");
    // The same answer after an everyday change of theirs.
    const changed = must(await call("PUT", "/api/admin/comms/settings", { paused: false }, holderToken), "their change").json;
    expect(changed.key).toEqual({ configured: true });
    expect(JSON.stringify(changed)).not.toContain(TAIL);

    const admins = must(await call("GET", "/api/admin/comms/settings"), "the admin's read").json;
    expect(admins.key.last4).toBe(TAIL);
    expect(admins.settings).toHaveProperty("keyRights");
    expect(admins).toHaveProperty("secretsKeySet");
  });
});
