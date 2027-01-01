/**
 * A LOCKED-OUT FOUNDER GETS BACK IN, AND NOBODY ELSE DOES (`POST /api/admin/bootstrap`, `mayClaim`).
 *
 * Over the BUILT server, one scratch schema and a fake Resend. The founder at BREAK_GLASS_ADMIN_EMAIL has a password
 * and has forgotten it. Run `pnpm build` first. Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { waitForHealth } from "./db/e2eBoot";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { addSuppression } from "./lib/comms/suppressions";
import { startFakeResend, type FakeResend } from "./testkit/fakeResend";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[founder way back] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");
const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, not claimed here.
const PORT = 19890 + (process.pid % 8);
const BASE = `http://localhost:${PORT}`;
const EMERGENCY = "the-servers-own-emergency-word"; // module-review-ok: a throwaway password for a server this file starts and kills
const FOUNDER = "founder@example.test";
const SECOND = "second-founder@example.test";
const OLD = "the-forgotten-password-1";
const NEW = "a-new-password-2";

let testDb: TestDb | undefined;
let pool: Pool | undefined;
let child: ChildProcess | undefined;
let resend: FakeResend | undefined;
let dataDir = "";
let session = "";

// Every call comes from an address of its own, as the server reads it one proxy deep: the claim allows five an hour each.
let callers = 0;
const call = async (method: string, url: string, body?: unknown, token?: string) => {
  const from = `10.9.0.${(++callers % 250) + 1}`;
  const res = await fetch(BASE + url, { method, headers: { "Content-Type": "application/json", "X-Forwarded-For": from, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); // module-review-ok: a test calling the server it started itself
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
};
const claim = (email: string, password = EMERGENCY) => call("POST", "/api/admin/bootstrap", { email, password, name: "Founder" });
const tokenIn = (url: unknown) => decodeURIComponent(String(url ?? "").match(/token=([^&]+)/)?.[1] ?? "");
const signIn = (email: string, password: string) => call("POST", "/api/auth/login", { email, password });
type Use = { id: string; actor: string | null; account: string | null; audience: string };
const uses = async (): Promise<Use[]> => {
  const [rows] = await pool!.query<any[]>("SELECT id, actor_user_id AS actor, entity_ref AS account, audience FROM health_events WHERE kind = 'audit' AND text = 'bootstrap:break-glass'"); // module-review-ok: reading back the record this door writes
  return rows;
};
/** What stands on record now that did not before. */
const newUses = async (before: Use[]) => (await uses()).filter((u) => !before.some((b) => b.id === u.id)).map(({ actor, account, audience }) => ({ actor, account, audience }));
const idAt = async (email: string) => {
  const [rows] = await pool!.query<any[]>("SELECT id FROM users WHERE email = ?", [email]); // module-review-ok: reading back what this suite made
  return rows[0]?.id as string | undefined;
};
/** The village's public feed, as somebody reads it. */
const feed = async (as?: string) => {
  const r = await call("GET", "/api/game/pulse", undefined, as);
  expect(r.status).toBe(200);
  return (r.json as { text: string }[]).map((l) => l.text);
};
const founders = async () => {
  const [rows] = await pool!.query<any[]>("SELECT COUNT(*) AS n FROM users WHERE role = 'founder'"); // module-review-ok: reading back what this door must not make
  return Number(rows[0].n);
};
type Told = { id: string; to: string; title: string; body: string };
const told = async (): Promise<Told[]> => {
  const [rows] = await pool!.query<any[]>("SELECT n.id, u.email AS `to`, n.title, n.body FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.type = 'emergency_password' ORDER BY u.email"); // module-review-ok: reading back what this door writes
  return rows;
};
/** What the village's bells hold now that they did not before: who was told, the title, and the first sentence. */
const newlyTold = async (before: Told[]) =>
  (await told()).filter((n) => !before.some((b) => b.id === n.id)).map((n) => [n.to, n.title, n.body.split(". ")[0]]);
const USED = "The server's emergency password was used";
const MADE = "The server's emergency password made somebody a founder";
const lettersTo = (to: string) => resend!.emails().filter((m) => [m.body?.to].flat().includes(to));
/** Letters that carry a link to set a password. The welcome letter of a new account goes out on its own time, and is none. */
const linksSent = () => resend!.emails().filter((m) => JSON.stringify(m.body).includes("/set-password?token=")).length;

describe.skipIf(!DB_CONFIGURED)("the founder's way back in, over the built server", () => {
  beforeAll(async () => {
    if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before this test.`);
    resend = await startFakeResend();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-way-back-"));
    testDb = await provisionTestDb();
    pool = testPool(testDb, { connectionLimit: 2 });
    const logs: string[] = [];
    await waitForPortFree(PORT);
    child = spawn(process.execPath, [DIST], {
      env: { ...process.env, NODE_ENV: "production", PORT: String(PORT), SCHEDULER_ENABLED: "0", DATA_DIR: dataDir, DATABASE_URL: testDb.url, FRONTEND_URL: BASE, ADMIN_PASSWORD: EMERGENCY, AUTH_TOKEN_SECRET: "way-back-token-secret", RESEND_API_KEY: "re_test", RESEND_API_BASE: resend.url, EMAIL_FROM: "Village <hello@village.example>", ANTHROPIC_API_KEY: "", GOOGLE_CLIENT_ID: "", FOUNDER_EMAILS: "", BREAK_GLASS_ADMIN_EMAIL: FOUNDER }, // module-review-ok: throwaway values for a server this file starts and kills
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (d) => logs.push(String(d)));
    child.stderr?.on("data", (d) => logs.push(String(d)));
    await waitForHealth({ base: BASE, logs, child });
    // The founder claims the village and sets a password. A second founder joins, with one of their own.
    const first = await claim(FOUNDER);
    const set = await call("POST", "/api/auth/set-password", { token: tokenIn(first.json?.claimUrl), password: OLD });
    session = String(set.json?.token ?? "");
    expect(session, "the founder holds a session").toBeTruthy();
    const reg = await call("POST", "/api/auth/register", { name: "Second", email: SECOND, password: OLD, paths: ["resident"] });
    expect(reg.status, JSON.stringify(reg.json)).toBe(200);
    await pool.query("UPDATE users SET role = 'founder' WHERE email = ?", [SECOND]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  }, 180_000);

  afterAll(async () => {
    child?.kill();
    await resend?.close();
    await pool?.end();
    await testDb?.drop();
    if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("gives nothing to a wrong emergency password, and nothing to any other address", async () => {
    const before = { uses: (await uses()).length, links: linksSent(), founders: await founders() };
    expect(before).toEqual({ uses: 0, links: 1, founders: 2 });
    const wrong = await claim(FOUNDER, "not-the-emergency-word-at-all");
    expect([wrong.status, wrong.json?.claimUrl]).toEqual([401, undefined]);
    for (const other of [SECOND, "nobody@example.test"]) {
      const r = await claim(other);
      expect([r.status, r.json?.claimUrl], other).toEqual([403, undefined]);
    }
    // An empty address is none, in whatever shape it comes.
    for (const empty of [" ", [], {}, 7]) expect((await call("POST", "/api/admin/bootstrap", { email: empty, password: EMERGENCY })).status, JSON.stringify(empty)).toBe(400);
    expect({ uses: (await uses()).length, links: linksSent(), founders: await founders() }).toEqual(before);
    expect(await told(), "nobody is told of a claim that gave nothing, nor of the first one").toEqual([]);
    expect((await signIn(SECOND, OLD)).status).toBe(200);
  });

  it("gives no link when the use cannot be written down", async () => {
    const before = linksSent();
    await pool!.query("RENAME TABLE health_events TO health_events_away"); // module-review-ok: fixture SQL: the record's table is gone for one claim
    try {
      const r = await claim(FOUNDER);
      expect([r.status >= 500, r.json?.claimUrl, linksSent()]).toEqual([true, undefined, before]);
    } finally {
      await pool!.query("RENAME TABLE health_events_away TO health_events"); // module-review-ok: and back
    }
    expect((await signIn(FOUNDER, OLD)).status).toBe(200);
  });

  it("gives the founder one link: recorded, told by letter, and good once", async () => {
    const before = { uses: await uses(), letters: lettersTo(FOUNDER).length, feed: [await feed(), await feed(session)], told: await told() };
    const r = await claim(FOUNDER.toUpperCase());
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const token = tokenIn(r.json?.claimUrl);
    expect(token, "a founder with a password gets a link").toBeTruthy();
    expect(r.json?.emailed).toBe(true);
    expect(await newUses(before.uses)).toEqual([{ actor: null, account: await idAt(FOUNDER), audience: "admin" }]);
    const letters = lettersTo(FOUNDER);
    expect(letters.length).toBe(before.letters + 1);
    expect(JSON.stringify(letters.at(-1))).toContain("emergency password");
    expect(JSON.stringify(letters.at(-1))).toContain("Your old password works until a new one is set.");
    // Every admin is told in the village, the founder concerned among them.
    const says = "It made a link that sets the password of the founder account of Founder";
    expect(await newlyTold(before.told)).toEqual([[FOUNDER, USED, says], [SECOND, USED, says]]);
    // It is no news for visitors: the village's public feed reads as it did, signed out and in.
    expect([await feed(), await feed(session)]).toEqual(before.feed);
    // A village that sends email answers "forgot password" as it always did.
    expect((await call("POST", "/api/auth/forgot-password", { email: "nobody@example.test" })).json?.sendsEmail).toBeUndefined();

    // Nothing has changed yet: the old password and the old session both work.
    expect((await signIn(FOUNDER, OLD)).status).toBe(200);
    expect((await call("GET", "/api/notifications", undefined, session)).status).toBe(200);

    const set = await call("POST", "/api/auth/set-password", { token, password: NEW });
    expect(set.status, JSON.stringify(set.json)).toBe(200);
    expect((await signIn(FOUNDER, NEW)).status).toBe(200);
    expect((await signIn(FOUNDER, OLD)).status).toBe(401);
    expect((await call("GET", "/api/notifications", undefined, session)).status).toBe(401);
    // The link is spent, and the founder is a founder still.
    expect((await call("POST", "/api/auth/set-password", { token, password: "a-third-password-3" })).status).toBeGreaterThanOrEqual(400);
    const [rows] = await pool!.query<any[]>("SELECT role FROM users WHERE email = ?", [FOUNDER]); // module-review-ok: reading back what this suite made
    expect(rows[0].role).toBe("founder");
  });

  it("tells a founder whose password was never confirmed that it has ended, in their language", async () => {
    const before = await told();
    await pool!.query("UPDATE users SET email_verified_at = NULL, prefs = JSON_SET(COALESCE(prefs, JSON_OBJECT()), '$.locale', 'es') WHERE email = ?", [FOUNDER]); // module-review-ok: fixture SQL: a founder from before addresses were proved, who reads Spanish
    const r = await claim(FOUNDER);
    expect(tokenIn(r.json?.claimUrl)).toBeTruthy();
    expect((await signIn(FOUNDER, NEW)).status).toBe(401);
    const letter = JSON.stringify(lettersTo(FOUNDER).at(-1));
    expect(letter).toContain("contraseña de emergencia");
    expect((await newlyTold(before)).map(([to]) => to), "and told again for this use").toEqual([FOUNDER, SECOND]);
    expect(letter).toContain("Su contraseña anterior dejó de funcionar");
  });

  it("finds the founder's own account when the address is no longer their main one", async () => {
    const id = await idAt(FOUNDER);
    await pool!.query("UPDATE users SET email = 'moved@example.test' WHERE id = ?", [id]); // module-review-ok: fixture SQL: another main address
    await pool!.query("INSERT INTO member_emails (email, user_id, verified_at) VALUES (?, ?, NOW(3))", [FOUNDER, id]); // module-review-ok: fixture SQL: the old one stays, proved
    const before = { uses: await uses(), founders: await founders() };
    const r = await claim(FOUNDER);
    expect([r.json?.userId, await founders()]).toEqual([id, before.founders]);
    expect(await newUses(before.uses)).toEqual([{ actor: null, account: id, audience: "admin" }]);
    const set = await call("POST", "/api/auth/set-password", { token: tokenIn(r.json?.claimUrl), password: NEW });
    expect(set.status, JSON.stringify(set.json)).toBe(200);
    expect((await signIn("moved@example.test", NEW)).status).toBe(200);
    await pool!.query("DELETE FROM member_emails WHERE email = ?", [FOUNDER]); // module-review-ok: fixture SQL: and then it is nobody's
  });

  it("names the account it makes when the address has none, and the letter says so", async () => {
    const before = { uses: await uses(), founders: await founders(), told: await told() };
    const r = await claim(FOUNDER);
    expect(await founders()).toBe(before.founders + 1);
    expect(await newUses(before.uses)).toEqual([{ actor: null, account: await idAt(FOUNDER), audience: "admin" }]);
    expect(tokenIn(r.json?.claimUrl)).toBeTruthy();
    const letter = JSON.stringify(lettersTo(FOUNDER).at(-1));
    expect(letter).toContain("emergency password");
    expect(letter).toContain("This address had no account here");
    const says = "There is a new founder account, and a link that sets its password";
    expect(await newlyTold(before.told)).toEqual([[FOUNDER, MADE, says], ["moved@example.test", MADE, says], [SECOND, MADE, says]]);
  });

  it("says so when it makes somebody a founder again", async () => {
    await pool!.query("UPDATE users SET role = 'member' WHERE email = ?", [FOUNDER]); // module-review-ok: fixture SQL: a founder who was stood down
    const before = await told();
    await claim(FOUNDER);
    const says = "Founder is a founder now, and there is a link that sets the password of that account";
    expect(await newlyTold(before)).toEqual([[FOUNDER, MADE, says], ["moved@example.test", MADE, says], [SECOND, MADE, says]]);
  });

  it("says why no letter went when the village no longer writes to that address", async () => {
    await addSuppression(pool!, { email: FOUNDER, reason: "bounced" });
    const before = lettersTo(FOUNDER).length;
    const r = await claim(FOUNDER);
    expect([r.json?.emailed, lettersTo(FOUNDER).length]).toEqual([false, before]);
    expect(r.json?.emailNote).toContain("no longer writes to that address");
    expect(tokenIn(r.json?.claimUrl), "the page still hands over the link").toBeTruthy();
  });
});
