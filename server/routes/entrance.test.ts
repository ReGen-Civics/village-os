/**
 * THE PORTAL ENTRANCE'S ROUTES, OVER REAL HTTP AND A REAL SCHEMA (migration 0425).
 *
 * What is pinned, for the design confirmed on 24 Nov 2026:
 *
 *   - entering keeps the entry with its keep-in-touch answer UNANSWERED, sets the cookie, and
 *     answers the page first asked for (`/roles` stays `/roles`; another site falls back to none);
 *   - the keep-in-touch step takes yes or no for this device's own entry only, keeps the words,
 *     and only a yes reaches the email list (a no never calls it; a later no stands);
 *   - the pages an entered visitor opens are kept, with the role a role page shows, and a member's
 *     never are;
 *   - Admin reads the answer, the first path asked for, the pages opened and whether an account is
 *     a member yet; forgetting a person takes their pages with them.
 *
 * Every name and address is fake.
 */
import http from "node:http";
import express from "express";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertPortalView, sweepPortalViews } from "../repos/portalEntries";
import { insertDraft } from "../repos/applicationDrafts";
import nodeCrypto from "node:crypto";
import { portalGoogleVisitor, register } from "./entrance";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { loadVariables } from "../lib/variables";
import { grantAccess, hasAccess } from "../repos/investorAccess";
import { ensureContact } from "../lib/comms/contacts";

const configured = testDbConfigured();
const SECRET = "test-secret-for-the-entrance-routes-only"; // module-review-ok: a test fixture key for the HMAC, never a real credential

describe.skipIf(!configured)("the portal entrance, over HTTP", () => {
  let db: TestDb;
  let pool: Pool;
  let server: http.Server;
  let base = "";
  let member = false;
  let canModerate = true;
  const brevoCalls: unknown[] = [];
  let mailOn = false;
  let clock = 0;
  let cloudflare = false;
  const limits: Array<[string, number]> = [];
  const letters: { to: string; subject: string; html: string }[] = [];
  const accounts = new Map<string, any>([["member@example.org", { id: "u-ana", email: "member@example.org", tokenVersion: 2, passwordHash: "hash", emailVerifiedAt: "2026-01-01T00:00:00.000Z" }]]);
  const codeIn = (html: string) => (/(\d{3}) (\d{3})/.exec(html) ?? []).slice(1).join("");

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      authedUser: async () => (member ? { id: "u-member", tokenVersion: 0 } : null),
      boolVar: (k) => k === "entrance.required",
      stringVar: (k) => (k === "entrance.turnstile_site_key" && cloudflare ? "a-public-site-key" : ""),
      numberVar: (k) => (k === "entrance.views_keep_days" ? 30 : 0),
      turnstileSecret: () => (cloudflare ? "a-secret-of-this-test" : ""), // module-review-ok: a test fixture
      secret: SECRET,
      doorWords: async () => ({ en: { DOOR_1: ["Step inside"] } }),
      clientIp: () => "203.0.113.7",
      overLimit: async (bucket, max) => {
        limits.push([bucket.split(":")[0], max]);
        return false;
      },
      guardCapability: async (_req, res) => {
        if (canModerate) return true;
        res.status(403).json({ error: "forbidden" });
        return false;
      },
      brevo: {
        apiKey: () => "test-brevo-key", // module-review-ok: a fake key, never sent anywhere
        listId: () => 7,
        post: async (url, body) => {
          brevoCalls.push({ url, body });
          return {};
        },
      },
      isAgent: async () => false,
      passToken: () => "",
      mail: {
        ready: () => mailOn,
        sendEmail: async (o) => {
          letters.push({ to: o.to[0], subject: o.subject, html: o.html });
          return { sent: true };
        },
        escapeHtml: (x) => x,
        projectName: () => "Test Village",
      },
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
      },
      mailLookup: {
        resolveMx: async (d) => {
          if (d === "nomail.example") throw Object.assign(new Error("no"), { code: "ENOTFOUND" });
          return [{ exchange: "mx" }];
        },
        resolve4: async () => {
          throw Object.assign(new Error("no"), { code: "ENOTFOUND" });
        },
      },
      now: () => Date.now() + clock,
    });
    app.get("/api/roles-like", (_req, res) => res.json({ ok: true }));
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await pool?.end();
    await db?.drop();
  });

  const call = (path: string, init?: RequestInit) => fetch(base + path, init); // module-review-ok: the test's own loopback server, not an outbound call
  const post = (path: string, body: unknown, cookie = "") => call(path, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  /** The test reads its own scratch schema to see what was written. */
  const read = async (sql: string, args: unknown[] = []) => (await pool.query<any[]>(sql, args))[0]; // module-review-ok: a test reading back its own scratch schema

  async function enter(name: string, email: string, next: string): Promise<{ cookie: string; next: string | null }> {
    const res = await post("/api/entrance", { name, email, next, website: "", shownAt: Date.now() - 10_000, consentWords: "the privacy words" });
    expect(res.status).toBe(201);
    const cookie = String(res.headers.get("set-cookie") ?? "").split(";")[0];
    expect(cookie).toMatch(/^vos_portal=/);
    const body = (await res.json()) as { next: string | null };
    return { cookie, next: body.next };
  }

  const rowFor = async (email: string) => {
    const rows = await read("SELECT * FROM portal_entries WHERE email = ?", [email]);
    return rows[0];
  };

  it("a saved application's resume link passes the entrance by its token, once per live draft with an address (the lead, 30 Nov 2026)", async () => {
    const token = nodeCrypto.randomBytes(32).toString("base64url");
    expect(token).toHaveLength(43);
    const hash = nodeCrypto.createHash("sha256").update(token).digest("hex");
    await insertDraft(pool, { id: "ad-00000000000000000001", tokenHash: hash, roleId: "r-gate", link: null, email: "resumer@example.org", body: { name: "Test Applicant Resume" }, files: [], step: 1, at: new Date(Date.now() + clock) });
    const res = await post("/api/entrance/resume-pass", { token });
    expect(res.status).toBe(200);
    const cookie = String(res.headers.get("set-cookie") ?? "").split(";")[0];
    expect(cookie).toMatch(/^vos_portal=/);
    expect(((await (await call("/api/entrance", { headers: { Cookie: cookie } })).json()) as { entered: boolean }).entered).toBe(true);
    // The gated read the apply form makes is open to that device now.
    expect((await call("/api/roles-like", { headers: { Cookie: cookie } })).status).toBe(200);
    const [rows] = await pool.query<any[]>("SELECT name, email, human FROM portal_entries WHERE email_key = ?", ["resumer@example.org"]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect(rows.map((r) => [r.name, r.email, r.human])).toEqual([["Test Applicant Resume", "resumer@example.org", "resume_link"]]);
    // CONTROLS: a token that is no draft's, and a draft with no address, open nothing and say the same thing.
    const stranger = await post("/api/entrance/resume-pass", { token: "x".repeat(43) });
    const noAddress = nodeCrypto.randomBytes(32).toString("base64url");
    await insertDraft(pool, { id: "ad-00000000000000000002", tokenHash: nodeCrypto.createHash("sha256").update(noAddress).digest("hex"), roleId: "r-gate", link: null, email: null, body: {}, files: [], step: 0, at: new Date(Date.now() + clock) });
    const bare = await post("/api/entrance/resume-pass", { token: noAddress });
    expect([stranger.status, bare.status]).toEqual([400, 400]);
    expect(await stranger.json()).toEqual(await bare.json());
    expect(stranger.headers.get("set-cookie")).toBeNull();
    expect((await call("/api/roles-like")).status).toBe(401);
  });

  it("keeps the entry unanswered and sends the visitor on to the page first asked for", async () => {
    const { next } = await enter("Rowan Test", "rowan@example.org", "/roles");
    expect(next).toBe("/roles");
    const row = await rowFor("rowan@example.org");
    expect(row.updates).toBeNull();
    expect(row.next_path).toBe("/roles");
    const off = await enter("Sky Test", "sky@example.org", "https://elsewhere.example/x");
    expect(off.next).toBeNull();
  });

  it("takes yes or no for this device's own entry, and only a yes reaches the email list", async () => {
    const { cookie } = await enter("Wren Test", "wren@example.org", "/roles/x");
    expect((await post("/api/entrance/updates", { answer: "yes" })).status).toBe(401);
    expect((await post("/api/entrance/updates", { answer: "maybe" }, cookie)).status).toBe(400);

    brevoCalls.length = 0;
    const no = await post("/api/entrance/updates", { answer: "no", words: "Do you want us to keep you updated?" }, cookie);
    expect(no.status).toBe(200);
    expect((await rowFor("wren@example.org")).updates).toBe("no");
    expect((await rowFor("wren@example.org")).updates_words).toBe("Do you want us to keep you updated?");
    await new Promise((r) => setTimeout(r, 50));
    expect(brevoCalls).toEqual([]);

    const yes = await post("/api/entrance/updates", { answer: "yes", words: "Do you want us to keep you updated?" }, cookie);
    expect(yes.status).toBe(200);
    expect((await rowFor("wren@example.org")).updates).toBe("yes");
    await new Promise((r) => setTimeout(r, 100));
    expect(brevoCalls.length).toBeGreaterThan(0);
    expect(JSON.stringify(brevoCalls[0])).toContain("wren@example.org");
  });

  it("keeps the pages an entered visitor opens, and never a member's", async () => {
    const { cookie } = await enter("Moss Test", "moss@example.org", "/");
    const id = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
    expect((await post("/api/entrance/view", { path: "/roles/garden-steward?seat=a" }, cookie)).status).toBe(204);
    expect((await post("/api/entrance/view", { path: "//elsewhere.example" }, cookie)).status).toBe(400);
    member = true;
    expect((await post("/api/entrance/view", { path: "/roles/kept-out" }, cookie)).status).toBe(204);
    member = false;
    const rows = await read("SELECT path, role_slug FROM portal_views WHERE entry_id = ?", [id]);
    expect(rows.map((r) => [r.path, r.role_slug])).toEqual([["/roles/garden-steward", "garden-steward"]]);
  });

  it("sweeps page views past the keeping period and keeps the recent ones", async () => {
    const { cookie } = await enter("Fern Test", "fern@example.org", "/");
    const id = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
    const day = 24 * 60 * 60 * 1000;
    await insertPortalView(pool, { id: "pv-old-one", entryId: id, path: "/roles/old", roleSlug: "old", at: new Date(Date.now() - 40 * day) });
    await insertPortalView(pool, { id: "pv-new-one", entryId: id, path: "/roles/new", roleSlug: "new", at: new Date(Date.now() - 2 * day) });
    expect(await sweepPortalViews(pool, new Date(Date.now() - 30 * day), 1)).toBe(1);
    const left = await read("SELECT id FROM portal_views WHERE entry_id = ?", [id]);
    expect(left.map((r) => r.id)).toEqual(["pv-new-one"]);
  });

  it("shows Admin the answer, the first page asked for and the pages opened, and forgets them together", async () => {
    // Not signed in: the entrance itself turns the read away before the capability gate is asked.
    expect((await call(`/api/admin/entrance/entries`)).status).toBe(401);
    member = true;
    canModerate = false;
    expect((await call(`/api/admin/entrance/entries`)).status).toBe(403);
    canModerate = true;
    const list = (await (await call(`/api/admin/entrance/entries`)).json()) as { entries: any[] };
    const moss = list.entries.find((e) => e.email === "moss@example.org");
    expect(moss.updates).toBeNull();
    expect(moss.nextPath).toBe("/");
    expect(moss.views.map((v: any) => v.roleSlug)).toEqual(["garden-steward"]);
    expect(moss.journey.account).toBeNull();
    const wren = list.entries.find((e) => e.email === "wren@example.org");
    expect(wren.updates).toBe("yes");

    const yesOnly = (await (await call(`/api/admin/entrance/entries?updates=1`)).json()) as { entries: any[] };
    expect(yesOnly.entries.map((e) => e.email)).toEqual(["wren@example.org"]);

    const csv = await (await call(`/api/admin/entrance/entries.csv`)).text();
    expect(csv.split("\r\n")[0]).toContain("keep_in_touch");
    expect(csv).toContain("garden-steward");

    // What else the address left: a saved draft, a key to the investor page, the address book (7 Dec 2026).
    await pool.query("INSERT INTO application_drafts (id, token_hash, role_id, email, body, files, step, created_at, updated_at) VALUES ('ad-e0000000000000000001', 'h-moss', 'r-gate', 'moss@example.org', '{}', '[]', 1, NOW(), NOW())"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await grantAccess(pool, { kind: "visitor", emailKey: "moss@example.org" }, null, null, new Date());
    await ensureContact({ getPool: () => pool }, { email: "moss@example.org", name: "Moss", source: "portal" });
    const gone = await call(`/api/admin/entrance/entries?email=MOSS@example.org`, { method: "DELETE" });
    expect(((await gone.json()) as { removed: number }).removed).toBe(1);
    expect(await read("SELECT id FROM application_drafts WHERE id = 'ad-e0000000000000000001'")).toEqual([]);
    expect(await hasAccess(pool, [{ kind: "visitor", emailKey: "moss@example.org" }])).toBe(false);
    expect(await read("SELECT id FROM comms_contacts WHERE email_key = 'moss@example.org'")).toEqual([]);
    const views = await read("SELECT COUNT(*) AS n FROM portal_views WHERE path = '/roles/garden-steward'");
    expect(Number(views[0].n)).toBe(0);
    member = false;
  });

  // ── A short look, then the code (0428) ──────────────────────────────────

  const status = async (cookie: string) => (await (await call("/api/entrance", { headers: { Cookie: cookie } })).json()) as { look: any; entered: boolean };

  it("refuses a throwaway inbox and a domain that takes no mail, with a sentence", async () => {
    const bin = await post("/api/entrance", { name: "Bin", email: "x@mailinator.com", website: "", shownAt: Date.now() - 10_000 });
    expect(bin.status).toBe(400);
    expect(((await bin.json()) as { message: string }).message).toMatch(/throwaway/);
    const none = await post("/api/entrance", { name: "None", email: "x@nomail.example", website: "", shownAt: Date.now() - 10_000 });
    expect(none.status).toBe(400);
  });

  it("lets more people in from one connection where Cloudflare's check stands at the door", async () => {
    const asked = async () => {
      limits.length = 0;
      await post("/api/entrance", { name: "Tour", email: "tour@example.org", website: "a bot fills this", shownAt: Date.now() - 10_000 });
      return limits.find(([bucket]) => bucket === "entrance")?.[1];
    };
    expect(await asked()).toBe(8);
    cloudflare = true;
    try {
      expect(await asked()).toBe(40);
    } finally {
      cloudflare = false;
    }
  });

  it("gives a visitor outside the village's own sentences at the entrance, and nobody who is in", async () => {
    const read = async (cookie?: string) => (await (await call("/api/entrance", cookie ? { headers: { Cookie: cookie } } : {})).json()) as { entered: boolean; words?: unknown };
    expect(await read()).toMatchObject({ entered: false, words: { en: { DOOR_1: ["Step inside"] } } });
    const res = await post("/api/entrance", { name: "Words", email: "words@example.org", website: "", shownAt: Date.now() - 10_000 });
    const inside = await read(String(res.headers.get("set-cookie")).split(";")[0]);
    expect(inside.entered).toBe(true);
    expect(inside.words).toBeUndefined();
  });

  it("says no in the language the page is drawing in, at the form and at the code step", async () => {
    const said = async (r: Response) => ((await r.json()) as { message: string }).message;
    expect(await said(await post("/api/entrance", { name: "", email: "ana@example.org", locale: "es-CR" }))).toBe("Díganos su nombre.");
    expect(await said(await post("/api/entrance", { name: "Ana", email: "ana", locale: "es" }))).toBe("Esa dirección de correo no parece correcta.");
    expect(await said(await post("/api/entrance", { name: "Ana", email: "x@mailinator.com", website: "", shownAt: Date.now() - 10_000, locale: "es" }))).toMatch(/correo desechable/);
    // A language with no words here, and a page that says nothing: English.
    expect(await said(await post("/api/entrance", { name: "", email: "ana@example.org", locale: "fr" }))).toBe("Tell us your name.");
    expect(await said(await post("/api/entrance", { name: "", email: "ana@example.org" }))).toBe("Tell us your name.");
    expect(await said(await post("/api/entrance/code", { code: "123456", locale: "es" }))).toBe("Primero entre al portal.");
  });

  it("sends a code and lets the visitor in at once, then a wrong code is told how many tries are left", async () => {
    mailOn = true;
    letters.length = 0;
    const res = await post("/api/entrance", { name: "Code Test", email: "code@example.org", next: "/roles", website: "", shownAt: Date.now() - 10_000 });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { code: { sentTo: string } }).code).toEqual({ sentTo: "code@example.org" });
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    expect(letters).toHaveLength(1);
    expect(letters[0].html).toMatch(/keep exploring/);
    expect((await status(cookie)).look).toMatchObject({ needsCode: true, pages: 0, lookPages: 3, lookMs: 3 * 60 * 1000, sentTo: "code@example.org", over: false });
    // Inside the look, the reads are open.
    expect((await call("/api/roles-like", { headers: { Cookie: cookie } })).status).toBe(200);

    const real = codeIn(letters[0].html);
    const wrong = real === "000000" ? "111111" : "000000";
    const bad = await post("/api/entrance/code", { code: wrong }, cookie);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { message: string }).message).toMatch(/4 more tries/);

    // Said yes before the code: no list yet.
    brevoCalls.length = 0;
    await post("/api/entrance/updates", { answer: "yes", words: "q" }, cookie);
    await new Promise((r) => setTimeout(r, 50));
    expect(brevoCalls).toEqual([]);

    const good = await post("/api/entrance/code", { code: `${real.slice(0, 3)} ${real.slice(3)}` }, cookie);
    expect(good.status).toBe(200);
    expect(((await good.json()) as { token?: string }).token).toBeUndefined();
    expect((await rowFor("code@example.org")).verified_at).not.toBeNull();
    expect((await status(cookie)).look).toBeNull();
    // The code, once taken, never works again.
    expect((await post("/api/entrance/code", { code: real }, cookie)).status).toBe(410);
    // And the yes now reaches the list.
    await new Promise((r) => setTimeout(r, 100));
    expect(brevoCalls.length).toBeGreaterThan(0);
  });

  it("closes the look after its time on the server too, and asks for the code by name", async () => {
    mailOn = true;
    const res = await post("/api/entrance", { name: "Slow Test", email: "slow@example.org", website: "", shownAt: Date.now() - 10_000 });
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    // The clock starts at the first page that counts (rehearsal finding 2).
    expect((await post("/api/entrance/view", { path: "/about" }, cookie)).status).toBe(204);
    clock = 5 * 60 * 1000;
    // Past the entry checker's short memory of the answer.
    await new Promise((r) => setTimeout(r, 5200));
    const shut = await call("/api/roles-like", { headers: { Cookie: cookie } });
    expect(shut.status).toBe(401);
    expect(((await shut.json()) as { error: string }).error).toBe("code_required");
    // The way back is still open: the status, and a new code. The status says the look is over, so the client asks
    // nothing the gate would now refuse (lib/entranceStatus.ts pastTheEntrance; QA, 9 Dec 2026).
    expect(await status(cookie)).toMatchObject({ entered: true, look: { needsCode: true, over: true } });
    expect((await post("/api/entrance/code/resend", {}, cookie)).status).toBe(200);
    clock = 0;
  }, 15_000);

  it("a right code counts on the very next request, which is the page it opens", async () => {
    mailOn = true;
    const res = await post("/api/entrance", { name: "Quick Test", email: "quick@example.org", website: "", shownAt: Date.now() - 10_000 });
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    const code = codeIn(letters.at(-1)!.html);
    for (const page of ["/about", "/circles", "/quests", "/events"]) await post("/api/entrance/view", { path: page }, cookie);
    // One page past the look: the gate says so, and remembers it for a moment.
    const open = async () => (await call("/api/roles-like", { headers: { Cookie: cookie } })).status;
    expect(await open()).toBe(401);
    expect((await post("/api/entrance/code", { code }, cookie)).status).toBe(200);
    expect(await open()).toBe(200);
  });

  it("REHEARSAL FINDING 2: the role and apply pages neither count toward the look nor start its clock", async () => {
    mailOn = true;
    const res = await post("/api/entrance", { name: "Free Test", email: "free@example.org", website: "", shownAt: Date.now() - 10_000 });
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    for (const path of ["/roles", "/roles/garden-steward", "/roles/kitchen-steward", "/propose-a-role", "/propose-a-role"]) {
      expect((await post("/api/entrance/view", { path }, cookie)).status).toBe(204);
    }
    expect((await status(cookie)).look).toMatchObject({ pages: 0, over: false });
    // Time passes on the free pages: the clock has not started.
    clock = 5 * 60 * 1000;
    expect((await status(cookie)).look).toMatchObject({ pages: 0, over: false });
    // CONTROL: the pages that count still close it, one past the three allowed.
    for (const path of ["/about", "/events", "/stories", "/faq"]) await post("/api/entrance/view", { path }, cookie);
    expect((await status(cookie)).look).toMatchObject({ pages: 4, over: true });
    clock = 0;
  });

  it("spends a code after five wrong tries, and asks a moment before sending another", async () => {
    mailOn = true;
    letters.length = 0;
    const res = await post("/api/entrance", { name: "Try Test", email: "try@example.org", website: "", shownAt: Date.now() - 10_000 });
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    const real = codeIn(letters[0].html);
    const wrong = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) expect((await post("/api/entrance/code", { code: wrong }, cookie)).status).toBe(400);
    expect((await post("/api/entrance/code", { code: wrong }, cookie)).status).toBe(410);
    expect((await post("/api/entrance/code", { code: real }, cookie)).status).toBe(410);
    expect((await post("/api/entrance/code/resend", {}, cookie)).status).toBe(429);
  });

  it("signs in an address that already has an account, and makes no second one", async () => {
    mailOn = true;
    letters.length = 0;
    const res = await post("/api/entrance", { name: "Ana", email: "member@example.org", website: "", shownAt: Date.now() - 10_000 });
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    expect(letters[0].html).toMatch(/sign in/);
    const ok = await post("/api/entrance/code", { code: codeIn(letters[0].html) }, cookie);
    expect(((await ok.json()) as { token: string }).token).toBe("token:u-ana:member@example.org:2");
    expect((await rowFor("member@example.org")).user_id).toBe("u-ana");
    expect(accounts.size).toBe(1);
  });

  it("asks no code while the village cannot send email, as before", async () => {
    mailOn = false;
    letters.length = 0;
    const res = await post("/api/entrance", { name: "Quiet Test", email: "quiet@example.org", website: "", shownAt: Date.now() - 10_000 });
    expect(((await res.json()) as { code: unknown }).code).toBeNull();
    expect(letters).toEqual([]);
    const cookie = String(res.headers.get("set-cookie")).split(";")[0];
    expect((await status(cookie)).look).toBeNull();
  });

  it("records a Google visitor as verified, with no account, and lands them on the keep-in-touch question", async () => {
    const visit = portalGoogleVisitor({ getPool: () => pool, secret: SECRET });
    const out = await visit({ name: "Gee Test", email: "gee@example.org", next: "/roles?x=1#top", secure: false });
    expect(out.next).toBe("/roles?x=1&keep-in-touch=1#top");
    expect(out.cookie).toMatch(/^vos_portal=/);
    const row = await rowFor("gee@example.org");
    expect(row.human).toBe("google");
    expect(row.verified_at).not.toBeNull();
    expect(Number(row.code_required)).toBe(0);
  });

  it("tells the entrance who the privacy line names and whether a code is sent", async () => {
    mailOn = true;
    const st = (await (await call("/api/entrance")).json()) as { privacyContact: string; codes: boolean };
    expect(st).toMatchObject({ privacyContact: "", codes: true });
    mailOn = false;
  });

  it("invites a verified visitor with no account by the platform's own link, shown once and kept nowhere", async () => {
    await read("INSERT INTO users (id, name, email, password_hash) VALUES ('u-member', 'Steward Test', 'steward@example.test', 'x')");
    member = true;
    canModerate = true;
    const list = (await (await call("/api/admin/entrance/entries")).json()) as { entries: any[] };
    const verified = list.entries.find((e) => e.email === "gee@example.org");
    const unverified = list.entries.find((e) => e.email === "slow@example.org");
    const withAccount = list.entries.find((e) => e.email === "member@example.org");
    expect((await call(`/api/admin/entrance/entries/${unverified.id}/invite`, { method: "POST" })).status).toBe(409);
    expect((await call(`/api/admin/entrance/entries/${withAccount.id}/invite`, { method: "POST" })).status).toBe(409);
    const made = await call(`/api/admin/entrance/entries/${verified.id}/invite`, { method: "POST" });
    expect(made.status).toBe(200);
    const body = (await made.json()) as { path: string; expiresInDays: number };
    expect(body.path).toMatch(/invite/);
    expect(body.expiresInDays).toBe(14);
    const after = (await (await call("/api/admin/entrance/entries")).json()) as { entries: any[] };
    expect(after.entries.find((e) => e.email === "gee@example.org").invited).toBe(true);
    // The link is the platform's own: kept only as a hash, made on the steward's vouch.
    const rows = await read("SELECT inviter_user_id FROM member_invites");
    expect(rows.map((r) => r.inviter_user_id)).toEqual(["u-member"]);
    expect(JSON.stringify(after)).not.toContain(body.path.split("=").pop());
    member = false;
  });

  // ── The role that welcomes people reads the list (Rye, 30 Nov 2026: a yes to "May holders of the onboarding role
  //    read the list of people applying from outside (today it asks intake.moderate)?") ──────────────────────────────

  describe("Asking to come in, for the role that welcomes people", () => {
    const LIST = "/api/admin/entrance/entries";
    const setVariable = async (key: string, value: string) => {
      await read("INSERT INTO game_variables (config_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key, value]);
      await loadVariables(pool);
    };
    /** Reads the list as u-member, holding no intake.moderate, and says the status. */
    const asMember = async (headers: Record<string, string> = {}) => {
      member = true;
      canModerate = false;
      try {
        return await call(LIST, { headers });
      } finally {
        member = false;
        canModerate = true;
      }
    };

    beforeAll(async () => {
      await read("INSERT IGNORE INTO users (id, name, email, password_hash) VALUES ('u-member', 'Steward Test', 'steward@example.test', 'x')");
      await read("INSERT IGNORE INTO circles (id, name, aliases, is_example) VALUES ('c-welcome', 'Welcome Circle', '[]', 0)");
      const role = await createOrgRole(pool, { id: "role-welcome", name: "Welcome Steward", seats: 1, circleId: "c-welcome", aim: "Welcome people." });
      await seatHolder(pool, role, { userId: "u-member", seasonId: "s-now", termEndsAt: new Date("2036-12-01T00:00:00Z") });
    });
    afterAll(async () => {
      await read("UPDATE users SET is_agent = 0 WHERE id = 'u-member'");
      await setVariable("org.onboarding_role", "");
    });

    it("a person holding the onboarding role reads it without intake.moderate; CONTROL: with no onboarding role named, the same person is refused", async () => {
      await setVariable("org.onboarding_role", "");
      expect((await asMember()).status).toBe(403);
      await setVariable("org.onboarding_role", "role-welcome");
      const r = await asMember();
      expect(r.status).toBe(200);
      const body = (await r.json()) as { entries: unknown[] };
      expect(Array.isArray(body.entries)).toBe(true);
    });

    it("a plain member, not in the role and without intake.moderate, is refused; CONTROL: the same member in the role reads it", async () => {
      await setVariable("org.onboarding_role", "role-other");
      expect((await asMember()).status).toBe(403);
      await setVariable("org.onboarding_role", "role-welcome");
      expect((await asMember()).status).toBe(200);
    });

    it("an agent account seated in the role is refused; CONTROL: the same seat on a person's account reads it", async () => {
      await setVariable("org.onboarding_role", "role-welcome");
      await read("UPDATE users SET is_agent = 1 WHERE id = 'u-member'");
      try {
        expect((await asMember()).status).toBe(403);
      } finally {
        await read("UPDATE users SET is_agent = 0 WHERE id = 'u-member'");
      }
      expect((await asMember()).status).toBe(200);
    });

    it("through the connector the role does not open it", async () => {
      await setVariable("org.onboarding_role", "role-welcome");
      expect((await asMember({ "x-village-connector": "1" })).status).toBe(403);
    });

    it("the role reads the list only: the export still asks intake.moderate", async () => {
      await setVariable("org.onboarding_role", "role-welcome");
      member = true;
      canModerate = false;
      try {
        expect((await call("/api/admin/entrance/entries.csv")).status).toBe(403);
      } finally {
        member = false;
        canModerate = true;
      }
    });
  });
});
