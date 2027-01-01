/**
 * A VISITOR'S PROFILE, OVER REAL HTTP AND A REAL SCHEMA (migration 0434; the routes are
 * server/routes/visitorProfile.ts, registered by the entrance).
 *
 * The whole journey the lead asked for (25 Nov 2026), in order:
 *   - a visitor enters, confirms the code, and has a profile with nothing made but their entry;
 *   - they leave, and sign back in on another device with their email and a fresh code;
 *     an address we do not know gets the same answer and no letter;
 *   - they change their details, and their keep-in-touch answer;
 *   - an application sent from the address shows; withdraw stamps it decided (so the tidy job takes
 *     the name off 90 days later); edit withdraws and answers a draft to reopen the form with;
 *   - they ask for an invitation; Admin lists it; promote makes a member account, verified, admitted
 *     by a super vouch on the promoter's name, and emails a link to set a password; decline leaves
 *     words on the profile and a date to ask again;
 *   - delete withdraws what still waits and removes everything else;
 *   - a visitor who came by Google signs back in with Google onto the profile they have.
 *
 * Every name and address is fake.
 */
import { verifyLink } from "../lib/comms/links";
import http from "node:http";
import express from "express";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { portalGoogleVisitor, portalVisitorKnown, register, type EntranceHandle } from "./entrance";
import { WRONG_CODE_MS } from "./visitorProfile";
import nodeCrypto from "node:crypto";
import { insertDraft } from "../repos/applicationDrafts";
import { sourceHash } from "../repos/contentTranslations";
import { grantAccess, hasAccess } from "../repos/investorAccess";
import { ensureContact } from "../lib/comms/contacts";

const configured = testDbConfigured();
const SECRET = "test-secret-for-the-visitor-routes-only"; // module-review-ok: a test fixture key for the HMAC, never a real credential

describe.skipIf(!configured)("a visitor's profile, over HTTP", () => {
  let db: TestDb;
  let pool: Pool;
  let server: http.Server;
  let base = "";
  let steward = false;
  let mayAdmit = true;
  let handle: EntranceHandle;
  const letters: { to: string; subject: string; html: string }[] = [];
  const accounts = new Map<string, any>();
  const codeIn = (html: string) => (/(\d{3}) (\d{3})/.exec(html) ?? []).slice(1).join("");

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    // The steward who promotes: a real row, since a vouch names its voucher.
    await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES ('u-steward', 'Steward Test', 'steward@example.test', 'x')"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    const app = express();
    app.use(express.json());
    handle = register(app, {
      getPool: () => pool,
      authedUser: async () => (steward ? { id: "u-steward", tokenVersion: 0 } : null),
      boolVar: (k) => k === "entrance.required",
      stringVar: () => "",
      numberVar: () => 0,
      turnstileSecret: () => "",
      secret: SECRET,
      clientIp: () => "203.0.113.9",
      overLimit: async () => false,
      guardCapability: async (_req, res, cap) => {
        if (cap === "member.superVouch" && !mayAdmit) {
          res.status(403).json({ error: "forbidden" });
          return false;
        }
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
      roleNames: async () => new Map([["r-gate", "Gate Keeper"]]),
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
  });

  const call = (path: string, init?: RequestInit) => fetch(base + path, init); // module-review-ok: the test's own loopback server, not an outbound call
  const read = async (sql: string, args: unknown[] = []) => (await pool.query<any[]>(sql, args))[0]; // module-review-ok: a test reading back its own scratch schema
  const cookiesOf = (res: Response): string[] => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]);
  const send = (path: string, method: string, body: unknown, cookie = "") =>
    call(path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const me = async (cookie: string) => (await call("/api/visitor/me", { headers: { Cookie: cookie } })).json() as Promise<{ profile?: any; error?: string }>;

  /** Enter and confirm the code: a verified visitor's entry cookie. */
  async function enterAndVerify(name: string, email: string): Promise<string> {
    letters.length = 0;
    const res = await send("/api/entrance", "POST", { name, email, website: "", shownAt: Date.now() - 10_000, consentWords: "words" });
    expect(res.status).toBe(201);
    const cookie = cookiesOf(res).find((c) => c.startsWith("vos_portal="))!;
    const ok = await send("/api/entrance/code", "POST", { code: codeIn(letters[0].html) }, cookie);
    expect(ok.status).toBe(200);
    return cookie;
  }

  let cookie = "";

  it("names the address this device proved, and only once it is proved (7 Dec 2026)", async () => {
    const asReq = (cookie: string) => ({ headers: cookie ? { cookie } : {} }) as any;
    expect(await handle.verifiedAddress(asReq(""))).toBeNull();
    letters.length = 0;
    const res = await send("/api/entrance", "POST", { name: "Fern Proving", email: "Fern.Proving@example.org", website: "", shownAt: Date.now() - 10_000, consentWords: "words" });
    const cookie = cookiesOf(res).find((c) => c.startsWith("vos_portal="))!;
    expect(await handle.verifiedAddress(asReq(cookie))).toBeNull();
    expect((await send("/api/entrance/code", "POST", { code: codeIn(letters[0].html) }, cookie)).status).toBe(200);
    expect(await handle.verifiedAddress(asReq(cookie))).toBe("fern.proving@example.org");
    // A test entry proves nothing, verified or not.
    await pool.query("UPDATE portal_entries SET is_test = 1 WHERE email_key = 'fern.proving@example.org'"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect(await handle.verifiedAddress(asReq(cookie))).toBeNull();
  });

  it("gives a verified visitor a profile, and an unverified one none", async () => {
    letters.length = 0;
    const early = await send("/api/entrance", "POST", { name: "Early Test", email: "early@example.org", website: "", shownAt: Date.now() - 10_000 });
    const earlyCookie = cookiesOf(early).find((c) => c.startsWith("vos_portal="))!;
    expect((await call("/api/visitor/me", { headers: { Cookie: earlyCookie } })).status).toBe(401);

    cookie = await enterAndVerify("Rowan Visitor", "rowan@example.org");
    const { profile } = await me(cookie);
    expect(profile).toMatchObject({ name: "Rowan Visitor", email: "rowan@example.org", applications: [], invite: null, viaGoogle: false });
    expect(accounts.size).toBe(0);
  });

  it("a saved application's resume link starts a new unverified entry, and the visitor profile asks for its code (7 Dec 2026)", async () => {
    const verified = await enterAndVerify("Sage Visitor", "sage@example.org");
    expect((await me(verified)).profile.email).toBe("sage@example.org");
    const token = nodeCrypto.randomBytes(32).toString("base64url");
    await insertDraft(pool, { id: "ad-0000000000000000000a", tokenHash: nodeCrypto.createHash("sha256").update(token).digest("hex"), roleId: "r-gate", link: null, email: "SAGE@example.org", body: { name: "Sage Visitor" }, files: [], step: 1, at: new Date() });
    const res = await send("/api/entrance/resume-pass", "POST", { token });
    expect(res.status).toBe(200);
    const resumed = cookiesOf(res).find((c) => c.startsWith("vos_portal="))!;
    expect(resumed).toBeTruthy();
    // Past the entrance, to carry on with the application.
    expect(((await (await call("/api/entrance", { headers: { Cookie: resumed } })).json()) as { entered: boolean; verifiedVisitor?: boolean })).toMatchObject({ entered: true, verifiedVisitor: false });
    // The profile at that address stays behind its code.
    expect((await call("/api/visitor/me", { headers: { Cookie: resumed } })).status).toBe(401);
    expect((await send("/api/visitor/me", "PATCH", { name: "Sage Renamed" }, resumed)).status).toBe(401);
    expect((await me(verified)).profile.name).toBe("Sage Visitor");
  });

  it("signs a visitor back in on another device with their email and a fresh code, and tells a stranger nothing", async () => {
    letters.length = 0;
    const stranger = await send("/api/visitor/sign-in", "POST", { email: "nobody@example.org" });
    const known = await send("/api/visitor/sign-in", "POST", { email: "ROWAN@example.org" });
    expect(await stranger.json()).toEqual(await known.clone().json());
    await vi.waitFor(() => expect(letters.map((l) => l.to)).toEqual(["rowan@example.org"]));
    // Told apart by nothing: the same status, the same headers but for their own values, the same words.
    const shape = (r: Response) => [r.status, Array.from(r.headers.keys()).sort(), (r.headers.getSetCookie?.() ?? []).map((c) => [c.split("=")[0], c.split(";").slice(1).join(";"), c.split(";")[0].length])];
    expect(shape(stranger)).toEqual(shape(known));
    const pending = cookiesOf(known).find((c) => c.startsWith("vos_visitor_signin="))!;
    expect(pending).toBeTruthy();
    // A code that does not fit is one answer too: the same words, after the same wait, whoever the address is.
    const wrong = "000000" === codeIn(letters[0].html) ? "111111" : "000000";
    const answers: unknown[] = [];
    for (const held of [pending, cookiesOf(stranger).find((c) => c.startsWith("vos_visitor_signin="))!]) {
      const from = performance.now();
      const r = await send("/api/visitor/sign-in/code", "POST", { code: wrong }, held);
      expect(performance.now() - from).toBeGreaterThan(WRONG_CODE_MS - 10);
      answers.push([shape(r), await r.json()]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect((answers[0] as any)[0][0]).toBe(400);
    const ok = await send("/api/visitor/sign-in/code", "POST", { code: codeIn(letters[0].html) }, pending);
    expect(ok.status).toBe(200);
    const fresh = cookiesOf(ok).find((c) => c.startsWith("vos_portal=") && c.length > "vos_portal=".length)!;
    expect((await me(fresh)).profile.email).toBe("rowan@example.org");
    cookie = fresh;
  });

  it("one address is one person's, letter for letter", async () => {
    const [plain, accented] = ["zoe@example.org", "zoë@example.org"];
    const body = JSON.stringify({ roles: [{ roleId: "r-gate", note: "" }], why: "TEST why", aim: "" });
    for (const [id, email] of [["op-letterplain", plain], ["op-letteraccent", accented]])
      await pool.query("INSERT INTO open_role_proposals (id, name, email, email_key, status, target_season_id, body_json, confirm_hash, created_at, confirmed_at) VALUES (?, 'Test Person', ?, ?, 'confirmed', 's-next', ?, ?, NOW(), NOW())", [id, email, email, body, `h-${id}`]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    for (const [id, email] of [["ad-00000000000000letta", plain], ["ad-00000000000000lettb", accented]])
      await insertDraft(pool, { id, tokenHash: `t-${id}`, roleId: "r-gate", link: null, email, body: {}, files: [], step: 0, at: new Date() });
    const mine = await enterAndVerify("Zoë Test", accented);
    expect((await me(mine)).profile.applications.map((x: any) => x.id)).toEqual(["op-letteraccent"]);
    expect((await send("/api/visitor/me/applications/op-letterplain/withdraw", "POST", {}, mine)).status).toBe(409);
    expect((await send("/api/visitor/me", "DELETE", { confirm: "DELETE" }, mine)).status).toBe(200);
    expect(await read("SELECT id, status FROM open_role_proposals WHERE id LIKE 'op-letter%' ORDER BY id")).toEqual([{ id: "op-letteraccent", status: "withdrawn" }, { id: "op-letterplain", status: "confirmed" }]);
    expect(await read("SELECT id FROM application_drafts WHERE id LIKE 'ad-%lett%'")).toEqual([{ id: "ad-00000000000000letta" }]);
  });

  it("lets the visitor change what they gave us, and their keep-in-touch answer", async () => {
    const res = await send("/api/visitor/me", "PATCH", { name: "Rowan Oak", whatsapp: "+506 8888 7777", interest: "home", updates: "no" }, cookie);
    expect(res.status).toBe(200);
    const { profile } = (await res.json()) as { profile: any };
    expect(profile).toMatchObject({ name: "Rowan Oak", whatsapp: "+506 8888 7777", interest: "home", updates: "no" });
    expect((await send("/api/visitor/me", "PATCH", { whatsapp: "call me" }, cookie)).status).toBe(400);
  });

  it("shows the applications sent from the address, withdraws one, and never withdraws another to edit it", async () => {
    const body = { roles: [{ roleId: "r-gate", note: "", commitmentPct: 60 }], why: "I keep gates.", aim: "Open at dawn.", about: { based: "Dominical", languages: "es, en", story: "A story." }, knowUs: ["visit"] };
    for (const id of ["opp-one", "opp-two"]) {
      await pool.query("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES (?, 'Rowan Oak', 'rowan@example.org', 'rowan@example.org', 'confirmed', ?, 'h', NOW())", [id, JSON.stringify(body)]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    }
    const { profile } = await me(cookie);
    expect(profile.applications.map((a: any) => [a.roles, a.status, a.open])).toEqual([
      [["Gate Keeper"], "confirmed", true],
      [["Gate Keeper"], "confirmed", true],
    ]);
    // REHEARSAL FINDING 14: an outside proposal that waits carries a one-day status token, so the page's "links, then a
    // photo" ask reads the applicant's own token door (the members' door refused the visitor with 401).
    expect(profile.applications.every((a: any) => !("statusToken" in a)), "opp- ids are not outside proposals").toBe(true);
    await pool.query("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES ('op-0123456789abcdef0123', 'Rowan Oak', 'rowan@example.org', 'rowan@example.org', 'confirmed', ?, 'h', NOW())", [JSON.stringify(body)]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    const withOp = (await me(cookie)).profile.applications.find((a: any) => a.id === "op-0123456789abcdef0123");
    expect(verifyLink("application_status", withOp.statusToken)).toMatchObject({ ref: "op-0123456789abcdef0123" });
    await pool.query("DELETE FROM open_role_proposals WHERE id = 'op-0123456789abcdef0123'"); // module-review-ok: cleaning the row this case added

    // In the reader's language each role reads as the village accepted its name, the way the role pages do (9 Dec 2026).
    await pool.query("INSERT INTO content_translations (kind, ref_key, field, locale, text, source_hash, status) VALUES ('role_card', 'r-gate', 'name', 'es', 'Guardián de la Puerta', ?, 'approved')", [sourceHash("Gate Keeper")]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    const spanish = (await (await call("/api/visitor/me", { headers: { Cookie: cookie, "X-Village-Locale": "es" } })).json()) as { profile: any };
    expect(spanish.profile.applications.map((a: any) => a.roles)).toEqual([["Guardián de la Puerta"], ["Guardián de la Puerta"]]);
    expect((await me(cookie)).profile.applications[0].roles).toEqual(["Gate Keeper"]);

    // opp-one entered the review (its confirmed step), so its withdraw is said in its story as the applicant's own act.
    await pool.query("INSERT INTO application_steps (application_ref, kind, subject, stamped_at) VALUES ('opp-one', 'confirmed', '', NOW(3))"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect((await send("/api/visitor/me/applications/opp-one/withdraw", "POST", {}, cookie)).status).toBe(200);
    const [said] = await read("SELECT actor_user_id, detail_json FROM application_steps WHERE application_ref = 'opp-one' AND kind = 'decided'");
    expect(said.actor_user_id).toBeNull();
    expect(JSON.parse(said.detail_json)).toEqual({ how: "withdrawn", byApplicant: true });
    const [one] = await read("SELECT status, decided_at FROM open_role_proposals WHERE id = 'opp-one'");
    expect(one.status).toBe("withdrawn");
    expect(one.decided_at).not.toBeNull();
    expect((await send("/api/visitor/me/applications/opp-one/withdraw", "POST", {}, cookie)).status).toBe(409);

    // Editing never withdraws any more (the lead, 8 Dec 2026): it happens in place on the application's own form, so
    // the door that withdrew it into a draft is gone, and the application waits exactly as it was.
    expect((await send("/api/visitor/me/applications/opp-two/edit", "POST", {}, cookie)).status).toBe(404);
    const [two] = await read("SELECT status FROM open_role_proposals WHERE id = 'opp-two'");
    expect(two.status).toBe("confirmed");

    // Somebody else's application is never theirs to touch.
    await pool.query("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES ('opp-other', 'Other', 'other@example.org', 'other@example.org', 'confirmed', '{}', 'h', NOW())"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect((await send("/api/visitor/me/applications/opp-other/withdraw", "POST", {}, cookie)).status).toBe(409);
  });

  it("takes a request for an invitation once, and Admin promotes it into a verified member with a letter", async () => {
    const asked = await send("/api/visitor/me/invitation", "POST", { note: "I would love to help." }, cookie);
    expect(asked.status).toBe(200);
    expect(((await asked.json()) as any).profile.invite).toMatchObject({ status: "requested", note: "I would love to help." });
    expect((await send("/api/visitor/me/invitation", "POST", {}, cookie)).status).toBe(409);

    // Not signed in: Admin's list is refused.
    expect((await call("/api/admin/visitors/invitations")).status).toBe(401);
    steward = true;
    const list = (await (await call("/api/admin/visitors/invitations")).json()) as { requests: any[] };
    const req = list.requests.find((r) => r.email === "rowan@example.org");
    expect(req).toMatchObject({ name: "Rowan Oak", note: "I would love to help.", hasAccount: false });

    mayAdmit = false;
    expect((await send("/api/admin/visitors/invitations/promote", "POST", { ids: [req.visitorId] })).status).toBe(403);
    mayAdmit = true;
    letters.length = 0;
    const promoted = await send("/api/admin/visitors/invitations/promote", "POST", { ids: [req.visitorId] });
    expect(((await promoted.json()) as any).results).toEqual([{ id: req.visitorId, ok: true, emailed: true }]);
    const member = accounts.get("rowan@example.org");
    expect(member).toMatchObject({ name: "Rowan Oak", membershipGranted: true, passwordHash: "" });
    expect(member.emailVerifiedAt).toBeTruthy();
    const [vouch] = await read("SELECT voucher_user_id, kind FROM member_vouches WHERE vouched_user_id = ?", [member.id]);
    expect(vouch).toMatchObject({ voucher_user_id: "u-steward", kind: "super" });
    expect(letters.map((l) => l.to)).toEqual(["rowan@example.org"]);
    expect(letters[0].html).toContain("https://village.example/set-password?token=");
    expect(letters[0].html).toContain("https://village.example/profile");
    // Answered once: a second promote of the same request does nothing.
    expect(((await (await send("/api/admin/visitors/invitations/promote", "POST", { ids: [req.visitorId] })).json()) as any).results[0].ok).toBe(false);
    expect((await me(cookie)).profile.invite.status).toBe("promoted");
    steward = false;
  });

  it("promotes onto an account already at the address: one never confirmed becomes the visitor's own first, an owned one is left as it is", async () => {
    const make = async (id: string, email: string, more: Record<string, unknown>) => {
      const row = { id, name: "Earlier Name", email, passwordHash: "h-earlier", tokenVersion: 3, bio: "Earlier words", avatar: "earlier.webp", prefs: { x: 1 }, paths: ["resident"], emailVerifiedAt: null, ...more };
      await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [id, row.name, email]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      await pool.query("INSERT INTO player_characters (id, village_id, user_id, archetype_key) VALUES (?, 'local', ?, 'building')", [`pc-${id}`, id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      accounts.set(email, row);
    };
    const promote = async (name: string, email: string) => {
      const c = await enterAndVerify(name, email);
      return async () => {
        await send("/api/visitor/me/invitation", "POST", {}, c);
        steward = true;
        const list = (await (await call("/api/admin/visitors/invitations")).json()) as { requests: any[] };
        const id = list.requests.find((r) => r.email === email).visitorId;
        const out = ((await (await send("/api/admin/visitors/invitations/promote", "POST", { ids: [id] })).json()) as any).results[0];
        steward = false;
        return out;
      };
    };
    // Each account appears after the visitor proved the address.
    const first = await promote("Lark Visitor", "lark@example.org");
    await make("u-lark", "lark@example.org", {});
    expect(await first()).toMatchObject({ ok: true });
    const lark = accounts.get("lark@example.org");
    expect(lark).toMatchObject({ id: "u-lark", name: "Lark Visitor", passwordHash: "", tokenVersion: 4, bio: "", avatar: null, prefs: {}, paths: [], membershipGranted: true });
    expect(lark.emailVerifiedAt).toBeTruthy();
    expect(await read("SELECT id FROM player_characters WHERE user_id = 'u-lark'")).toEqual([]);

    for (const [who, more] of [["wade", { emailVerifiedAt: "2026-01-01T00:00:00.000Z" }], ["ivy", { membershipGranted: true }]] as const) {
      const next = await promote(`${who} Visitor`, `${who}@example.org`);
      await make(`u-${who}`, `${who}@example.org`, more);
      expect(await next()).toMatchObject({ ok: true });
      expect(accounts.get(`${who}@example.org`), who).toMatchObject({ name: "Earlier Name", passwordHash: "h-earlier", tokenVersion: 3, bio: "Earlier words", membershipGranted: true });
      expect(await read("SELECT id FROM player_characters WHERE user_id = ?", [`u-${who}`])).toHaveLength(1);
    }
  });

  it("promotes nobody onto an account whose address is another one: a plain answer, and the request still waits", async () => {
    const theirs = await enterAndVerify("Ivy Visitor", "ivý@example.org"); // the case above made the account at ivy@example.org
    await send("/api/visitor/me/invitation", "POST", {}, theirs);
    steward = true;
    const list = (await (await call("/api/admin/visitors/invitations")).json()) as { requests: any[] };
    const req = list.requests.find((r) => r.email === "ivý@example.org");
    expect(req.hasAccount).toBe(false);
    letters.length = 0;
    const res = await send("/api/admin/visitors/invitations/promote", "POST", { ids: [req.visitorId] });
    steward = false;
    expect(res.status).toBe(200);
    const [out] = ((await res.json()) as any).results;
    expect(out).toMatchObject({ id: req.visitorId, ok: false });
    expect(out.message).not.toContain("example.org");
    expect(letters).toEqual([]);
    expect(await read("SELECT id FROM users WHERE email = 'ivy@example.org'")).toEqual([{ id: "u-ivy" }]);
    expect((await me(theirs)).profile.invite.status).toBe("requested");
  });

  it("declines with words the visitor reads, and lets them ask again only after 30 days", async () => {
    const other = await enterAndVerify("Sky Visitor", "sky@example.org");
    await send("/api/visitor/me/invitation", "POST", {}, other);
    steward = true;
    const list = (await (await call("/api/admin/visitors/invitations")).json()) as { requests: any[] };
    const req = list.requests.find((r) => r.email === "sky@example.org");
    await send("/api/admin/visitors/invitations/decline", "POST", { ids: [req.visitorId], words: "Not yet: come to a gathering first." });
    steward = false;
    const { profile } = await me(other);
    expect(profile.invite).toMatchObject({ status: "declined", declineWords: "Not yet: come to a gathering first." });
    expect(Date.parse(profile.invite.askAgainFrom) - Date.now()).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
    expect((await send("/api/visitor/me/invitation", "POST", {}, other)).status).toBe(409);
  });

  it("deletes everything on the visitor's word, withdrawing what still waits", async () => {
    const gone = await enterAndVerify("Moss Visitor", "moss@example.org");
    await pool.query("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES ('opp-moss', 'Moss', 'moss@example.org', 'moss@example.org', 'confirmed', '{}', 'h', NOW())"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await send("/api/visitor/me/invitation", "POST", {}, gone);
    // What else the address left: a saved draft, a key to the investor page, the address book (7 Dec 2026).
    await pool.query("INSERT INTO application_drafts (id, token_hash, role_id, email, body, files, step, created_at, updated_at) VALUES ('ad-b0000000000000000001', 'h-moss', 'r-gate', 'Moss@example.org', '{}', '[]', 1, NOW(), NOW())"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await grantAccess(pool, { kind: "visitor", emailKey: "moss@example.org" }, null, null, new Date());
    await ensureContact({ getPool: () => pool }, { email: "moss@example.org", name: "Moss", source: "portal" });
    expect((await send("/api/visitor/me", "DELETE", { confirm: "delete" }, gone)).status).toBe(400);
    const res = await send("/api/visitor/me", "DELETE", { confirm: "DELETE" }, gone);
    expect(await res.json()).toMatchObject({ ok: true, withdrawn: 1 });
    expect(await read("SELECT id FROM portal_entries WHERE email_key = 'moss@example.org'")).toEqual([]);
    expect(await read("SELECT id FROM portal_visitors WHERE email_key = 'moss@example.org'")).toEqual([]);
    expect(await read("SELECT id FROM application_drafts WHERE id = 'ad-b0000000000000000001'")).toEqual([]);
    expect(await hasAccess(pool, [{ kind: "visitor", emailKey: "moss@example.org" }])).toBe(false);
    expect(await read("SELECT id FROM comms_contacts WHERE email_key = 'moss@example.org'")).toEqual([]);
    const [app] = await read("SELECT status, decided_at FROM open_role_proposals WHERE id = 'opp-moss'");
    expect(app.status).toBe("withdrawn");
    expect(app.decided_at).not.toBeNull();
    expect((await call("/api/visitor/me", { headers: { Cookie: gone } })).status).toBe(401);
  });

  it("signs a Google visitor back in with Google onto the profile they have, with no new entry", async () => {
    const visit = portalGoogleVisitor({ getPool: () => pool, secret: SECRET });
    const known = portalVisitorKnown({ getPool: () => pool });
    expect(await known("gee@example.org")).toBe(false);
    const first = await visit({ name: "Gee Test", email: "gee@example.org", next: "/roles", secure: false });
    expect(first.next).toBe("/roles?keep-in-touch=1");
    expect(await known("GEE@example.org")).toBe(true);
    const again = await visit({ name: "Gee Test", email: "gee@example.org", next: "/profile", secure: false });
    expect(again.next).toBe("/visitor");
    expect(await read("SELECT id FROM portal_entries WHERE email_key = 'gee@example.org'")).toHaveLength(1);
    const c = again.cookie.split(";")[0];
    expect((await me(c)).profile).toMatchObject({ email: "gee@example.org", viaGoogle: true });
  });
});
