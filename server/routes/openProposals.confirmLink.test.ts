/**
 * THE LINK IN THE CONFIRMATION EMAIL, PRESSED MORE THAN ONCE, over real HTTP and the scratch schema.
 *
 * Somebody confirms on a phone, on a weak connection. The proposal is confirmed and our answer is lost on the way back, so
 * the page, or the person, presses again. What this suite holds:
 *   - two presses at the same moment confirm once, write once and mail once, and both are told it is confirmed;
 *   - a used link leads to the proposal as the emailed status link does, and gives nothing more than that letter gave;
 *   - for a proposal that was withdrawn or erased it says so, and shows nothing of it;
 *   - a link past its time that nobody used is still refused, in words that say what to do next;
 *   - "it is in your profile" is said only when the profile on this device shows it, and "we emailed you this link" only
 *     when the letter went;
 *   - the press that confirms proves the address for the device that came in with it, and for no other device.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { emailKeyOf } from "../../shared/comms/address";
import { OPEN_CONFIRM_HOURS, OPEN_WORDS } from "../../shared/openProposals";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { escapeHtml } from "../lib/comms/mailer";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { retryOwedConfirmations } from "../lib/openProposalKept";
import { readOpenProposal } from "../repos/openProposals";
import { withdrawByApplicant } from "../repos/portalVisitors";
import { usersRepo } from "../repos/users";
import { register as registerEntrance } from "./entrance";
import { register } from "./openProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[openProposals.confirmLink] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ORIGIN = "https://village.example.test";
const NEXT = { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01", endsOn: "2099-03-20", goals: [] };
const NOW_SEASON = { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01", endsOn: "2098-12-31" };
const HOUR = 60 * 60_000;

describe.skipIf(!configured)("the link in the confirmation email, pressed more than once", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let gate = "";
  const state = {
    sent: [] as OutgoingEmail[],
    /** What the mail door answers, by the letter's origin; anything not named goes. */
    refuses: {} as Record<string, PostResult>,
    told: [] as string[],
    viewer: null as string | null,
    clock: null as Date | null,
  };
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-land', 'Land Circle', '[]', 0)");
    gate = await createOrgRole(pool, { id: "opl-role-gate", name: "Gate Keeper", seats: 9, circleId: "c-land", aim: "Open the gate at dawn." });
    // Somebody in the role's circle, so confirming asks them, once.
    const users = usersRepo(pool);
    await users.add({ id: "u-opl-ana", name: "Ana Seated", email: "ana.seated@example.test", passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
    await seatHolder(pool, gate, { userId: "u-opl-ana", seasonId: "s-now", termEndsAt: new Date("2036-12-01T00:00:00Z") } as any);
    const app = express();
    app.use(express.json());
    // The village's entrance, open to everybody here: it only remembers which address a device came in with.
    const entrance = registerEntrance(app, {
      getPool: () => pool,
      authedUser: async () => null,
      boolVar: () => false,
      stringVar: () => "",
      numberVar: () => 0,
      turnstileSecret: () => "",
      secret: "test-secret-for-the-confirm-link-suite", // module-review-ok: a test fixture key for the HMAC, never a real credential
      clientIp: () => "203.0.113.9",
      overLimit: async () => false,
      guardCapability: async () => false,
      brevo: { apiKey: () => "", listId: () => 0 },
      isAgent: async () => false,
      passToken: () => "",
      mail: { ready: () => true, sendEmail: async () => ({ sent: true }), escapeHtml, projectName: () => "Test Village", origin: () => ORIGIN },
      roleNames: async () => new Map([[gate, "Gate Keeper"]]),
      accounts: { byEmail: async () => null },
      mailLookup: { resolveMx: async () => [{ exchange: "mx" }], resolve4: async () => [] },
    } as any);
    register(app, {
      getPool: () => pool,
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      guardCapability: async (_req: any, res: any) => {
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      authedUser: async () => (state.viewer ? await users.byId(state.viewer) : null),
      commsPostOffice: { getPool: () => pool },
      deploymentOrigin: () => ORIGIN,
      projectName: () => "Test Village",
      escapeHtml,
      seasonState: () => ({ current: NOW_SEASON, seasons: [NOW_SEASON, NEXT], timezone: "UTC" }),
      postEmail: async (email: OutgoingEmail) => {
        state.sent.push(email);
        // The provider takes a moment, as it does: long enough for a second press to arrive meanwhile.
        await new Promise((r) => setTimeout(r, 40));
        return state.refuses[email.origin ?? ""] ?? ({ status: "sent", messageId: "m-1" } as PostResult);
      },
      governanceLifecycle: () => "public",
      now: () => state.clock ?? new Date(),
      notify: async (n: any) => {
        state.told.push(String(n.dedupeKey));
        return { fresh: true };
      },
      notifyAdmins: async (_type: string, _title: string, key: string) => {
        state.told.push(key);
      },
      members: users,
      liveHoldersOf: async () => [],
      rolesCarrying: () => [],
      loadRoleHolders: () => [],
      seatCalendar: () => ({ seasons: [NOW_SEASON, NEXT], currentSeasonId: "s-now", timezone: "UTC" }),
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      stageOf: async () => "guest",
      recordStageEvent: async () => undefined,
      // The entrance's answer: the address this device proved, by a header where the test says so, else by its cookie.
      verifiedAddress: async (req: any) => (typeof req.headers["x-proved"] === "string" ? req.headers["x-proved"] : entrance.verifiedAddress(req)),
      provedByLink: (req: any, email: string) => entrance.provedByLink(req, email),
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    state.sent.length = 0;
    state.told.length = 0;
    state.refuses = {};
    state.viewer = null;
    state.clock = null;
  });

  const call = async (method: string, path: string, body?: unknown, proved?: string, cookie?: string) => {
    const res = await fetch(`${base}${path}`, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(proved ? { "x-proved": proved } : {}), ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any, cookie: res.headers.getSetCookie().find((c) => c.startsWith("vos_portal="))?.split(";")[0] };
  };
  const press = (token: string, proved?: string, cookie?: string) => call("POST", "/api/open-proposals/confirm", { token }, proved, cookie);
  /** A device that came in at the entrance and typed this address, with no code yet: its cookie. */
  const enter = async (email: string) => {
    const r = await call("POST", "/api/entrance", { name: "Rowan Field", email, website: "", shownAt: Date.now() - 10_000, consentWords: "words" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.cookie as string;
  };
  const profileOn = (cookie: string) => call("GET", "/api/visitor/me", undefined, undefined, cookie);
  const tokenIn = (mail: OutgoingEmail) => new URL(/https?:\/\/\S+confirm\?token=\S+/.exec(mail.text ?? "")?.[0] ?? "http://x").searchParams.get("token") as string;
  /** A proposal sent from an address of its own, and the link its email carried. */
  let n = 0;
  const send = async (name: string) => {
    const email = `${name}.${(n += 1)}@example.test`;
    const r = await call("POST", "/api/open-proposals", { name: "Rowan Field", email, roles: [{ roleId: gate, note: "I open gates for a living." }], why: "I live up the road.", aim: "The gate opens at dawn." });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mail = state.sent.find((m) => m.to.email === email && m.origin === "open_proposal.confirm") as OutgoingEmail;
    return { email, id: mail.idempotencyKey.split(":")[1], token: tokenIn(mail) };
  };
  /** The letters with the link to their own page, to one address. */
  const pageLetters = (email: string) => state.sent.filter((m) => m.origin === "open_proposal.status" && m.to.email === email);
  const pageOf = (statusPath: string) => call("GET", `/api${statusPath}`);
  const steps = async (id: string) => (await q("SELECT kind FROM application_steps WHERE application_ref = ? ORDER BY kind", [id])).map((r: any) => String(r.kind));

  it("three presses at the same moment confirm once, write once, tell once and mail once, and all of them are told it is confirmed", async () => {
    const { id, email, token } = await send("together");
    state.told.length = 0;
    const answers = await Promise.all([press(token), press(token), press(token)]);
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    expect(answers.every((a) => a.body.confirmed === true)).toBe(true);
    // One of them did the work; the others were told it is done.
    expect(answers.filter((a) => !a.body.already)).toHaveLength(1);
    expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
    expect((await steps(id)).filter((k) => k === "confirmed")).toHaveLength(1);
    expect(pageLetters(email)).toHaveLength(1);
    // The one person in the role's circle hears it once, and nobody hears anything twice.
    expect(state.told.filter((key) => key.includes(id) && key.endsWith(":u-opl-ana"))).toHaveLength(1);
    expect(new Set(state.told).size).toBe(state.told.length);
  });

  it("an answer lost on the way: the next press leads to the proposal as its letter does, and gives nothing more", async () => {
    const { id, email, token } = await send("lost");
    await press(token); // its answer never reached the phone
    const letters = state.sent.length;
    const told = state.told.length;
    const again = await press(token);
    expect(again.status).toBe(200);
    expect(Object.keys(again.body).sort()).toEqual(["already", "confirmed", "locale", "message", "statusPath"]);
    expect(again.body).toMatchObject({ confirmed: true, already: true, locale: "en" });
    // It opens the page the letter opens, and that page shows the same thing.
    const byLetter = new URL(/https?:\/\/\S+\/application-status\/\S+/.exec(pageLetters(email)[0].text ?? "")?.[0] ?? "http://x");
    const fromLetter = await pageOf(`${byLetter.pathname}${byLetter.search}`);
    const fromLink = await pageOf(again.body.statusPath);
    expect(fromLink.status).toBe(200);
    expect(fromLink.body).toEqual(fromLetter.body);
    expect(again.body.statusPath).toContain(`/application-status/${id}?token=`);
    // Nothing went out and nobody heard a second time.
    expect(state.sent).toHaveLength(letters);
    expect(state.told).toHaveLength(told);
    // A day later, when they go back to the email to find their way, it still does.
    state.clock = new Date(Date.now() + (OPEN_CONFIRM_HOURS + 24) * HOUR);
    expect((await press(token)).body).toMatchObject({ already: true, statusPath: expect.stringContaining(id) });
  });

  it("a used link leads to the proposal for as long as the link in that day's letter works, and never longer", async () => {
    const { statusLinkDays } = await import("../lib/applicantUpdates");
    const { id, token } = await send("much-later");
    expect((await press(token)).body.already).toBeUndefined();
    const confirmed = (await readOpenProposal(pool, id))!.confirmedAt!.getTime();
    const DAY = 24 * HOUR;
    /** When the way in this answer gives stops working, by the link itself. */
    const ends = (body: any) => JSON.parse(Buffer.from(new URL(`${ORIGIN}${body.statusPath}`).searchParams.get("token")!.split(".")[0], "base64url").toString("utf8")).e * 1000;
    // On its last day it still leads there, and the way in it gives ends that same day, not another season later.
    state.clock = new Date(confirmed + statusLinkDays() * DAY - 6 * HOUR);
    const last = await press(token);
    expect(last.body).toMatchObject({ already: true, statusPath: expect.stringContaining(id) });
    expect(ends(last.body) - Date.now()).toBeLessThanOrEqual(6 * HOUR + 60_000);
    // A day on it opens nothing, shows nothing of the proposal, and says how to have a new one.
    state.clock = new Date(confirmed + (statusLinkDays() + 1) * DAY);
    const sent = state.sent.length;
    const after = await press(token);
    expect(after.status).toBe(410);
    expect(after.body).toEqual({ error: OPEN_WORDS.confirmUsed, code: "apply.confirmUsed" });
    expect(state.sent).toHaveLength(sent);
    expect((await readOpenProposal(pool, id))?.status).toBe("confirmed");
  });

  it("a withdrawn proposal's link says so and shows nothing of it, whether or not it was ever confirmed", async () => {
    const used = await send("withdrew");
    const first = await press(used.token);
    const token = new URL(`${ORIGIN}${first.body.statusPath}`).searchParams.get("token") as string;
    expect((await call("POST", `/api/application-status/${used.id}/withdraw?token=${encodeURIComponent(token)}`, {})).status).toBe(200);
    const never = await send("changed-my-mind");
    expect(await withdrawByApplicant(pool, never.id, emailKeyOf(never.email), new Date())).toBe(true);
    for (const one of [used, never]) {
      const r = await press(one.token);
      expect(r.status).toBe(410);
      expect(r.body).toEqual({ error: OPEN_WORDS.confirmWithdrawn, code: "apply.confirmWithdrawn" });
      expect(JSON.stringify(r.body)).not.toMatch(/op-|Gate Keeper|Rowan|token/);
      expect((await readOpenProposal(pool, one.id))?.status).toBe("withdrawn");
    }
  });

  it("an erased proposal's link says it is closed and cleared, and shows nothing of it", async () => {
    const { id, token } = await send("erased");
    const first = await press(token);
    const page = new URL(`${ORIGIN}${first.body.statusPath}`).searchParams.get("token") as string;
    expect((await call("POST", `/api/application-status/${id}/erase?token=${encodeURIComponent(page)}`, {})).status).toBe(200);
    const r = await press(token);
    expect(r.status).toBe(410);
    expect(r.body).toEqual({ error: OPEN_WORDS.confirmCleared, code: "apply.confirmCleared" });
  });

  it("a link past its time that nobody used is refused, confirms nothing, and says what to do next; so is one no proposal knows", async () => {
    const { id, token } = await send("too-late");
    state.clock = new Date(Date.now() + (OPEN_CONFIRM_HOURS + 1) * HOUR);
    const late = await press(token);
    expect(late.status).toBe(410);
    expect(late.body).toEqual({ error: OPEN_WORDS.confirmGone, code: "apply.confirmGone" });
    expect(late.body.error).toMatch(/has run out/);
    expect(late.body.error).toMatch(/send your proposal again and open the new link within 48 hours/);
    expect((await readOpenProposal(pool, id))?.status).toBe("unconfirmed");
    for (const unknown of ["nope", "", "x".repeat(101)]) expect((await press(unknown)).body.code, unknown).toBe("apply.confirmGone");
  });

  it("a proposal we kept because our email failed: its later link confirms the address, sends the page's letter once, and leads there again", async () => {
    state.refuses = { "open_proposal.confirm": { status: "failed", messageId: null } };
    const email = `kept.${(n += 1)}@example.test`;
    expect((await call("POST", "/api/open-proposals", { name: "Rowan Field", email, roles: [{ roleId: gate, note: "" }], why: "I live up the road.", aim: "The gate opens at dawn." })).body).toMatchObject({ kept: true });
    const id = state.sent.find((m) => m.to.email === email)!.idempotencyKey.split(":")[1];
    state.refuses = {};
    state.sent.length = 0;
    await retryOwedConfirmations({ getPool: () => pool, siteUrl: () => ORIGIN, projectName: () => "Test Village", escapeHtml, postEmail: async (m: OutgoingEmail) => (state.sent.push(m), { status: "sent", messageId: "m-2" } as PostResult) }, new Date());
    const token = tokenIn(state.sent.find((m) => m.to.email === email) as OutgoingEmail);
    // Past its 48 hours it says the proposal is here, and never to send it again.
    state.clock = new Date(Date.now() + (OPEN_CONFIRM_HOURS + 1) * HOUR);
    const late = await press(token);
    expect(late.status).toBe(410);
    expect(late.body).toEqual({ error: OPEN_WORDS.confirmLate, code: "apply.confirmLate" });
    state.clock = null;
    // Inside them, pressed twice at once: the address is confirmed once, and the letter goes once.
    const both = await Promise.all([press(token), press(token)]);
    for (const r of both) expect(r.body).toMatchObject({ confirmed: true, already: true, statusPath: expect.stringContaining(`/application-status/${id}?token=`) });
    expect(await readOpenProposal(pool, id)).toMatchObject({ status: "confirmed", addressUnconfirmed: null });
    expect(pageLetters(email)).toHaveLength(1);
    expect((await pageOf(both[0].body.statusPath)).status).toBe(200);
  });

  describe("what the page may promise", () => {
    it("the profile, only where this device's profile shows the proposal", async () => {
      const visitor = await send("visitor");
      // Another device, or one that proved another address: nothing is said about a profile.
      expect((await press(visitor.token)).body).not.toHaveProperty("inProfile");
      expect((await press(visitor.token, "somebody.else@example.test")).body).not.toHaveProperty("inProfile");
      expect((await press(visitor.token, emailKeyOf(visitor.email))).body).toMatchObject({ inProfile: true });

      // A member, by the account that owns the address: signed in as them, and as nobody else.
      const email = "robin.member@example.test";
      await usersRepo(pool).add({ id: "u-opl-robin", name: "Robin Member", email, passwordHash: "x", emailVerifiedAt: "2026-01-01T00:00:00.000Z", paths: [] } as any);
      const r = await call("POST", "/api/open-proposals", { name: "Robin Member", email, roles: [{ roleId: gate, note: "" }], why: "I live up the road.", aim: "The gate opens at dawn." });
      expect(r.body).toMatchObject({ sent: true });
      const token = tokenIn(state.sent.find((m) => m.to.email === email && m.origin === "open_proposal.confirm") as OutgoingEmail);
      const signedOut = await press(token);
      expect(signedOut.body).not.toHaveProperty("inProfile");
      // Their page is one press away all the same, by the link their letter carries.
      expect((await pageOf(signedOut.body.statusPath)).status).toBe(200);
      expect(pageLetters(email)[0].text).toContain(`${ORIGIN}${signedOut.body.statusPath}`);
      state.viewer = "u-opl-ana";
      expect((await press(token)).body).not.toHaveProperty("inProfile");
      state.viewer = "u-opl-robin";
      expect((await press(token)).body).toMatchObject({ inProfile: true });
    });

    it("the press that confirms proves the address for the device that came in with it: its profile shows the proposal, one press from its page", async () => {
      const { id, email, token } = await send("rowan");
      const mine = await enter(email);
      // Somebody typed the same address on another device: their entry is theirs, and this link says nothing about them.
      const another = await enter(email);
      expect((await profileOn(mine)).status).toBe(401);
      expect((await press(token, undefined, mine)).body).toMatchObject({ confirmed: true, inProfile: true });
      const { profile } = (await profileOn(mine)).body;
      expect(profile).toMatchObject({ email, applications: [{ id, status: "confirmed", open: true, roles: ["Gate Keeper"] }] });
      expect((await pageOf(`/application-status/${id}?token=${encodeURIComponent(profile.applications[0].statusToken)}`)).status).toBe(200);
      expect((await profileOn(another)).status).toBe(401);
    });

    it("nothing else proves it: an entry at another address, a device that never came in, or a link already used", async () => {
      const { email, token } = await send("ash");
      const elsewhere = await enter("somebody.else@example.test");
      const first = await press(token, undefined, elsewhere);
      expect(first.body).toMatchObject({ confirmed: true });
      expect(first.body).not.toHaveProperty("inProfile");
      // No link ever signs a device in: the answer sets no cookie.
      expect(first.cookie).toBeUndefined();
      expect((await profileOn(elsewhere)).status).toBe(401);
      const late = await enter(email);
      const again = await press(token, undefined, late);
      expect(again.body).toMatchObject({ confirmed: true, already: true });
      expect(again.body).not.toHaveProperty("inProfile");
      expect((await profileOn(late)).status).toBe(401);
    });

    it("\"we emailed you this link\", only when the letter went", async () => {
      const went = await send("letter-went");
      expect((await press(went.token)).body).not.toHaveProperty("emailed");
      state.refuses = { "open_proposal.status": { status: "failed", messageId: null } };
      const stayed = await send("letter-stayed");
      expect((await press(stayed.token)).body).toMatchObject({ confirmed: true, emailed: false, statusPath: expect.stringContaining(stayed.id) });
    });

    it("\"Received\" says the proposal is here", async () => {
      const { token } = await send("received");
      const { steps: path } = (await press(token)).body;
      expect(path[0]).toEqual({ key: "received", name: "Received", when: "Your proposal has reached us." });
    });
  });
});
