/**
 * A VISITOR'S HUMAN DESIGN AND GENE KEYS, OVER REAL HTTP AND A REAL SCHEMA (server/routes/visitorGeneKeys.ts, on the
 * look's table, migration 0459). The lead, 7 Dec 2026: open to visitors "just like members", following the module.
 *
 *   - closed (off or preview), every door answers the member's 404; open, only a verified visitor gets in;
 *   - a save is the member's own check, and a body carrying a birth date, time or place keeps none of it;
 *   - their lines are theirs alone: no member read finds them, and no member row is written;
 *   - what they wrote about their Human Design in an application is offered back as a reminder, never parsed;
 *   - "delete my data" takes them; a promotion carries them into the member's records HIDDEN.
 *
 * Every name and address is fake. The charts are computed the way the browser does (shared/geneKeysSky.ts).
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { loadModuleSettings } from "../lib/modules";
import { chartAt, zonedToUtc } from "../../shared/geneKeysSky";
import { register } from "./entrance";

const configured = testDbConfigured();
const SECRET = "test-secret-for-the-visitor-gene-keys-routes-only"; // module-review-ok: a test fixture key for the HMAC, never a real credential
/** A chart read in a browser: New York, 15 June 1990, 14:30 (server/routes/geneKeys.test.ts, Wren). */
const CHART = chartAt(zonedToUtc(1990, 6, 15, 14, 30, "America/New_York"));

/** The birth detail the save test sends. The coordinates are at full precision so no clock reading can hold them by
    chance: a bare "40.7" once matched a created_at of "...40.728Z" and failed main's run (4df76d4, 9 Dec 2026). */
const BIRTH = { birthDate: "1990-06-15", birthTime: "14:30", place: "New York", lat: 40.712776, lon: -74.005974 };
/** The row's own clock columns. The server writes each as now; nothing a body carries reaches them. */
const CLOCK_COLUMNS = ["created_at", "gk_saved_at", "updated_at"];

/**
 * Every place a row holds the birth detail, by column and by name. A clock column is checked as a time (one of the
 * known columns, and within the last hour), never as text, because its digits and an HH:MM can match a birth detail
 * by chance; every other column is checked as text for each value and for the word "birth".
 */
function birthLeaks(row: Record<string, unknown>, now = Date.now()): string[] {
  const found: string[] = [];
  for (const [column, value] of Object.entries(row)) {
    if (/birth/i.test(column)) found.push(`${column} is a birth column`);
    if (value == null) continue;
    if (value instanceof Date) {
      if (!CLOCK_COLUMNS.includes(column)) found.push(`${column} holds a date`);
      else if (Math.abs(now - value.getTime()) > 3_600_000) found.push(`${column} holds a date that is not now`);
      continue;
    }
    const text = typeof value === "string" ? value : JSON.stringify(value);
    for (const [name, detail] of Object.entries(BIRTH)) if (text.includes(String(detail))) found.push(`${column} holds ${name}`);
    if (/birth/i.test(text)) found.push(`${column} names birth`);
  }
  return found;
}

describe.skipIf(!configured)("a visitor's Human Design and Gene Keys, over HTTP", () => {
  let db: TestDb;
  let pool: Pool;
  let server: http.Server;
  let base = "";
  let steward = false;
  let uploadsDir = "";
  const letters: { to: string; subject: string; html: string }[] = [];
  const accounts = new Map<string, any>();
  const codeIn = (html: string) => (/(\d{3}) (\d{3})/.exec(html) ?? []).slice(1).join("");

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "visitor-gene-keys-"));
    await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES ('u-steward', 'Steward Test', 'steward@example.test', 'x')"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    for (const [key, name] of [["building", "The Builder"], ["researching", "The Researcher"], ["facilitating", "The Facilitator"], ["catalyzing", "The Catalyst"], ["storytelling", "The Storyteller"], ["tending", "The Tender"]]) {
      await pool.query("INSERT IGNORE INTO archetypes (village_id, `key`, name) VALUES ('local', ?, ?)", [key, name]); // module-review-ok: fixture classes on the scratch schema
    }
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      uploadsDir,
      authedUser: async () => (steward ? { id: "u-steward", tokenVersion: 0 } : null),
      boolVar: (k) => k === "entrance.required",
      stringVar: () => "",
      numberVar: () => 0,
      turnstileSecret: () => "",
      secret: SECRET,
      clientIp: () => "203.0.113.29",
      overLimit: async () => false,
      guardCapability: async (_req, res) => {
        if (!steward) {
          res.status(401).json({ error: "auth_required" });
          return false;
        }
        return true;
      },
      brevo: { apiKey: () => "", listId: () => 0 },
      isAgent: async () => false,
      passToken: () => "",
      mail: {
        ready: () => true,
        sendEmail: async (o) => {
          letters.push({ to: o.to[0], subject: o.subject, html: o.html });
          return { sent: true };
        },
        escapeHtml: (x) => x,
        projectName: () => "Test Village",
        origin: () => "https://village.example",
      },
      roleNames: async () => new Map(),
      accounts: {
        byEmail: async (e) => accounts.get(String(e).toLowerCase()) ?? null,
        update: async (id, mutate) => {
          const a = Array.from(accounts.values()).find((x) => x.id === id);
          if (!a) return null;
          mutate(a);
          return a;
        },
        encodeToken: (id, email, v) => `token:${id}:${email}:${v}`,
        publicUser: (u) => ({ id: u.id }),
        endReachAround: async (_id, change) => change(),
        recordAudit: () => undefined,
        add: async (m) => {
          accounts.set(String(m.email).toLowerCase(), { ...m, tokenVersion: 0 });
          await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, '')", [m.id, m.name, m.email]); // module-review-ok: the test's stand-in for the members store, on its scratch schema
          return m;
        },
        makeHandle: async (name) => name.toLowerCase().replace(/\s+/g, "-"),
      },
      mailLookup: { resolveMx: async () => [{ exchange: "mx" }], resolve4: async () => [] },
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await pool?.end();
    await db?.drop();
    if (uploadsDir) fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  const call = (p: string, init?: RequestInit) => fetch(base + p, init); // module-review-ok: the test's own loopback server, not an outbound call
  const read = async (sql: string, args: unknown[] = []) => (await pool.query<any[]>(sql, args))[0]; // module-review-ok: a test reading back its own scratch schema
  const cookiesOf = (res: Response): string[] => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]);
  const send = (p: string, method: string, body: unknown, cookie = "") =>
    call(p, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const get = async (p: string, cookie = "") => call(p, { headers: cookie ? { Cookie: cookie } : {} });

  async function enter(name: string, email: string): Promise<string> {
    letters.length = 0;
    const res = await send("/api/entrance", "POST", { name, email, website: "", shownAt: Date.now() - 10_000, consentWords: "words" });
    expect(res.status).toBe(201);
    return cookiesOf(res).find((c) => c.startsWith("vos_portal="))!;
  }
  async function enterAndVerify(name: string, email: string): Promise<string> {
    const cookie = await enter(name, email);
    const ok = await send("/api/entrance/code", "POST", { code: codeIn(letters[0].html) }, cookie);
    expect(ok.status).toBe(200);
    return cookie;
  }

  const lifecycle = async (lc: "off" | "preview" | "members" | "public") => {
    await pool.query("INSERT INTO module_settings (module_id, lifecycle) VALUES ('gene-keys', ?) ON DUPLICATE KEY UPDATE lifecycle = VALUES(lifecycle)", [lc]); // module-review-ok: sets the module's state on the scratch schema this suite provisioned
    await loadModuleSettings(pool);
  };
  const put = (body: unknown, cookie: string) => send("/api/visitor/me/gene-keys", "PUT", body, cookie);

  let cookie = "";

  it("opens to visitors only at public: members-only answers 401 auth_required, off and preview the closed 404", async () => {
    cookie = await enterAndVerify("TEST Wren Lines", "test.wren.lines@example.org");
    // "members" is members only (the lead, 7 Dec 2026: "public = visitors" versus "members"), answered as
    // requireModule answers a request with no member behind it.
    for (const [lc, status, error] of [["off", 404, "module_disabled"], ["preview", 404, "module_disabled"], ["members", 401, "auth_required"]] as const) {
      await lifecycle(lc);
      for (const res of [await get("/api/visitor/me/gene-keys", cookie), await put({ chart: CHART, source: "exact" }, cookie), await get("/api/visitor/me/gene-keys/places", cookie)]) {
        expect([lc, res.status, ((await res.json()) as any).error]).toEqual([lc, status, error]);
      }
      expect(((await (await get("/api/visitor/me/look", cookie)).json()) as any).look.geneKeysOn).toBe(false);
    }
    await lifecycle("public");
    expect((await get("/api/visitor/me/gene-keys")).status).toBe(401);
    const unverified = await enter("TEST Unconfirmed Lines", "test.unconfirmed.lines@example.org");
    expect((await put({ chart: CHART, source: "exact" }, unverified)).status).toBe(401);
    expect(((await (await get("/api/visitor/me/gene-keys", cookie)).json()) as any).geneKeys).toBeNull();
    expect(((await (await get("/api/visitor/me/look", cookie)).json()) as any).look.geneKeysOn).toBe(true);
    const places = await get("/api/visitor/me/gene-keys/places", cookie);
    expect([200, 503]).toContain(places.status); // 503 only where the build carries no town list
  });

  it("saves a chart by the member's own check, and keeps no birth detail a body carries", async () => {
    expect((await put({ chart: { personality: {}, design: {} }, source: "exact" }, cookie)).status).toBe(400);
    expect((await put({ chart: CHART, source: "typed" }, cookie)).status).toBe(400);
    const saved = await put(
      { chart: CHART, source: "exact", signs: { sun: 2, moon: 7, rising: null }, ...BIRTH, visibility: "show" },
      cookie,
    );
    expect(saved.status).toBe(200);
    const view = ((await saved.json()) as any).geneKeys;
    expect(view).toMatchObject({ type: "Manifestor", profile: "2/5", source: "exact", signs: { sun: 2, moon: 7, rising: null }, stale: false });
    // What the row holds: the chart, rebuilt, and the member's own columns. No date, time, place or coordinate anywhere.
    const [row] = await read("SELECT * FROM portal_visitor_looks WHERE email_key = 'test.wren.lines@example.org'");
    expect(birthLeaks(row)).toEqual([]);
    // The control: the same check names each detail when a row does hold it, so a pass above is not an empty check.
    const leaky = { ...row, bio: `My birth: ${BIRTH.birthTime} in ${BIRTH.place}`, characters: { at: [BIRTH.lat, BIRTH.lon] }, gk_birth: new Date("1990-06-15T00:00:00Z") };
    expect(birthLeaks(leaky)).toEqual(expect.arrayContaining(["bio holds birthTime", "bio holds place", "bio names birth", "characters holds lat", "characters holds lon", "gk_birth is a birth column", "gk_birth holds a date"]));
    expect(birthLeaks({ ...row, created_at: new Date("1990-06-15T14:30:00Z") })).toEqual(["created_at holds a date that is not now"]);
    expect(Object.keys(JSON.parse(row.gk_chart)).sort()).toEqual(["design", "personality"]);
    expect(row.gk_hd_type).toBe("Manifestor");
    const headline = ((await (await get("/api/visitor/me/look", cookie)).json()) as any).look.geneKeys;
    expect(headline).toMatchObject({ profile: "2/5", hdType: "Manifestor" });
  });

  it("keeps their lines to them alone: no member row, nobody else's read", async () => {
    expect(await read("SELECT COUNT(*) AS n FROM member_gene_keys")).toEqual([{ n: 0 }]);
    expect(await read("SELECT COUNT(*) AS n FROM users")).toEqual([{ n: 1 }]); // the steward fixture alone
    // Another verified visitor reads only their own (nothing), never Wren's.
    const other = await enterAndVerify("TEST Other Lines", "test.other.lines@example.org");
    expect(((await (await get("/api/visitor/me/gene-keys", other)).json()) as any).geneKeys).toBeNull();
  });

  it("offers back what they wrote about their Human Design in an application, as words and never a chart", async () => {
    const asked = await enterAndVerify("TEST Juno Lines", "test.juno.lines@example.org");
    await pool.query( // module-review-ok: an application as the apply flow stores it, on the scratch schema
      "INSERT INTO open_role_proposals (id, status, email, email_key, name, body_json) VALUES (?, 'confirmed', ?, ?, ?, ?)",
      ["op-1234567890abcdef1234", "test.juno.lines@example.org", "test.juno.lines@example.org", "TEST Juno", JSON.stringify({ roles: [{ roleId: "r-1" }], selfKnowledge: "Projector, 4/6, emotional authority." })],
    );
    const answer = (await (await get("/api/visitor/me/gene-keys", asked)).json()) as any;
    expect(answer).toEqual({ geneKeys: null, fromApplication: "Projector, 4/6, emotional authority." });
  });

  it("removes them on its own, and with 'delete my data'", async () => {
    const gone = await enterAndVerify("TEST Gone Lines", "test.gone.lines@example.org");
    await put({ chart: CHART, source: "chosen" }, gone);
    expect(((await (await call("/api/visitor/me/gene-keys", { method: "DELETE", headers: { Cookie: gone } })).json()) as any).removed).toBe(true);
    expect(((await (await get("/api/visitor/me/gene-keys", gone)).json()) as any).geneKeys).toBeNull();
    await put({ chart: CHART, source: "chosen" }, gone);
    expect((await send("/api/visitor/me", "DELETE", { confirm: "DELETE" }, gone)).status).toBe(200);
    expect(await read("SELECT id FROM portal_visitor_looks WHERE email_key = 'test.gone.lines@example.org'")).toEqual([]);
  });

  it("carries them into the member a promotion makes, HIDDEN until the member shows them", async () => {
    expect((await send("/api/visitor/me/invitation", "POST", { note: "TEST note" }, cookie)).status).toBe(200);
    steward = true;
    const list = (await (await call("/api/admin/visitors/invitations")).json()) as { requests: any[] };
    const req = list.requests.find((r) => r.email === "test.wren.lines@example.org");
    expect(((await (await send("/api/admin/visitors/invitations/promote", "POST", { ids: [req.visitorId] })).json()) as any).results[0].ok).toBe(true);
    steward = false;
    const member = accounts.get("test.wren.lines@example.org");
    expect(await read("SELECT hd_type, profile, visibility, maia, source, sun_sign, moon_sign FROM member_gene_keys WHERE user_id = ?", [member.id])).toEqual([
      { hd_type: "Manifestor", profile: "2/5", visibility: "hide", maia: 0, source: "exact", sun_sign: 2, moon_sign: 7 },
    ]);
    expect(await read("SELECT id FROM portal_visitor_looks WHERE email_key = 'test.wren.lines@example.org'")).toEqual([]);
  });
});
