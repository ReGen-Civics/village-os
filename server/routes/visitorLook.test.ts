/**
 * A VISITOR FILLS OUT THEIR PROFILE, OVER REAL HTTP AND A REAL SCHEMA (migration 0459; the routes are
 * server/routes/visitorLook.ts, registered by the visitor profile, which the entrance registers).
 *
 * The lead (7 Dec 2026): a verified visitor gets the Profile section members have, "just like other
 * members", and it does NOT make them a member. In order:
 *   - only the device's own verified entry reaches a look; a stranger, and an unverified entry, get 401;
 *   - the bio, the roots (the four doors a member's Characters page calls, answered alike), and a photo
 *     cropped and stripped as a member's portrait is, named `portrait-` so it is served private;
 *   - none of it makes an account, a character, a portrait, a seat or a vote anywhere;
 *   - "delete my data" takes the look and the photo's file;
 *   - a promotion carries the roots, the bio and the photo into the new member's own records.
 *
 * Every name and address is fake.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import type { Pool } from "mysql2/promise";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register } from "./entrance";

const configured = testDbConfigured();
const SECRET = "test-secret-for-the-visitor-look-routes-only"; // module-review-ok: a test fixture key for the HMAC, never a real credential

describe.skipIf(!configured)("a visitor fills out their profile, over HTTP", () => {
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
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "visitor-look-"));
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
      clientIp: () => "203.0.113.19",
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
  const upload = async (bytes: Buffer, cookie: string, type = "image/png") => {
    const form = new FormData();
    form.append("photo", new Blob([new Uint8Array(bytes)], { type }), "me.png");
    return call("/api/visitor/me/photo", { method: "POST", headers: { Cookie: cookie }, body: form });
  };
  const picture = () => sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 120, g: 160, b: 110 } } }).png().toBuffer();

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

  let cookie = "";

  it("answers only the device's own verified entry", async () => {
    expect((await get("/api/visitor/me/look")).status).toBe(401);
    expect((await get("/api/visitor/me/characters")).status).toBe(401);
    expect((await send("/api/visitor/me/look", "PATCH", { bio: "Hello" })).status).toBe(401);
    expect((await upload(await picture(), "")).status).toBe(401);
    // Entered but never confirmed the code: not a visitor yet.
    const unverified = await enter("TEST Unconfirmed", "test.unconfirmed@example.org");
    expect((await get("/api/visitor/me/look", unverified)).status).toBe(401);
    expect((await send("/api/visitor/me/characters", "POST", { archetypeKey: "facilitating", presentation: "f", tone: "olive" }, unverified)).status).toBe(401);
    cookie = await enterAndVerify("TEST Rowan Look", "test.rowan.look@example.org");
    const look = (await (await get("/api/visitor/me/look", cookie)).json()) as any;
    expect(look.look).toMatchObject({ bio: null, photo: null, roots: [], geneKeys: null });
  });

  it("keeps a few words about them, and refuses too many", async () => {
    const saved = await send("/api/visitor/me/look", "PATCH", { bio: "  I grow food and teach children to cook.  " }, cookie);
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as any).look.bio).toBe("I grow food and teach children to cook.");
    expect((await send("/api/visitor/me/look", "PATCH", { bio: "x".repeat(1001) }, cookie)).status).toBe(400);
    expect(((await (await get("/api/visitor/me/look", cookie)).json()) as any).look.bio).toBe("I grow food and teach children to cook.");
  });

  it("walks roots through the same four doors a member's Characters page calls", async () => {
    const first = await send("/api/visitor/me/characters", "POST", { archetypeKey: "building", presentation: "f", tone: "deep" }, cookie);
    expect(first.status).toBe(200);
    expect(((await first.json()) as any).character).toMatchObject({ id: "vr-building", archetypeKey: "building", isPrimary: true, avatar: "/images/avatars/building-f-deep.webp" });
    await send("/api/visitor/me/characters", "POST", { archetypeKey: "researching", presentation: "m", tone: "light" }, cookie);
    // Walking a class again changes its look, never a second copy.
    await send("/api/visitor/me/characters", "POST", { archetypeKey: "building", presentation: "m", tone: "deep" }, cookie);
    let party = ((await (await get("/api/visitor/me/characters", cookie)).json()) as any).party;
    expect(party.map((c: any) => [c.archetypeKey, c.presentation, c.isPrimary])).toEqual([["building", "m", true], ["researching", "m", false]]);

    const lead = await send("/api/visitor/me/characters/vr-researching/primary", "POST", {}, cookie);
    expect(((await lead.json()) as any).party.map((c: any) => [c.archetypeKey, c.isPrimary])).toEqual([["researching", true], ["building", false]]);
    expect((await send("/api/visitor/me/characters/vr-storytelling/primary", "POST", {}, cookie)).status).toBe(404);

    // Closed sets and the village's own classes, as for a member.
    expect((await send("/api/visitor/me/characters", "POST", { archetypeKey: "building", presentation: "x", tone: "deep" }, cookie)).status).toBe(400);
    expect((await send("/api/visitor/me/characters", "POST", { archetypeKey: "building", presentation: "f", tone: "../../etc" }, cookie)).status).toBe(400);
    expect((await send("/api/visitor/me/characters", "POST", { archetypeKey: "dragon", presentation: "f", tone: "deep" }, cookie)).status).toBe(400);

    // One to five.
    for (const k of ["facilitating", "catalyzing", "storytelling"]) await send("/api/visitor/me/characters", "POST", { archetypeKey: k, presentation: "f", tone: "olive" }, cookie);
    expect((await send("/api/visitor/me/characters", "POST", { archetypeKey: "tending", presentation: "f", tone: "olive" }, cookie)).status).toBe(400);

    // Leaving the lead hands it on.
    const left = await call("/api/visitor/me/characters/vr-researching", { method: "DELETE", headers: { Cookie: cookie } });
    party = ((await left.json()) as any).party;
    expect(party[0]).toMatchObject({ archetypeKey: "building", isPrimary: true });
    expect(party).toHaveLength(4);
  });

  it("stores a photo the way a member's portrait is stored, and drops the old file when it changes", async () => {
    const one = await upload(await picture(), cookie);
    expect(one.status).toBe(200);
    const url = ((await one.json()) as any).look.photo as string;
    expect(url).toMatch(/^\/api\/uploads\/portrait-.+\.webp$/);
    const first = path.basename(url);
    expect(fs.existsSync(path.join(uploadsDir, first))).toBe(true);
    const meta = await sharp(fs.readFileSync(path.join(uploadsDir, first))).metadata();
    expect([meta.width, meta.height, meta.format, meta.exif]).toEqual([900, 1200, "webp", undefined]);
    // The photo fronts the lead.
    const party = ((await (await get("/api/visitor/me/characters", cookie)).json()) as any).party;
    expect(party[0].avatar).toBe(url);
    expect(party[1].avatar).toBe(party[1].stockAvatar);

    const two = await upload(await picture(), cookie);
    const second = path.basename(((await two.json()) as any).look.photo);
    expect(second).not.toBe(first);
    expect(fs.existsSync(path.join(uploadsDir, first))).toBe(false);
    expect((await upload(Buffer.from("not a picture"), cookie, "text/plain")).status).toBe(400);
  });

  it("makes no account, character, portrait, seat or vote: a look grants nothing", async () => {
    expect(await read("SELECT id FROM users WHERE LOWER(email) = 'test.rowan.look@example.org'")).toEqual([]);
    expect(await read("SELECT COUNT(*) AS n FROM users")).toEqual([{ n: 1 }]); // the steward fixture alone
    for (const table of ["player_characters", "character_portraits", "member_gene_keys", "org_role_assignments", "ballot_electorate", "ballot_votes"]) {
      expect(await read(`SELECT COUNT(*) AS n FROM \`${table}\``)).toEqual([{ n: 0 }]);
    }
  });

  it("takes the look and the photo's file with 'delete my data'", async () => {
    const gone = await enterAndVerify("TEST Gone Look", "test.gone.look@example.org");
    await send("/api/visitor/me/look", "PATCH", { bio: "Here for a short while." }, gone);
    const file = path.basename(((await (await upload(await picture(), gone)).json()) as any).look.photo);
    expect(fs.existsSync(path.join(uploadsDir, file))).toBe(true);
    const del = await send("/api/visitor/me", "DELETE", { confirm: "DELETE" }, gone);
    expect(del.status).toBe(200);
    expect(await read("SELECT id FROM portal_visitor_looks WHERE email_key = 'test.gone.look@example.org'")).toEqual([]);
    expect(fs.existsSync(path.join(uploadsDir, file))).toBe(false);
    // Rowan's look is untouched.
    expect(await read("SELECT bio FROM portal_visitor_looks WHERE email_key = 'test.rowan.look@example.org'")).toEqual([{ bio: "I grow food and teach children to cook." }]);
  });

  it("carries the roots, the bio and the photo into the member a promotion makes", async () => {
    const before = ((await (await get("/api/visitor/me/look", cookie)).json()) as any).look;
    const file = path.basename(before.photo);
    expect((await send("/api/visitor/me/invitation", "POST", { note: "TEST note" }, cookie)).status).toBe(200);
    steward = true;
    const list = (await (await call("/api/admin/visitors/invitations")).json()) as { requests: any[] };
    const req = list.requests.find((r) => r.email === "test.rowan.look@example.org");
    const promoted = await send("/api/admin/visitors/invitations/promote", "POST", { ids: [req.visitorId] });
    steward = false;
    expect(((await promoted.json()) as any).results[0].ok).toBe(true);
    const member = accounts.get("test.rowan.look@example.org");
    expect(member.bio).toBe("I grow food and teach children to cook.");
    const chars = await read("SELECT archetype_key, presentation, tone FROM player_characters WHERE user_id = ? ORDER BY chosen_at, id", [member.id]);
    expect(chars.map((c: any) => c.archetype_key).sort()).toEqual(["building", "catalyzing", "facilitating", "storytelling"]);
    const lead = await read("SELECT pc.archetype_key FROM users u JOIN player_characters pc ON pc.id = u.primary_character_id WHERE u.id = ?", [member.id]);
    expect(lead).toEqual([{ archetype_key: "building" }]);
    // The photo is the lead's own portrait, private until they publish it, and its file stays.
    expect(await read("SELECT archetype_key, file_name, source, published_at FROM character_portraits WHERE user_id = ?", [member.id])).toEqual([
      { archetype_key: "building", file_name: file, source: "uploaded", published_at: null },
    ]);
    expect(fs.existsSync(path.join(uploadsDir, file))).toBe(true);
    // The visitor's copy is gone: it lives on the member now.
    expect(await read("SELECT id FROM portal_visitor_looks WHERE email_key = 'test.rowan.look@example.org'")).toEqual([]);
  });
});
