/**
 * THE INVESTOR GATE, OVER REAL HTTP AND A REAL SCHEMA (migration 0440; the routes are
 * server/routes/investorAccess.ts, the contract shared/investorInterest.ts).
 *
 * The lead's ask (27 Nov 2026), in order:
 *   - a reader without access is refused by `allowed` (the summary, the packet and the page's words
 *     are refused through it in server/index.ts);
 *   - the form's name and email come from the entrance entry, locked, and are kept over what was typed;
 *   - the interest answer is stored as an `investor-interest` submission, unknown choices dropped,
 *     and the team's alert fires once; the POST is rate limited and a bot's hidden field keeps nothing;
 *   - accepting the answer lets its person in, and only them; declining takes it back; an answer from
 *     an address the entrance never proved lets nobody in.
 *
 * Every name and address is fake.
 */
import http from "node:http";
import express, { type Request } from "express";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { signEntry } from "../lib/entrance";
import { INVESTOR_INTEREST_FORM } from "../../shared/investorInterest";
import { ENTRY_COOKIE as GATE_COOKIE } from "../../shared/entrance";
import { revokeAccessOfMember } from "../repos/investorAccess";
import { register, INVESTOR_ONLY, INVESTOR_SECTION, type InvestorAccess } from "./investorAccess";
import { INVESTOR_JOURNEY } from "../lib/investorJourney";
import { pageSectionKey } from "../../shared/pageContent/types";
import { KEPT_PAGES, keptPageSpecs } from "../../shared/pageContent";

const configured = testDbConfigured();
const SECRET = "test-secret-for-the-investor-routes-only"; // module-review-ok: a test fixture key for the HMAC, never a real credential

describe.skipIf(!configured)("the investor gate, over HTTP", () => {
  let db: TestDb;
  let pool: Pool;
  let server: http.Server;
  let base = "";
  let gate: InvestorAccess;
  let limited = false;
  let signedIn: any = null;
  let admin = false;
  let gateOn = true;
  let moderator = false;
  const rows: any[] = [];
  const alerts: any[] = [];

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const entry = async (id: string, name: string, email: string, verified: boolean, extra: { whatsapp?: string; link?: string } = {}) =>
      pool.query( // module-review-ok: fixture SQL on the scratch schema this suite provisioned
        "INSERT INTO portal_entries (id, name, email, email_key, whatsapp, link, consent_words, human, code_required, verified_at) VALUES (?, ?, ?, ?, ?, ?, 'words', 'fallback', 1, ?)",
        [id, name, email, email.toLowerCase(), extra.whatsapp ?? null, extra.link ?? null, verified ? new Date() : null],
      );
    await entry("pe-a0a0a0a0a0a0a0a0a0a0", "Ana Prueba", "Ana@Example.test", true, { whatsapp: "+506 8888 0000", link: "https://ana.example" });
    await entry("pe-b1b1b1b1b1b1b1b1b1b1", "Typed Person", "typed@example.test", false);
    const app = express();
    app.use(express.json());
    gate = register(app, {
      getPool: () => pool,
      gateOn: () => gateOn,
      secret: SECRET,
      authedUser: async () => signedIn,
      isAdmin: async () => admin,
      clientIp: () => "203.0.113.7",
      overLimit: async () => limited,
      submissions: {
        insert: async (e: any) => {
          rows.push(e);
        },
        all: () => rows,
      },
      alert: (e: any) => alerts.push(e),
      guardCapability: async (_req: Request, res: any) => {
        if (moderator) return true;
        res.status(403).json({ error: "capability_required" });
        return false;
      },
      nameOf: async (id: string) => (id === "u-investor" ? "In Vestor" : null),
    });
    // The routes server/index.ts guards with `allowed`, stood in for here by one that answers the same way.
    app.get("/guarded", async (req: Request, res) => res.status((await gate.allowed(req)) ? 200 : 403).end());
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    limited = false;
    signedIn = null;
    admin = false;
    gateOn = true;
    moderator = false;
  });

  it("lets everybody in while the village keeps its gate off, the default", async () => {
    gateOn = false;
    expect(await guarded()).toBe(200);
    expect((await (await call("/api/investor/access")).json()).access).toBe(true);
  });

  const cookie = (entryId: string) => `${GATE_COOKIE}=${encodeURIComponent(signEntry(SECRET, entryId))}`;
  const call = (path: string, init: RequestInit = {}) => fetch(base + path, init); // module-review-ok: the test's own loopback server, not an outbound call
  const post = (body: unknown, c = "") => call("/api/investor/interest", { method: "POST", headers: { "Content-Type": "application/json", ...(c ? { Cookie: c } : {}) }, body: JSON.stringify(body) });
  const guarded = async (c = "") => (await call("/guarded", c ? { headers: { Cookie: c } } : {})).status;

  it("keeps the gate closed to a stranger, a visitor and a member alike, and open to an administrator", async () => {
    expect(await guarded()).toBe(403);
    expect(await guarded(cookie("pe-a0a0a0a0a0a0a0a0a0a0"))).toBe(403);
    signedIn = { id: "u-member", name: "Mem Ber", email: "member@example.test" };
    expect(await guarded()).toBe(403);
    signedIn = null;
    admin = true;
    expect(await guarded()).toBe(200);
    expect(INVESTOR_SECTION).toBe("page-journey-investor");
    expect(INVESTOR_SECTION).toBe(pageSectionKey(INVESTOR_JOURNEY));
  });

  it("fills the form from the entrance entry and locks it when the address was proven", async () => {
    const proven = await (await call("/api/investor/access", { headers: { Cookie: cookie("pe-a0a0a0a0a0a0a0a0a0a0") } })).json();
    expect(proven).toEqual({ access: false, prefill: { name: "Ana Prueba", email: "Ana@Example.test", whatsapp: "+506 8888 0000", link: "https://ana.example", locked: true }, request: null });
    const typed = await (await call("/api/investor/access", { headers: { Cookie: cookie("pe-b1b1b1b1b1b1b1b1b1b1") } })).json();
    expect(typed.prefill).toEqual({ name: "Typed Person", email: "typed@example.test", whatsapp: "", link: "", locked: false });
    signedIn = { id: "u-member", name: "Mem Ber", email: "member@example.test" };
    expect((await (await call("/api/investor/access")).json()).prefill).toMatchObject({ name: "Mem Ber", email: "member@example.test", locked: true });
  });

  it("stores the answer as an investor interest submission, keeps the proven name over a typed one, and drops unknown choices", async () => {
    const r = await post({ name: "Someone Else", email: "other@example.test", accreditation: "accredited", checkSize: "100k-250k", structure: "pirate-gold", interests: ["land", "moon"], thesis: "  Long-term land stewardship. ", consent: "The words I read." }, cookie("pe-a0a0a0a0a0a0a0a0a0a0"));
    expect(r.status).toBe(200);
    const row = rows.at(-1);
    expect(row.type).toBe(INVESTOR_INTEREST_FORM);
    expect(row.status).toBe("new");
    expect(row.data).toMatchObject({ name: "Ana Prueba", email: "Ana@Example.test", accreditation: "accredited", checkSize: "100k-250k", interests: ["land"], thesis: "Long-term land stewardship.", identity: "visitor", provenEmail: "ana@example.test", consentWords: "The words I read." });
    expect(row.data.structure).toBeUndefined();
    expect(alerts.at(-1)?.id).toBe(row.id);
    const after = await (await call("/api/investor/access", { headers: { Cookie: cookie("pe-a0a0a0a0a0a0a0a0a0a0") } })).json();
    expect(after.request).toMatchObject({ status: "new" });
  });

  it("asks for a name and an address only when nothing is held, refuses a bad one, keeps nothing from a bot, and slows a flood", async () => {
    const before = rows.length;
    expect((await post({ name: "", email: "x@example.test" })).status).toBe(400);
    expect((await post({ name: "Ok", email: "not-an-address" })).status).toBe(400);
    expect((await post({ name: "Bot", email: "bot@example.test", website: "spam.example" })).status).toBe(200);
    expect(rows.length).toBe(before);
    limited = true;
    expect((await post({ name: "Ok", email: "ok@example.test" })).status).toBe(429);
    expect(rows.length).toBe(before);
  });

  it("serves the page itself, its spec and its words, only to a reader let in", async () => {
    const page = (c = "") => call("/api/investor/page", c ? { headers: { Cookie: c } } : {});
    const refused = await page();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual(INVESTOR_ONLY);
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect((await page(cookie("pe-a0a0a0a0a0a0a0a0a0a0"))).status).toBe(403);
    admin = true;
    const served = await (await page()).json();
    expect(served.spec.id).toBe("journey-investor");
    expect(served.spec.path).toBe("/investor");
    expect(served.words.packTitle).toBe("Request Investor Pack");
  });

  it("keeps exactly the specs the shared list names, by id and path", () => {
    expect(keptPageSpecs().map((s) => ({ id: s.id, path: s.path }))).toEqual(KEPT_PAGES);
  });

  it("hands the kept specs to an administrator only", async () => {
    expect((await call("/api/admin/page-specs/kept")).status).toBe(401);
    admin = true;
    const kept = await (await call("/api/admin/page-specs/kept")).json();
    expect(kept.specs.map((s: { id: string }) => s.id)).toEqual(["journey-investor"]);
  });

  it("lets the accepted visitor in, only them, and takes it back on decline", async () => {
    const row = rows.find((r) => r.data?.identity === "visitor");
    const alertsBefore = alerts.length;
    expect(await gate.decided(row, "reviewing", "u-steward")).toEqual({ letIn: null, holder: "visitor" });
    expect(await guarded(cookie("pe-a0a0a0a0a0a0a0a0a0a0"))).toBe(403);
    expect(await gate.decided(row, "accepted", "u-steward")).toEqual({ letIn: true, holder: "visitor" });
    expect(await guarded(cookie("pe-a0a0a0a0a0a0a0a0a0a0"))).toBe(200);
    expect((await (await call("/api/investor/access", { headers: { Cookie: cookie("pe-a0a0a0a0a0a0a0a0a0a0") } })).json()).access).toBe(true);
    expect((await call("/api/investor/page", { headers: { Cookie: cookie("pe-a0a0a0a0a0a0a0a0a0a0") } })).status).toBe(200);
    // Accepting only unlocks the page (the lead, 27 Nov 2026): it sends nothing and makes no account.
    expect(alerts.length).toBe(alertsBefore);
    expect((await pool.query<any[]>("SELECT COUNT(*) AS n FROM users"))[0][0].n).toBe(0); // module-review-ok: a test reading back its own scratch schema
    // Somebody else, and the unproven entry, stay outside.
    expect(await guarded(cookie("pe-b1b1b1b1b1b1b1b1b1b1"))).toBe(403);
    const [kept] = await pool.query<any[]>("SELECT user_id, email_key, submission_id, granted_by FROM investor_access"); // module-review-ok: a test reading back its own scratch schema
    expect(kept).toEqual([{ user_id: null, email_key: "ana@example.test", submission_id: row.id, granted_by: "u-steward" }]);
    // Accepted twice keeps one row.
    await gate.decided(row, "accepted", "u-steward");
    expect((await pool.query<any[]>("SELECT COUNT(*) AS n FROM investor_access"))[0][0].n).toBe(1); // module-review-ok: a test reading back its own scratch schema
    expect(await gate.decided(row, "declined", "u-steward")).toEqual({ letIn: false, holder: "visitor" });
    expect(await guarded(cookie("pe-a0a0a0a0a0a0a0a0a0a0"))).toBe(403);
  });

  it("lets a member in by their account", async () => {
    signedIn = { id: "u-investor", name: "In Vestor", email: "investor@example.test" };
    await post({ checkSize: "over-5m" });
    const row = rows.at(-1);
    expect(row.userId).toBe("u-investor");
    expect(row.data.identity).toBe("account");
    expect(await guarded()).toBe(403);
    await gate.decided(row, "accepted", "u-steward");
    expect(await guarded()).toBe(200);
    signedIn = { id: "u-other", name: "Other", email: "other@example.test" };
    expect(await guarded()).toBe(403);
  });

  it("lets nobody in from an address the entrance never proved, and says so", async () => {
    await post({ name: "Typed Person", email: "typed@example.test" }, cookie("pe-b1b1b1b1b1b1b1b1b1b1"));
    const row = rows.at(-1);
    expect(row.data.identity).toBe("unverified");
    expect(row.data.provenEmail).toBeUndefined();
    expect(await gate.decided(row, "accepted", "u-steward")).toEqual({ letIn: null, holder: null });
    expect(await guarded(cookie("pe-b1b1b1b1b1b1b1b1b1b1"))).toBe(403);
  });

  it("leaves every other kind of submission alone", async () => {
    expect(await gate.decided({ id: "s1", type: "investor", userId: "u-investor", data: {} }, "accepted", "u-steward")).toBeNull();
  });

  // Rye, 30 Nov 2026: who holds a key is read from the keys, and a key can be closed from the Stage.
  const keysNow = async () => (await pool.query<any[]>("SELECT access_key FROM investor_access ORDER BY access_key"))[0].map((r) => String(r.access_key)); // module-review-ok: a test reading back its own scratch schema

  it("reads who holds a key to an administrator only, with the member's name", async () => {
    expect((await call("/api/admin/investor-access")).status).toBe(401);
    admin = true;
    const read = await (await call("/api/admin/investor-access")).json();
    expect(read.keys).toEqual([
      expect.objectContaining({ key: "user:u-investor", kind: "account", userId: "u-investor", emailKey: null, name: "In Vestor" }),
    ]);
  });

  it("closes a key only for the holder of letting in, and the door shuts", async () => {
    signedIn = { id: "u-investor", name: "In Vestor", email: "investor@example.test" };
    expect(await guarded()).toBe(200);
    const refused = await call(`/api/admin/investor-access/${encodeURIComponent("user:u-investor")}`, { method: "DELETE" });
    expect(refused.status).toBe(403);
    expect(await guarded(), "control: a refused close leaves the key").toBe(200);
    moderator = true;
    const closed = await call(`/api/admin/investor-access/${encodeURIComponent("user:u-investor")}`, { method: "DELETE" });
    expect(closed.status).toBe(200);
    expect(await guarded()).toBe(403);
    const again = await call(`/api/admin/investor-access/${encodeURIComponent("user:u-investor")}`, { method: "DELETE" });
    expect(again.status).toBe(404);
    const [trail] = await pool.query<any[]>("SELECT text, audience FROM health_events WHERE text LIKE 'investor:key-closed:%'"); // module-review-ok: a test reading back its own scratch schema
    expect(trail).toEqual([{ text: "investor:key-closed:user:u-investor", audience: "admin" }]);
  });

  it("closes the key an answer opened when that answer is deleted, and only that key", async () => {
    const visitor = rows.find((r) => r.data?.identity === "visitor");
    const member = rows.find((r) => r.userId === "u-investor");
    await gate.decided(visitor, "accepted", "u-steward");
    await gate.decided(member, "accepted", "u-steward");
    expect(await keysNow()).toHaveLength(2);
    expect(await gate.answerDeleted({ id: "unrelated", type: INVESTOR_INTEREST_FORM, data: {} }), "control: an answer that opened nothing").toBe(false);
    expect(await gate.answerDeleted({ ...visitor, type: "visit" }), "control: another kind of submission").toBe(false);
    expect(await keysNow()).toHaveLength(2);
    expect(await gate.answerDeleted(visitor)).toBe(true);
    expect(await guarded(cookie("pe-a0a0a0a0a0a0a0a0a0a0"))).toBe(403);
    expect(await keysNow()).toEqual(["user:u-investor"]);
  });

  it("closes a leaving member's keys, on their account and their proven address, and nobody else's", async () => {
    const visitor = rows.find((r) => r.data?.identity === "visitor");
    await gate.decided(visitor, "accepted", "u-steward");
    expect(await keysNow()).toHaveLength(2);
    await revokeAccessOfMember(pool, "u-someone-else", "nobody@example.test");
    expect(await keysNow(), "control: another member leaving closes nothing here").toHaveLength(2);
    await revokeAccessOfMember(pool, "u-investor", "ana@example.test");
    expect(await keysNow()).toEqual([]);
  });

  it("keeps a key another accepted answer still names when one answer is deleted, and closes it with the last", async () => {
    const first = { id: "ans-first", type: INVESTOR_INTEREST_FORM, status: "accepted", userId: "u-twice", data: { identity: "account" } };
    const second = { id: "ans-second", type: INVESTOR_INTEREST_FORM, status: "accepted", userId: "u-twice", data: { identity: "account" } };
    rows.push(first, second);
    await gate.decided(first, "accepted", "u-steward");
    await gate.decided(second, "accepted", "u-steward");
    const named = async () => (await pool.query<any[]>("SELECT submission_id FROM investor_access WHERE access_key = 'user:u-twice'"))[0].map((r) => String(r.submission_id)); // module-review-ok: a test reading back its own scratch schema
    expect(await named(), "the key names the first answer that opened it").toEqual(["ans-first"]);
    expect(await gate.answerDeleted(first)).toBe(false);
    expect(await named(), "still open, and now naming the answer that still lets them in").toEqual(["ans-second"]);
    rows.splice(rows.indexOf(first), 1);
    // Control: with no other accepted answer left, deleting the last one closes the key.
    second.status = "accepted";
    expect(await gate.answerDeleted(second)).toBe(true);
    expect(await named()).toEqual([]);
    rows.splice(rows.indexOf(second), 1);
  });

  it("control: an answer moved to no does not keep the key open", async () => {
    const kept = { id: "ans-kept", type: INVESTOR_INTEREST_FORM, status: "accepted", userId: "u-once", data: { identity: "account" } };
    const refused = { id: "ans-refused", type: INVESTOR_INTEREST_FORM, status: "declined", userId: "u-once", data: { identity: "account" } };
    rows.push(kept, refused);
    await gate.decided(kept, "accepted", "u-steward");
    expect(await gate.answerDeleted(kept)).toBe(true);
    expect((await pool.query<any[]>("SELECT COUNT(*) AS n FROM investor_access WHERE access_key = 'user:u-once'"))[0][0].n).toBe(0); // module-review-ok: a test reading back its own scratch schema
    rows.splice(rows.indexOf(kept), 1);
    rows.splice(rows.indexOf(refused), 1);
  });
});
