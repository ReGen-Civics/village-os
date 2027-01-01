/**
 * THE CAMP, DRIVEN THROUGH THE BUILT SERVER (docs/modules/camp.md).
 *
 * Boots `dist/index.js` against a scratch schema with `RESEND_API_BASE` pointed at the fake provider, so not one email
 * leaves this machine. Then, through real routes only: the module ships off and answers 404; preview is an admin's; a
 * member given `camp.host` by a badge starts a camp and brings a list in; an invitation goes to one guest, and its link
 * lets them in with no account; a guest who lost it types their address and gets a code; the entrance gate does not
 * stand in front of either; guests answer, offer and are placed; a member given `camp.desk` can plan and not decide;
 * an address counts only once it is proved; somebody nobody invited comes by the open link while a host keeps it open;
 * taking a yes back closes the page; and removing a guest leaves nothing in the record of emails.
 *
 * Run `pnpm build` first: this boots the BUILT server. Skips loudly without TEST_DATABASE_URL. The cases run IN ORDER
 * and build on each other. Every person here is invented.
 */
import { sweepCamp } from "./lib/camp";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { waitForHealth } from "./db/e2eBoot";
import type { Pool } from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { startFakeResend, type FakeResend } from "./testkit/fakeResend";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[camp] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, not claimed here.
const PORT = 3650 + (process.pid % 8);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "camp-admin";
const PASSWORD = "CampPeople123!";
// A year from now, whatever today is: a camp is set at most two years ahead.
const DAYS = [0, 1, 2, 3, 4].map((n) => new Date(Date.now() + (365 + n) * 86_400_000).toISOString().slice(0, 10));

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let fake: FakeResend | undefined;
let pool: Pool | undefined;
let dataDir = "";
const logs: string[] = [];
const token = { founder: "", host: "", planner: "", outsider: "" };
const ids: Record<string, string> = {};

interface Answer { status: number; json: any; text: string }
type Jar = Record<string, string>;
let ipSeq = 0;

async function call(method: string, route: string, opts: { body?: unknown; token?: string; jar?: Jar } = {}): Promise<Answer> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": `10.71.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`,
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.jar ? { Cookie: Object.entries(opts.jar).map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    if (opts.jar && pair.slice(i + 1)) opts.jar[pair.slice(0, i)] = pair.slice(i + 1);
    else if (opts.jar) delete opts.jar[pair.slice(0, i)];
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}
const host = (method: string, route: string, body?: unknown) => call(method, `/api/camp/desk${route}`, { token: token.host, body });
const mailTo = (address: string) => fake!.emails().filter((e) => [e.body.to].flat().includes(address));
const keyIn = (text: string) => new URLSearchParams(new URL(/https?:\/\/\S+\/camp#k=\S+/.exec(text)![0]).hash.slice(1)).get("k")!;
/** An email goes out after the answer does, so a reader waits for it. */
async function lastMail(address: string, at: number): Promise<any> {
  for (let i = 0; i < 60; i++) {
    if (mailTo(address).length >= at) return mailTo(address)[at - 1].body;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no email number ${at} to a guest arrived`);
}

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before the camp test.`);
  fake = await startFakeResend({ apiKey: "re_test_camp" });
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-camp-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 2 });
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
      // Short on purpose: a throwaway test value, and the intake scan reads lengths.
      AUTH_TOKEN_SECRET: "camp-e2e-token",
      RESEND_API_BASE: fake.url,
      RESEND_API_KEY: "re_test_camp",
      EMAIL_FROM: "Test Village <hello@village.example.test>",
      ANTHROPIC_API_KEY: "",
      PLATFORM_ASSISTANT_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });
});

afterAll(async () => {
  child?.kill();
  await pool?.end();
  await fake?.close();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("the camp, through the built server", () => {
  it("ships off: nothing answers until a village turns it on", async () => {
    const boot = await call("POST", "/api/admin/bootstrap", { body: { password: ADMIN, email: "founder@example.test", name: "Camp Founder" } });
    const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
    token.founder = String((await call("POST", "/api/auth/set-password", { body: { token: claim, password: PASSWORD } })).json?.token ?? "");
    expect(token.founder, JSON.stringify(boot.json)).toBeTruthy();
    expect((await call("GET", "/api/camp/door")).status).toBe(404);
    expect((await call("GET", "/api/camp/desk", { token: token.founder })).status).toBe(404);
  });

  it("opens to an admin first, then to everybody, and a badge makes a host and a planner", async () => {
    const life = (lifecycle: string) => call("PUT", "/api/admin/modules/camp/lifecycle", { token: token.founder, body: { lifecycle, examples: false } });
    expect((await life("preview")).status).toBe(200);
    expect((await call("GET", "/api/camp/door", { token: token.founder })).status).toBe(200);
    expect((await call("GET", "/api/camp/door")).status).toBe(404);
    expect((await life("public")).status).toBe(200);
    expect((await call("GET", "/api/camp/door")).json).toMatchObject({ camp: false, inside: false, desk: false });

    expect((await call("PUT", "/api/admin/modules/badges/lifecycle", { token: token.founder, body: { lifecycle: "members", examples: false } })).status).toBe(200);
    for (const who of ["host", "planner", "outsider"] as const) {
      const reg = await call("POST", "/api/auth/register", { body: { name: `${who[0].toUpperCase()}${who.slice(1)} Person`, email: `${who}@example.test`, password: PASSWORD, paths: ["resident"] } });
      expect(reg.status, JSON.stringify(reg.json)).toBe(200);
      token[who] = String(reg.json.token);
      ids[who] = String(reg.json.user.id);
    }
    for (const [who, cap] of [["host", "camp.host"], ["planner", "camp.desk"]] as const) {
      const made = await call("POST", "/api/admin/badges", { token: token.founder, body: { name: `Camp ${who}`, kind: "granted", capabilities: [cap] } });
      expect(made.status, JSON.stringify(made.json)).toBe(200);
      expect((await call("POST", `/api/admin/badges/${made.json.badge.id}/award`, { token: token.founder, body: { userId: ids[who] } })).status).toBe(200);
    }
    expect((await call("GET", "/api/camp/desk", { token: token.outsider })).json).toMatchObject({ code: "camp.deskDoor" });
    expect((await call("GET", "/api/camp/desk")).status).toBe(401);
    expect((await call("GET", "/api/camp/desk", { token: token.host })).json).toMatchObject({ code: "camp.noCamp", host: true });
  });

  it("a host starts the camp and brings a list in; a planner plans and cannot decide", async () => {
    expect((await call("POST", "/api/camp/desk/start", { token: token.planner, body: { title: "Nope", startsOn: DAYS[0], endsOn: DAYS[4] } })).status).toBe(403);
    const start = await host("POST", "/start", { title: "Fireside Camp", startsOn: DAYS[0], endsOn: DAYS[4], words: { doorLine: "By invitation.", purpose: "To plan the year together." }, desk: { subject: "You're invited", message: "Hi {name},\n\nChoose your days: {link}" } });
    expect(start.status, JSON.stringify(start.json)).toBe(200);
    expect((await host("POST", "/import", { list: "Gale Winds, gale@example.test\nFinn Moss, finn@example.test\nMaybe Person" })).json).toMatchObject({ added: 3 });
    const desk = (await call("GET", "/api/camp/desk", { token: token.planner })).json;
    expect(desk).toMatchObject({ title: "Fireside Camp", host: false, mailReady: true, guestsCanOpen: true });
    for (const p of desk.people) ids[p.name.split(" ")[0].toLowerCase()] = p.id;
    expect((await call("PUT", `/api/camp/desk/people/${ids.gale}/vote`, { token: token.planner, body: { vote: "up" } })).status).toBe(200);
    expect((await call("PATCH", `/api/camp/desk/people/${ids.gale}`, { token: token.planner, body: { decision: "invite" } })).status).toBe(403);
    for (const who of ["gale", "finn"]) expect((await host("PATCH", `/people/${ids[who]}`, { decision: "invite" })).status).toBe(200);
  });

  it("a form open since before somebody else's change sends only its own field, and their words stand", async () => {
    // Another host, or an agent with their yes, changes the place while the form is open.
    expect((await host("PUT", "/settings", { words: { place: "The river house" } })).status).toBe(200);
    // The form sends what its person changed and nothing else (campForms.test.tsx holds that).
    expect((await host("PUT", "/settings", { words: {}, desk: { subject: "Come and join us" } })).status).toBe(200);
    const desk = (await host("GET", "")).json;
    expect(desk).toMatchObject({ title: "Fireside Camp", startsOn: DAYS[0], endsOn: DAYS[4], words: { place: "The river house", doorLine: "By invitation." }, desk: { subject: "Come and join us" } });
    expect((await host("PUT", "/settings", { words: { place: "" }, desk: { subject: "You're invited" } })).status).toBe(200);
  });

  it("a question somebody removed does not come back as the few words another form changed", async () => {
    const { id } = (await host("POST", "/answers", { text: "Is there wifi?", answer: "By the kitchen." })).json;
    expect((await host("DELETE", `/answers/${id}`)).status).toBe(200);
    expect((await host("POST", "/answers", { id, text: "Is there wifi at night?" })).status).toBe(404);
    expect((await host("GET", "")).json.answers.map((a: { text: string }) => a.text)).not.toContain("Is there wifi at night?");
  });

  it("nobody uninvited reads anything past the door", async () => {
    for (const as of ["", token.outsider]) {
      for (const [m, r] of [["GET", "/me"], ["GET", "/rev"], ["PUT", "/me/rsvp"], ["POST", "/offers"], ["GET", "/desk"], ["GET", "/desk/private"], ["POST", "/desk/import"]] as const) {
        const a = await call(m, `/api/camp${r}`, { token: as, body: m === "GET" ? undefined : {} });
        expect([401, 403], `${m} ${r}`).toContain(a.status);
        expect(a.text).not.toMatch(/Gale|Finn|gale@/);
      }
    }
  });

  const gale: Jar = {};
  const finn: Jar = {};

  it("one press sends one invitation, and its link lets the guest in with no account", async () => {
    expect((await host("POST", `/people/${ids.gale}/send`)).status).toBe(200);
    const m = await lastMail("gale@example.test", 1);
    expect(m.subject).toBe("You're invited");
    expect(mailTo("finn@example.test")).toHaveLength(0);
    expect((await call("POST", "/api/camp/enter", { jar: gale, body: { key: keyIn(m.text) } })).status).toBe(200);
    const me = await call("GET", "/api/camp/me", { jar: gale });
    expect(me.json).toMatchObject({ title: "Fireside Camp", onList: true, host: false, desk: false, me: { name: "Gale" }, days: DAYS });
    expect(me.text).not.toMatch(/Finn|Maybe|example\.test|"votes"|"decision"/);
  });

  it("a guest who lost the link types their address, and a stranger's address reads the same", async () => {
    const stranger: Jar = {};
    const a = await call("POST", "/api/camp/code", { jar: finn, body: { email: "FINN@example.test" } });
    const b = await call("POST", "/api/camp/code", { jar: stranger, body: { email: "stranger@example.test" } });
    expect([a.status, a.text]).toEqual([b.status, b.text]);
    const m = await lastMail("finn@example.test", 1);
    const code = /Your code is (\d{6})/.exec(m.text)![1];
    expect((await call("POST", "/api/camp/code/check", { jar: stranger, body: { code } })).status).toBe(401);
    expect((await call("POST", "/api/camp/code/check", { jar: finn, body: { code } })).status).toBe(200);
    expect((await call("GET", "/api/camp/me", { jar: finn })).json.me.name).toBe("Finn");
    expect(mailTo("stranger@example.test")).toHaveLength(0);
  });

  it("guests choose days, offer a session and say they'd come; the host places it and everyone's page moves", async () => {
    expect((await call("PUT", "/api/camp/me/rsvp", { jar: gale, body: { days: DAYS.slice(1, 4), shareName: true, food: "No nuts" } })).status).toBe(200);
    expect((await call("PUT", "/api/camp/me/rsvp", { jar: finn, body: { days: DAYS } })).status).toBe(200);
    const before = (await call("GET", "/api/camp/rev", { jar: finn })).json.rev;
    const block = (await host("POST", "/blocks", { day: DAYS[1], start: 840, end: 930, title: "Open time", kind: "open", place: "The big tree" })).json.id;
    const offer = (await call("POST", "/api/camp/offers", { jar: gale, body: { title: "Seed swap", minutes: 60, forBlock: block } })).json.id;
    expect((await call("POST", `/api/camp/offers/${offer}/interest`, { jar: finn, body: { on: true } })).status).toBe(200);
    expect((await call("POST", `/api/camp/desk/offers/${offer}/place`, { jar: gale, body: { blockId: block } })).status, "a guest cannot place").toBe(401);
    expect((await host("POST", `/offers/${offer}/place`, { blockId: block })).status).toBe(200);
    expect((await call("GET", "/api/camp/rev", { jar: finn })).json.rev).toBeGreaterThan(before);
    const v = (await call("GET", "/api/camp/me", { jar: finn })).json;
    expect(v.blocks[0]).toMatchObject({ offerId: offer, place: "The big tree" });
    expect(v.offers[0]).toMatchObject({ title: "Seed swap", state: "placed", by: "Gale", interest: 1, interested: true });
    expect([v.confirmed, v.guests], "two are coming, so the page says nothing of who").toEqual([0, []]);
    expect(v.runs.map((r: any) => r.count)).toEqual([1, 2, 1]);
    expect(JSON.stringify(v)).not.toContain("nuts");
    expect((await host("GET", "/private")).text).toContain("No nuts");
  });

  it("an account whose address was never proved changes nothing for the guest at that address", async () => {
    const reg = await call("POST", "/api/auth/register", { body: { name: "Unproved Person", email: "gale@example.test", password: PASSWORD, paths: ["resident"] } });
    expect(reg.status, JSON.stringify(reg.json)).toBe(200);
    expect((await call("GET", "/api/camp/me", { token: reg.json.token })).status, "an address nobody proved opens nothing").toBe(401);
    const gone = await call("POST", "/api/profile/delete-account", { token: reg.json.token, body: { password: PASSWORD } });
    expect(gone.status, JSON.stringify(gone.json)).toBe(200);
    expect((await call("GET", "/api/camp/me", { jar: gale })).json.me.rsvp.days).toEqual(DAYS.slice(1, 4));
  });

  it("a member invited at a second address they confirmed opens the camp by signing in, and leaves its list with their account", async () => {
    const id = (await host("POST", "/people", { name: "Nell Reed", email: "nell.second@example.test", decision: "invite" })).json.id;
    const reg = await call("POST", "/api/auth/register", { body: { name: "Nell Reed", email: "nell@example.test", password: PASSWORD, paths: ["resident"] } });
    expect((await call("GET", "/api/camp/me", { token: reg.json.token })).status, "the control: nothing links them yet").toBe(401);
    await pool!.query("INSERT INTO member_emails (email, user_id, verified_at) SELECT 'nell.second@example.test', id, NOW(3) FROM users WHERE email = 'nell@example.test'"); // module-review-ok: a confirmed extra address, set in the scratch schema this suite provisioned
    expect((await call("GET", "/api/camp/me", { token: reg.json.token })).json.me.name).toBe("Nell");
    expect((await call("POST", "/api/profile/delete-account", { token: reg.json.token, body: { password: PASSWORD } })).status).toBe(200);
    expect((await host("GET", "")).json.people.some((p: any) => p.id === id)).toBe(false);
  });

  it("a guest with only a link adds their own address, and the record of one nobody proved goes after two days", async () => {
    const id = (await host("POST", "/people", { name: "Juno Hale", decision: "invite" })).json.id;
    const jar: Jar = {};
    const link = (await host("POST", `/people/${id}/link`, {})).json.link;
    expect((await call("POST", "/api/camp/enter", { jar, body: { key: keyIn(link) } })).status).toBe(200);
    const kept = async (email: string) => {
      const one = async (sql: string) => Number(((await pool!.query(sql, [email]))[0] as any)[0].n); // module-review-ok: reading back the scratch schema this suite provisioned
      return [await one("SELECT COUNT(*) AS n FROM comms_messages WHERE email_key = ?"), await one("SELECT COUNT(*) AS n FROM comms_contacts WHERE email_key = ?"), await one("SELECT COUNT(*) AS n FROM camp_people WHERE email_key = ?")];
    };
    expect((await call("POST", "/api/camp/me/address", { jar, body: { email: "juno.typo@example.test" } })).status).toBe(200);
    await lastMail("juno.typo@example.test", 1);
    // One accent away from a guest on the list, and still nobody's.
    expect((await call("POST", "/api/camp/me/address", { jar, body: { email: "fínn@example.test" } })).status).toBe(200);
    // Kept two days, so a bounce or a spam report finds whose it is.
    expect(await kept("juno.typo@example.test")).toEqual([1, 1, 0]);
    expect((await call("POST", "/api/camp/me/address", { jar, body: { email: "juno@example.test" } })).status).toBe(200);
    const code = /Your code is (\d{6})/.exec((await lastMail("juno@example.test", 1)).text)![1];
    expect((await call("POST", "/api/camp/me/address/check", { jar, body: { email: "juno@example.test", code } })).status).toBe(200);
    await sweepCamp(pool!);
    expect(await kept("juno.typo@example.test"), "not yet").toEqual([1, 1, 0]);
    await pool!.query("UPDATE comms_messages SET created_at = DATE_SUB(created_at, INTERVAL 3 DAY) WHERE email_key LIKE 'juno%' OR email_key = 'finn@example.test'"); // module-review-ok: ages rows in the scratch schema this suite provisioned
    await sweepCamp(pool!);
    expect(await kept("juno.typo@example.test")).toEqual([0, 0, 0]);
    const [left] = await pool!.query("SELECT email_key FROM comms_messages WHERE email_key = 'finn@example.test'"); // module-review-ok: reading back the scratch schema this suite provisioned
    expect(new Set((left as any[]).map((r) => r.email_key)), "the guest's own record stays").toEqual(new Set(["finn@example.test"]));
    expect(await kept("juno@example.test"), "the one they proved is a guest's, like any other").toEqual([1, 1, 1]);
    // It is a guest's address like any other now: their way back in, and gone with them.
    await call("POST", "/api/camp/code", { jar: {}, body: { email: "juno@example.test" } });
    await lastMail("juno@example.test", 2);
    expect((await host("DELETE", `/people/${id}`)).status).toBe(200);
    expect(await kept("juno@example.test")).toEqual([0, 0, 0]);
  });

  it("somebody nobody invited adds themselves by the open link, with no account and no entrance in the way, until a host closes it", async () => {
    const row = async (email: string) => {
      const one = async (sql: string) => Number(((await pool!.query(sql, [email]))[0] as any)[0].n); // module-review-ok: reading back the scratch schema this suite provisioned
      return [await one("SELECT COUNT(*) AS n FROM comms_messages WHERE email_key = ?"), await one("SELECT COUNT(*) AS n FROM comms_contacts WHERE email_key = ?"), await one("SELECT COUNT(*) AS n FROM camp_people WHERE email_key = ?")];
    };
    expect((await call("POST", "/api/camp/desk/open-link", { token: token.planner })).status).toBe(403);
    expect((await call("GET", "/api/camp/desk", { token: token.planner })).json).not.toHaveProperty("openLink");
    expect((await host("GET", "")).json.openLink).toBe("");
    expect((await host("POST", "/open-link")).status).toBe(200);
    const link = (await host("GET", "")).json.openLink as string;
    const key = new URLSearchParams(new URL(link).hash.slice(1)).get("join")!;
    expect([new URL(link).pathname, new URL(link).search, key.length]).toEqual(["/camp", "", 32]);
    expect((await call("GET", "/api/camp/desk", { token: token.planner })).text).not.toContain(key);

    const jar: Jar = {};
    const joins = (email: string, j: Jar, name = "Ivo") => call("POST", "/api/camp/join", { jar: j, body: { key, name, email } });
    const [a, b, c] = [await joins("ivo@example.test", jar), await joins("gale@example.test", {}), await joins("ivo.typo@example.test", {})];
    expect([a.status, a.text]).toEqual([b.status, b.text]);
    expect([a.status, a.text]).toEqual([c.status, c.text]);
    const m = await lastMail("ivo@example.test", 1);
    expect(m.text).not.toMatch(/https?:|Ivo/);
    await lastMail("ivo.typo@example.test", 1);
    expect((await row("ivo@example.test"))[2], "on no list before the code").toBe(0);
    const code = /Your code is (\d{6})/.exec(m.text)![1];
    expect((await call("POST", "/api/camp/code/check", { jar, body: { code, name: "Ivo", email: "ivo@example.test" } })).status).toBe(200);
    expect((await call("GET", "/api/camp/me", { jar })).json).toMatchObject({ onList: true, me: { name: "Ivo", hasEmail: true } });
    expect((await host("GET", "")).json.people.find((p: any) => p.name === "Ivo")).toMatchObject({ group: "suggested", decision: "invite", invitedBy: "open-link" });
    expect((await call("GET", "/api/camp/me", { jar: gale })).text, "the other guests hear nothing of it").not.toMatch(new RegExp(`Ivo|${key}`));

    // They come back like any guest, and a typed address nobody proved leaves the record of emails after two days.
    const back: Jar = {};
    await call("POST", "/api/camp/code", { jar: back, body: { email: "ivo@example.test" } });
    expect((await call("POST", "/api/camp/code/check", { jar: back, body: { code: /Your code is (\d{6})/.exec((await lastMail("ivo@example.test", 2)).text)![1] } })).status).toBe(200);
    await pool!.query("UPDATE comms_messages SET created_at = DATE_SUB(created_at, INTERVAL 3 DAY) WHERE email_key LIKE 'ivo%'"); // module-review-ok: ages rows in the scratch schema this suite provisioned
    await sweepCamp(pool!);
    expect(await row("ivo.typo@example.test")).toEqual([0, 0, 0]);
    expect((await row("ivo@example.test"))[2]).toBe(1);

    expect((await host("DELETE", "/open-link")).status).toBe(200);
    expect((await joins("late@example.test", {})).json).toMatchObject({ code: "camp.joinClosed" });
    expect((await call("GET", "/api/camp/me", { jar })).status, "whoever came by it stays").toBe(200);
    const id = (await host("GET", "")).json.people.find((p: any) => p.name === "Ivo").id;
    expect((await host("DELETE", `/people/${id}`)).status).toBe(200);
    expect(await row("ivo@example.test"), "and leaves nothing behind").toEqual([0, 0, 0]);
    expect((await call("GET", "/api/camp/me", { jar })).status).toBe(401);
  });

  it("removing a guest leaves nothing of theirs in the village's record of its emails", async () => {
    const id = (await host("POST", "/people", { name: "Ivy Brook", email: "ivy@example.test", decision: "invite" })).json.id;
    expect((await host("POST", `/people/${id}/send`)).status).toBe(200);
    await call("POST", "/api/camp/code", { jar: {}, body: { email: "ivy@example.test" } });
    const code = await lastMail("ivy@example.test", 2);
    expect(code.subject).not.toMatch(/\d{6}/);
    const kept = async () => {
      const one = async (sql: string) => Number(((await pool!.query(sql, ["ivy@example.test"]))[0] as any)[0].n); // module-review-ok: reading back the scratch schema this suite provisioned
      return [await one("SELECT COUNT(*) AS n FROM comms_messages WHERE email_key = ?"), await one("SELECT COUNT(*) AS n FROM comms_contacts WHERE email_key = ?"), await one("SELECT COUNT(*) AS n FROM camp_people WHERE email_key = ?")];
    };
    expect(await kept(), "the control: both emails, the contact and the row are there").toEqual([2, 1, 1]);
    expect((await host("DELETE", `/people/${id}`)).status).toBe(200);
    expect(await kept()).toEqual([0, 0, 0]);
  });

  it("closes the moment a yes is taken back, and opens again with it", async () => {
    await host("PATCH", `/people/${ids.finn}`, { decision: "wait" });
    expect((await call("GET", "/api/camp/me", { jar: finn })).status).toBe(401);
    await host("PATCH", `/people/${ids.finn}`, { decision: "invite" });
    expect((await call("GET", "/api/camp/me", { jar: finn })).status).toBe(200);
  });

  it("puts nothing about the camp in the served page for a stranger", async () => {
    const page = await call("GET", "/camp");
    expect(page.status).toBe(200);
    expect(page.text).not.toMatch(new RegExp(`Fireside|Gale|${DAYS[0]}`));
  });

  it("turned off, every door is gone and nothing is lost", async () => {
    const life = (lifecycle: string) => call("PUT", "/api/admin/modules/camp/lifecycle", { token: token.founder, body: { lifecycle, examples: false } });
    expect((await life("off")).status).toBe(200);
    expect((await call("GET", "/api/camp/me", { jar: gale })).status).toBe(404);
    expect((await life("public")).status).toBe(200);
    expect((await call("GET", "/api/camp/me", { jar: gale })).json.me.rsvp.days).toEqual(DAYS.slice(1, 4));
  });
});
