/**
 * AN ACCOUNT'S ADDRESS COUNTS AS ITS OWN ONCE IT IS PROVED, over HTTP against the built server
 * (server/lib/applicantAccount.ts, `provedItsAddress`).
 *
 * Two addresses hold the same records, written signed out: an address book row with its answers, a
 * letter, a seat at a gathering, a form, an investor key, a waitlist row, a home request, an order,
 * an application, a saved draft and a crowdpool offer. One account at each address: one confirmed
 * its address, one has not. Both download their data, open their pages and close their accounts.
 * The confirmed one is the control for every assertion: what stays for one goes for the other.
 *
 * Everybody here is made up. Boots `dist/index.js`, so run `pnpm build` first.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listMessages, messageDetail } from "./repos/commsMessages";
import { messagesForContact } from "./repos/commsPeople";
import { accessKeyOf } from "./repos/investorAccess";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { signEntry } from "./lib/entrance";
import { addressProofWords } from "../shared/addressProofWords";
import { ENTRY_COOKIE } from "../shared/entrance";
import { startFakeResend, type FakeResend } from "./testkit/fakeResend";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[provedAddress.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED. A skip is not a pass.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
const PORT = 3004 + (process.pid % 5);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "provedaddress-admin";
const PASSWORD = "ProvedAddress123!";
const EVENT = "ev-proved-address";
const SECRET = "provedaddress-token-secret"; // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema
const PROVIDER_KEY = "re_PROVEDADDRESS_0000";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let fake: FakeResend | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];

/** One address and what was written there before any account: `k` keys every row. */
interface Place { k: string; email: string; id: string; token: string }
const waiting: Place = { k: "a", email: "ana.solis@example.test", id: "", token: "" };
const confirmed: Place = { k: "b", email: "bruno.vega@example.test", id: "", token: "" };
const byAdmin: Place = { k: "c", email: "celia.mora@example.test", id: "", token: "" };
/** Never confirmed, and accepted by the village: its address counts as its own. */
const accepted: Place = { k: "d", email: "dario.luna@example.test", id: "", token: "" };
const PLACES = [waiting, confirmed, byAdmin, accepted];

const sql = async (text: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(text, params))[0]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

async function call(method: string, route: string, body?: unknown, token = "", headers: Record<string, string> = {}): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

async function until<T>(read: () => Promise<T>, good: (v: T) => boolean): Promise<T> {
  let v = await read();
  for (let i = 0; i < 50 && !good(v); i++) {
    await new Promise((r) => setTimeout(r, 100));
    v = await read();
  }
  return v;
}

/** The words only the person who wrote from the address knows. */
const words = (p: Place) => `private words of ${p.k}`;

async function seed(p: Place): Promise<void> {
  const { k, email } = p;
  await sql("INSERT INTO comms_contacts (id, email_key, email, name, first_source, created_at) VALUES (?, ?, ?, ?, 'guest', '2026-01-02 10:00:00')", [`ct-${k}`, email, email, `Guest ${k}`]);
  await sql("INSERT INTO comms_permissions (contact_id, kind, state, basis, source) VALUES (?, 'letters', 'yes', 'asked', 'guest')", [`ct-${k}`]);
  await sql(
    "INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, body_text, status) VALUES (?, ?, ?, ?, ?, 'letters', 'letter', 'A letter', ?, 'delivered')",
    [`cm-${k}`, `seed:${k}`, `ct-${k}`, email, email, words(p)],
  );
  await sql(
    "INSERT INTO comms_messages (id, idempotency_key, to_email, email_key, kind, origin, subject, reply_to, status) VALUES (?, ?, 'team@example.test', 'team@example.test', 'essential', 'forms.other', ?, ?, 'delivered')",
    [`cr-${k}`, `seed-reply:${k}`, words(p), email],
  );
  await sql("INSERT INTO event_rsvps (id, event_id, user_id, status, idempotency_key) VALUES (?, ?, ?, 'going', ?)", [`rs-${k}`, EVENT, `guest:ct-${k}`, `seed:${k}`]);
  await sql("INSERT INTO submissions (id, type, status, data) VALUES (?, 'contact', 'new', ?)", [`sub-${k}`, JSON.stringify({ name: `Guest ${k}`, email, message: words(p) })]);
  await sql("INSERT INTO investor_access (access_key, email_key) VALUES (?, ?)", [accessKeyOf({ kind: "visitor", emailKey: email }), email]);
  await sql("INSERT INTO role_waitlist (id, email_key, role_ids) VALUES (?, ?, '[]')", [`wl-${k}`, email]);
  await sql("INSERT INTO housing_reservations (id, home_type, name, email, notes) VALUES (?, 'casita', ?, ?, ?)", [`hr-${k}`, `Guest ${k}`, email, words(p)]);
  await sql("INSERT INTO product_purchases (id, product_id, payer_email, amount_minor, receipt_no, status) VALUES (?, 'prod-x', ?, 500, ?, 'paid')", [`pp-${k}`, email, k.charCodeAt(0)]);
  await sql(
    "INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirmed_at) VALUES (?, ?, ?, ?, 'confirmed', ?, CURRENT_TIMESTAMP)",
    [`op-${k.repeat(20)}`, `Guest ${k}`, email, email, JSON.stringify({ roles: [{ roleId: "r1", why: words(p) }], why: words(p) })],
  );
  await sql("INSERT INTO application_steps (application_ref, kind) VALUES (?, 'confirmed')", [`op-${k.repeat(20)}`]);
  await sql("INSERT INTO application_drafts (id, token_hash, role_id, email, body, files) VALUES (?, ?, 'r1', ?, '{}', '[]')", [`ad-${k}`, k.repeat(64), email]);
  await sql("INSERT INTO crowdpool_offers (id, campaign_id, email_key, seat_kind, place_kind, state) VALUES (?, 'camp-pa', ?, 'person', 'none', 'submitted')", [`cpo-${k}`, email]);
}

/** What still stands at the address, one word per kind of record. */
async function standing(p: Place): Promise<string[]> {
  const { k, email } = p;
  const has = async (text: string, params: unknown[]) => Number((await sql(`SELECT COUNT(*) AS n FROM ${text}`, params))[0].n) > 0;
  const out: string[] = [];
  const say = async (word: string, text: string, params: unknown[]) => { if (await has(text, params)) out.push(word); };
  await say("contact", "comms_contacts WHERE id = ? AND name = ?", [`ct-${k}`, `Guest ${k}`]);
  await say("permission", "comms_permissions WHERE contact_id = ? AND kind = 'letters' AND state = 'yes'", [`ct-${k}`]);
  await say("letter", "comms_messages WHERE id = ? AND body_text = ? AND email_key = ?", [`cm-${k}`, words(p), email]);
  await say("reply", "comms_messages WHERE id = ? AND reply_to = ?", [`cr-${k}`, email]);
  await say("seat", "event_rsvps WHERE id = ?", [`rs-${k}`]);
  await say("form", "submissions WHERE id = ? AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.message')) = ?", [`sub-${k}`, words(p)]);
  await say("investor", "investor_access WHERE email_key = ?", [email]);
  await say("waitlist", "role_waitlist WHERE id = ?", [`wl-${k}`]);
  await say("home", "housing_reservations WHERE id = ? AND email = ? AND notes = ?", [`hr-${k}`, email, words(p)]);
  await say("order", "product_purchases WHERE id = ? AND payer_email = ?", [`pp-${k}`, email]);
  await say("application", "open_role_proposals WHERE id = ? AND status = 'confirmed' AND email_key = ?", [`op-${k.repeat(20)}`, email]);
  await say("draft", "application_drafts WHERE id = ?", [`ad-${k}`]);
  return out;
}
const EVERYTHING = ["contact", "permission", "letter", "reply", "seat", "form", "investor", "waitlist", "home", "order", "application", "draft"];

async function join(p: Place): Promise<void> {
  const r = await call("POST", "/api/auth/register", { name: `Account ${p.k}`, email: p.email, password: PASSWORD, paths: ["resident"] });
  expect(r.status, r.text).toBe(200);
  p.id = String(r.json.user.id);
  p.token = String(r.json.token);
  // The address book joins the account to the row it already had there: wait for it, so every read below meets the linked row.
  const linked = await until(() => sql("SELECT user_id FROM comms_contacts WHERE id = ?", [`ct-${p.k}`]), (rows) => rows[0]?.user_id === p.id);
  expect(linked[0]?.user_id, "the control: the address book row names the account").toBe(p.id);
}

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` first.`);
  fake = await startFakeResend({ apiKey: PROVIDER_KEY });
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-provedaddr-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 });
  await sql("INSERT INTO events (id, title, starts_at, status, kind, layer, capacity) VALUES (?, 'Bread night', CURRENT_TIMESTAMP + INTERVAL 5 DAY, 'scheduled', 'gathering', 'village', 9)", [EVENT]);
  await sql("INSERT INTO module_settings (module_id, lifecycle) VALUES ('crowdpool', 'public')"); // module-review-ok: switching a module on in the scratch schema before boot
  await sql("INSERT INTO crowdpool_campaigns (id, slug, title, currency, tokens_per_unit, status) VALUES ('camp-pa', 'founding', 'Founding', 'USD', 1, 'open')");
  for (const p of PLACES) await seed(p);
  // Accounts and signed letters that stood here before the one-time membership job ever ran.
  for (const [id, provedAt, granted] of [["old-own", null, 0], ["old-proved", "2026-01-01 00:00:00", 0], ["old-typed", null, 0], ["old-in", null, 1]] as const) {
    await sql("INSERT INTO users (id, name, email, password_hash, email_verified_at, membership_granted) VALUES (?, ?, ?, 'x', ?, ?)", [id, id, `${id}@example.test`, provedAt, granted]);
    await sql("INSERT INTO submissions (id, type, status, user_id, data) VALUES (?, 'membership-508', 'new', ?, ?)", [`sg-${id}`, id === "old-own" ? id : null, JSON.stringify({ name: id, email: `${id}@example.test` })]);
  }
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
      AUTH_TOKEN_SECRET: SECRET,
      RESEND_API_BASE: fake.url,
      RESEND_API_KEY: PROVIDER_KEY,
      EMAIL_FROM: "Village <hello@village.example.test>",
      ANTHROPIC_API_KEY: "",
      PLATFORM_ASSISTANT_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });
  for (const p of PLACES) await join(p);
  await sql("UPDATE users SET email_verified_at = CURRENT_TIMESTAMP WHERE id = ?", [confirmed.id]);
  await sql("UPDATE users SET membership_granted = 1 WHERE id = ?", [accepted.id]);
}, 240_000);

afterAll(async () => {
  child?.kill();
  await fake?.close();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("an account's address counts as its own once it is proved", () => {
  it("the one-time membership job admits by the signing's own account or a proved address, and names the rest for a steward", async () => {
    const rows = await sql("SELECT id, membership_granted AS m FROM users WHERE id LIKE 'old-%' ORDER BY id");
    expect(rows.map((r) => [r.id, Number(r.m)])).toEqual([["old-in", 1], ["old-own", 1], ["old-proved", 1], ["old-typed", 0]]);
    const named = await until(() => sql("SELECT entity_ref, audience FROM health_events WHERE text = 'member:signed-letter-needs-a-steward'"), (r) => r.length > 0);
    expect(named).toEqual([{ entity_ref: "old-typed", audience: "admin" }]);
  });

  it("the records stand at every address before anybody reads or closes anything", async () => {
    for (const p of PLACES) expect(await standing(p), p.email).toEqual(EVERYTHING);
  });

  it("the download carries what the address holds once it is proved, and only the account's own rows until then", async () => {
    const full = await call("GET", "/api/profile/export", undefined, confirmed.token);
    expect(full.status).toBe(200);
    expect(full.text).toContain(words(confirmed));
    expect(full.text).toContain("Guest b");
    expect(full.json.comms.guestRsvps).toHaveLength(1);
    const own = await call("GET", "/api/profile/export", undefined, waiting.token);
    expect(own.status).toBe(200);
    expect(own.json.member.id).toBe(waiting.id);
    expect(own.text).not.toContain(words(waiting));
    expect(own.text).not.toContain("Guest a");
    expect(own.json.comms.contacts).toEqual([]);
    expect(own.json.comms.permissions).toEqual([]);
    expect(own.json.comms.guestRsvps).toEqual([]);
    expect(own.json.comms.addressNote, "the file says what it leaves out").toBe(addressProofWords("en").exported);
    expect(full.json.comms.addressNote).toBeUndefined();
  });

  it("the email settings of the address open once it is proved", async () => {
    expect((await call("GET", "/api/comms/me", undefined, confirmed.token)).status).toBe(200);
    const read = await call("GET", "/api/comms/me", undefined, waiting.token);
    expect(read.status, read.text).toBe(409);
    expect(read.text).not.toContain("preferencesToken");
    const write = await call("PUT", "/api/comms/me", { kind: "letters", on: false }, waiting.token);
    expect(write.status, write.text).toBe(409);
    expect(await standing(waiting)).toEqual(EVERYTHING);
  });

  it("crowdpool offers made from the address open once it is proved", async () => {
    const theirs = await call("GET", "/api/crowdpool/village/founding/mine", undefined, confirmed.token);
    expect(theirs.status, theirs.text).toBe(200);
    expect(theirs.json.offers).toHaveLength(1);
    const own = await call("GET", "/api/crowdpool/village/founding/mine", undefined, waiting.token);
    expect(own.status, own.text).toBe(200);
    expect(own.json.offers).toEqual([]);
  });

  it("the application pages open once the address is proved", async () => {
    const theirs = await call("GET", "/api/me/application-next", undefined, confirmed.token);
    expect(theirs.json.next?.ref).toBe(`op-${"b".repeat(20)}`);
    const own = await call("GET", "/api/me/application-next", undefined, waiting.token);
    expect(own.json.next).toBeNull();
  });

  it("a code letter arrives whole, and its record keeps the line without the code", async () => {
    for (const p of [waiting, confirmed]) {
      await sql(
        "INSERT INTO portal_entries (id, name, email, email_key, consent_words, human, code_required) VALUES (?, ?, ?, ?, 'x', 'timing', 1)",
        [`pe-${p.k.repeat(20)}`, `Guest ${p.k}`, p.email, p.email],
      );
      const before = fake!.emails().length;
      const asked = await call("POST", "/api/entrance/code/resend", {}, "", { Cookie: `${ENTRY_COOKIE}=${encodeURIComponent(signEntry(SECRET, `pe-${p.k.repeat(20)}`))}` });
      expect(asked.status, asked.text).toBe(200);
      const letter = fake!.emails().slice(before).map((e) => e.body).find((b) => /\d{3} \d{3}/.test(String(b.subject)));
      const code = /\d{3} \d{3}/.exec(String(letter?.subject))?.[0] ?? "";
      expect(code, "the letter the person gets carries the code in its subject").toMatch(/^\d{3} \d{3}$/);
      expect(String(letter.html)).toContain(code);
      const kept = await sql("SELECT subject FROM comms_messages WHERE email_key = ? AND origin = 'entrance.code'", [p.email]);
      expect(kept).toHaveLength(1);
      expect(kept[0].subject, "the kept copy").not.toContain(code);
      expect((await call("GET", "/api/profile/export", undefined, p.token)).text).not.toContain(code);
    }
  });

  it("an older record of a code letter is shown without its figures, in the file and in Sent mail", async () => {
    await sql(
      "INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, status) VALUES ('cm-old', 'seed-old', 'ct-b', ?, ?, 'essential', 'entrance.code', '482 913 is your code for Test', 'delivered')",
      [confirmed.email, confirmed.email],
    );
    const file = await call("GET", "/api/profile/export", undefined, confirmed.token);
    expect(file.json.comms.emails.find((m: any) => m.id === "cm-old").subject).toBe("*** *** is your code for Test");
    expect((await messageDetail(pool, "cm-old"))?.subject).toBe("*** *** is your code for Test");
    expect((await listMessages(pool, { origin: "entrance.code", limit: 50, offset: 0 })).rows.map((r) => r.subject).join()).not.toContain("482");
    expect((await messagesForContact(pool, "ct-b")).map((r) => r.subject).join()).not.toContain("482");
  });

  it("closing an accepted member's account takes everything at its address, confirmed or not", async () => {
    expect((await call("GET", "/api/profile/export", undefined, accepted.token)).text).toContain(words(accepted));
    expect((await call("GET", "/api/comms/me", undefined, accepted.token)).status).toBe(200);
    const gone = await call("POST", "/api/profile/delete-account", { password: PASSWORD }, accepted.token);
    expect(gone.status, gone.text).toBe(200);
    expect(gone.json.external.addressKept).toBeUndefined();
    expect(await standing(accepted)).toEqual([]);
  });

  it("closing a proved account takes everything at its address", async () => {
    const gone = await call("POST", "/api/profile/delete-account", { password: PASSWORD }, confirmed.token);
    expect(gone.status, gone.text).toBe(200);
    expect(gone.json.external.addressKept).toBeUndefined();
    expect(gone.json.message).not.toContain("never confirmed");
    expect(await standing(confirmed)).toEqual([]);
  });

  it("closing an account whose address was never proved leaves what stands at the address", async () => {
    const gone = await call("POST", "/api/profile/delete-account", { password: PASSWORD }, waiting.token);
    expect(gone.status, gone.text).toBe(200);
    expect(await standing(waiting)).toEqual(EVERYTHING);
    // The person is told, and what was the account's own is gone.
    expect(gone.json.external.addressKept).toBe(true);
    expect(gone.json.message).toContain(addressProofWords("en").closed);
    expect((await sql("SELECT name, email FROM users WHERE id = ?", [waiting.id]))[0]).toEqual({ name: "A departed member", email: `deleted-${waiting.id}@anonymized.invalid` });
    expect(await sql("SELECT id FROM comms_contacts WHERE user_id = ?", [waiting.id]), "the address book row stops naming the account").toEqual([]);
    expect(await sql("SELECT id FROM comms_enrollments WHERE contact_id = ?", ["ct-a"]), "the journeys the account started end").toEqual([]);
    expect(await sql("SELECT id FROM path_enrollments WHERE user_id = ?", [waiting.id])).toEqual([]);
  });

  it("a founder closing such an account leaves it too", async () => {
    const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: "founder@example.test", name: "Fern Founder" });
    const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
    const founder = String((await call("POST", "/api/auth/set-password", { token: claim, password: PASSWORD })).json?.token ?? "");
    const gone = await call("DELETE", `/api/admin/players/${byAdmin.id}`, undefined, founder);
    expect(gone.status, gone.text).toBe(200);
    expect(gone.json.message).toContain(addressProofWords("en").closed);
    expect(await standing(byAdmin)).toEqual(EVERYTHING);
  });
});
