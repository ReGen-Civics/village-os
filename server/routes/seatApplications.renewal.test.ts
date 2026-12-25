/**
 * SOMEBODY WHO HOLDS THE ROLE NOW IS ACCEPTED FOR IT AGAIN (23 Dec 2026; shared/renewalPay.ts), over real HTTP and a real schema.
 *
 * What is pinned:
 *   - WHAT THE QUESTION SAYS IS WHAT THE INVOICE LOSES: the invoice's own reader (`loadFrame`) counts the moon before and after an
 *     accepted renewal, and the difference is the number of days the question named, on whatever day of a moon this runs;
 *   - the accept door asks once, with nothing written, and goes on only when it is told to; the vote's door asks as well;
 *   - nobody new to a role is ever asked about, nor somebody whose invoices are in, whose role is not paid, whose pay route never
 *     carries an invoice, or whose agreement goes on with another role; nor anybody where End of Moon is off;
 *   - the row on a holder's board, the application's own page and the one reminder name the day while accepting would cost days, and say
 *     the usual once it would not.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hasCapability, type CapabilityCtx } from "../../shared/capabilities";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { INVOICING_ROUTES, termsCarryMoney } from "../../shared/moonRecap";
import type { RenewalRisk } from "../../shared/renewalPay";
import type { SeatCalendar } from "../../shared/seatTerms";
import { WAITING_COPY, WAITING_URL, type WaitingPayload } from "../../shared/waitingOnYou";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import type { LandingDeps, SubjectCloser } from "../lib/applyDue";
import { loadModuleSettings } from "../lib/modules";
import { loadFrame, moonOf } from "../lib/moonRecap";
import { createOrgRole } from "../lib/orgChart";
import type { NotifyInput } from "../lib/notify";
import { remindWaitingHolders } from "../lib/seatApplicationWaiting";
import { ensureRecap, insertInvoice } from "../repos/moonRecaps";
import { register } from "./seatApplications";

const DAY = 24 * 60 * 60 * 1000;
const A = "u-ana";
const B = "u-ben";
const PEOPLE: Record<string, { id: string; name: string }> = { [A]: { id: A, name: "Ana Quillfeather" }, [B]: { id: B, name: "Ben Hollowell" } };
/** XTS is the ISO code reserved for testing. */
const PAID = { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 4321000, per: "moon" } };
const UNPAID = { v: 1, pay: { kind: "honorary" } };
const CALENDAR: SeatCalendar = { seasons: [{ id: "s-now", startsOn: "2026-01-01", endsOn: "2029-12-31" }], currentSeasonId: "s-now", timezone: "UTC" };

const configured = testDbConfigured();
if (!configured) console.warn("[seatApplications.renewal] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("a renewal, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let viewer = A;
  let n = 0;
  const notices: NotifyInput[] = [];
  const presses = new Map<string, number>();
  const closers: Record<string, SubjectCloser> = {};
  const q = async (sql: string, args: unknown[] = []) => (await pool.query<any[]>(sql, args))[0]; // module-review-ok: fixtures and reads on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const p of Object.values(PEOPLE)) await q("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [p.id, p.name, `${p.id}@example.test`]);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('rc-orchard', 'Orchard Circle', '[]', 0)");
    const ctxOf = () => ({ stageIndex: 2, stageIndexOf: (id: string) => ["visitor", "guest", "member"].indexOf(id), roleCapabilities: [], villageHeld: [], isAdmin: false }) as unknown as CapabilityCtx;
    const app = express();
    app.use(express.json());
    register(app, {
      authedUser: async () => ({ ...PEOPLE[viewer], tokenVersion: 0, prefs: { identityConfirmedAt: { at: Date.now(), v: 0 } } }),
      capabilityCtx: async () => ctxOf(),
      guardCapability: async (_req: any, res: any, cap: any) => (hasCapability(cap, ctxOf()) ? true : (res.status(401).json({ error: "auth_required" }), false)),
      getPool: () => pool,
      notify: async (i: NotifyInput) => void notices.push(i),
      notifyAdmins: async () => {},
      overLimit: async (key: string, max: number) => {
        presses.set(key, (presses.get(key) ?? 0) + 1);
        return presses.get(key)! > max;
      },
      members: { byId: async (id: string) => PEOPLE[id] ?? null, all: async () => Object.values(PEOPLE) } as any,
      firstName: (x: string) => String(x ?? "").split(" ")[0] ?? "",
      liveHoldersOf: async () => [B],
      rolesCarrying: () => [{ id: "role-stewards", name: "Stewards" }],
      loadRoleHolders: () => [{ roleId: "role-stewards", userId: B }],
      roleBallotSetup: async () => ({ method: "majority", dials: { unityPct: 50, quorumPct: 0 }, snapshot: { mode: "equal", token: null }, tokenProblem: null, electorate: [A, B].map((userId) => ({ userId, weight: 1 })), durationDays: 7 }),
      seatCalendar: () => CALENDAR,
      lapse: () => ({ currentSeasonId: "s-now", cadence: "season_turn" }),
      landingDeps: () => ({ pool, vetoHours: () => 72, consentNoticeHours: () => 0, nextBoundaryAfter: (after: Date) => after, closerFor: (t: string) => closers[t] }) as unknown as LandingDeps,
      closers,
    } as any);
    server = http.createServer(app);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((done) => server?.close(() => done()));
    await pool?.end();
    await db?.drop();
  });

  const endOfMoon = async (lifecycle: "members" | "off") => {
    await q("INSERT INTO module_settings (module_id, lifecycle) VALUES ('moon-review', ?) ON DUPLICATE KEY UPDATE lifecycle = VALUES(lifecycle)", [lifecycle]); // module-review-ok: switching End of Moon on and off in the scratch schema this suite provisioned
    await loadModuleSettings(pool);
  };
  beforeEach(async () => {
    await endOfMoon("members");
    await q("DELETE FROM moon_invoices");
    await q("DELETE FROM member_pay_routes");
    notices.length = 0;
    presses.clear();
  });
  afterEach(() => void vi.useRealTimers());

  const call = async (who: string, method: string, url: string, body?: unknown) => {
    viewer = who;
    const res = await fetch(`${base}${url}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); // module-review-ok: this suite's own loopback server
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text || "{}") as any };
  };
  const seat = async (name: string) => createOrgRole(pool, { id: `rseat-${(n += 1)}`, name, seats: 1, circleId: "rc-orchard" });
  const apply = async (seatIds: string[], terms: unknown = PAID): Promise<string> => {
    const r = await call(A, "POST", "/api/governance/role-applications", { seatIds, deliverables: "The orchard is pruned by the season's end.", fitStatement: "I kept it all last season.", seatSettings: terms });
    expect(r.status, r.text).toBe(201);
    return r.body.id;
  };
  const accept = (id: string, body: unknown = {}) => call(B, "POST", `/api/governance/role-applications/${id}/adopt`, body);
  /** Ana holds these roles on an agreement in force, and has since well before last moon began. */
  const holds = async (seatIds: string[], terms: unknown = PAID): Promise<string> => {
    const id = await apply(seatIds, terms);
    const r = await accept(id);
    expect(r.status, r.text).toBe(200);
    expect(r.body.seated, r.text).toBe(seatIds.length);
    await q("UPDATE org_role_assignments SET started_at = started_at - INTERVAL 75 DAY WHERE application_id = ?", [id]);
    return id;
  };
  const statusOf = async (id: string) => (await q("SELECT status FROM seat_applications WHERE id = ?", [id]))[0].status as string;
  const liveOn = async (id: string) => Number((await q("SELECT COUNT(*) AS n FROM org_role_assignments WHERE application_id = ? AND ended_at IS NULL", [id]))[0].n);

  /** The moon open today and the one before it. */
  const moons = () => {
    const open = LUNAR_CLOCK.boundsFor(new Date(new Date().toISOString().slice(0, 10) + "T23:59:00Z"));
    return { open: moonOf(open, "UTC"), before: moonOf(LUNAR_CLOCK.boundsFor(new Date(open.startsAt.getTime() - 1000)), "UTC") };
  };
  /** Ana's invoice for a moon is with the village. */
  const sendInvoice = async (cycleId: string, userId = A) => {
    const recap = await ensureRecap(pool, { id: `mr-${String(n += 1).padStart(16, "0")}`, userId, cycleId, seasonId: null });
    await insertInvoice(pool, {
      id: `mv-${String(n += 1).padStart(16, "0")}`, recapId: recap.id, userId, cycleId, payerKey: "test", revision: 1, billRefSeq: n, memberNumber: `T-${n}`,
      currency: "XTS", totalMinor: 1, linesJson: "[]", fromJson: "{}", attestationJson: "{}", externalInvoiceKey: null, voidOf: null,
    });
  };

  it("WHAT THE QUESTION SAYS IS WHAT THE INVOICE LOSES", async () => {
    const role = await seat("Orchard Keeper");
    await holds([role]);
    const { open, before } = moons();
    // Last moon's invoice is in, so only this moon is at stake.
    await sendInvoice(before.bounds.id);
    const counted = async () => (await loadFrame(pool, A, open, { timeZone: "UTC", seasons: [] })).terms.filter((t) => t.roleIds.includes(role) && termsCarryMoney([t])).reduce((sum, t) => sum + t.daysHeld, 0);
    const whole = await counted();
    expect(whole).toBe(open.days.days);

    const id = await apply([role]);
    const asked = await accept(id);
    const named = asked.status === 409 ? (asked.body.renewal as RenewalRisk).days : 0;
    if (asked.status === 409) expect((await accept(id, { confirmRenewal: true })).status).toBe(200);
    expect(await liveOn(id)).toBe(1);
    // On the first day of a moon nothing is lost and nothing is asked; on every other day the two agree.
    expect(whole - (await counted())).toBe(named);
  });

  it("asks before anything is written, once, and goes on when the holder says so", async () => {
    const role = await seat("Gate Keeper");
    const old = await holds([role]);
    const id = await apply([role]);
    const asked = await accept(id);
    expect([asked.status, asked.body.error]).toEqual([409, "renewal_leaves_days_off"]);
    expect(asked.body.message).toMatch(/^Ana holds this role now\. Accepting ends the present agreement today, and Ana's invoice for /);
    // A page opened before it could ask draws this sentence alone, so it ends with the way on.
    expect(asked.body.message).toMatch(/ Reload this page to accept anyway\.$/);
    expect(asked.body.renewal).toMatchObject({ name: "Ana", roles: ["Gate Keeper"], only: true, today: true, vote: false });
    expect([await statusOf(id), await liveOn(old), await liveOn(id)]).toEqual(["awaiting-holder", 1, 0]);

    const on = await accept(id, { confirmRenewal: true });
    expect([on.status, on.body.status], on.text).toEqual([200, "adopted"]);
    expect([await liveOn(old), await liveOn(id)]).toEqual([0, 1]);
  });

  it("is never about somebody new to the role, an unpaid one, invoices already in, a route with none, or a village without End of Moon", async () => {
    // New to the role: accepted at once.
    expect((await accept(await apply([await seat("Water Keeper")]))).status).toBe(200);

    const honorary = await seat("Song Keeper");
    await holds([honorary], UNPAID);
    expect((await accept(await apply([honorary], PAID))).status, "no pay in the present agreement").toBe(200);

    const role = await seat("Seed Keeper");
    await holds([role]);
    const id = await apply([role]);
    expect((await accept(id)).status, "control: this one is asked about").toBe(409);
    // Somebody paid outside the invoices is never asked about; one who has not chosen a route yet is.
    await q("INSERT INTO member_pay_routes (user_id, route) VALUES (?, 'local_employee')", [A]);
    expect(INVOICING_ROUTES).not.toContain("local_employee");
    await endOfMoon("members");
    const board = async () => ((await call(B, "GET", WAITING_URL)).body as WaitingPayload).applications.find((a) => a.id === id);
    expect((await board())?.renewal, "an employee").toBeUndefined();
    await q("DELETE FROM member_pay_routes");
    expect((await board())?.renewal, "control").toBeTruthy();
    await endOfMoon("off");
    expect((await board())?.renewal, "End of Moon is off").toBeUndefined();
    await endOfMoon("members");
    const { open, before } = moons();
    await sendInvoice(before.bounds.id);
    await sendInvoice(open.bounds.id);
    const done = await accept(id);
    expect([done.status, done.body.status], done.text).toEqual([200, "adopted"]);
  });

  it("a whole season's renewals fit in one sitting: ten presses on each application, never ten for all of them", async () => {
    const some = (i: number) => `sa-${String(i).padStart(16, "0")}`;
    // No application has these ids, so each press that is let through answers 404.
    for (let i = 1; i <= 30; i += 1) expect((await accept(some(i))).status, `application ${i}`).toBe(404);
    for (let i = 0; i < 9; i += 1) expect((await accept(some(1))).status).toBe(404);
    expect((await accept(some(1))).status, "the eleventh on one").toBe(429);
  });

  it("an agreement that goes on with another role loses nothing, so renewing one of the two is not asked about", async () => {
    const [one, two] = [await seat("Path Keeper"), await seat("Fire Keeper")];
    const both = await holds([one, two]);
    const r = await accept(await apply([one]));
    expect(r.status, r.text).toBe(200);
    expect(await liveOn(both)).toBe(1);
  });

  it("the vote's door asks for the day the vote takes effect, and opens it when told to", async () => {
    const role = await seat("Story Keeper");
    await holds([role]);
    const id = await apply([role]);
    // A day in the middle of a moon to come, so the vote below takes effect inside it whatever today is.
    const open = LUNAR_CLOCK.boundsFor(new Date("2028-06-10T00:00:00Z"));
    vi.useFakeTimers({ toFake: ["Date"], now: open.startsAt.getTime() + 8 * DAY });
    const toVillage = (body: unknown) => call(B, "POST", `/api/governance/role-applications/${id}/put-to-village`, body);
    const asked = await toVillage({});
    expect([asked.status, asked.body.renewal?.vote], asked.text).toEqual([409, true]);
    expect(asked.body.message).toMatch(/If the village says yes, the present agreement ends on \d+ \w+ at the earliest.*Wait until that invoice is in and approved \(due by \d+ \w+\)\. Reload this page to put it to the village anyway\.$/);
    expect(await statusOf(id)).toBe("awaiting-holder");
    const on = await toVillage({ confirmRenewal: true });
    expect([on.status, on.body.status], on.text).toEqual([200, "voting"]);
  });

  it("the board and the one reminder name the day while accepting would cost days, and say the usual once it would not", async () => {
    const role = await seat("Bridge Keeper");
    await holds([role]);
    const id = await apply([role]);
    const rows = async () => ((await call(B, "GET", WAITING_URL)).body as WaitingPayload).applications;
    const risk = (await rows()).find((a) => a.id === id)?.renewal;
    expect(risk).toMatchObject({ name: "Ana", only: true });
    // Its page says the same line, to whoever may accept it and to nobody else.
    const onPage = async (who: string) => (await call(who, "GET", `/api/governance/role-applications/${id}`)).body.application.renewal;
    expect([await onPage(B), await onPage(A)]).toEqual([risk, undefined]);

    await q("UPDATE seat_applications SET created_at = created_at - INTERVAL 60 HOUR WHERE id = ?", [id]);
    const remind = async () => {
      notices.length = 0;
      await remindWaitingHolders({ pool, notify: async (i) => void notices.push(i), liveHoldersOf: async () => [B], calendar: () => CALENDAR });
      return notices.filter((x) => x.link === `/role-applications/${id}`);
    };
    const [wait, ...more] = await remind();
    expect(more).toEqual([]);
    expect([wait.dedupeKey, wait.title, wait.words?.key]).toEqual([`sa:${id}:remind:${B}`, "Wait for the invoice from Ana to be approved before you accept", "waiting.renewal"]);
    expect(wait.body).toContain(`due by ${risk!.dueOn}`);
    expect(wait.body).not.toMatch(/align for the village/);

    // Her invoices are in: nothing is at stake, and both say the usual. The key is the same, so whoever was told to wait hears nothing more.
    const { open, before } = moons();
    await sendInvoice(before.bounds.id);
    await sendInvoice(open.bounds.id);
    expect([(await rows()).find((a) => a.id === id)?.renewal, await onPage(B)]).toEqual([undefined, undefined]);
    const [usual] = await remind();
    expect([usual.dedupeKey, usual.body]).toEqual([wait.dedupeKey, WAITING_COPY.reminderBody]);
  });
});
