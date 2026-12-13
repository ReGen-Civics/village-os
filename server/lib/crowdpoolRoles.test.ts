/**
 * ONE ROLE SYSTEM, TAGGED CROWDPOOLING (crowdpool lane ROLES, tasks ROLES-1 to
 * ROLES-5), held to its rules.
 *
 * The pure cases need no database. The rest run the REAL member door, the real
 * holder's adoption and the real season turn over a scratch schema, through the
 * harness server/routes/seatApplications.findings.test.ts uses: the route and
 * its closer, with the gate, the roll and the calendar handed in. Each rule has
 * a control in the lane's controls script that breaks it and watches the test
 * named here go red.
 *
 * Every name is fake, every figure is test data, and no village is named.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hasCapability, type CapabilityCtx } from "../../shared/capabilities";
import { CROWDPOOL_TAG, type RolePart } from "../../shared/crowdpool";
import { civilDateKey } from "../../shared/lunar";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { linesFromTerms } from "../../shared/moonRecap";
import { EMPTY_SECTIONS } from "../../shared/roleCardSections";
import { parseSeatSettings } from "../../shared/seatSettings";
import { parseApplicationInput } from "../../shared/seatApplications";
import type { SeatCalendar } from "../../shared/seatTerms";
import { applyPending } from "../db/migrate";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import type { LandingDeps, SubjectCloser } from "./applyDue";
import { createOrgRole } from "./orgChart";
import { loadFrame, moonOf } from "./moonRecap";
import { placeOnRoles } from "./openProposalDecide";
import { saveSections } from "./roleCardSections";
import { runSeasonTurn } from "./seasonTurn";
import {
  answerCommitmentLive,
  chainOrder,
  holderAccountOf,
  crowdpoolRoleMarks,
  crowdpoolSeatsOfOffer,
  crowdpoolSeederListener,
  commitmentEndsOn,
  createTaggedApplication,
  createTaggedOpenProposal,
  crowdpoolRoleLibrary,
  crowdpoolSeatOf,
  crowdpoolSeatSettings,
  foundingSeederOnResidentPath,
  markCrowdpoolRole,
  openCrowdpoolRenewals,
  OPEN_SETTINGS_DOC,
  RENEWAL_LEAD_DAYS,
  renewalDue,
  SEEDER_SOURCE,
  tagTermsFor,
  taggedApplicationBody,
  taggedApplicationWords,
} from "./crowdpoolRoles";
import { OPEN_SETTINGS_KEY } from "../routes/openProposals";
import { tagApplication, tagTermsOf, type CrowdpoolTagTerms } from "../repos/crowdpoolRoles";
import { readOpenProposal } from "../repos/openProposals";
import { readApplication } from "../repos/seatApplications";
import { register } from "../routes/seatApplications";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const dayKey = (d: Date) => civilDateKey(d, "UTC");

/** Seasons around today, so a term always has a season after it. */
const CAL: SeatCalendar = {
  seasons: [
    { id: "s-now", startsOn: "2026-01-01", endsOn: dayKey(new Date(NOW.getTime() + 20 * DAY)) },
    { id: "s-next", startsOn: dayKey(new Date(NOW.getTime() + 20 * DAY)), endsOn: dayKey(new Date(NOW.getTime() + 120 * DAY)) },
    { id: "s-after", startsOn: dayKey(new Date(NOW.getTime() + 120 * DAY)), endsOn: dayKey(new Date(NOW.getTime() + 400 * DAY)) },
  ],
  currentSeasonId: "s-now",
  timezone: "UTC",
};

const rolePart = (over: Partial<RolePart> = {}): RolePart => ({
  id: "part-1",
  kind: "role",
  roleId: "role-x",
  // A ref on the offer, never an account (ENGINE's refs: "self", "h1"; E2E phase 2).
  holderRef: "self",
  commitmentPct: 30,
  band: null,
  commitmentMin: null,
  years: 7,
  ...over,
});
/**
 * An offer in ENGINE's own shape (server/repos/crowdpoolOffers.ts builds `holders` as `{ ref, accountRef, verifiedEmail }`):
 * the maker is `self`, the others are `h1` and on, and each carries the account it is.
 */
const HOLDERS = [
  { ref: "self", accountRef: "u-ana", verifiedEmail: true },
  { ref: "h1", accountRef: "u-hal", verifiedEmail: true },
  { ref: "h-gus", accountRef: "u-gus", verifiedEmail: true },
];
const offer = (state: any = "confirmed") => ({ id: "offer-1", campaignId: "camp-1", state, holders: HOLDERS });

// ── Pure ──────────────────────────────────────────────────────────────────────

describe("the tag's terms: ids and numbers, a commitment in tens, never hours", () => {
  it("round-trips good terms and refuses anything off", () => {
    const good = { v: 1, campaignId: "c1", offerId: "o1", partId: "p1", roleId: "r1", commitmentPct: 30, years: 7, from: "2026-12-12", startSeasonId: "s-2" };
    expect(tagTermsOf(good)).toEqual(good);
    expect(tagTermsOf(JSON.stringify(good))).toEqual(good);
    // Terms written before the start season existed read it as not chosen.
    const { startSeasonId: _s, ...older } = good;
    expect(tagTermsOf(older)).toEqual({ ...good, startSeasonId: null });
    expect(tagTermsOf({ ...good, startSeasonId: "has space" })).toBeNull();
    expect(tagTermsOf({ ...good, commitmentPct: 35 })).toBeNull();
    expect(tagTermsOf({ ...good, commitmentPct: 0 })).toBeNull();
    expect(tagTermsOf({ ...good, years: 0 })).toBeNull();
    expect(tagTermsOf({ ...good, from: "12/12/2026" })).toBeNull();
    expect(tagTermsOf({ ...good, roleId: "has space" })).toBeNull();
  });

  it("only a confirmed offer's role part becomes an application", () => {
    expect(tagTermsFor(offer("confirmed"), rolePart(), "2026-12-12").ok).toBe(true);
    expect(tagTermsFor(offer("delivering"), rolePart(), "2026-12-12").ok).toBe(true);
    for (const state of ["draft", "submitted", "shortlisted", "accepted", "withdrawn", "lapsed"]) {
      const r = tagTermsFor(offer(state), rolePart(), "2026-12-12");
      expect(r.ok, state).toBe(false);
      if (!r.ok) expect(r.answer.ok === false && r.answer.body.error).toBe("offer_not_confirmed");
    }
    const cash = tagTermsFor(offer(), { id: "p", kind: "cash", amountMinor: 1, years: 1 } as any, "2026-12-12");
    expect(!cash.ok && cash.answer.ok === false && cash.answer.body.error).toBe("not_a_role");
    const odd = tagTermsFor(offer(), rolePart({ commitmentPct: 35 }), "2026-12-12");
    expect(!odd.ok && odd.answer.ok === false && odd.answer.body.error).toBe("commitment");
    const none = tagTermsFor(offer(), rolePart({ years: 0 }), "2026-12-12");
    expect(!none.ok && none.answer.ok === false && none.answer.body.error).toBe("years");
  });
});

describe("S2: a crowdpool role's seat terms carry no money", () => {
  it("keeps the role's terms on offer less pay, allowance and bonus, with the commitment under Clocks", () => {
    const offered = {
      v: 1,
      pay: { kind: "fixed", amountMinor: 100000, currency: "XTS", per: "month" },
      allowance: { kind: "flat", amountMinor: 5000, currency: "XTS", per: "month" },
      bonus: { kind: "equity", capWords: "A share of the year's surplus" },
      clocks: { pay: "calendar-month", commitmentPct: 100 },
    };
    // CONTROL: these are terms the parser keeps, money and all, so the strip below is a real one.
    const kept = parseSeatSettings(offered);
    expect(kept.ok && kept.settings?.pay?.amountMinor).toBe(100000);
    expect(kept.ok && kept.settings?.allowance?.kind).toBe("flat");
    expect(kept.ok && kept.settings?.bonus?.kind).toBe("equity");
    const s = crowdpoolSeatSettings(offered, 30) as Record<string, any>;
    expect(s.pay).toBeUndefined();
    expect(s.allowance).toBeUndefined();
    expect(s.bonus).toBeUndefined();
    expect(s.clocks.commitmentPct).toBe(30);
    expect(s.clocks.pay).toBe("calendar-month");
    // Terms that do not read are left out whole: the commitment alone stays.
    expect(crowdpoolSeatSettings({ v: 99, nonsense: true }, 40)).toEqual({ v: 1, clocks: { commitmentPct: 40 } });
  });

  it("is a body the member door's own parser reads, commitment and all", () => {
    const body = taggedApplicationBody({ roleId: "role-x", settings: crowdpoolSeatSettings(null, 30), commitmentPct: 30 });
    const parsed = parseApplicationInput(body);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.input.seatIds).toEqual(["role-x"]);
    expect(parsed.input.answers?.terms?.commitmentPct).toBe(30);
    expect(parsed.input.answers?.terms?.choice).toBe("accept");
    expect(parsed.input.settings.clocks?.commitmentPct).toBe(30);
    // CONTROL: the same parser drops a commitment that is not in tens, so the case above is a real read.
    const odd = parseApplicationInput(taggedApplicationBody({ roleId: "role-x", settings: crowdpoolSeatSettings(null, 30), commitmentPct: 35 }));
    expect(odd.ok && odd.input.answers?.terms?.commitmentPct).toBeUndefined();
  });

  it("names the same settings document the open form keeps its switch in", () => {
    expect(OPEN_SETTINGS_DOC).toBe(OPEN_SETTINGS_KEY);
  });
});

describe("ROLES-4: when a ready renewal is due", () => {
  const terms: CrowdpoolTagTerms = { v: 1, campaignId: "c", offerId: "o", partId: "p", roleId: "r", commitmentPct: 30, years: 7, from: dayKey(NOW), startSeasonId: null };
  const endsAt = (days: number) => new Date(`${dayKey(new Date(NOW.getTime() + days * DAY))}T00:00:00Z`);

  it("is due inside the lead, for the season that starts when the term ends", () => {
    const r = renewalDue({ termEndsAt: endsAt(20), terms }, CAL, NOW);
    expect(r).toEqual({ due: true, seasonId: "s-next" });
  });

  it("says why it is not due, and never renews by default", () => {
    expect(renewalDue({ termEndsAt: endsAt(RENEWAL_LEAD_DAYS + 10), terms }, CAL, NOW)).toEqual({ due: false, why: "not-yet" });
    expect(renewalDue({ termEndsAt: new Date(NOW.getTime() - DAY), terms }, CAL, NOW)).toEqual({ due: false, why: "term-ended" });
    expect(renewalDue({ termEndsAt: endsAt(20), terms: null }, CAL, NOW)).toEqual({ due: false, why: "no-terms" });
    expect(renewalDue({ termEndsAt: endsAt(20), terms }, { ...CAL, seasons: CAL.seasons.slice(0, 1) }, NOW)).toEqual({ due: false, why: "no-next-season" });
  });

  it("reads a part's applications in the order the chain runs, never by the clock", () => {
    const rows = [
      { id: "sa-c", supersedesId: "sa-b" },
      { id: "sa-a", supersedesId: null },
      { id: "sa-b", supersedesId: "sa-a" },
    ];
    expect(chainOrder(rows).map((r) => r.id)).toEqual(["sa-a", "sa-b", "sa-c"]);
  });

  it("stops when the commitment's years are spent", () => {
    // A commitment that ends before the next season starts is done.
    const short = { ...terms, years: 0.01 };
    expect(renewalDue({ termEndsAt: endsAt(20), terms: short }, CAL, NOW)).toEqual({ due: false, why: "commitment-done" });
    expect(commitmentEndsOn({ from: "2026-01-01", years: 7 }, "UTC")).toBe("2033-01-01");
  });

  it("counts a role's years from the season it starts in, when that is later than the confirm (contract v1.2)", () => {
    expect(commitmentEndsOn({ from: "2026-01-01", years: 1 }, "UTC", "2026-06-01")).toBe("2027-06-01");
    expect(commitmentEndsOn({ from: "2026-06-01", years: 1 }, "UTC", "2026-01-01")).toBe("2027-06-01");
    // 18 days from today ends before the next season; started 5 days later, it reaches into it.
    const cal: SeatCalendar = {
      ...CAL,
      seasons: [
        { id: "s-soon", startsOn: dayKey(new Date(NOW.getTime() + 5 * DAY)), endsOn: dayKey(new Date(NOW.getTime() + 20 * DAY)) },
        { id: "s-next", startsOn: dayKey(new Date(NOW.getTime() + 20 * DAY)), endsOn: dayKey(new Date(NOW.getTime() + 120 * DAY)) },
      ],
    };
    const short = { ...terms, years: 0.05 };
    expect(renewalDue({ termEndsAt: endsAt(20), terms: short }, cal, NOW)).toEqual({ due: false, why: "commitment-done" });
    expect(renewalDue({ termEndsAt: endsAt(20), terms: { ...short, startSeasonId: "s-soon" } }, cal, NOW)).toEqual({ due: true, seasonId: "s-next" });
  });
});

describe("the holder is resolved through the offer, never read off the ref (E2E phase 2, HIGH)", () => {
  it("holderAccountOf: a ref names a holder on the offer, and the holder's accountRef is the account", () => {
    expect(holderAccountOf({ holders: HOLDERS }, { holderRef: "self" }, null)).toBe("u-ana");
    expect(holderAccountOf({ holders: HOLDERS }, { holderRef: "h1" }, null)).toBe("u-hal");
    // `self` with no account of its own is the maker's account.
    expect(holderAccountOf({ holders: [{ ref: "self", accountRef: null }] }, { holderRef: "self" }, "u-maker")).toBe("u-maker");
    // Anyone else with no account is nobody's, whoever made the offer.
    expect(holderAccountOf({ holders: [{ ref: "h2", accountRef: null }] }, { holderRef: "h2" }, "u-maker")).toBeNull();
    // A ref nobody on the offer has, and THE OLD BUG's shape: an account id where a ref belongs.
    expect(holderAccountOf({ holders: HOLDERS }, { holderRef: "h9" }, "u-ana")).toBeNull();
    expect(holderAccountOf({ holders: HOLDERS }, { holderRef: "u-ana" }, "u-ana")).toBeNull();
  });

  /** createTaggedApplication called exactly as ENGINE's tagRoles calls it through the composition, with no database. */
  const engineCall = async (part: RolePart, candidateId: string) => {
    const asked: Array<{ user: string; body: Record<string, unknown> }> = [];
    const answer = await createTaggedApplication(
      {
        // Every read answers no rows: no earlier application, no published terms. Nothing here writes.
        getPool: () => ({ query: async () => [[], []] }) as any,
        capabilityCtx: async () => ctxOf("member"),
        door: async (user: any, body: unknown) => {
          asked.push({ user: String(user.id), body: body as Record<string, unknown> });
          return { status: 201, body: { id: "sa-engine-shape", status: "awaiting-holder" } };
        },
      },
      // The composition's own line: `offer: offer.offer, makerAccountId: offer.userId` (OfferRecord).
      { offer: offer(), makerAccountId: "u-ana", part, candidate: { id: candidateId, name: candidateId }, confirmedOn: "2026-12-13" },
    );
    return { answer, asked };
  };

  it("the maker's own role (\"self\") goes to the door as their application", async () => {
    const { answer, asked } = await engineCall(rolePart({ id: "p-self", holderRef: "self" }), "u-ana");
    expect(answer).toMatchObject({ ok: true, kind: "application", id: "sa-engine-shape" });
    expect(asked.map((a) => a.user)).toEqual(["u-ana"]);
  });

  it("another holder's role (\"h1\") goes to the door only as that holder's own", async () => {
    expect((await engineCall(rolePart({ id: "p-h1", holderRef: "h1" }), "u-hal")).answer).toMatchObject({ ok: true });
    const wrong = await engineCall(rolePart({ id: "p-h1", holderRef: "h1" }), "u-ana");
    expect(wrong.answer).toMatchObject({ ok: false, status: 403, body: { error: "not_the_holder" } });
    expect(wrong.asked).toEqual([]);
  });
});

describe("the Founding Seeder listener (Q25), with the seat handed in", () => {
  const lotOffer = (holders: Array<{ userId?: string | null; email?: string | null }>) => ({
    place: { kind: "lot" as const, categoryId: "c", preferredLotIds: [], assignedLotId: null },
    state: "confirmed" as const,
    holders,
  });
  const listen = (offer: any, seated: any[], seat?: any) =>
    crowdpoolSeederListener({
      getPool: () => ({}) as any,
      offerOf: async () => offer,
      seat: seat ?? (async (_d: any, input: any) => {
        seated.push(input.holder);
        return { ok: true, outcome: "created", personKey: "k" };
      }),
    });

  it("on offer-confirmed for a lot, seats each person on the offer who can be named, once each", async () => {
    const seated: any[] = [];
    await listen(lotOffer([{ userId: "u-1" }, { email: "two@example.test" }, { userId: null, email: null }]), seated)({ kind: "offer-confirmed", offerId: "o-1" });
    expect(seated).toEqual([{ userId: "u-1" }, { email: "two@example.test" }]);
  });

  it("does nothing for another event, a seat or no place, or an offer it cannot find", async () => {
    const seated: any[] = [];
    await listen(lotOffer([{ userId: "u-1" }]), seated)({ kind: "offer-submitted", offerId: "o-1" });
    await listen({ ...lotOffer([{ userId: "u-1" }]), place: { kind: "seat" } }, seated)({ kind: "offer-confirmed", offerId: "o-1" });
    await listen({ ...lotOffer([{ userId: "u-1" }]), place: { kind: "none" } }, seated)({ kind: "offer-confirmed", offerId: "o-1" });
    await listen(null, seated)({ kind: "offer-confirmed", offerId: "o-1" });
    await listen(lotOffer([{ userId: "u-1" }]), seated)({ kind: "offer-confirmed" });
    expect(seated).toEqual([]);
  });

  it("never fails the confirm it follows: a throw is logged and left", async () => {
    const thrown = listen(lotOffer([{ userId: "u-1" }]), [], async () => {
      throw new Error("the path table is away");
    });
    await expect(thrown({ kind: "offer-confirmed", offerId: "o-1" })).resolves.toBeUndefined();
  });
});

// ── Over the database ─────────────────────────────────────────────────────────

const configured = testDbConfigured();
if (!configured) console.warn("[crowdpoolRoles] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const LADDER = ["visitor", "guest", "member"];
const PEOPLE: Record<string, { id: string; name: string; stage: string }> = {
  "u-ana": { id: "u-ana", name: "Ana Quillfeather", stage: "member" },
  "u-hal": { id: "u-hal", name: "Hal Keeper", stage: "member" },
  "u-gus": { id: "u-gus", name: "Gus Visitor", stage: "guest" },
};
const ctxOf = (stage: string, villageHeld: string[] = []) =>
  ({ stageIndex: LADDER.indexOf(stage), stageIndexOf: (id: string) => LADDER.indexOf(id), roleCapabilities: [], villageHeld }) as unknown as CapabilityCtx;

function harness() {
  const state = { viewer: "u-ana", holders: ["u-hal"] as string[], pool: (() => { throw new Error("no pool yet"); }) as () => any };
  const notices: any[] = [];
  const closers: Record<string, SubjectCloser> = {};
  let server: http.Server;
  let base = "";
  const landing = {
    vetoHours: () => 72,
    autoApplyEnabled: () => true,
    stewardCouncil: () => false,
    stewardVetoTiers: () => "all",
    consentNoticeHours: () => 0,
    nextBoundaryAfter: (after: Date) => new Date(after.getTime() + 2 * DAY),
    cycleNumberAt: () => 1,
    landingExpiryCycles: () => 3,
    closerFor: (t: string) => closers[t],
    notify: async () => {},
    endedUnclosedCycle: async () => false,
    waitsForCycleClose: () => false,
    snapsToBoundary: () => false,
  };
  const start = async () => {
    const app = express();
    app.use(express.json());
    register(app, {
      authedUser: async () => ({ ...PEOPLE[state.viewer], tokenVersion: 0, prefs: { identityConfirmedAt: { at: Date.now(), v: 0 } } }),
      capabilityCtx: async () => ctxOf(PEOPLE[state.viewer]?.stage ?? "visitor"),
      guardCapability: async (_req: any, res: any, cap: any, refusal?: { status: number; body: Record<string, unknown> }) => {
        if (hasCapability(cap, ctxOf(PEOPLE[state.viewer]?.stage ?? "visitor"))) return true;
        res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" });
        return false;
      },
      getPool: () => state.pool(),
      notify: async (input: any) => {
        notices.push(input);
        return { inserted: true } as any;
      },
      notifyAdmins: async () => {},
      overLimit: async () => false,
      members: { byId: async (id: string) => PEOPLE[id] ?? null } as any,
      firstName: (n: string) => String(n ?? "").split(" ")[0] ?? "",
      liveHoldersOf: async () => [...state.holders],
      rolesCarrying: () => [{ id: "role-stewards", name: "Stewards" }],
      loadRoleHolders: () => state.holders.map((userId) => ({ roleId: "role-stewards", userId })),
      roleBallotSetup: async () => ({
        method: "majority",
        dials: { unityPct: 50, quorumPct: 0 },
        snapshot: { mode: "equal", token: null },
        tokenProblem: null,
        electorate: ["u-ana", "u-hal"].map((userId) => ({ userId, weight: 1 })),
        durationDays: 7,
      }),
      seatCalendar: () => CAL,
      lapse: () => ({ currentSeasonId: CAL.currentSeasonId, cadence: "season_turn" }),
      landingDeps: () => ({ pool: state.pool(), ...landing }) as unknown as LandingDeps,
      closers,
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    base = `http://127.0.0.1:${addr.port}`;
  };
  const stop = () => new Promise<void>((resolve) => server?.close(() => resolve()));
  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`${base}${url}`, { // module-review-ok: this suite's own loopback server, not an outbound call
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
  };
  return { state, notices, closers, start, stop, call };
}

describe.skipIf(!configured)("one role system, tagged crowdpooling, over a scratch schema", () => {
  const h = harness();
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const role = async (name: string) => {
    n += 1;
    return createOrgRole(pool, { id: `cp-r${n}-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`, name, seats: 1, aim: null });
  };
  const deps = () => ({ getPool: () => pool, capabilityCtx: async (u: any) => ctxOf(PEOPLE[String(u?.id)]?.stage ?? "visitor") });
  const tagged = async (roleId: string, partId: string, over: Partial<RolePart> = {}, extra: { alignedWords?: string } = {}) =>
    createTaggedApplication(deps(), { offer: offer(), part: rolePart({ id: partId, roleId, ...over }), candidate: PEOPLE["u-ana"], confirmedOn: dayKey(NOW), ...extra });
  const alignedBy = async (textId: string, userId: string) => Number((await q("SELECT COUNT(*) AS c FROM alignments WHERE text_id = ? AND user_id = ?", [textId, userId]))[0].c);

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    h.state.pool = () => pool;
    await h.start();
    for (const p of Object.values(PEOPLE)) {
      await q("INSERT INTO users (id, name, email, password_hash, role) VALUES (?,?,?,?,'member')", [p.id, p.name, `${p.id}@example.test`, "x"]);
    }
  }, 180_000);
  afterAll(async () => {
    answerCommitmentLive(null);
    await h.stop();
    await pool?.end();
    await db?.drop();
  });
  beforeEach(() => {
    h.state.viewer = "u-ana";
    h.state.holders = ["u-hal"];
    h.notices.length = 0;
    answerCommitmentLive(null);
  });

  // ── ROLES-1 ───────────────────────────────────────────────────────────────

  it("ROLES-1: the migration adds five nullable columns, and a second run applies nothing", async () => {
    const schema = new URL(db.url).pathname.replace("/", "");
    const cols = await q(
      "SELECT TABLE_NAME, COLUMN_NAME, IS_NULLABLE, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND " +
        "((TABLE_NAME = 'seat_applications' AND COLUMN_NAME IN ('tag','tag_terms')) OR (TABLE_NAME = 'open_role_proposals' AND COLUMN_NAME IN ('tag','tag_terms')) " +
        "OR (TABLE_NAME = 'org_roles' AND COLUMN_NAME = 'crowdpool_listed')) ORDER BY TABLE_NAME, COLUMN_NAME",
      [schema],
    );
    expect(cols.map((c) => `${c.TABLE_NAME}.${c.COLUMN_NAME}:${c.IS_NULLABLE}`)).toEqual([
      "open_role_proposals.tag:YES",
      "open_role_proposals.tag_terms:YES",
      "org_roles.crowdpool_listed:YES",
      "seat_applications.tag:YES",
      "seat_applications.tag_terms:YES",
    ]);
    const again = await applyPending(db.conn);
    expect(again.failed).toBeNull();
    expect(again.applied, "a second run applies nothing").toEqual([]);
    expect(again.skipped).toContain("9999_crowdpool_role_tag.sql");
  }, 120_000);

  it("ROLES-1: a tag is written once and never overwritten", async () => {
    const r = await role("Once tagged");
    h.state.holders = ["u-hal"];
    const made = await tagged(r, "part-once");
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const other: CrowdpoolTagTerms = { v: 1, campaignId: "c-other", offerId: "o-other", partId: "p-other", roleId: r, commitmentPct: 100, years: 1, from: "2026-01-01", startSeasonId: null };
    expect(await tagApplication(pool, made.id, other)).toBe(false);
    const row = (await q("SELECT tag, tag_terms FROM seat_applications WHERE id = ?", [made.id]))[0];
    expect(tagTermsOf(row.tag_terms)?.partId).toBe("part-once");
  });

  // ── ROLES-2: the seat application ───────────────────────────────────────────

  it("ROLES-2: a co-founder's role is their own seat application through the member door, carrying the tag, the commitment and the role", async () => {
    const r = await role("Water steward");
    const made = await tagged(r, "part-water");
    expect(made).toMatchObject({ ok: true, kind: "application", status: "awaiting-holder", existing: false });
    if (!made.ok) return;
    const a = (await readApplication(pool, made.id))!;
    expect(a.seatIds).toEqual([r]);
    expect(a.candidateUserId).toBe("u-ana");
    expect(a.answers?.terms?.commitmentPct).toBe(30);
    expect(a.settings.clocks?.commitmentPct).toBe(30);
    expect((a.settings as any).pay).toBeUndefined();
    const row = (await q("SELECT tag, tag_terms FROM seat_applications WHERE id = ?", [made.id]))[0];
    expect(row.tag).toBe(CROWDPOOL_TAG);
    expect(tagTermsOf(row.tag_terms)).toMatchObject({ campaignId: "camp-1", offerId: "offer-1", partId: "part-water", roleId: r, commitmentPct: 30, years: 7 });
    // The holder was told it waits on them, as the door tells them of any application.
    expect(h.notices.some((x) => x.userId === "u-hal" && String(x.dedupeKey).includes(made.id))).toBe(true);
  });

  it("ROLES-2: it is adopted only through the existing doors: nothing is seated until a holder adopts it", async () => {
    const r = await role("Adopted by a holder");
    const made = await tagged(r, "part-adopt");
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect(Number((await q("SELECT COUNT(*) AS c FROM org_role_assignments WHERE application_id = ?", [made.id]))[0].c)).toBe(0);
    // The candidate cannot adopt their own.
    expect((await h.call("POST", `/api/governance/role-applications/${made.id}/adopt`)).status).toBe(403);
    h.state.viewer = "u-hal";
    expect((await h.call("POST", `/api/governance/role-applications/${made.id}/adopt`)).status).toBe(200);
    expect((await readApplication(pool, made.id))!.status).toBe("adopted");
    expect(Number((await q("SELECT COUNT(*) AS c FROM org_role_assignments WHERE application_id = ? AND ended_at IS NULL", [made.id]))[0].c)).toBe(1);
  });

  it("ROLES-2: a role that starts in a chosen season is applied for in that season (contract v1.2)", async () => {
    const r = await role("Starts next season");
    const made = await tagged(r, "part-next-season", { startSeasonId: "s-next" });
    if (!made.ok) throw new Error(JSON.stringify(made));
    const a = (await readApplication(pool, made.id))!;
    expect(a.startsAt ? dayKey(a.startsAt) : null).toBe(CAL.seasons[1].startsOn);
    expect(tagTermsOf((await q("SELECT tag_terms FROM seat_applications WHERE id = ?", [made.id]))[0].tag_terms)?.startSeasonId).toBe("s-next");
    // A season the calendar does not have is the door's own refusal, and nothing is written.
    const r2 = await role("No such season");
    const none = await tagged(r2, "part-no-season", { startSeasonId: "s-nowhere" });
    expect(none).toMatchObject({ ok: false, status: 400, body: { field: "seasonId" } });
    expect(Number((await q("SELECT COUNT(*) AS c FROM seat_applications WHERE seat_ids LIKE ?", [`%"${r2}"%`]))[0].c)).toBe(0);
  });

  it("ROLES-2: with nobody holding the power, it goes to the village's vote", async () => {
    h.state.holders = [];
    const r = await role("Village decides");
    const made = await tagged(r, "part-vote");
    expect(made).toMatchObject({ ok: true, status: "voting" });
  });

  it("ROLES-2: a second confirm is a no-op", async () => {
    const r = await role("Confirmed twice");
    const first = await tagged(r, "part-twice");
    const second = await tagged(r, "part-twice");
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second).toMatchObject({ existing: true, id: first.id });
    expect(Number((await q("SELECT COUNT(*) AS c FROM seat_applications WHERE seat_ids LIKE ?", [`%"${r}"%`]))[0].c)).toBe(1);
  });

  it("ROLES-2: only the holder applies, only from the member rung, and only once confirmed", async () => {
    const r = await role("Refusals");
    const notHolder = await createTaggedApplication(deps(), { offer: offer(), part: rolePart({ id: "part-nh", roleId: r }), candidate: PEOPLE["u-hal"], confirmedOn: dayKey(NOW) });
    expect(notHolder).toMatchObject({ ok: false, status: 403, body: { error: "not_the_holder" } });
    const guest = await createTaggedApplication(deps(), { offer: offer(), part: rolePart({ id: "part-g", roleId: r, holderRef: "h-gus" }), candidate: PEOPLE["u-gus"], confirmedOn: dayKey(NOW) });
    expect(guest).toMatchObject({ ok: false, status: 403, body: { error: "members_only" } });
    const early = await createTaggedApplication(deps(), { offer: offer("accepted"), part: rolePart({ id: "part-e", roleId: r }), candidate: PEOPLE["u-ana"], confirmedOn: dayKey(NOW) });
    expect(early).toMatchObject({ ok: false, body: { error: "offer_not_confirmed" } });
    expect(Number((await q("SELECT COUNT(*) AS c FROM seat_applications WHERE seat_ids LIKE ?", [`%"${r}"%`]))[0].c)).toBe(0);
  });

  it("ROLES-2: nobody aligns on the candidate's behalf unless they were shown the words", async () => {
    const r1 = await role("Words not shown");
    const unshown = await tagged(r1, "part-unshown");
    if (!unshown.ok) throw new Error(JSON.stringify(unshown));
    const a1 = (await readApplication(pool, unshown.id))!;
    expect(await alignedBy(a1.textId!, "u-ana")).toBe(0);
    // CONTROL: shown the words and handing them back, the candidate aligns in the same transaction.
    const r2 = await role("Words shown");
    const words = await taggedApplicationWords(pool, r2, 30);
    const shown = await tagged(r2, "part-shown", {}, { alignedWords: words!.body });
    if (!shown.ok) throw new Error(JSON.stringify(shown));
    expect(await alignedBy((await readApplication(pool, shown.id))!.textId!, "u-ana")).toBe(1);
    // Words that are not the door's are refused, and nothing is written.
    const r3 = await role("Words changed");
    const stale = await tagged(r3, "part-stale", {}, { alignedWords: "Some other words." });
    expect(stale).toMatchObject({ ok: false, status: 409, body: { error: "words_changed" } });
  });

  // ── ROLES-2: the open role proposal ─────────────────────────────────────────

  const decide = () =>
    ({
      getPool: () => pool,
      notify: async (input: any) => {
        h.notices.push(input);
        return { inserted: true };
      },
      notifyAdmins: async () => {},
      members: { byId: async () => null, byEmail: async () => null },
      stageOf: async () => "visitor",
      recordStageEvent: async () => {},
      liveHoldersOf: async () => ["u-hal"],
      calendar: () => CAL,
      lapse: () => ({ currentSeasonId: CAL.currentSeasonId, cadence: "season_turn" }),
      now: () => new Date(),
      consentAfterInterviews: () => false,
      reviewFirst: () => false,
    }) as any;

  it("ROLES-2: somebody with no account gets an open role proposal, tagged, confirmed and before the circle", async () => {
    const r = await role("Open proposal role");
    const made = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-open", roleId: r, holderRef: "guest-1", commitmentPct: 40 }),
      holder: { name: "Rowan Test", email: "rowan@example.test", addressProved: true },
      confirmedOn: dayKey(NOW),
    });
    expect(made).toMatchObject({ ok: true, kind: "open-proposal", status: "confirmed", existing: false });
    if (!made.ok) return;
    const p = (await readOpenProposal(pool, made.id))!;
    expect(p.status).toBe("confirmed");
    expect(p.body.roles.map((x) => x.roleId)).toEqual([r]);
    expect(p.body.card?.commitmentPct).toBe(40);
    expect(p.targetSeasonId).toBe("s-next");
    const row = (await q("SELECT tag, tag_terms FROM open_role_proposals WHERE id = ?", [made.id]))[0];
    expect(row.tag).toBe(CROWDPOOL_TAG);
    expect(tagTermsOf(row.tag_terms)).toMatchObject({ partId: "part-open", commitmentPct: 40 });
    // A second confirm finds it.
    const again = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-open", roleId: r, holderRef: "guest-1", commitmentPct: 40 }),
      holder: { name: "Rowan Test", email: "rowan@example.test", addressProved: true },
      confirmedOn: dayKey(NOW),
    });
    expect(again).toMatchObject({ ok: true, existing: true, id: made.id });
  });

  it("ROLES-2: an open proposal is for the season the role starts in, when one was chosen (contract v1.2)", async () => {
    const r = await role("Open, later season");
    const made = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-open-later", roleId: r, holderRef: "guest-5", startSeasonId: "s-after" }),
      holder: { name: "Lark Test", email: "lark@example.test", addressProved: true },
      confirmedOn: dayKey(NOW),
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect((await readOpenProposal(pool, made.id))!.targetSeasonId).toBe("s-after");
    const gone = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-open-gone", roleId: r, holderRef: "guest-6", startSeasonId: "s-nowhere" }),
      holder: { name: "Gone Test", email: "gone@example.test", addressProved: true },
      confirmedOn: dayKey(NOW),
    });
    expect(gone).toMatchObject({ ok: false, body: { error: "start_season" } });
  });

  it("ROLES-2: an address nobody proved is refused and nothing is written", async () => {
    const r = await role("Unproved");
    const made = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-unproved", roleId: r, holderRef: "guest-2" }),
      holder: { name: "Sky Test", email: "sky@example.test", addressProved: false },
      confirmedOn: dayKey(NOW),
    });
    expect(made).toMatchObject({ ok: false, body: { error: "address_unproved" } });
    expect(Number((await q("SELECT COUNT(*) AS c FROM open_role_proposals WHERE email = ?", ["sky@example.test"]))[0].c)).toBe(0);
  });

  it("ROLES-2: adopted, the open proposal's application carries the tag on, and no cash price (S2)", async () => {
    const r = await role("Priced role");
    // The card lists a band, so an untagged adoption would write a price.
    await saveSections(pool, r, { ...EMPTY_SECTIONS, paid: true, payCeiling: { amount: 1200, currency: "XTS", per: "month" } }, "u-hal");
    const made = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-priced", roleId: r, holderRef: "guest-3", commitmentPct: 50 }),
      holder: { name: "Wren Test", email: "wren@example.test", addressProved: true },
      confirmedOn: dayKey(NOW),
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    const proposal = (await readOpenProposal(pool, made.id))!;
    const placed = await placeOnRoles(decide(), { account: "u-wren", proposal, adopterId: "u-hal", authority: `org.seat@${r}`, adopt: false });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const a = (await readApplication(pool, placed.applicationId))!;
    const row = (await q("SELECT tag, tag_terms FROM seat_applications WHERE id = ?", [a.id]))[0];
    expect(row.tag).toBe(CROWDPOOL_TAG);
    expect(tagTermsOf(row.tag_terms)).toMatchObject({ partId: "part-priced", commitmentPct: 50 });
    expect((a.settings as any).pay).toBeUndefined();
    expect(a.settings.clocks?.commitmentPct).toBe(50);
  });

  it("ROLES-2: an untagged open proposal is adopted as it always was, price and all", async () => {
    const r = await role("Ordinary priced role");
    await saveSections(pool, r, { ...EMPTY_SECTIONS, paid: true, payCeiling: { amount: 1200, currency: "XTS", per: "month" } }, "u-hal");
    const made = await createTaggedOpenProposal({ decide: decide() }, {
      offer: offer(),
      part: rolePart({ id: "part-plain", roleId: r, holderRef: "guest-4", commitmentPct: 50 }),
      holder: { name: "Fern Test", email: "fern@example.test", addressProved: true },
      confirmedOn: dayKey(NOW),
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    // Take the tag off, so the row is an ordinary proposal.
    await q("UPDATE open_role_proposals SET tag = NULL, tag_terms = NULL WHERE id = ?", [made.id]);
    const proposal = (await readOpenProposal(pool, made.id))!;
    const placed = await placeOnRoles(decide(), { account: "u-fern", proposal, adopterId: "u-hal", authority: `org.seat@${r}`, adopt: false });
    if (!placed.ok) throw new Error(JSON.stringify(placed));
    const a = (await readApplication(pool, placed.applicationId))!;
    expect((await q("SELECT tag FROM seat_applications WHERE id = ?", [a.id]))[0].tag).toBeNull();
    expect((a.settings as any).pay).toBeDefined();
  });

  // ── ROLES-3: the role library ───────────────────────────────────────────────

  it("ROLES-3: lists the listed, live roles the village marked, with band and minimum commitment", async () => {
    const shown = await role("Library shown");
    const unmarked = await role("Library unmarked");
    const unlisted = await role("Library unlisted");
    const inactive = await role("Library inactive");
    const venture = await role("Library venture");
    const hidden = await role("Library hidden band");
    for (const id of [shown, unlisted, inactive, venture, hidden]) expect(await markCrowdpoolRole(pool, id, true)).toBe(true);
    expect(await markCrowdpoolRole(pool, "no-such-role", true)).toBe(false);
    await q("UPDATE org_roles SET commitment_min = 30 WHERE id = ?", [shown]);
    await q("UPDATE org_roles SET listed = 0 WHERE id = ?", [unlisted]);
    await q("UPDATE org_roles SET active = 0 WHERE id = ?", [inactive]);
    await q("UPDATE org_roles SET future_venture = 1 WHERE id = ?", [venture]);
    await saveSections(pool, shown, { ...EMPTY_SECTIONS, paid: true, payCeiling: { amount: 900, currency: "XTS", per: "month" }, payVisibility: "show" }, "u-hal");
    await saveSections(pool, hidden, { ...EMPTY_SECTIONS, paid: true, payCeiling: { amount: 700, currency: "XTS", per: "month" }, payVisibility: "hide" }, "u-hal");

    const stranger = { villageShows: false, readsTerms: false, edits: false };
    const lib = await crowdpoolRoleLibrary(pool, stranger);
    const ids = lib.map((x) => x.roleId);
    expect(ids).toContain(shown);
    expect(ids).toContain(hidden);
    for (const id of [unmarked, unlisted, inactive, venture]) expect(ids).not.toContain(id);
    const s = lib.find((x) => x.roleId === shown)!;
    expect(s).toMatchObject({ band: { amount: 900, currency: "XTS", per: "month" }, bandHidden: false, commitmentMin: 30 });
    // A hidden band never reaches a reader the ceiling gate refuses; an editor reads it.
    expect(lib.find((x) => x.roleId === hidden)).toMatchObject({ band: null, bandHidden: true });
    const editor = await crowdpoolRoleLibrary(pool, { villageShows: false, readsTerms: false, edits: true });
    expect(editor.find((x) => x.roleId === hidden)?.band).toEqual({ amount: 700, currency: "XTS", per: "month" });
    // Unmarking takes it out.
    await markCrowdpoolRole(pool, shown, false);
    expect((await crowdpoolRoleLibrary(pool, stranger)).map((x) => x.roleId)).not.toContain(shown);
  });

  // ── ROLES-4: the ready renewal ──────────────────────────────────────────────

  /** A tagged application, adopted by Hal and held in force, with its term's end. */
  const inForce = async (name: string, partId: string, over: Partial<RolePart> = {}) => {
    const r = await role(name);
    const words = await taggedApplicationWords(pool, r, over.commitmentPct ?? 30);
    const made = await tagged(r, partId, over, { alignedWords: words!.body });
    if (!made.ok) throw new Error(JSON.stringify(made));
    h.state.viewer = "u-hal";
    expect((await h.call("POST", `/api/governance/role-applications/${made.id}/adopt`)).status).toBe(200);
    h.state.viewer = "u-ana";
    const a = (await readApplication(pool, made.id))!;
    return { roleId: r, id: made.id, termEndsAt: a.termEndsAt };
  };
  /** The sweep, with the crowdpool answering live for one part only: earlier cases' commitments stay out of it. */
  const renewals = (now: Date, part: string, live: boolean | null = true) =>
    openCrowdpoolRenewals({
      getPool: () => pool,
      calendar: () => CAL,
      now: () => now,
      live: live === null ? null : async (terms) => live && terms.partId === part,
      memberById: async (id) => PEOPLE[id] ?? null,
    });

  it("ROLES-4: at the season turn a confirmed multi-year commitment opens the ready renewal, pre-filled, and extends nothing", async () => {
    const t = await inForce("Renewed role", "part-renew");
    const near = new Date(t.termEndsAt.getTime() - 10 * DAY);
    const out = await renewals(near, "part-renew");
    expect(out.refused.filter((x) => x.applicationId === t.id)).toEqual([]);
    expect(out.opened).toHaveLength(1);
    const renewal = (await readApplication(pool, out.opened[0]))!;
    expect(renewal.supersedesId).toBe(t.id);
    expect(renewal.seatIds).toEqual([t.roleId]);
    expect(renewal.candidateUserId).toBe("u-ana");
    expect(renewal.answers?.terms?.commitmentPct).toBe(30);
    expect(renewal.status).toBe("awaiting-holder");
    const row = (await q("SELECT tag, tag_terms FROM seat_applications WHERE id = ?", [renewal.id]))[0];
    expect(row.tag).toBe(CROWDPOOL_TAG);
    expect(tagTermsOf(row.tag_terms)?.partId).toBe("part-renew");
    // NOTHING EXTENDS A SEAT BY ITSELF (III.4): the held terms keep their end, the one seating is the old one, and the
    // renewal waits on a holder's press.
    expect((await readApplication(pool, t.id))!.termEndsAt.getTime()).toBe(t.termEndsAt.getTime());
    expect(Number((await q("SELECT COUNT(*) AS c FROM org_role_assignments WHERE application_id = ?", [renewal.id]))[0].c)).toBe(0);
    // Nobody clicked at the season turn, so nobody aligned on Ana's behalf.
    expect(await alignedBy(renewal.textId!, "u-ana")).toBe(0);
    // And the crowdpool reads where its role stands.
    const seat = await crowdpoolSeatOf(pool, "u-ana", "part-renew");
    expect(seat.applications.map((x) => x.id)).toEqual([t.id, renewal.id]);
    expect(seat.refusedRenewal).toBe(false);
  });

  it("ROLES-4: terms the candidate never aligned with are not in force, and are not sent to the door", async () => {
    const r = await role("Never aligned");
    const made = await tagged(r, "part-unaligned");
    if (!made.ok) throw new Error(JSON.stringify(made));
    h.state.viewer = "u-hal";
    expect((await h.call("POST", `/api/governance/role-applications/${made.id}/adopt`)).status).toBe(200);
    h.state.viewer = "u-ana";
    const a = (await readApplication(pool, made.id))!;
    const out = await renewals(new Date(a.termEndsAt.getTime() - 10 * DAY), "part-unaligned");
    expect(out.opened).toHaveLength(0);
    expect(out.refused.filter((x) => x.applicationId === made.id)).toEqual([]);
  });

  it("ROLES-4: run again, it opens nothing twice", async () => {
    const t = await inForce("Renewed once", "part-once-renew");
    const near = new Date(t.termEndsAt.getTime() - 10 * DAY);
    expect((await renewals(near, "part-once-renew")).opened).toHaveLength(1);
    expect((await renewals(near, "part-once-renew")).opened).toHaveLength(0);
    expect(Number((await q("SELECT COUNT(*) AS c FROM seat_applications WHERE supersedes_id = ?", [t.id]))[0].c)).toBe(1);
  });

  it("ROLES-4: a commitment the crowdpool does not hold live, or has not answered for, opens nothing", async () => {
    const t = await inForce("Not live", "part-not-live");
    const near = new Date(t.termEndsAt.getTime() - 10 * DAY);
    expect((await renewals(near, "part-not-live", false)).opened).toHaveLength(0);
    expect((await renewals(near, "part-not-live", null)).opened).toHaveLength(0);
    expect(Number((await q("SELECT COUNT(*) AS c FROM seat_applications WHERE supersedes_id = ?", [t.id]))[0].c)).toBe(0);
  });

  it("ROLES-4: a commitment whose years are spent, or a term not near its end, opens nothing", async () => {
    const spent = await inForce("Years spent", "part-spent", { years: 0.01 });
    expect((await renewals(new Date(spent.termEndsAt.getTime() - 10 * DAY), "part-spent")).opened).toHaveLength(0);
    const early = await inForce("Not yet", "part-not-yet");
    expect((await renewals(new Date(early.termEndsAt.getTime() - (RENEWAL_LEAD_DAYS + 5) * DAY), "part-not-yet")).opened).toHaveLength(0);
    // CONTROL: the same seat inside the lead does renew.
    expect((await renewals(new Date(early.termEndsAt.getTime() - 10 * DAY), "part-not-yet")).opened).toHaveLength(1);
  });

  it("ROLES-4: a renewal the village refuses is the last word, and the crowdpool reads it as refused (S1)", async () => {
    const t = await inForce("Refused renewal", "part-refused");
    const near = new Date(t.termEndsAt.getTime() - 10 * DAY);
    const [rid] = (await renewals(near, "part-refused")).opened;
    expect(rid).toBeTruthy();
    await q("UPDATE seat_applications SET status = 'not-adopted' WHERE id = ?", [rid]);
    expect((await crowdpoolSeatOf(pool, "u-ana", "part-refused")).refusedRenewal).toBe(true);
    expect((await renewals(near, "part-refused")).opened).toHaveLength(0);
  });

  it("ROLES-4: the season turn itself runs the renewals, once the crowdpool has answered which commitments are live", async () => {
    const t = await inForce("Season turn role", "part-turn");
    const turnAt = new Date(t.termEndsAt.getTime() - 10 * DAY);
    const turnDeps = {
      getPool: () => pool,
      notify: async () => ({ inserted: true }) as any,
      notifyAdmins: async () => {},
      closer: h.closers.role_application,
      lapse: () => ({ currentSeasonId: CAL.currentSeasonId, cadence: "season_turn" as const }),
      calendar: () => CAL,
      now: () => turnAt,
    } as any;
    // Nothing answered yet: the turn opens nothing.
    expect(await runSeasonTurn(turnDeps)).not.toMatch(/crowdpool renewal/);
    answerCommitmentLive(async (terms) => terms.partId === "part-turn");
    expect(await runSeasonTurn(turnDeps)).toMatch(/1 crowdpool renewal\(s\) opened/);
    expect(Number((await q("SELECT COUNT(*) AS c FROM seat_applications WHERE supersedes_id = ?", [t.id]))[0].c)).toBe(1);
  });

  // ── K5: one period, one posting ─────────────────────────────────────────────

  it("K5: a crowdpool seat gets no End of Moon pay line, while an untagged seat on the same paid terms does", async () => {
    const moon = moonOf(LUNAR_CLOCK.boundsFor(new Date("2026-10-20T12:00:00Z")), "UTC");
    // Paid terms on BOTH, so only the tag can tell them apart: the guard is what keeps the crowdpool seat unpaid here.
    const paid = { v: 1, pay: { kind: "fixed", amountMinor: 100000, currency: "XTS", per: "moon" }, allowance: { kind: "flat", amountMinor: 5000, currency: "XTS", per: "moon" } };
    await q("INSERT INTO users (id, name, email, password_hash, role) VALUES ('u-moon', 'Moss Test', 'moss@example.test', 'x', 'member')");
    const rTagged = await role("Moon tagged");
    const rPlain = await role("Moon plain");
    for (const [id, roleId] of [["sa-k5tagged0000001", rTagged], ["sa-k5plain00000001", rPlain]]) {
      await q(
        "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status) VALUES (?,?,?,?,?,?,?, 'adopted')",
        [id, "u-moon", "u-moon", JSON.stringify([roleId]), JSON.stringify(paid), "h", "2027-06-01 00:00:00"],
      );
      await q("INSERT INTO org_role_assignments (id, org_role_id, holder_kind, user_id, holder_key, application_id, started_at) VALUES (?,?,?,?,?,?,?)", [`as-${id}`, roleId, "member", "u-moon", "u-moon", id, "2026-09-01 00:00:00"]);
    }
    expect(await tagApplication(pool, "sa-k5tagged0000001", { v: 1, campaignId: "camp-1", offerId: "offer-k5", partId: "part-k5", roleId: rTagged, commitmentPct: 50, years: 7, from: "2026-09-01", startSeasonId: null })).toBe(true);
    const frame = await loadFrame(pool, "u-moon", moon, { timeZone: "UTC", seasons: [] });
    const lines = linesFromTerms(frame.terms, moon.days);
    // The untagged seat is paid as it always was, pay and allowance; the crowdpool seat has no line of any kind.
    expect(lines.filter((l) => l.applicationId === "sa-k5plain00000001").map((l) => l.kind).sort()).toEqual(["allowance", "pay"]);
    expect(lines.filter((l) => l.applicationId === "sa-k5tagged0000001")).toEqual([]);
    // The role is still the member's, and the recap still names it: only its pay line is gone.
    expect(frame.roles.map((r) => r.roleId)).toContain(rTagged);
  });

  // ── ROLES-5: the Founding Seeder ────────────────────────────────────────────

  const pathDeps = () => ({ getPool: () => pool, members: { byId: async (id: string) => PEOPLE[id] ? { ...PEOPLE[id], email: `${id}@example.test` } : null, byEmail: async () => null } as any });
  const lot = { kind: "lot" as const, categoryId: "cat-1", preferredLotIds: [], assignedLotId: null };

  it("ROLES-5: a co-founder who takes a lot is on the resident path, once, with no second record", async () => {
    const first = await foundingSeederOnResidentPath(pathDeps(), { offer: { place: lot, state: "confirmed" }, holder: { email: "seeder@example.test", name: "Seed Test" } });
    expect(first).toMatchObject({ ok: true, outcome: "created" });
    if (!first.ok) return;
    const rows = await q("SELECT path_id, source, state FROM path_enrollments WHERE person_key = ?", [first.personKey]);
    expect(rows).toEqual([{ path_id: "resident", source: SEEDER_SOURCE, state: "active" }]);
    const again = await foundingSeederOnResidentPath(pathDeps(), { offer: { place: lot, state: "delivering" }, holder: { email: "seeder@example.test", name: "Seed Test" } });
    expect(again).toMatchObject({ ok: true, outcome: "already", personKey: first.personKey });
    expect(await q("SELECT path_id FROM path_enrollments WHERE person_key = ?", [first.personKey])).toHaveLength(1);
    // A member is keyed by their account.
    const member = await foundingSeederOnResidentPath(pathDeps(), { offer: { place: lot, state: "confirmed" }, holder: { userId: "u-hal" } });
    expect(member).toMatchObject({ ok: true, personKey: "u-hal" });
  });

  // ── The steward's mark and the seats read ──────────────────────────────────

  it("the steward's toggle list: every live role of the village's own, its mark, and whether the library serves it", async () => {
    const marked = await role("Toggle marked");
    const unlisted = await role("Toggle unlisted");
    const venture = await role("Toggle venture");
    await q("UPDATE org_roles SET listed = 0 WHERE id = ?", [unlisted]);
    await q("UPDATE org_roles SET future_venture = 1 WHERE id = ?", [venture]);
    expect(await markCrowdpoolRole(pool, marked, true)).toBe(true);
    expect(await markCrowdpoolRole(pool, unlisted, true)).toBe(true);
    // Marking again as already marked still finds the role.
    expect(await markCrowdpoolRole(pool, marked, true)).toBe(true);
    const marks = await crowdpoolRoleMarks(pool);
    expect(marks.find((m) => m.roleId === marked)).toMatchObject({ listed: true, roleListed: true, inLibrary: true });
    expect(marks.find((m) => m.roleId === unlisted)).toMatchObject({ listed: true, roleListed: false, inLibrary: false });
    expect(marks.map((m) => m.roleId)).not.toContain(venture);
    // inLibrary is exactly the library a co-founder reads.
    const library = (await crowdpoolRoleLibrary(pool, { villageShows: true, readsTerms: true, edits: false })).map((r) => r.roleId);
    for (const m of marks) expect(library.includes(m.roleId), m.roleId).toBe(m.inLibrary);
  });

  it("the seats read: an offer's roles in chain order, with a refused renewal shown and nothing paused", async () => {
    const t = await inForce("Seats read", "part-seats-read");
    const near = new Date(t.termEndsAt.getTime() - 10 * DAY);
    const [rid] = (await renewals(near, "part-seats-read")).opened;
    await q("UPDATE seat_applications SET status = 'not-adopted' WHERE id = ?", [rid]);
    const seats = await crowdpoolSeatsOfOffer(pool, "offer-1");
    const mine = seats.find((x) => x.partId === "part-seats-read")!;
    expect(mine.applications.map((a) => a.id)).toEqual([t.id, rid]);
    expect(mine).toMatchObject({ roleId: t.roleId, candidateUserId: "u-ana", refusedRenewal: true });
    expect((await crowdpoolSeatsOfOffer(pool, "offer-nobody-made"))).toEqual([]);
  });

  it("the seeder listener over the real resident path: a confirmed lot offer seats its people, a seat offer nobody", async () => {
    const listener = crowdpoolSeederListener({
      ...pathDeps(),
      offerOf: async (id) =>
        id === "o-lot"
          ? { place: lot, state: "confirmed", holders: [{ email: "listener@example.test", name: "Lis Test" }] }
          : { place: { kind: "seat" }, state: "confirmed", holders: [{ email: "seatonly@example.test" }] },
    });
    const before = Number((await q("SELECT COUNT(*) AS c FROM path_enrollments WHERE source = ?", [SEEDER_SOURCE]))[0].c);
    await listener({ kind: "offer-confirmed", offerId: "o-lot" });
    await listener({ kind: "offer-confirmed", offerId: "o-lot" });
    await listener({ kind: "offer-confirmed", offerId: "o-seat" });
    expect(Number((await q("SELECT COUNT(*) AS c FROM path_enrollments WHERE source = ?", [SEEDER_SOURCE]))[0].c)).toBe(before + 1);
  });

  it("ROLES-5: a seat, no place, or an offer not yet confirmed is not a Founding Seeder", async () => {
    const before = Number((await q("SELECT COUNT(*) AS c FROM path_enrollments"))[0].c);
    const seat = await foundingSeederOnResidentPath(pathDeps(), { offer: { place: { kind: "seat" }, state: "confirmed" }, holder: { email: "seat@example.test" } });
    expect(seat).toEqual({ ok: false, why: "not-a-lot" });
    const none = await foundingSeederOnResidentPath(pathDeps(), { offer: { place: { kind: "none" }, state: "confirmed" }, holder: { email: "none@example.test" } });
    expect(none).toEqual({ ok: false, why: "not-a-lot" });
    const early = await foundingSeederOnResidentPath(pathDeps(), { offer: { place: lot, state: "accepted" }, holder: { email: "early@example.test" } });
    expect(early).toEqual({ ok: false, why: "not-confirmed" });
    expect(Number((await q("SELECT COUNT(*) AS c FROM path_enrollments"))[0].c)).toBe(before);
  });
});
