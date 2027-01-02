/**
 * WHAT AN AGENT'S ANSWER HOLDS OF A KEY, on the BUILT server (server/lib/agentMcp.ts `namesLastCharacters`, 30 Dec 2026).
 *
 * A person setting a key up reads that it is set, where it lives and its last four characters. Through the connector
 * an agent's answer holds that a key is set and where it lives, and none of its characters. This suite boots the
 * built server with made-up keys, one set on the host for each of four slots and two typed by a person, and beside
 * them a made-up member's model key, a key waiting for a co-sign, a calendar address, and a circle that has that
 * calendar as its own. Then:
 *
 *   1. a person in the app reads the last four on the set-up page and on the pages beside it, as before;
 *   2. the secrets store's answer, as that person reads it, holds a key's characters only under a name the
 *      connector leaves out;
 *   3. through the connector the set-up page answers the full-access role's agent, with "Reads open" clear and
 *      ticked: the same handles, each saying whether it is planted and where from, and no character of a key;
 *   4. each GET path the code writes whole under /api/ is asked through the connector, with "Reads open" clear and
 *      then ticked, and the whole of each answer is looked through, value by value and name by name: no part of a
 *      made-up key is in any of them. A part of a made-up key in an answer this walk is given, under any name or
 *      inside a sentence, fails here by its place;
 *   5. an agent of a role without full access, with the pages on the village's own list, is answered the same way;
 *   6. the read every agent has (/api/sessions) hands each of the three the circle's own calendar, its host and
 *      no character of its address.
 *
 * WHAT THE WALK DOES NOT ASK. A route registered with a constant ahead of its path is not read by `registeredGets`.
 * A path with an id is asked with a made-up id, so a read of one thing by its id answers "not found" here. No write
 * is made, so a write's answer is not looked through. The filter on names covers all three, and this walk does not.
 *
 * Every key here is made up, and the mail provider's address points at this machine, so nothing leaves it.
 *
 * Order-dependent: run the whole file, never a -t slice.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MODULES } from "../shared/modules";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { isRedactedKey } from "./lib/agentMcp";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  // eslint-disable-next-line no-console
  console.warn("[agentKeyParts.routes] TEST_DATABASE_URL not set: DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");
/** A window no other suite takes (20745-20749, checked by scripts/check-e2e-ports.mjs). */
const PORT = 20745 + (process.pid % 5);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "agent-key-parts-admin";

/** Made-up keys set on the host, never real ones. Each ends in sixteen characters nothing else here holds. */
const ON_THE_HOST: Record<string, string> = {
  RESEND_API_KEY: "re_MadeUp_Qz7Xk9Wm2Rt5Vb8N", // module-review-ok: a made-up value for a throwaway server on a scratch schema, never a real key
  RESEND_WEBHOOK_SECRET: "whsec_MadeUp_Hj4Lp6Tc3Yd1Gs0F", // module-review-ok: a made-up value for a throwaway server on a scratch schema, never a real secret
  RIVERSIDE_WEBHOOK_SECRET: "MadeUp_Bn5Mk2Jx8Zw4Uv3C", // module-review-ok: a made-up value for a throwaway server on a scratch schema, never a real secret
  HYPHA_VOICE_WEBHOOK_SECRET: "MadeUp_Tg3Vn8Pc5Es2Xo9P", // module-review-ok: a made-up value for a throwaway server on a scratch schema, never a real secret
};
/** Two made-up keys a person types under Admin, Integrations. The second is the memory service's, which has no address here, so nothing is sent to it. */
const TYPED = [
  { slot: "stripe_webhook_secret", value: "whsec_MadeUp_Cj7Rb4Mh1Kq8Ny2H" }, // module-review-ok: a made-up value for a throwaway server on a scratch schema, never a real secret
  { slot: "sera_api_secret", value: "MadeUp_Sx4Wq7Lm2Zt9Rb5V" }, // module-review-ok: a made-up value for a throwaway server on a scratch schema, never a real secret
];
/** Made-up endings of three rows put into the scratch schema: a member's model key, a key waiting for a co-sign, a calendar address. */
const ROWS = { memberKey: "Hq6Y", waitingKey: "Ju8B", calendar: "Vk5Z" };

/** The six slots those keys fill. */
const SLOTS = ["resend_api_key", "resend_webhook_secret", "riverside_webhook_secret", "hypha_voice_webhook_secret", ...TYPED.map((t) => t.slot)];

const MADE_UP = [...Object.values(ON_THE_HOST), ...TYPED.map((t) => t.value)].map((v) => v.slice(-16));
const ENDINGS = [...MADE_UP.map((v) => v.slice(-4)), ...Object.values(ROWS)];
const runs = (n: number) => MADE_UP.flatMap((v) => Array.from({ length: v.length - n + 1 }, (_, i) => v.slice(i, i + n)));
/** Any four characters of a made-up key, and any of the three endings, standing alone between other characters. */
const FOUR_ALONE = new RegExp(`(?:^|[^A-Za-z0-9])(?:${[...runs(4), ...Object.values(ROWS)].join("|")})(?:[^A-Za-z0-9]|$)`);
/** Any six characters of a made-up key, anywhere. */
const SIX_ANYWHERE = runs(6);
const holdsAPart = (text: string) => FOUR_ALONE.test(text) || SIX_ANYWHERE.some((r) => text.includes(r));

/** Every place a value holds a part of a made-up key, in a value or in a name, as a path with list positions left out. */
function places(value: unknown, at = "", out = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    if (holdsAPart(value)) out.add(at || "/");
  } else if (Array.isArray(value)) {
    for (const v of value) places(v, `${at}/*`, out);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (holdsAPart(k)) out.add(`${at}/${k} (the name)`);
      places(v, `${at}/${k}`, out);
    }
  }
  return out;
}
const placesOf = (value: unknown) => Array.from(places(value)).sort();

/** Each GET path the code writes whole under /api/, read from the code itself, each `:param` a made-up id. */
function registeredGets(): string[] {
  const SERVER = path.resolve(process.cwd(), "server");
  const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === "node_modules" ? [] : files(p);
      return e.name.endsWith(".ts") && !e.name.includes(".test.") ? [p] : [];
    });
  const out = new Set<string>();
  for (const f of files(SERVER)) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/app\.get\(\s*(\[[^\]]*\]|[`"'][^`"']+[`"'])/g)) {
      for (const q of m[1].matchAll(/[`"'](\/api\/[^`"'$*(?]+)[`"']/g)) out.add(q[1].replace(/:[A-Za-z0-9_]+/g, "x1"));
    }
  }
  return Array.from(out).sort();
}

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];
let founderToken = "";
let founderId = "";
let vat = "";
const sql = (text: string, params: unknown[] = []) => pool.query(text, params); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

async function call(method: string, route: string, body?: unknown, token = founderToken): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

async function mint(): Promise<string> {
  const r = await call("POST", "/api/agent/tokens", { name: "key parts", scopes: ["admin", "moon.read", "me.read"] });
  expect(r.status, `minting a token: ${r.text.slice(0, 200)}`).toBe(200);
  return String(r.json?.token ?? "");
}

let rpcId = 0;
let asked = 0;
/**
 * One read through the connector, as the agent. The connector allows a token 120 reads an hour and this suite asks
 * for every read the server has, so the token's count in the scratch schema is cleared every hundred.
 */
async function ask(route: string): Promise<{ answered: boolean; code: string | null; handed: any; whole: unknown }> {
  if (!vat) vat = await mint();
  if (asked++ % 100 === 0) await sql("DELETE FROM rate_hits WHERE bucket LIKE 'agent-read:%'");
  const r = await call("POST", "/api/agent/v1/mcp", { jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "admin_request", arguments: { method: "GET", path: route } } }, vat);
  expect(r.status, `${route}: ${r.text.slice(0, 200)}`).toBe(200);
  const result = r.json?.result;
  expect(result, `${route}: ${r.text.slice(0, 200)}`).toBeTruthy();
  const handed = JSON.parse(result.content?.[0]?.text ?? "null");
  return { answered: result.isError !== true, code: handed?.detail?.code ?? null, handed, whole: result };
}

const handlesOf = (page: any): any[] => Object.values(page?.seeds ?? {}).flatMap((s: any) => s.handles ?? []);
const SETUP_PAGE = "/api/admin/setup-game";
const SESSIONS = "/api/sessions";
/** The circle the holder's role sits in, which has the made-up calendar as its own. */
const CIRCLE = "c-ops-keys";
const WAITING_KEYS = "/api/admin/planting-requests";
const CALENDARS = "/api/admin/events/calendars";
let personsPage: any = null;

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before this test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-key-parts-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the e2e harness against the scratch schema, as every e2e suite holds
  // Every module on, so a module's reads answer and are looked through.
  for (const m of MODULES) await sql("INSERT IGNORE INTO module_settings (module_id, lifecycle) VALUES (?, 'members')", [m.id]);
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
      AUTH_TOKEN_SECRET: "agent-key-parts-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      VILLAGE_SECRETS_KEY: "ab".repeat(32), // module-review-ok: a fixture sealing key for a throwaway server on a scratch schema, never a real one
      // The mail provider's address is this machine, where nothing listens: a made-up key is sent nowhere.
      RESEND_API_BASE: "http://127.0.0.1:9",
      ANTHROPIC_API_KEY: "",
      PLATFORM_ASSISTANT_KEY: "",
      STRIPE_SECRET_KEY: "",
      ...ON_THE_HOST,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `holder-${PORT}@example.test`, name: "Made Up Holder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  expect(claim, "bootstrap must return a claim link").toBeTruthy();
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: "KeyParts123!" }, "");
  founderToken = String(setPw.json?.token ?? "");
  expect(founderToken).toBeTruthy();
  const [rows] = await sql("SELECT id FROM users WHERE email = ?", [`holder-${PORT}@example.test`]);
  founderId = String((rows as any[])[0]?.id ?? "");
  expect(founderId).toBeTruthy();

  // The full-access role, with the holder in a live seat.
  await sql("INSERT INTO org_roles (id, circle_id, name) VALUES ('r-ops-keys', 'c-ops-keys', 'Operations Lead Steward')");
  await sql("INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key) VALUES ('a-ops-keys', 'r-ops-keys', 'member', ?, ?)", [founderId, founderId]);
  expect((await call("PUT", "/api/admin/agent-accounts/full-access", { roleId: "r-ops-keys" })).status).toBe(200);

  // A person types two keys. The three rows beside them are written as the server's own writers write them, with made-up endings.
  for (const t of TYPED) expect((await call("PUT", `/api/admin/integrations/${t.slot}`, { value: t.value })).status).toBe(200);
  const sealed = "bWFkZS11cA==";
  await sql("INSERT INTO member_llm_keys (user_id, provider, base_url, model, ciphertext, iv, tag, last4, set_at) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)", [founderId, "anthropic", null, null, sealed, sealed, sealed, ROWS.memberKey]);
  await sql("INSERT INTO planting_requests (id, slot, ciphertext, iv, tag, last4, requested_by, mode, applies_at, expires_at) VALUES (?,?,?,?,?,?,?,?, NULL, NOW() + INTERVAL 48 HOUR)", ["made-up-waiting-key", "governance_hub_secret", sealed, sealed, sealed, ROWS.waitingKey, founderId, "cosign"]);
  await sql("INSERT INTO external_calendars (id, name, layer, colour, url_host, url_last4, secret_ref, created_by) VALUES (?,?,?,?,?,?,?,?)", ["made-up-calendar", "A made-up calendar", "village", "#888888", "calendar.example", ROWS.calendar, "calendar:made-up-calendar", founderId]);
  // The holder's circle takes that calendar as its own, written as the server's own writer writes it, so nothing is fetched.
  expect((await call("POST", "/api/admin/circles", { id: CIRCLE, name: "Made Up Circle" })).status).toBe(200);
  await sql("INSERT INTO `live_session_circle_calendars` (`circle_id`, `external_calendar_id`, `set_by_no`, `created_at`, `title_filter`) VALUES (?,?,?,NOW(),'')", [CIRCLE, "made-up-calendar", 1]);
}, 240_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("a key's last characters, in the app and through the connector", () => {
  it("a person in the app reads the last four on the set-up page and on the pages beside it, as before", async () => {
    const page = await call("GET", SETUP_PAGE);
    expect(page.status).toBe(200);
    personsPage = page.json;
    const shown = handlesOf(personsPage).filter((h) => typeof h.last4 === "string").map((h) => String(h.last4));
    expect(shown).toEqual(expect.arrayContaining(MADE_UP.map((v) => v.slice(-4))));
    expect(placesOf(personsPage).every((p) => p.endsWith("/last4"))).toBe(true);

    expect(placesOf((await call("GET", "/api/admin/integrations")).json)).toEqual(["/secrets/*/last4"]);
    expect(placesOf((await call("GET", WAITING_KEYS)).json)).toEqual(["/waiting/*/last4"]);
    expect(placesOf((await call("GET", CALENDARS)).json)).toEqual(["/calendars/*/urlLast4"]);
    // A circle's keeper reads the ending of its own calendar's address on the sessions page, a read every agent has.
    expect(placesOf((await call("GET", SESSIONS)).json)).toEqual([`/comingUp/ownCalendars/${CIRCLE}/last4`]);
    expect(placesOf((await call("GET", "/api/agent/key")).json)).toEqual(["/key/last4"]);
    // The mail settings page and the memory service's status say the ending in a sentence. No agent is handed either page.
    expect(placesOf((await call("GET", "/api/admin/comms/settings")).json)).toEqual(["/checklist/*/detail", "/key/last4"]);
    expect(placesOf((await call("GET", "/api/saberra/status")).json)).toEqual(["/connection/sentence"]);
  });

  it("the secrets store's answer, as a person reads it, holds a key's characters only under a name the connector leaves out", async () => {
    const statuses: any[] = (await call("GET", "/api/admin/integrations")).json?.secrets ?? [];
    const set = statuses.filter((s) => SLOTS.includes(String(s.key)));
    expect(set.map((s) => [s.configured, String(s.source)]).sort()).toEqual([[true, "admin"], [true, "admin"], [true, "env"], [true, "env"], [true, "env"], [true, "env"]]);
    for (const status of set) {
      const fields = Object.entries(status).filter(([, v]) => placesOf({ v }).length > 0).map(([k]) => k);
      expect([status.key, fields]).toEqual([status.key, ["last4"]]);
      expect([status.key, fields.filter((f) => !isRedactedKey(f))]).toEqual([status.key, []]);
    }
  });

  /** The set-up page as an agent is handed it: the person's page, every handle saying whether it is planted and where from, and no part of a key. */
  async function theSetUpPageAnswers(who: string): Promise<void> {
    const a = await ask(SETUP_PAGE);
    expect([who, a.answered, a.code]).toEqual([who, true, null]);
    expect([who, placesOf(a.whole)]).toEqual([who, []]);
    expect(Object.keys(a.handed).sort()).toEqual(Object.keys(personsPage).sort());
    // The seeds are the person's. The connector's older filter on names for a way to reach a person already leaves
    // out a seed whose own id is such a name (`founder-emails`), for the full-access role's agent; every other seed is there.
    const missing = Object.keys(personsPage.seeds).filter((id) => !(id in a.handed.seeds));
    expect([who, missing.filter((id) => !/mail/.test(id))]).toEqual([who, []]);
    expect(Object.keys(a.handed.seeds).filter((id) => !(id in personsPage.seeds))).toEqual([]);
    expect(Object.keys(a.handed.seeds).length).toBeGreaterThan(30);
    const said = (h: any) => [h.store, h.name, h.planted, h.source ?? null];
    for (const id of Object.keys(a.handed.seeds)) expect([id, a.handed.seeds[id].handles.map(said)]).toEqual([id, personsPage.seeds[id].handles.map(said)]);
    expect(handlesOf(a.handed).filter((h) => h.planted === true && h.store === "village-secret").length).toBeGreaterThanOrEqual(MADE_UP.length);
    expect(handlesOf(a.handed).some((h) => "last4" in h)).toBe(false);
  }

  /** The read every agent has: the circle's own calendar comes with its host and no character of its address. */
  async function theCirclesCalendarAnswers(who: string): Promise<void> {
    const a = await ask(SESSIONS);
    expect([who, a.answered, a.handed?.comingUp?.ownCalendars?.[CIRCLE]?.host]).toEqual([who, true, "calendar.example"]);
    expect([who, placesOf(a.whole)]).toEqual([who, []]);
  }

  /** Each GET path the code writes whole, asked through the connector, and the whole of each answer looked through. */
  async function everyRead(who: string): Promise<{ answered: string[] }> {
    const holding: string[] = [];
    const answered: string[] = [];
    for (const route of registeredGets()) {
      const a = await ask(route);
      if (a.answered) answered.push(route);
      for (const place of placesOf(a.whole)) holding.push(`${who}: GET ${route} holds a part of a key at ${place}`);
    }
    expect(holding).toEqual([]);
    return { answered };
  }

  it("lists the server's own GET routes, the set-up page and the pages beside it among them", () => {
    const gets = registeredGets();
    expect(gets.length).toBeGreaterThan(400);
    for (const route of [SETUP_PAGE, WAITING_KEYS, CALENDARS, "/api/admin/integrations", "/api/agent/key", SESSIONS]) expect(gets, route).toContain(route);
  });

  it("the full-access role's agent, with Reads open clear: the set-up page answers with no character of a key, and so does every other read the walk asks", async () => {
    await theSetUpPageAnswers("reads open clear");
    await theCirclesCalendarAnswers("reads open clear");
    const { answered } = await everyRead("reads open clear");
    for (const route of [SETUP_PAGE, WAITING_KEYS, CALENDARS]) expect(answered, route).toContain(route);
    expect(answered.length).toBeGreaterThan(80);
  }, 600_000);

  it("the full-access role's agent, with Reads open ticked: the same", async () => {
    expect((await call("PUT", "/api/admin/agent-accounts/full-access/reads-open", { on: true })).status).toBe(200);
    await theSetUpPageAnswers("reads open ticked");
    await theCirclesCalendarAnswers("reads open ticked");
    const { answered } = await everyRead("reads open ticked");
    for (const route of [SETUP_PAGE, WAITING_KEYS, CALENDARS]) expect(answered, route).toContain(route);
    expect(answered.length).toBeGreaterThan(200);
  }, 600_000);

  it("an agent of a role without full access, with the pages on the village's own list: the same", async () => {
    expect((await call("PUT", "/api/admin/agent-accounts/full-access", { roleId: null })).status).toBe(200);
    const listed = [SETUP_PAGE, WAITING_KEYS, CALENDARS, "/api/admin/launch", "/api/admin/modules"];
    const saved = await call("PUT", "/api/admin/agent-admin-paths", { document: { paths: listed.map((p) => ({ method: "GET", path: p, confirm: "agent", label: "Put on the list by a person" })) } });
    expect(saved.status, saved.text.slice(0, 200)).toBe(200);
    await theSetUpPageAnswers("on the village's list");
    await theCirclesCalendarAnswers("on the village's list");
    for (const route of [...listed, SESSIONS]) {
      const a = await ask(route);
      expect([route, a.answered]).toEqual([route, true]);
      expect([route, placesOf(a.whole)]).toEqual([route, []]);
    }
  });
});
