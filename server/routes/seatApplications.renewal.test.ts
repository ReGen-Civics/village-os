/**
 * SOMEBODY WHO HOLDS THE ROLE NOW IS ACCEPTED FOR IT AGAIN (23 Dec 2026; shared/renewalPay.ts), over real HTTP and a real schema.
 *
 * What is pinned:
 *   - WHAT THE QUESTION SAYS IS WHAT THE INVOICE LOSES: the invoice's own reader (`loadFrame`) counts the moon before and after an
 *     accepted renewal, and the difference is the number of days the question named, on whatever day of a moon this runs;
 *   - the same for an invoice SENT AND NOT APPROVED (24 Dec 2026) that is sent back after the change and sent again: sent, returned and
 *     sent again by the functions My moon and the review queue call, and read off the invoice itself;
 *   - the accept door asks once, with nothing written, and goes on only when it is told to; the vote's door asks as well;
 *   - nobody new to a role is ever asked about, nor somebody whose invoices are approved, whose role is not paid, whose pay route never
 *     carries an invoice, or whose agreement goes on with another role; nor anybody where End of Moon is off;
 *   - nobody is told to wait for an approval that would never come;
 *   - the row on a holder's board, the application's own page and the one reminder name the day while accepting would cost days, and say
 *     the usual once it would not.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hasCapability, type CapabilityCtx } from "../../shared/capabilities";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { INVOICING_ROUTES, SEND_REFUSALS, termsCarryMoney } from "../../shared/moonRecap";
import type { RenewalRisk } from "../../shared/renewalPay";
import type { SeatCalendar } from "../../shared/seatTerms";
import { WAITING_COPY, WAITING_URL, type WaitingPayload } from "../../shared/waitingOnYou";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import type { LandingDeps, SubjectCloser } from "../lib/applyDue";
import { loadModuleSettings } from "../lib/modules";
import { loadFrame, moonOf, sendRecap, type Moon } from "../lib/moonRecap";
import { returnToMember, sendInvoice } from "../lib/moonReview";
import { createOrgRole } from "../lib/orgChart";
import type { NotifyInput } from "../lib/notify";
import { remindWaitingHolders } from "../lib/seatApplicationWaiting";
import { ensureRecap, insertInvoice, setInvoiceStatus } from "../repos/moonRecaps";
import { register } from "./seatApplications";

const DAY = 24 * 60 * 60 * 1000;
const A = "u-ana";
const B = "u-ben";
const PEOPLE: Record<string, { id: string; name: string }> = { [A]: { id: A, name: "Ana Quillfeather" }, [B]: { id: B, name: "Ben Hollowell" } };
/** XTS is the ISO code reserved for testing. */
const PAID = { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 4321000, per: "moon" } };
const UNPAID = { v: 1, pay: { kind: "honorary" } };
const CALENDAR: SeatCalendar = { seasons: [{ id: "s-now", startsOn: "2026-01-01", endsOn: "2029-12-31" }], currentSeasonId: "s-now", timezone: "UTC" };
/** Who this village pays through and what it asks beside an invoice, all invented. */
const PAYERS = {
  payers: [{
    key: "holding", legalName: "Example Holding Company", address: "1 Example Road", taxId: null, country: "US", currencies: ["XTS"],
    invoiceTo: "invoices@example.test", invoiceCc: [], invoicing: true, routes: ["abroad"],
    authority: { kind: "none", date: null, routes: [], monthlyCeilingMinor: null, ceilingCurrency: null, filedWhere: null }, queueNote: null,
  }],
};
const REVIEW = { hostCountry: { code: "XX", name: "Hostland" }, pilotAck: { text: "This is a pilot.", version: "v1" }, taxForms: [], taxFormRoutes: [], holds: [] };
const ATTEST = { workCountries: ["US"], daysInHostCountry: 0, statusUnchanged: true, servedAbroad: null, visitorEntryWork: false };
/** The four keys an invoice is approved with (`approvalDecision`, shared/moonRecap.ts). */
const REVIEW_KEYS = ["moon.approve", "cash.pay", "moon.approve_alone", "moon.approve_own"];

const configured = testDbConfigured();
if (!configured) console.warn("[seatApplications.renewal] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("a renewal, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  let viewer = A;
  let n = 0;
  /** Who holds each of the review's keys, where a test says so. Ben holds every key otherwise. */
  let reviewers: Record<string, string[]> | null = null;
  const holdersOf = async (key: string) => (reviewers && REVIEW_KEYS.includes(key) ? reviewers[key] ?? [] : [B]);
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
      liveHoldersOf: holdersOf,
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
    for (const table of ["moon_invoices", "moon_recap_items", "moon_recaps", "member_pay_routes"]) await q(`DELETE FROM \`${table}\``);
    reviewers = null;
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
  /** Somebody's invoice for a moon is with the village: `waiting` for its approval, or approved. */
  const invoice = async (cycleId: string, status: "waiting" | "approved", userId = A): Promise<string> => {
    const recap = await ensureRecap(pool, { id: `mr-${String(n += 1).padStart(16, "0")}`, userId, cycleId, seasonId: null });
    const id = `mv-${String(n += 1).padStart(16, "0")}`;
    await insertInvoice(pool, {
      id, recapId: recap.id, userId, cycleId, payerKey: "test", revision: 1, billRefSeq: n, memberNumber: `T-${n}`,
      currency: "XTS", totalMinor: 1, linesJson: "[]", fromJson: "{}", attestationJson: "{}", externalInvoiceKey: null, voidOf: null,
    });
    // The database stamps a send by its own clock, and one test below stands in another year.
    await q("UPDATE moon_invoices SET sent_at = ? WHERE id = ?", [new Date(), id]);
    if (status === "approved") await setInvoiceStatus(pool, id, ["waiting"], "approved");
    return id;
  };

  it("WHAT THE QUESTION SAYS IS WHAT THE INVOICE LOSES", async () => {
    const role = await seat("Orchard Keeper");
    await holds([role]);
    const { open, before } = moons();
    // Last moon's invoice is approved, so only this moon is at stake.
    await invoice(before.bounds.id, "approved");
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

  /**
   * Ana's End of Moon by the functions My moon and the review queue call. `send` answers how many paid days of the role are on the
   * invoice the village then holds; `sendBack` is Ben's note on it.
   */
  const endOfMoonOf = async (role: string) => {
    await q("INSERT INTO app_config (config_key, value) VALUES ('payers', ?), ('moon-review-settings', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [JSON.stringify(PAYERS), JSON.stringify(REVIEW)]); // module-review-ok: who this village pays through, in the scratch schema this suite provisioned
    await q("INSERT INTO member_pay_routes (user_id, route, payer_key, legal_name, address, tax_form_kind, invoice_seq, confirmed_at, confirmed_by) VALUES (?, 'abroad', 'holding', 'Ana Quillfeather', '2 Example Lane', 'none', 0, UTC_TIMESTAMP(), ?)", [A, B]);
    const recapOf = new Map<Moon, string>();
    const frame = (moon: Moon) => loadFrame(pool, A, moon, { timeZone: "UTC", seasons: [] });
    return {
      send: async (moon: Moon): Promise<number> => {
        const recap = await sendRecap(pool, A, moon, await frame(moon), {}, { tensionDeps: {} as never, recordEvent: async () => undefined });
        if (!recap.ok) throw new Error(recap.error);
        recapOf.set(moon, recap.value.recap.id);
        const sent = await sendInvoice(pool, A, moon, await frame(moon), { attestation: ATTEST, pilotAckVersion: "v1", memberNumber: `OWN-${(n += 1)}` }, { notify: async () => undefined, keyHolders: holdersOf });
        if (!sent.ok) {
          // With no paid day left on it there is no invoice to send at all.
          expect(sent.error).toBe(SEND_REFUSALS.noPayableLine);
          return 0;
        }
        return sent.value.invoice.lines.filter((l) => l.kind === "pay" && l.roleIds.includes(role)).reduce((days, l) => days + l.daysHeld, 0);
      },
      sendBack: async (moon: Moon) =>
        expect(await returnToMember(pool, B, recapOf.get(moon)!, { stage: "work", note: "Say which trees were pruned." }, { keyHolders: holdersOf, notify: async () => undefined })).toMatchObject({ ok: true }),
    };
  };
  const firstDayOfAMoon = () => moons().open.days.firstDay === new Date().toISOString().slice(0, 10);

  it.each(["last moon's", "this moon's"])("WHAT IT SAYS OF AN INVOICE SENT AND NOT APPROVED IS WHAT THAT INVOICE LOSES WHEN IT COMES BACK AFTER THE CHANGE: %s", async (which) => {
    const role = await seat(`Well Keeper of ${which}`);
    await holds([role]);
    const { open, before } = moons();
    const [moon, other]: [Moon, Moon] = which === "last moon's" ? [before, open] : [open, before];
    // The other moon's is approved, so only this one is at stake.
    await invoice(other.bounds.id, "approved");
    const ana = await endOfMoonOf(role);
    const whole = await ana.send(moon);
    expect(whole).toBe(moon.days.days);
    // CONTROL: sent back while the present agreement stands, it has every one of its days again.
    await ana.sendBack(moon);
    expect(await ana.send(moon)).toBe(whole);

    const id = await apply([role]);
    const asked = await accept(id);
    const risk = asked.body.renewal as RenewalRisk | undefined;
    // Last moon is over, so it is asked about on any day. This moon has nothing to lose on its own first day alone.
    expect(!!risk, asked.text).toBe(which === "last moon's" || !firstDayOfAMoon());
    if (risk) {
      expect([asked.status, risk.sent, risk.moon.firstDay, risk.also]).toEqual([409, true, moon.days.firstDay, undefined]);
      expect(asked.body.message).toMatch(/ is sent and not approved yet\. Accepting ends the present agreement today, and if that invoice is sent back, .* could(?: not)? be on it again\. Wait until it is approved, then accept by \d+ \w+, and no day is lost\. Reload this page to accept anyway\.$/);
      expect((await accept(id, { confirmRenewal: true })).status).toBe(200);
    }
    expect(await liveOn(id)).toBe(1);

    await ana.sendBack(moon);
    expect(whole - (await ana.send(moon))).toBe(risk?.days ?? 0);
  });

  it("AND WITH THIS MOON'S NOT SENT EITHER, the usual days after a new moon, it says both, and both are what is lost", async () => {
    const role = await seat("Spring Keeper");
    await holds([role]);
    const { open, before } = moons();
    const ana = await endOfMoonOf(role);
    expect(await ana.send(before)).toBe(before.days.days);
    const id = await apply([role]);
    const asked = await accept(id);
    const risk = asked.body.renewal as RenewalRisk;
    // This moon's days are lost for certain and last moon's stand beside them. On a moon's first day it has none to lose yet.
    expect(risk).toMatchObject(firstDayOfAMoon() ? { sent: true, moon: { firstDay: before.days.firstDay } } : { moon: { firstDay: open.days.firstDay }, also: { running: false } });
    expect(asked.body.message).toMatch(firstDayOfAMoon() ? / is sent and not approved yet\. / : / Last moon's is sent and not approved yet: .* Wait until both are approved, then accept by /);
    const [thisMoon, lastMoon] = risk.also ? [risk.days, risk.also.days] : [0, risk.days];
    expect((await accept(id, { confirmRenewal: true })).status).toBe(200);

    await ana.sendBack(before);
    expect(before.days.days - (await ana.send(before))).toBe(lastMoon);
    expect(open.days.days - (await ana.send(open))).toBe(thisMoon);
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

  it("is never about somebody new to the role, an unpaid one, invoices approved, a route with none, or a village without End of Moon", async () => {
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
    await invoice(before.bounds.id, "approved");
    await invoice(open.bounds.id, "approved");
    const done = await accept(id);
    expect([done.status, done.body.status], done.text).toEqual([200, "adopted"]);
  });

  it("NOBODY IS TOLD TO WAIT FOR AN APPROVAL THAT WOULD NEVER COME", async () => {
    const role = await seat("Bell Keeper");
    await holds([role]);
    const id = await apply([role]);
    const { before } = moons();
    const sent = await invoice(before.bounds.id, "waiting");
    /** Whether the row says that an invoice sent waits for its approval: asked about, or beside this moon's, which is not sent. */
    const waits = async () => {
      const r = ((await call(B, "GET", WAITING_URL)).body as WaitingPayload).applications.find((a) => a.id === id)?.renewal;
      return !!(r?.sent || r?.also);
    };
    const C = "u-cam";
    expect(await waits(), "Ben may give both approvals, and confirm the route").toBe(true);

    // Whether anybody may approve it is `approvalDecision`'s to say, and nobody approves or confirms their own.
    const held = (keys: Record<string, string[]>) => {
      reviewers = keys;
      return waits();
    };
    expect(await held({ "moon.approve": [B], "cash.pay": [C] }), "two people").toBe(true);
    expect(await held({}), "nobody holds a key").toBe(false);
    expect(await held({ "moon.approve": [B], "cash.pay": [B] }), "one person, who may not give both").toBe(false);
    expect(await held({ "moon.approve": [B], "cash.pay": [A] }), "Ana alone pays").toBe(false);
    expect(await held({ "moon.approve_alone": [B] }), "nobody confirms her pay route").toBe(false);
    await q("INSERT INTO member_pay_routes (user_id, route, confirmed_at, confirmed_by) VALUES (?, 'abroad', UTC_TIMESTAMP(), ?)", [A, C]);
    expect(await waits(), "confirmed already").toBe(true);
    // Its work is approved by Ben: only somebody else may still approve the invoice.
    await q("UPDATE moon_recaps SET work_approved_at = UTC_TIMESTAMP(), work_approved_by = ? WHERE user_id = ? AND cycle_id = ?", [B, A, before.bounds.id]);
    expect(await held({ "moon.approve": [B, C], "cash.pay": [B] }), "Ben gave the first").toBe(false);
    expect(await held({ "moon.approve": [B], "cash.pay": [B, C] }), "Cam may give the second").toBe(true);
    // Paid through payroll, whatever was sent before.
    await q("UPDATE member_pay_routes SET route = 'local_employee' WHERE user_id = ?", [A]);
    expect(await waits(), "an employee").toBe(false);
    await q("DELETE FROM member_pay_routes");
    reviewers = null;

    // A village that pays by hand and answers none: the first left waiting past a fortnight says so, for every one after it.
    const old = await invoice(moonOf(LUNAR_CLOCK.boundsFor(new Date(before.bounds.startsAt.getTime() - 40 * DAY)), "UTC").bounds.id, "waiting", B);
    expect(await waits(), "sent today").toBe(true);
    await q("UPDATE moon_invoices SET sent_at = ? WHERE id = ?", [new Date(Date.now() - 15 * DAY), old]);
    expect(await waits(), "nobody answers here").toBe(false);
    await setInvoiceStatus(pool, old, ["waiting"], "returned");
    await q("UPDATE moon_invoices SET sent_at = ? WHERE id = ?", [new Date(Date.now() - 15 * DAY), sent]);
    expect(await waits(), "somebody here sends them back, however late").toBe(true);

    // Approved, it waits for nothing. Sent back, it is one not sent, as before.
    await setInvoiceStatus(pool, sent, ["waiting"], "returned");
    expect(await waits(), "with Ana again").toBe(false);
    expect((await accept(id)).body.message).toMatch(/ has not been sent/);
    await setInvoiceStatus(pool, sent, ["returned"], "approved");
    expect(await waits(), "approved").toBe(false);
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
    // Sent and not approved yet, the same door asks in the words for that.
    await invoice(open.id, "waiting");
    await invoice(LUNAR_CLOCK.boundsFor(new Date(open.startsAt.getTime() - 1000)).id, "waiting");
    const sent = await toVillage({});
    expect([sent.status, sent.body.renewal?.vote, sent.body.renewal?.sent], sent.text).toEqual([409, true, true]);
    expect(sent.body.message).toMatch(/ is sent and not approved yet\. If the village says yes, the present agreement ends on \d+ \w+ at the earliest\. If that invoice is not approved before then and is sent back, the \d+ days before \d+ \w+ could not be on it again\. Last moon's is sent and not approved yet: if it is sent back, \d+ days could not be on it again\. Wait until both are approved\. Reload this page to put it to the village anyway\.$/);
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
      await remindWaitingHolders({ pool, notify: async (i) => void notices.push(i), liveHoldersOf: holdersOf, calendar: () => CALENDAR });
      return notices.filter((x) => x.link === `/role-applications/${id}`);
    };
    const [wait, ...more] = await remind();
    expect(more).toEqual([]);
    expect([wait.dedupeKey, wait.title, wait.words?.key]).toEqual([`sa:${id}:remind:${B}`, "Wait for the invoice from Ana to be approved before you accept", "waiting.renewal"]);
    expect(wait.body).toContain(`due by ${risk!.dueOn}`);
    expect(wait.body).not.toMatch(/align for the village/);

    // Her invoices are sent: what is waited for now is their approval, in the row, on the page and in the reminder.
    const { open, before } = moons();
    const sent = [await invoice(before.bounds.id, "waiting"), await invoice(open.bounds.id, "waiting")];
    const waiting = (await rows()).find((a) => a.id === id)?.renewal;
    expect(waiting).toMatchObject({ name: "Ana", sent: true });
    expect([await onPage(B), await onPage(A)]).toEqual([waiting, undefined]);
    const [approval] = await remind();
    expect([approval.dedupeKey, approval.title, approval.words]).toEqual([wait.dedupeKey, wait.title, { key: "waiting.renewalSent", params: { name: "Ana" } }]);
    expect(approval.body).toBe("They hold the role now, and that invoice is sent and not approved yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.");

    // Approved: nothing is at stake, and both say the usual. The key is the same, so whoever was told to wait hears nothing more.
    for (const one of sent) await setInvoiceStatus(pool, one, ["waiting"], "approved");
    expect([(await rows()).find((a) => a.id === id)?.renewal, await onPage(B)]).toEqual([undefined, undefined]);
    const [usual] = await remind();
    expect([usual.dedupeKey, usual.body]).toEqual([wait.dedupeKey, WAITING_COPY.reminderBody]);
  });
});
