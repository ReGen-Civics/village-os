/**
 * The village's own crowdpool, through its routes, against a real schema (crowdpool lane ENGINE,
 * tasks ENGINE-3 to ENGINE-6b and ENGINE-11).
 *
 *   ENGINE-3  the campaign read is behind the visitor gate; it carries no holder name, address or
 *             per-offer figure, and below the public floor no total at all.
 *   ENGINE-4  interest: the asker's own address, once; never in any tally; a stranger is refused.
 *   ENGINE-5  for every refusal code the server answers exactly `checkOffer`'s codes for the same
 *             body; a band in the body is ignored for the card's; nobody reads or moves another's
 *             offer; a shortlisted offer cannot be edited, and a sent one cannot be edited into a
 *             failing one.
 *   ENGINE-6  a person cannot shortlist; a steward cannot answer their own offer; waitlist and
 *             decline need a reason; accept all is shut below either floor, its preview is the
 *             contract's `acceptAll`, and the press must carry the list the preview showed; a freed
 *             place goes to the waitlist in order.
 *   ENGINE-6b confirming records the agreement by id and hash and makes one tagged application per
 *             role; a second confirm is a no-op; a changed agreement or a passed window is refused.
 *
 * The routes are registered on a stand-in app and called with stand-in requests, the shape
 * server/routes/budgets.test.ts uses; the store is a scratch schema. No TEST_DATABASE_URL: skips.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { adminGateWasConsulted, markAdminGate } from "../lib/adminGate";
import { apiBehindEntrance, pageBehindEntrance } from "../../shared/entrance";
import { acceptAll, carryRateKey, checkOffer, inTier, partValue, personKeyOf, type CampaignSettings, type Offer, type OfferPart } from "../../shared/crowdpool";
import { lotSettings, settings as seatSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import { ackVersionOf, addAgreementVersion, addInterest, campaignById, heldLockName, insertCampaign, readTestMark, recordAcknowledgement, recordApprovals, removeTestCampaign, replaceLotTable, setTestMark, updateCampaign, type CampaignWrite } from "../repos/crowdpool";
import { OFFER_WORDS_MAX, PLATFORM_ACKNOWLEDGEMENT } from "../../shared/crowdpoolRoutes";
import { draftFromEngine, offerBody, type OfferDraft } from "../../client/src/components/crowdpool/api";
import { writtenWords } from "../../client/src/components/crowdpool/heldSaves";
import { agreePartValue, commitmentStillLive, insertOffer, offerById, offersOfCampaign, offerValueVersion, proposePartValue, secondKeyPartValue } from "../repos/crowdpoolOffers";
import { HOLDER_ASKS_PER_HOUR, PUBLIC_APPROVALS_STAND_IN, STATUS_READS_PER_HOUR } from "./crowdpoolVillage";
import { equityHeldFrom, register as registerVillage, registerCrowdpoolHolderConfirm, roleCardsFrom, type CrowdpoolVillageDeps, type RoleCardTerms } from "./crowdpoolVillage";
import { loadTokenRegistry, memberAccount } from "../lib/ledger";
import { faucetFor, mint } from "../lib/economy";
import { EARNED_EQUITY_TOKEN } from "../../shared/crowdpool";
import type { ModuleLifecycle } from "../../shared/modules";
import { register as registerAdmin } from "./crowdpoolAdmin";
import { onCrowdpoolEvent, type CrowdpoolEvent } from "./crowdpoolEvents";
import { crowdpoolNoticeCloser, endNoticesIfVotingClosed, type StopVoteDeps } from "../lib/crowdpoolNotice";
import { ballotById, castVote, closeBallot } from "../lib/ballots";
import { routeOutcome, type LandingDeps } from "../lib/applyDue";
import { effectiveLifecycle, loadModuleSettings, onModuleLifecycleChange, setModuleLifecycle } from "../lib/modules";
import { CROWDPOOL_NOTICE, NOTICE_SYSTEM } from "../../shared/crowdpoolNotice";
import { acceptDelegations, setDelegation } from "../lib/delegation";
import { crowdpoolOfferSentHandler, type OfferSentNotice } from "../lib/crowdpoolOfferSent";
import { jobStore } from "../repos/flowStore";
import { setVariable } from "../lib/variables";
import { createOrgRole } from "../lib/orgChart";
import { saveSections } from "../lib/roleCardSections";
import { EMPTY_SECTIONS } from "../../shared/roleCardSections";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;
const ROUTES: Array<{ method: string; re: RegExp; keys: string[]; h: Handler }> = [];
const app: any = {};
for (const m of ["get", "post", "put", "delete", "patch"]) {
  app[m] = (pattern: string, h: Handler) => {
    const keys: string[] = [];
    const re = new RegExp(`^${pattern.replace(/:([A-Za-z]+)/g, (_s, k: string) => (keys.push(k), "([^/]+)"))}$`);
    ROUTES.push({ method: m.toUpperCase(), re, keys, h });
  };
}

const USERS: Record<string, any> = {
  "u-wren": { id: "u-wren", name: "Wren Halloway", email: "Wren@Example.test", emailVerifiedAt: "2026-01-01T00:00:00.000Z", role: "member" },
  "u-ana": { id: "u-ana", name: "Anabel Quintero", email: "anabel@example.test", role: "member" },
  "u-bo": { id: "u-bo", name: "Bo Ruiz", email: "bo@example.test", role: "member" },
  "u-steward": { id: "u-steward", name: "Sam Steward", email: "sam@example.test", role: "member" },
  "u-other": { id: "u-other", name: "Other Steward", email: "other@example.test", role: "member" },
  "u-guest": { id: "u-guest", name: "Gale Guest", email: "gale@example.test", emailVerifiedAt: "2026-01-01T00:00:00.000Z", role: "member", belowMembers: true },
};
let holders = new Set<string>();
/** K14: the village vote that can stop a member notice, wired per test (absent: no notice opens, as before). */
let noticeVote: StopVoteDeps | undefined;
/** K46: who holds the admin's repair power (`operator.recover`) in these tests. */
const recoverers = new Set(["u-steward"]);
/** K46: what lanes FLOW's and ECON's removal seams were asked, in order. */
const seamLog: string[] = [];
let clock = new Date("2026-12-12T15:00:00.000Z");
const TODAY = "2026-12-12";
const TODAY_NEXT = "2026-12-13";
let todayOverride: string | null = null;
let lifecycle: ModuleLifecycle = "members";

interface Call {
  ip?: string;
  user?: string | null;
  visitor?: string | null;
  body?: unknown;
  query?: Record<string, string>;
}
async function call(method: string, path: string, o: Call = {}) {
  const r = ROUTES.find((x) => x.method === method && x.re.test(path));
  if (!r) throw new Error(`no route ${method} ${path}`);
  const m = path.match(r.re)!;
  const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
  const out: { status: number; body: any; gated: boolean; headers: Record<string, string> } = { status: 200, body: undefined, gated: false, headers: {} };
  const res: any = {
    status(c: number) {
      out.status = c;
      return res;
    },
    set(name: string, value: string) {
      out.headers[name] = value;
      return res;
    },
    json(b: any) {
      out.body = JSON.parse(JSON.stringify(b));
      return res;
    },
  };
  const req: any = { user: o.user ? USERS[o.user] : null, visitorKey: o.visitor ?? null, clientIp: o.ip, params, body: o.body ?? {}, query: o.query ?? {}, headers: {} };
  await r.h(req, res);
  out.gated = adminGateWasConsulted(req);
  return out;
}

/** The role cards the routes copy from: a priced card with a least commitment of 30, and an unpriced one. */
const CARDS: Record<string, RoleCardTerms> = {
  "role-a": { band: { amount: 3000, currency: "EUR", per: "month" }, commitmentMin: 30 },
  "role-b": { band: null, commitmentMin: null },
};
const tagged: Array<{ offerId: string; partId: string; season?: string }> = [];
const opened: Array<{ offerId: string; partId: string; email: string; proved: boolean }> = [];
const limits = new Map<string, number>();
const held: Record<string, number> = {};
const ended: string[] = [];
const LIBRARY = [{ roleId: "role-a", name: "Host", circleId: null, aim: null, band: CARDS_BAND(), bandHidden: false, commitmentMin: 30, comingSoon: false }];
/** What ROLES' library answers in this test; a test may swap it for a hidden band (K29). */
let libraryNow: unknown[] = LIBRARY;
function CARDS_BAND() { return { amount: 3000, currency: "EUR", per: "month" }; }
/** The people the tests make offers as, each past the co-founder gate unless a test says otherwise. */
const MAKERS = [{ userId: "u-wren", emailKey: "wren@example.test" }, { userId: "u-ana", emailKey: "anabel@example.test" }, { userId: "u-bo", emailKey: "bo@example.test" }, { userId: "u-steward", emailKey: "sam@example.test" }, { userId: "u-other", emailKey: "other@example.test" }, { userId: "u-guest", emailKey: "gale@example.test" }, { userId: null, emailKey: "wren@example.test" }];
const failTagging = new Set<string>();

// What a co-founder's browser sends.
const roleIn = (over: Record<string, unknown> = {}) => ({ id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 5, ...over });
const cashIn = (minor: number, over: Record<string, unknown> = {}) => ({ id: "c1", kind: "cash", amountMinor: minor, years: 1, ...over });
const goodsIn = (minor: number, over: Record<string, unknown> = {}) => ({ id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: minor, years: 1, ...over });
const bodyOf = (parts: unknown[], over: Record<string, unknown> = {}) => ({ seatKind: "person", holders: [{ ref: "self", name: "Wren" }], place: { kind: "seat" }, parts, ...over });

/** The same body as the contract reads it: the card's band copied in, holders by ref, the maker an account (K16). */
function asOffer(body: any): Pick<Offer, "seatKind" | "holders" | "place" | "parts"> {
  const parts: OfferPart[] = body.parts.map((p: any) => (p.kind === "role" ? { ...p, needId: p.needId ?? null, band: CARDS[p.roleId]?.band ?? null, commitmentMin: CARDS[p.roleId]?.commitmentMin ?? null } : { ...p, needId: p.needId ?? null }));
  const place = body.place.kind === "lot" ? { ...body.place, preferredLotIds: body.place.preferredLotIds ?? [], assignedLotId: null } : body.place;
  return { seatKind: body.seatKind, holders: body.holders.map((h: any) => (h.ref === "self" ? { ref: h.ref, accountRef: "u-wren" } : { ref: h.ref })), place, parts };
}

function writeOf(s: CampaignSettings, slug: string, over: Partial<CampaignWrite> = {}): CampaignWrite {
  const { categories: _c, lots: _l, approvals: _a, ...rest } = s;
  return {
    slug, title: `Campaign ${slug}`, summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null,
    settings: { ...rest, lotAssignment: "steward" }, tokensPerUnit: 1, ...over,
  };
}

describe.skipIf(!testDbConfigured())("the village crowdpool's routes", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  /** K47: the pool the village's and the stewards' routes use while a test points them at another (an isolation level). */
  let routePool: mysql.Pool | null = null;
  /** K57 C1: when set, Send counts equity with the production reader over the ledger's own rows, on the connection it is given. */
  let realEquity: NonNullable<CrowdpoolVillageDeps["equityHeld"]> | null = null;
  const ids: Record<string, string> = {};
  const events: CrowdpoolEvent[] = [];

  async function campaign(slug: string, s: CampaignSettings, over: Partial<CampaignWrite> = {}) {
    const id = await insertCampaign(pool, writeOf(s, slug, over), "u-steward");
    if (s.mode === "lots") await replaceLotTable(pool, id, s.categories, s.lots.map((l) => ({ ...l, source: "hand" as const, confirmed: true })), "u-steward");
    if (s.approvals) await recordApprovals(pool, id, s.approvals.recordedBy, s.approvals.note, new Date(s.approvals.recordedAt));
    ids[slug] = id;
    return id;
  }

  /**
   * Makes and sends an offer for a maker, returning its id. The links go out at Send (K16 timing), and unless the test
   * says otherwise everybody named then presses theirs, so the offer is ready for a steward.
   */
  async function sent(slug: string, maker: Call, body: unknown, o: { confirm?: boolean } = {}) {
    const made = await call("POST", `/api/crowdpool/village/${slug}/offers`, { ...maker, body });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const s = await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, maker);
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    if (o.confirm !== false) await confirmHolders(made.body.offer.id);
    return made.body.offer.id as string;
  }
  /** K16: each named holder presses the link they were sent, once. */
  const pressed = new Set<string>();
  async function confirmHolders(offerId: string) {
    for (const e of events) {
      if (e.kind !== "holder-confirm-requested" || e.offerId !== offerId || pressed.has(e.token)) continue;
      pressed.add(e.token);
      expect((await call("POST", "/api/crowdpool/holders/confirm", { body: { token: e.token } })).status).toBe(200);
    }
  }
  const steward = (to: string, offerId: string, extra: Record<string, unknown> = {}) =>
    call("POST", `/api/admin/crowdpool/offers/${offerId}/move`, { user: "u-steward", body: { to, ...extra } });

  /** K63: a confirmed co-founder leaves today, by the room's two steps: the dry run, then the press that carries its answer. */
  const leaving = async (offerId: string) => {
    const path = `/api/admin/crowdpool/offers/${offerId}/leaving`;
    const basedOn = (await call("GET", `/api/admin/crowdpool/offers/${offerId}`, { user: "u-steward" })).body.mark;
    const seen = await call("POST", path, { user: "u-steward", body: { dryRun: true, lastDay: todayOverride ?? TODAY, basedOn } });
    expect(seen.status, JSON.stringify(seen.body)).toBe(200);
    return call("POST", path, { user: "u-steward", body: { lastDay: todayOverride ?? TODAY, reason: "left after a conversation", basedOn, shown: seen.body.shown } });
  };

  /** Lane FLOW's endLotLease as it behaves: ends the lease row once and reports it. */
  const endLease = async (leaseId: string, _by: string) => {
    ended.push(leaseId);
    await pool.query("UPDATE `crowdpool_lot_leases` SET `holds` = 0, `ended_at` = ? WHERE `id` = ? AND `ended_at` IS NULL", [new Date(), leaseId]); // module-review-ok: fixture SQL standing in for FLOW
    return { ok: true };
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const common = {
      getPool: () => routePool ?? pool,
      authedUser: async (req: any) => req.user ?? null,
      today: () => todayOverride ?? TODAY,
      now: () => clock,
    };
    registerCrowdpoolHolderConfirm(app, {
      getPool: () => routePool ?? pool,
      overLimit: async (bucket: string, max: number) => {
        const n = (limits.get(bucket) ?? 0) + 1;
        limits.set(bucket, n);
        return n > max;
      },
      clientIp: (req: any) => req.clientIp ?? "10.0.0.1",
      lifecycle: () => lifecycle,
      now: () => clock,
    });
    registerVillage(app, {
      ...common,
      get noticeVote() {
        return noticeVote;
      },
      verifiedAddress: async (req: any) => req.visitorKey ?? null,
      overLimit: async (bucket: string, max: number) => {
        const n = (limits.get(bucket) ?? 0) + 1;
        limits.set(bucket, n);
        return n > max;
      },
      clientIp: (req: any) => req.clientIp ?? "10.0.0.1",
      timezone: () => "America/Costa_Rica",
      instanceId: () => "inst-test",
      villageName: () => "A test village",
      origin: () => "https://village.example.test",
      roleCards: async (roleIds) => new Map(roleIds.filter((r) => CARDS[r]).map((r) => [r, CARDS[r]])),
      roleLibrary: async () => libraryNow,
      userById: async (id: string) => USERS[id] ?? null,
      tagRole: async ({ offer, part, candidate }) => {
        if (failTagging.has(part.id)) throw new Error("the roles seam is down");
        if (candidate?.belowMembers) return { ok: false, status: 403, body: { error: "members_only" } };
        // The member door's own refusal of a season that is over (server/routes/seatApplications.ts).
        if (part.startSeasonId === "season-over") return { ok: false, status: 409, body: { error: "season_ended", field: "seasonId" } };
        tagged.push({ offerId: offer.offer.id, partId: part.id, ...(part.startSeasonId ? { season: part.startSeasonId } : {}) });
        return { ok: true, kind: "application", id: `sa-${part.id}`, status: "awaiting-holder", existing: false };
      },
      tagOpenProposal: async ({ offer, part, holder }) => {
        opened.push({ offerId: offer.offer.id, partId: part.id, email: holder.email, proved: holder.addressProved });
        return { ok: true, kind: "open-proposal", id: `op-${part.id}`, status: "awaiting", existing: false };
      },
      equityHeld: async (userId: string, db?: import("../repos/crowdpool").Db) => (realEquity ? realEquity(userId, db) : held[userId] === undefined ? null : { balanceMinor: held[userId], decimals: 0 }),
      endLotLease: endLease,
    });
    registerAdmin(app, {
      ...common,
      get noticeVote() {
        return noticeVote;
      },
      // K49 point 12: the address a steward's device proved at the entrance counts as theirs on the admin routes too.
      verifiedAddress: async (req: any) => req.visitorKey ?? null,
      endLotLease: endLease,
      userById: async (id: string) => USERS[id] ?? null,
      liveHoldersOf: async () => Array.from(holders),
      testCampaignSeams: {
        flow: { reachedLedger: async () => (seamLog.push("flow.reachedLedger"), []), remove: async (_conn, _c, ids) => (seamLog.push(`flow.remove:${ids.length}`), { letters: 0, jobs: 0 }) },
        econ: { reachedLedger: async () => (seamLog.push("econ.reachedLedger"), []), remove: async (_conn, _c, ids) => (seamLog.push(`econ.remove:${ids.length}`), { moneyIn: 0 }) },
      },
      guardCapability: async (req: any, res: any, cap: string) => {
        markAdminGate(req);
        if (cap === "crowdpool.manage" && req.user && holders.has(req.user.id)) return true;
        if (cap === "operator.recover" && req.user && recoverers.has(req.user.id)) return true;
        res.status(req.user ? 403 : 401).json({ error: req.user ? "forbidden" : "auth_required" });
        return false;
      },
    });
    onCrowdpoolEvent((e) => {
      events.push(e);
    });
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    for (const t of ["crowdpool_campaigns", "crowdpool_lot_categories", "crowdpool_lots", "crowdpool_interest", "crowdpool_offers", "crowdpool_offer_holders", "crowdpool_offer_parts", "crowdpool_offer_events", "crowdpool_agreements", "crowdpool_needs", "crowdpool_approvals", "crowdpool_acknowledgements", "crowdpool_lot_leases", "crowdpool_updates"]) {
      await pool.query(`DELETE FROM \`${t}\``); // module-review-ok: fixture SQL empties the scratch schema's crowdpool tables
    }
    holders = new Set(["u-steward", "u-other"]);
    clock = new Date("2026-12-12T15:00:00.000Z");
    tagged.length = 0;
    opened.length = 0;
    limits.clear();
    for (const k of Object.keys(held)) delete held[k];
    realEquity = null;
    ended.length = 0;
    failTagging.clear();
    events.length = 0;
    pressed.clear();
    lifecycle = "members";
    await campaign("seats", seatSettings());
    await campaign("lots", lotSettings());
    const version = ackVersionOf(PLATFORM_ACKNOWLEDGEMENT);
    for (const m of MAKERS) await recordAcknowledgement(pool, { ...m, textVersion: version, campaignId: null });
  });

  // ── ENGINE-3 ──────────────────────────────────────────────────────────────

  it("the campaign read and every co-founder read sit behind the visitor gate", () => {
    for (const p of ["/api/crowdpool/village/seats", "/api/crowdpool/village/seats/agreement", "/api/crowdpool/village/seats/mine", "/api/crowdpool/offers/co-1", "/api/crowdpool/status/abcdefghijklmnopqrstuvwxyz"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
    }
  });

  it("the read carries no name, address or per-offer figure, and below the floor no total", async () => {
    const UNIQUE = 1_234_567;
    const id = await sent("seats", { visitor: "wren@example.test" }, bodyOf([roleIn(), cashIn(UNIQUE)], { holders: [{ ref: "self", name: "Wren Halloway" }, { ref: "h2", name: "Partner Name", email: "partner@example.test" }] }));
    await confirmHolders(id);
    expect((await call("PUT", `/api/crowdpool/offers/${id}/show-name`, { visitor: "wren@example.test", body: { show: true, displayName: "Wren H." } })).status).toBe(200);
    expect((await steward("shortlisted", id)).status).toBe(200);
    const read = await call("GET", "/api/crowdpool/village/seats");
    expect(read.status).toBe(200);
    const text = JSON.stringify(read.body);
    // Offered is public by default and below the floor shows its count only; shortlisted is the stewards' own (R29 item 7).
    expect(read.body.tally.offered).toMatchObject({ offers: 1, valueMinor: null, cashMinor: null });
    expect(read.body.tally.shortlisted).toBeNull();
    for (const leak of ["Wren", "Partner", "example.test", id, String(UNIQUE)]) expect(text, leak).not.toContain(leak);
    // Not yet confirmed, so the tick names nobody.
    expect(read.body.cofounders.named).toEqual([]);
    expect(read.body.disclaimer.text).toContain("co-founders");
  });

  it("at the floor the totals show as totals, and still nobody's own figure", async () => {
    const amounts = [1_111_111, 2_222_222, 3_333_333];
    const makers = ["u-wren", "u-ana", "u-bo"];
    for (let i = 0; i < 3; i++) {
      const id = await sent("seats", { user: makers[i] }, bodyOf([roleIn(), cashIn(amounts[i])]));
      await steward("shortlisted", id);
    }
    const read = await call("GET", "/api/crowdpool/village/seats");
    expect(read.body.tally.offered.offers).toBe(3);
    // R45: the total is exact and live; still no one offer's own figure.
    expect(read.body.tally.offered.cashMinor).toBe(amounts.reduce((a, b) => a + b, 0));
    expect(read.body.tally.shortlisted).toBeNull();
    const text = JSON.stringify(read.body);
    for (const a of amounts) expect(text).not.toContain(String(a));
  });

  it("a draft campaign reads as absent", async () => {
    await campaign("quiet", seatSettings(), { status: "draft" });
    expect((await call("GET", "/api/crowdpool/village/quiet")).status).toBe(404);
  });

  // ── ENGINE-4 ──────────────────────────────────────────────────────────────

  it("interest: the asker's own address, once, never an offer; a stranger is refused", async () => {
    expect((await call("POST", "/api/crowdpool/village/seats/interest", {})).status).toBe(401);
    expect((await call("POST", "/api/crowdpool/village/seats/interest", { visitor: "wren@example.test", body: { email: "someone.else@example.test" } })).status).toBe(200);
    expect((await call("POST", "/api/crowdpool/village/seats/interest", { user: "u-wren" })).status).toBe(200);
    const [rows]: any = await pool.query("SELECT `email_key` FROM `crowdpool_interest`"); // module-review-ok: fixture SQL reads what was kept
    expect(rows.map((r: any) => r.email_key)).toEqual(["wren@example.test"]);
    const read = await call("GET", "/api/crowdpool/village/seats");
    expect(read.body.tally.offered.offers + read.body.tally.confirmed.offers).toBe(0);
  });

  // ── ENGINE-5 ──────────────────────────────────────────────────────────────

  it("for every refusal code the server answers checkOffer's codes for the same body", async () => {
    await campaign("seats-cash", seatSettings({ minCashPerPlaceMinor: 1_000_00 }));
    const cases: Array<[string, string, any]> = [
      ["CASH_ONLY", "seats", bodyOf([cashIn(6_000_000)])],
      ["NO_ROLE", "seats", bodyOf([goodsIn(6_000_000)])],
      ["EMPTY_OFFER", "seats", bodyOf([])],
      ["NO_HOLDERS", "seats", bodyOf([roleIn()], { holders: [] })],
      ["ROLE_HOLDER_UNKNOWN", "seats", bodyOf([roleIn({ holderRef: "h9" })])],
      ["ROLE_TOO_SHORT", "seats", bodyOf([roleIn({ years: 0.5 }), cashIn(4_000_000)])],
      ["ROLE_BELOW_CARD_MINIMUM", "seats", bodyOf([roleIn({ commitmentPct: 20 }), cashIn(4_000_000)])],
      ["PART_TOO_LONG", "seats", bodyOf([roleIn({ years: 6 })])],
      ["VALUE_BELOW_MINIMUM", "seats", bodyOf([roleIn({ commitmentPct: 30, years: 1 })])],
      ["CASH_BELOW_MINIMUM", "seats-cash", bodyOf([roleIn()])],
      ["PLACE_WRONG_MODE", "seats", bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: [] } })],
      ["BAD_PART", "seats", bodyOf([roleIn(), cashIn(1_000_00, { instalments: [{ dueOn: "2027-01-01", amountMinor: 50_00 }] })])],
      ["UNKNOWN_CATEGORY", "lots", bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-z", preferredLotIds: [] } })],
      ["UNKNOWN_LOT", "lots", bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["b1"] } })],
      ["TOO_MANY_PREFERENCES", "lots", bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1", "a2", "a3", "a1"] } })],
    ];
    const seen = new Set<string>();
    for (const [code, slug, body] of cases) {
      await pool.query("DELETE FROM `crowdpool_offers`"); // module-review-ok: fixture SQL, one offer per case
      const c = (await campaignById(pool, ids[slug]))!;
      const expected = checkOffer(asOffer(body), c.settings, c.table).refusals.map((r) => r.code);
      expect(expected, code).toContain(code);
      const made = await call("POST", `/api/crowdpool/village/${slug}/offers`, { user: "u-wren", body });
      expect(made.status, `${code}: ${JSON.stringify(made.body)}`).toBe(201);
      expect(made.body.check.refusals.map((r: any) => r.code), code).toEqual(expected);
      const s = await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, { user: "u-wren" });
      expect(s.status, code).toBe(422);
      expect(s.body.codes, code).toEqual(expected);
      expect((await offerById(pool, made.body.offer.id))!.offer.state, code).toBe("draft");
      seen.add(code);
    }
    // A cash-only offer opens the investor door (R5, R16).
    await pool.query("DELETE FROM `crowdpool_offers`"); // module-review-ok: fixture SQL
    const cashOnly = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([cashIn(6_000_000)]) });
    expect(cashOnly.body.check.investorDoor).toBe(true);
    expect(seen.size).toBe(cases.length);
  });

  it("an offer that passes is sent, stamped once, and its status link reads it back", async () => {
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([roleIn(), cashIn(1_000_00)]) });
    const s = await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, { user: "u-wren" });
    expect(s.status).toBe(200);
    expect(s.body.offer.state).toBe("submitted");
    expect(typeof s.body.statusToken).toBe("string");
    const byLink = await call("GET", `/api/crowdpool/status/${s.body.statusToken}`, {});
    expect(byLink.status).toBe(200);
    expect(byLink.body.offer.id).toBe(made.body.offer.id);
    expect((await call("GET", "/api/crowdpool/status/not-the-token-at-all-xyz", {})).status).toBe(404);
    expect(events.filter((e) => e.kind === "offer-submitted")).toHaveLength(1);
    // A second send is not a move.
    expect((await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, { user: "u-wren" })).status).toBe(409);
  });

  it("the stewards hear of a sent offer once: on its first send, never on a save, a second Send or a steward's move back, and never the steward it names", async () => {
    // The notice (server/lib/crowdpoolOfferSent.ts) on the routes' own acts, awaited here. The offer and its campaign are read
    // by the crowdpool's own store; this collector keeps EVERY notice it is asked for, so nothing but the act itself holds the count.
    const told: OfferSentNotice[] = [];
    const store = jobStore(pool);
    const stop = onCrowdpoolEvent(
      crowdpoolOfferSentHandler({
        store: { sentOffer: (id) => store.sentOffer!(id), accountAddress: async (id) => USERS[id]?.email ?? null },
        notify: async (n) => (told.push(n), { fresh: true }),
        stewards: async () => Array.from(holders),
      }),
    );
    try {
      const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([roleIn(), cashIn(1_000_00)]) });
      const id = made.body.offer.id as string;
      // A draft, and a save of a draft, tell nobody.
      expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn({ years: 4 }), cashIn(1_000_00)]) })).status).toBe(200);
      expect(told).toEqual([]);
      expect((await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" })).status).toBe(200);
      expect(told.map((n) => n.userId).sort()).toEqual(["u-other", "u-steward"]);
      for (const n of told) {
        expect(n.title).toBe("An offer was sent in Campaign seats");
        expect(n.link).toBe(`/admin?place=store&view=crowdpool&id=${ids.seats}&part=offers`);
        expect(JSON.stringify(n)).not.toMatch(/Wren|Halloway|wren@|u-wren/i);
        expect(`${n.title} ${n.body}`).not.toMatch(/\d/);
      }
      // A save of the sent offer, a second Send, and a steward's move to the shortlist and back to waiting: no more.
      expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn({ years: 3 }), cashIn(1_000_00)]) })).status).toBe(200);
      expect((await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" })).status).toBe(409);
      await confirmHolders(id);
      expect((await steward("shortlisted", id)).status).toBe(200);
      expect((await steward("submitted", id, { reason: "back to waiting" })).status).toBe(200);
      expect((await offerById(pool, id))!.offer.state).toBe("submitted");
      expect(told).toHaveLength(2);

      // A steward's own offer: the other steward hears, the one it names does not.
      told.length = 0;
      const own = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-steward", body: bodyOf([roleIn()], { holders: [{ ref: "self", name: "Sam" }] }) });
      expect(own.status, JSON.stringify(own.body)).toBe(201);
      expect((await call("POST", `/api/crowdpool/offers/${own.body.offer.id}/submit`, { user: "u-steward" })).status).toBe(200);
      expect(told.map((n) => n.userId)).toEqual(["u-other"]);
    } finally {
      stop();
    }
  });

  it("a band in the body is ignored for the card's, and an unknown role is refused", async () => {
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([roleIn({ band: { amount: 9_999_999, currency: "EUR", per: "month" }, commitmentMin: 0 })]) });
    expect(made.status).toBe(201);
    expect(made.body.offer.parts[0]).toMatchObject({ band: CARDS["role-a"].band, commitmentMin: 30 });
    const unknown = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([roleIn({ roleId: "role-nope" })]) });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toBe("UNKNOWN_ROLE");
  });

  it("nobody reads, edits, sends or withdraws another person's offer; a stranger writes nothing", async () => {
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { visitor: "wren@example.test", body: bodyOf([roleIn()]) });
    const id = made.body.offer.id;
    for (const [m, p] of [["GET", `/api/crowdpool/offers/${id}`], ["PUT", `/api/crowdpool/offers/${id}`], ["POST", `/api/crowdpool/offers/${id}/submit`], ["POST", `/api/crowdpool/offers/${id}/withdraw`]] as const) {
      expect((await call(m, p, { user: "u-ana", body: bodyOf([roleIn()]) })).status, `${m} ${p}`).toBe(404);
      expect((await call(m, p, { body: bodyOf([roleIn()]) })).status, `${m} ${p} stranger`).toBe(401);
    }
    expect((await call("POST", "/api/crowdpool/village/seats/offers", { body: bodyOf([roleIn()]) })).status).toBe(401);
    // The member who later signs in with the same address is the same maker.
    expect((await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).status).toBe(200);
  });

  it("a shortlisted offer cannot be edited, and a sent one cannot be edited into a failing one", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const failing = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn({ commitmentPct: 30, years: 1 })]) });
    expect(failing.status).toBe(422);
    expect(failing.body.codes).toContain("VALUE_BELOW_MINIMUM");
    expect((await offerById(pool, id))!.offer.parts[0].years).toBe(5);
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn({ years: 4 })]) })).status).toBe(200);
    await steward("shortlisted", id);
    const late = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn({ years: 3 })]) });
    expect(late.status).toBe(409);
    expect(late.body.error).toBe("NOT_EDITABLE");
    expect((await offerById(pool, id))!.offer.parts[0].years).toBe(4);
  });

  it("a save from an older copy is refused and writes nothing; a steward's value or no mark at all does not refuse one", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(5_000_00)]));
    const read = async () => (await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).body;
    const put = (years: number, basedOn?: string) => call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: { ...bodyOf([roleIn({ years }), goodsIn(5_000_00)]), ...(basedOn ? { basedOn } : {}) } });
    const opened = (await read()).bodyMark as string;
    expect(opened).toMatch(/^[0-9a-f]{32}$/);
    // Two windows open the same offer; the first one saves.
    const first = await put(4, opened);
    expect(first.status).toBe(200);
    expect(first.body.bodyMark).not.toBe(opened);
    expect((await read()).bodyMark).toBe(first.body.bodyMark);
    const second = await put(5, opened);
    expect([second.status, second.body]).toEqual([409, { error: "OFFER_CHANGED", field: "basedOn" }]);
    expect((await offerById(pool, id))!.offer.parts[0].years).toBe(4);
    // The mark is the person's own words: a value a steward agrees does not move it.
    expect(await agreePartValue(pool, id, "g1", 4_000_00, "u-steward")).toBe(true);
    expect((await read()).bodyMark).toBe(first.body.bodyMark);
    expect((await put(5, first.body.bodyMark)).status).toBe(200);
    // A page from before this mark sends none, and still saves.
    expect((await put(4)).status).toBe(200);
  });

  it("the page knows its own words when the village gives them back, so a save whose answer was lost is never called another window's (24 Dec 2026)", async () => {
    // A household, lots ranked, dated cash, a thing and a role: written as people type, spaces and capitals included.
    const draft = {
      seatKind: "household",
      holders: [{ ref: "self" }, { ref: "h2" }],
      holderLabels: { h2: " Sam " },
      holderEmails: { h2: "Sam@Example.test" },
      place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a2", "a1"] },
      parts: [roleIn({ years: 4, startSeasonId: "season-next" }), cashIn(2_000_00, { instalments: [{ dueOn: "2027-06-01", amountMinor: 1_000_00 }, { dueOn: "2027-09-01", amountMinor: 1_000_00 }] }), goodsIn(5_000_00, { unit: "tractor " })],
      showName: false,
      displayName: "",
    } as unknown as OfferDraft;
    const made = await call("POST", "/api/crowdpool/village/lots/offers", { user: "u-wren", body: offerBody(draft) });
    expect(made.status).toBe(201);
    const id = made.body.offer.id as string;
    const read = async () => writtenWords(draftFromEngine((await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).body));
    expect(await read()).toBe(writtenWords(draft));
    // REC-06: the season the person would start in is kept, and one that is no id at all is refused by its field.
    expect((await offerById(pool, id))!.offer.parts[0]).toMatchObject({ kind: "role", startSeasonId: "season-next" });
    const odd = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: { ...offerBody(draft), parts: [roleIn({ startSeasonId: "has space" })] } });
    expect([odd.status, odd.body]).toEqual([400, { error: "BAD_BODY", field: "parts.r1.startSeasonId" }]);
    // And a change is a change.
    expect(writtenWords({ ...draft, parts: draft.parts.slice(0, 2) })).not.toBe(await read());
  });

  // ── ENGINE-6 ──────────────────────────────────────────────────────────────

  it("a person without the power cannot shortlist, and a steward cannot answer their own offer", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const asPerson = await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-wren", body: { to: "shortlisted" } });
    expect(asPerson.status).toBe(403);
    expect(asPerson.gated).toBe(true);
    expect((await offerById(pool, id))!.offer.state).toBe("submitted");
    const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
    const own = await steward("shortlisted", mine);
    expect(own.status).toBe(403);
    expect(own.body.error).toBe("OWN_OFFER");
    expect((await offerById(pool, mine))!.offer.state).toBe("submitted");
    // Another holder answers it.
    expect((await call("POST", `/api/admin/crowdpool/offers/${mine}/move`, { user: "u-other", body: { to: "shortlisted" } })).status).toBe(200);
  });

  it("waitlist and decline need a reason, and nothing reaches accepted one by one", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    for (const to of ["waitlisted", "declined"]) {
      const r = await steward(to, id);
      expect(r.status, to).toBe(409);
      expect(r.body.code, to).toBe("REASON_REQUIRED");
    }
    expect((await steward("accepted", id)).body.error).toBe("ACCEPT_THROUGH_ACCEPT_ALL");
    const w = await steward("waitlisted", id, { reason: "every seat is held this round" });
    expect(w.status).toBe(200);
    expect(w.body).toMatchObject({ reason: "every seat is held this round", waitlistPosition: 1 });
  });

  it("accept all is shut below either floor, its preview is the contract's, and the press carries the preview's list", async () => {
    const a = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), cashIn(10_000_00)]));
    const b = await sent("seats", { user: "u-ana" }, bodyOf([roleIn(), cashIn(20_000_00)]));
    await steward("shortlisted", a);
    await steward("shortlisted", b);
    const shut = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: [a, b] } });
    expect(shut.status).toBe(409);
    expect(shut.body.codes).toEqual(expect.arrayContaining(["VALUE_FLOOR_NOT_MET", "CASH_FLOOR_NOT_MET"]));
    // The floors set at what the shortlist holds: it opens AT the floor.
    const c = (await campaignById(pool, ids.seats))!;
    const value = 2 * 90_000_00 + 30_000_00;
    await updateCampaign(pool, c.id, writeOf({ ...c.settings, acceptFloors: { valueMinor: value, cashMinor: 30_000_00 } }, "seats"));
    const after = (await campaignById(pool, ids.seats))!;
    const preview = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", query: { preview: "1" } });
    // The same offers in the same order the route reads them: both share the test's fixed clock.
    const direct = acceptAll((await offersOfCampaign(pool, ids.seats, { withDrafts: false })).map((o) => o.offer), after.settings, after.table);
    expect([...direct.toAccept].sort()).toEqual([a, b].sort());
    expect(preview.body.preview).toEqual(JSON.parse(JSON.stringify(direct)));
    expect(direct.ok).toBe(true);
    // One more shortlisted after the preview: the press that carries the old list is stale.
    const late = await sent("seats", { user: "u-bo" }, bodyOf([roleIn()]));
    await steward("shortlisted", late);
    const stale = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: [a, b] } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("PREVIEW_STALE");
    const press = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: [a, b, late] } });
    expect(press.status).toBe(200);
    expect(press.body.accepted.sort()).toEqual([a, b, late].sort());
    for (const id of [a, b, late]) expect((await offerById(pool, id))!.offer.state).toBe("accepted");
    expect((await campaignById(pool, ids.seats))!.status).toBe("accepting");
    expect(events.find((e) => e.kind === "offers-accepted")).toMatchObject({ offerIds: expect.arrayContaining([a, b, late]) });
  });

  it("a freed place goes to the first on the waitlist, and only to them", async () => {
    const first = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const second = await sent("seats", { user: "u-ana" }, bodyOf([roleIn()]));
    await steward("waitlisted", first, { reason: "full", waitlistPosition: 1 });
    await steward("waitlisted", second, { reason: "full", waitlistPosition: 2 });
    const skip = await call("POST", `/api/admin/crowdpool/offers/${second}/offer-place`, { user: "u-steward" });
    expect(skip.status).toBe(409);
    expect(skip.body).toMatchObject({ error: "NOT_NEXT", next: first });
    const ok = await call("POST", `/api/admin/crowdpool/offers/${first}/offer-place`, { user: "u-steward" });
    expect(ok.status).toBe(200);
    expect((await offerById(pool, first))!.offer.state).toBe("accepted");
    expect((await offerById(pool, second))!.offer.state).toBe("waitlisted");
  });

  it("instalment dates are read from the village's today, as the contract's asOf (v1.2.2)", async () => {
    const plan = (dueOn: string[]) => bodyOf([roleIn(), cashIn(2_000_00, { instalments: dueOn.map((d) => ({ dueOn: d, amountMinor: 1_000_00 })) })]);
    const c = (await campaignById(pool, ids.seats))!;
    const ahead = plan(["2027-06-01", "2028-06-01"]);
    expect(checkOffer(asOffer(ahead), c.settings, c.table, "2026-12-12").ok).toBe(true);
    await sent("seats", { user: "u-wren" }, ahead);
    const past = plan(["2026-12-01", "2027-12-01"]);
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-ana", body: past });
    const refused = await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, { user: "u-ana" });
    expect(refused.status).toBe(422);
    expect(refused.body.codes).toEqual(checkOffer(asOffer(past), c.settings, c.table, "2026-12-12").refusals.map((r) => r.code));
    expect(refused.body.codes).toContain("PART_TOO_LONG");
  });

  // ── ENGINE-6b ─────────────────────────────────────────────────────────────

  /** K35: what a person's yes carries: the agreement by version, and the version of the values they read. */
  async function yesTo(id: string, v1: { id: string; contentHash: string }) {
    const rec = (await offerById(pool, id))!;
    const c = (await campaignById(pool, rec.offer.campaignId))!;
    return { agreementId: v1.id, agreementHash: v1.contentHash, valueVersion: offerValueVersion(rec.offer, c.settings, c.table) };
  }

  async function acceptedOffer(maker: Call, body: unknown) {
    const id = await sent("seats", maker, body);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    return id;
  }

  it("confirming records the agreement by version, makes one tagged application per role, and a second confirm is a no-op", async () => {
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn({ id: "r1" }), roleIn({ id: "r2", holderRef: "h2", commitmentPct: 30, years: 2 })], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Partner", email: "partner@example.test" }] }));
    expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: {} })).body.error).toBe("NO_AGREEMENT");
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const stale = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: "0".repeat(64) } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("AGREEMENT_CHANGED");
    const ok = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: await yesTo(id, v1) });
    expect(ok.status).toBe(200);
    const rec = (await offerById(pool, id))!;
    expect(rec.offer.state).toBe("confirmed");
    expect([rec.agreementTextId, rec.agreementTextHash]).toEqual([v1.id, v1.contentHash]);
    // r1 is the member's own: the member door. r2's holder has no account and no proved address: it waits.
    expect(tagged).toEqual([{ offerId: id, partId: "r1" }]);
    expect(rec.partLinks.r1.applicationId).toBe("sa-r1");
    expect(rec.partLinks.r2).toMatchObject({ applicationId: null, openProposalId: null });
    expect(ok.body.log.filter((e: any) => e.kind === "role-application-waiting").map((e: any) => e.partId)).toEqual(["r2"]);
    const again = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: await yesTo(id, v1) });
    expect(again.status).toBe(200);
    expect(again.body.already).toBe(true);
    expect(tagged).toHaveLength(1);
    // After confirming, the person no longer withdraws on their own (REC-26).
    const w = await call("POST", `/api/crowdpool/offers/${id}/withdraw`, { user: "u-wren" });
    expect(w.status).toBe(409);
    expect(w.body.code).toBe("NOT_YOURS");
  });

  it("REC-06: a role is asked for in the season the person chose, and in the first one after the yes when theirs is over (24 Dec 2026)", async () => {
    const id = await acceptedOffer({ user: "u-bo" }, bodyOf([roleIn({ id: "r1", startSeasonId: "season-next" }), roleIn({ id: "r2", commitmentPct: 30, years: 2, startSeasonId: "season-over" })]));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const yes = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-bo", body: await yesTo(id, v1) });
    expect(yes.status).toBe(200);
    expect(tagged).toEqual([{ offerId: id, partId: "r1", season: "season-next" }, { offerId: id, partId: "r2" }]);
    expect(yes.body.log.map((e: any) => e.kind)).not.toContain("role-application-waiting");
  });

  it("a role whose application could not be made is made on the next press, and a made one never twice", async () => {
    const id = await acceptedOffer({ user: "u-bo" }, bodyOf([roleIn({ id: "r1" }), roleIn({ id: "r2", commitmentPct: 30, years: 2 })]));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    failTagging.add("r2");
    const first = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-bo", body: await yesTo(id, v1) });
    expect(first.status).toBe(200);
    expect(tagged).toEqual([{ offerId: id, partId: "r1" }]);
    expect(first.body.log.map((e: any) => e.kind)).toContain("role-application-waiting");
    failTagging.clear();
    const second = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-bo", body: {} });
    expect(second.body.already).toBe(true);
    expect(tagged).toEqual([{ offerId: id, partId: "r1" }, { offerId: id, partId: "r2" }]);
    expect((await offerById(pool, id))!.partLinks.r2.applicationId).toBe("sa-r2");
  });

  it("a confirmation after the window is refused", async () => {
    const id = await acceptedOffer({ user: "u-ana" }, bodyOf([roleIn()]));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    clock = new Date(clock.getTime() + 15 * 86_400_000);
    const late = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-ana", body: await yesTo(id, v1) });
    expect(late.status).toBe(409);
    expect(late.body.error).toBe("WINDOW_PASSED");
    expect((await offerById(pool, id))!.offer.state).toBe("accepted");
  });

  // ── The role cards the server copies from ─────────────────────────────────

  it("a member known by a role they hold now brings their address, and one with neither proof nor role is known by account alone", async () => {
    // 1.6.7: an address counts once it is confirmed, or its account is an accepted member's. A live seat is acceptance too, and only the database knows it.
    const draft = async () => (await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-bo", body: bodyOf([roleIn()]) })).body.offer.id as string;
    expect((await offerById(pool, await draft()))!.emailKey).toBeNull();
    await createOrgRole(pool, { id: "r-seat-proof", name: "Steward of the seat", seats: 1 });
    try {
      await pool.query("INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`) VALUES ('seat-proof', 'r-seat-proof', 'member', 'u-bo', 'u-bo')"); // module-review-ok: fixture SQL, one live seat
      expect((await offerById(pool, await draft()))!.emailKey).toBe("bo@example.test");
      await pool.query("UPDATE `org_role_assignments` SET `ended_at` = NOW() WHERE `id` = 'seat-proof'"); // module-review-ok: fixture SQL, one live seat
      expect((await offerById(pool, await draft()))!.emailKey).toBeNull();
    } finally {
      await pool.query("DELETE FROM `org_role_assignments` WHERE `id` = 'seat-proof'"); // module-review-ok: fixture SQL, one live seat
      await pool.query("DELETE FROM `org_roles` WHERE `id` = 'r-seat-proof'"); // module-review-ok: fixture SQL, one live seat
    }
  });

  it("a role is offered only from a listed, open card marked for the crowdpool (K29), with its band and least commitment", async () => {
    await createOrgRole(pool, { id: "r-host", name: "Host", seats: 1 });
    await createOrgRole(pool, { id: "r-hidden", name: "Hidden", seats: 1 });
    await pool.query("UPDATE `org_roles` SET `commitment_min` = 40 WHERE `id` = 'r-host'"); // module-review-ok: fixture SQL sets the card's least commitment
    await pool.query("UPDATE `org_roles` SET `listed` = 0 WHERE `id` = 'r-hidden'"); // module-review-ok: fixture SQL hides a card
    const band = { amount: 2500, currency: "EUR", per: "month" as const };
    await saveSections(pool, "r-host", { ...EMPTY_SECTIONS, payCeiling: band }, "u-steward");
    await createOrgRole(pool, { id: "r-unmarked", name: "Unmarked", seats: 1 });
    const marked = async () => new Set(["r-host", "r-hidden"]);
    const cards = await roleCardsFrom(() => pool, marked)(["r-host", "r-hidden", "r-unmarked", "r-none"]);
    expect(Array.from(cards.keys())).toEqual(["r-host"]);
    expect(cards.get("r-host")).toEqual({ band, commitmentMin: 40 });
    // With ROLES' mark unwired, no role is marked: every role is unknown (fail closed).
    expect((await roleCardsFrom(() => pool)(["r-host"])).size).toBe(0);
  });

  // ── v1.2: what the read carries, the doors, the gates ─────────────────────

  it("the read carries the settings and table the builder needs, the zone and the last update, and nothing private", async () => {
    await pool.query("INSERT INTO `crowdpool_lots` (`campaign_id`, `id`, `category_id`, `label`, `minimum_minor`, `source`, `confirmed`) VALUES (?, 'z9', 'cat-a', 'Z9', NULL, 'csv', 0)", [ids.lots]); // module-review-ok: fixture SQL, a drafted lot
    await pool.query("INSERT INTO `crowdpool_updates` (`id`, `campaign_id`, `title`, `body`, `posted_at`) VALUES ('cu-1', ?, 'News', 'Words.', ?)", [ids.lots, new Date("2026-12-10T12:00:00.000Z")]); // module-review-ok: fixture SQL, one update
    const read = await call("GET", "/api/crowdpool/village/lots");
    expect(read.status).toBe(200);
    expect(read.body.timezone).toBe("America/Costa_Rica");
    expect(read.body.lastUpdateAt).toBe("2026-12-10T12:00:00.000Z");
    expect(read.body.table).toMatchObject({ tokensPerUnit: 1 });
    expect(read.body.settings.lots.map((l: any) => l.id)).not.toContain("z9");
    expect(read.body.settings.approvals).toEqual({ ...PUBLIC_APPROVALS_STAND_IN, recordedAt: "2027-01-01T00:00:00.000Z", approved: true });
    expect(JSON.stringify(read.body)).not.toContain("steward-1");
    expect(JSON.stringify(read.body)).not.toContain("Test approvals on record");
    expect(read.body.disclaimer.text).toContain("every co-founder gives some of their own time through a role");
    // The builder's own checkOffer on the sent settings answers as the server's does.
    const c = (await campaignById(pool, ids.lots))!;
    const body = bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"] } });
    expect(checkOffer(asOffer(body), read.body.settings, read.body.table).refusals).toEqual(checkOffer(asOffer(body), c.settings, c.table).refusals);
  });

  it("the list names the open campaigns, never a draft; the role library is ROLES' read as it comes", async () => {
    await campaign("quiet", seatSettings(), { status: "draft" });
    const list = await call("GET", "/api/crowdpool/village");
    expect(list.body.campaigns.map((c: any) => c.slug).sort()).toEqual(["lots", "seats"]);
    expect(list.body.campaigns[0]).toEqual({ slug: expect.any(String), title: expect.any(String), status: "open", test: false });
    const roles = await call("GET", "/api/crowdpool/village/seats/roles");
    expect(roles.body).toEqual({ roles: LIBRARY });
    // The names come in the reader's language, so no shared cache may hand one reader's answer to another.
    expect(roles.headers).toEqual({ "Cache-Control": "no-store", Vary: "X-Village-Locale" });
    // K29: where the village hides pay ranges site-wide, the library sends the band hidden; the crowdpool shows it.
    // W5: a role opening soon (no card an offer may name) is never listed, even when the library marks it.
    libraryNow = [{ ...LIBRARY[0], band: null, bandHidden: true }, { roleId: "role-soon", name: "Advisor", circleId: null, aim: null, band: null, bandHidden: true, commitmentMin: null, comingSoon: true }];
    try {
      expect((await call("GET", "/api/crowdpool/village/seats/roles")).body).toEqual({ roles: LIBRARY });
    } finally {
      libraryNow = LIBRARY;
    }
  });

  it("R32: no offer write without the acknowledgement of the words in force; the press names the version it read", async () => {
    const visitor = { visitor: "new@example.test" };
    const ask = await call("GET", "/api/crowdpool/village/seats/acknowledgement", visitor);
    expect(ask.body).toMatchObject({ needed: true, text: PLATFORM_ACKNOWLEDGEMENT, version: ackVersionOf(PLATFORM_ACKNOWLEDGEMENT) });
    const refused = await call("POST", "/api/crowdpool/village/seats/offers", { ...visitor, body: bodyOf([roleIn()]) });
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ error: "ACKNOWLEDGEMENT_NEEDED", acknowledgement: { version: ask.body.version } });
    expect((await call("POST", "/api/crowdpool/village/seats/acknowledgement", { ...visitor, body: { version: "ack-old" } })).status).toBe(409);
    expect((await call("POST", "/api/crowdpool/village/seats/acknowledgement", { ...visitor, body: { version: ask.body.version } })).status).toBe(200);
    expect((await call("GET", "/api/crowdpool/village/seats/acknowledgement", visitor)).body.needed).toBe(false);
    // K66: the read says whether it knows the reader, before and after the words are acknowledged.
    expect([ask.body.known, (await call("GET", "/api/crowdpool/village/seats/acknowledgement")).body.known]).toEqual([true, false]);
    expect((await call("POST", "/api/crowdpool/village/seats/offers", { ...visitor, body: bodyOf([roleIn()]) })).status).toBe(201);
    // The village's own words are a new version: everybody is asked again.
    const c = (await campaignById(pool, ids.seats))!;
    await updateCampaign(pool, c.id, writeOf(c.settings, "seats", { ackText: "Our own words for joining." }));
    expect((await call("POST", "/api/crowdpool/village/seats/offers", { ...visitor, body: bodyOf([roleIn()]) })).body.error).toBe("ACKNOWLEDGEMENT_NEEDED");
  });

  it("R33: no offers and no opening before the approvals are on record, and only a holder records them", async () => {
    await campaign("unapproved", seatSettings({ approvals: null }));
    const offer = await call("POST", "/api/crowdpool/village/unapproved/offers", { user: "u-wren", body: bodyOf([roleIn()]) });
    expect(offer.status).toBe(409);
    expect(offer.body.error).toBe("APPROVALS_MISSING");
    const draftId = await campaign("drafted", seatSettings({ approvals: null }), { status: "draft" });
    const open = await call("POST", `/api/admin/crowdpool/campaigns/${draftId}/status`, { user: "u-steward", body: { to: "open" } });
    expect(open.body.error).toBe("APPROVALS_MISSING");
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${draftId}/approvals`, { user: "u-wren", body: { note: "mine" } })).status).toBe(403);
    const rec = await call("POST", `/api/admin/crowdpool/campaigns/${draftId}/approvals`, { user: "u-steward", body: { note: "Council met; counsel's letter filed." } });
    expect(rec.status).toBe(201);
    expect(rec.body.approvals).toMatchObject({ recordedBy: "u-steward", note: "Council met; counsel's letter filed." });
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${draftId}/status`, { user: "u-steward", body: { to: "open" } })).status).toBe(200);
  });

  it("a campaign that has accepted takes offers again in one press, under the opening checks, and sends no letter", async () => {
    const id = await campaign("accepted-once", seatSettings(), { status: "accepting" });
    const shut = await call("POST", "/api/crowdpool/village/accepted-once/offers", { user: "u-wren", body: bodyOf([roleIn()]) });
    expect([shut.status, shut.body.error]).toEqual([409, "NOT_TAKING_OFFERS"]);
    const again = await call("POST", `/api/admin/crowdpool/campaigns/${id}/status`, { user: "u-steward", body: { to: "open" } });
    expect(again.status).toBe(200);
    expect((await campaignById(pool, id))!.status).toBe("open");
    // The letter to the people who asked to hear goes when a draft first opens, never on an opening again.
    expect(events.some((e) => e.kind === "campaign-opened")).toBe(false);
    expect((await call("POST", "/api/crowdpool/village/accepted-once/offers", { user: "u-wren", body: bodyOf([roleIn()]) })).status).toBe(201);
    // The same opening checks as any other opening: no approvals on record, no opening, and the campaign stays as it was.
    const bare = await campaign("accepted-bare", seatSettings({ approvals: null }), { status: "accepting" });
    const refused = await call("POST", `/api/admin/crowdpool/campaigns/${bare}/status`, { user: "u-steward", body: { to: "open" } });
    expect([refused.status, refused.body.error]).toEqual([409, "APPROVALS_MISSING"]);
    expect((await campaignById(pool, bare))!.status).toBe("accepting");
    // Closing stays open to it, and a draft is never a move from it.
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${bare}/status`, { user: "u-steward", body: { to: "draft" } })).body.error).toBe("NOT_A_MOVE");
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${bare}/status`, { user: "u-steward", body: { to: "closed" } })).status).toBe(200);
  });

  it("the status link's limit is the caller's: fifty wrong guesses from one client are refused, another client is not", async () => {
    const answers: number[] = [];
    for (let i = 0; i < 50; i++) answers.push((await call("GET", `/api/crowdpool/status/guess-${String(i).padStart(3, "0")}-abcdefghijklmnop`, { ip: "10.9.9.9" })).status);
    expect(answers.slice(0, STATUS_READS_PER_HOUR).every((s) => s === 404)).toBe(true);
    expect(answers.slice(STATUS_READS_PER_HOUR).every((s) => s === 429)).toBe(true);
    expect((await call("GET", "/api/crowdpool/status/guess-xyz-abcdefghijklmnop", { ip: "10.8.8.8" })).status).toBe(404);
  });

  it("committedAt is set once, the first time the offer passes and is sent, and an edit never moves it", async () => {
    clock = new Date("2026-12-12T15:00:00.000Z");
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const first = (await offerById(pool, id))!.committedAt;
    expect(first).toBe("2026-12-12T15:00:00.000Z");
    clock = new Date("2026-12-13T09:00:00.000Z");
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn({ years: 4 })]) })).status).toBe(200);
    expect((await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" })).status).toBe(409);
    await steward("shortlisted", id);
    await steward("submitted", id);
    expect((await offerById(pool, id))!.committedAt).toBe(first);
  });

  it("K6, K49: with no other holder of the power, a steward's own press needs a member notice and nothing moves", async () => {
    const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
    holders = new Set(["u-steward"]);
    const r = await steward("shortlisted", mine);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "NOTICE_NEEDED", offers: [mine], notice: null });
    expect((await offerById(pool, mine))!.offer.state).toBe("submitted");
  });

  /** K49: the member notice's vote on the real ballot engine, with a roll of members not named on the offer. */
  const k49Vote = (told: Array<{ ballot: string; words: unknown }> = []): StopVoteDeps => ({
    governanceLifecycle: () => "members",
    ballotSetup: async () => ({ method: "consensus", dials: { unityPct: 80, quorumPct: 30 }, snapshot: { mode: "token", token: "voice" } as any, tokenProblem: null, electorate: ["u-steward", "u-wren", "u-ana", "u-bo"].map((userId) => ({ userId, weight: 7 })), durationDays: 3 }),
    notifyRoll: async (b, input) => (told.push({ ballot: b.id, words: input.words }), 3),
  });
  const ballotCount = async () => Number(((await pool.query("SELECT COUNT(*) AS n FROM `ballots` WHERE `subject_type` = 'crowdpool_notice'")) as any)[0][0].n); // module-review-ok: fixture SQL, how many stop votes exist
  const panel = (offerId: string, user = "u-steward") => call("GET", `/api/admin/crowdpool/offers/${offerId}/notice`, { user });
  const openPanel = (offerId: string, body: Record<string, unknown>, user = "u-steward") => call("POST", `/api/admin/crowdpool/offers/${offerId}/notice`, { user, body });
  /** Opens the panel's notice on an offer as the steward reads it, the words' hash and the lot it offers. */
  const openNoticeOn = async (offerId: string, user = "u-steward") => {
    const read = await panel(offerId, user);
    return openPanel(offerId, { wordsHash: read.body.wordsHash, ...(read.body.lotId ? { lotId: read.body.lotId } : {}) }, user);
  };
  /**
   * K51 point 8: the stop vote's REAL close, as the clock's settle path takes it: its window over, `closeBallot` on the
   * votes cast, then `routeOutcome` through the subject table, whose closer settles it and, carried, executes it at the
   * close. `read: false` closes it and leaves it unread, as a crash between the close and its closer would.
   */
  const landing = (): LandingDeps => ({
    pool,
    vetoHours: () => 72,
    autoApplyEnabled: () => true,
    stewardCouncil: () => false,
    stewardVetoTiers: () => "constitutional",
    nextBoundaryAfter: (after: Date) => new Date(after.getTime() + 30 * 86_400_000),
    cycleNumberAt: () => 1,
    landingExpiryCycles: () => 3,
    closerFor: (subjectType: string) => (subjectType === CROWDPOOL_NOTICE ? crowdpoolNoticeCloser(() => ({ pool, governanceLifecycle: () => "members" })) : undefined),
    notify: async () => {},
    endedUnclosedCycle: async () => false,
    waitsForCycleClose: () => false,
    snapsToBoundary: () => false,
  });
  async function closeForReal(ballotId: string, o: { read?: boolean } = {}) {
    await pool.query("UPDATE `ballots` SET `closes_at` = ? WHERE `id` = ?", [new Date(Date.now() - 60_000), ballotId]); // module-review-ok: fixture SQL, the window over
    const closed = await closeBallot(pool, { ballotId, closedBy: "u-clock", outcomeNote: "The window ended.", closerMayCloseEarly: false });
    if (!closed.ok) throw new Error(`the close refused: ${closed.error}`);
    const read = async () => routeOutcome(landing(), closed.ballot, closed.outcome as "passed" | "failed" | "no_quorum", closed.ballot.outcomeNote ?? "", "u-clock");
    return { outcome: closed.outcome, read: o.read === false ? read : null, routing: o.read === false ? null : await read() };
  }
  const yesFrom = async (ballotId: string, people: string[]) => {
    for (const u of people) expect((await castVote(pool, ballotId, u, "yes")).ok, u).toBe(true);
  };
  const endedBells = (told: Array<{ words: unknown }>) => told.filter((t) => (t.words as { key?: string } | null)?.key === "roll.crowdpoolNoticeEnded");
  /**
   * K50: a row held by a transaction of the test's own while `press` runs and waits on it; `meanwhile` then runs in
   * that transaction (a removal, a withdrawal) and it commits, so the order of the race is fixed, never a timing's luck.
   */
  async function whileHeld<T>(lock: { sql: string; args: unknown[] }, press: () => Promise<T>, meanwhile: (conn: mysql.PoolConnection) => Promise<unknown> = async () => undefined, waiters = 1): Promise<T> {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(lock.sql, lock.args); // module-review-ok: fixture SQL, a row another transaction holds
      const out = press().then((v) => ({ v }), (e) => ({ e }));
      await untilWaiting(waiters);
      await meanwhile(conn);
      await conn.commit();
      const got: { v?: T; e?: unknown } = await out;
      if ("e" in got) throw got.e;
      return got.v as T;
    } finally {
      conn.release();
    }
  }
  /**
   * Until `n` transactions on this schema wait on a lock (testDb's `untilALockIsAwaited`, counting): polled every 150 ms,
   * since InnoDB refills the buffer behind innodb_trx only once 0.1 s have passed since its last read. That buffer can
   * also hold a finished transaction whose connection the pool has handed to somebody else (the poll itself, seen on
   * 23 Dec), so a waiter counts only while the live process list shows its connection still running the waiting statement.
   */
  async function untilWaiting(n: number, timeoutMs = 15_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const [rows] = (await pool.query( // module-review-ok: InnoDB's own lock table, read for this scratch schema
        "SELECT COUNT(*) AS n FROM information_schema.innodb_trx t JOIN information_schema.processlist p ON p.id = t.trx_mysql_thread_id WHERE t.trx_state = 'LOCK WAIT' AND p.db = DATABASE() AND p.command = 'Query' AND p.info = t.trx_query",
      )) as any;
      if (Number(rows[0]?.n ?? 0) >= n) return;
      if (Date.now() > deadline) throw new Error(`fewer than ${n} transactions waited on a lock within ${timeoutMs} ms`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  /**
   * K50: ADV's hook (K47's `hookAt`, here for every K50 race). The next connection `base` hands out waits at the first
   * statement matching `re` until `release`, holding every lock it took before it, so the test runs the other side of a
   * race at a named statement, never after a sleep. Later connections, a retry's among them, run straight through.
   */
  const pauseAt = (base: mysql.Pool, re: RegExp) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let hit!: () => void;
    const reached = new Promise<void>((r) => (hit = r));
    let armed = true;
    const p: any = Object.create(base);
    p.query = (...a: any[]) => (base as any).query(...a);
    p.getConnection = async () => {
      const real = await base.getConnection();
      if (!armed) return real;
      armed = false;
      let gated = false;
      return new Proxy(real, {
        get(t: any, prop) {
          if (prop === "query")
            return async (sql: any, args?: any) => {
              if (!gated && re.test(typeof sql === "string" ? sql : String(sql?.sql ?? ""))) {
                gated = true;
                hit();
                await gate;
              }
              return args === undefined ? t.query(sql) : t.query(sql, args);
            };
          const v = t[prop];
          return typeof v === "function" ? v.bind(t) : v;
        },
      });
    };
    return { pool: p as mysql.Pool, reached, release };
  };
  const campaignHeld = (id: string) => ({ sql: "SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", args: [id] });
  /** K50: what a TEST campaign's removal leaves of the campaign row, standing in for it in the held transaction. */
  const removeRow = (id: string) => (conn: mysql.PoolConnection) => conn.query("DELETE FROM `crowdpool_campaigns` WHERE `id` = ?", [id]); // module-review-ok: fixture SQL standing in for a TEST campaign's removal

  it("K49 (H3, H6, H7): a press answers NOTICE_NEEDED and writes nothing; the panel opens ONE notice and ONE vote, and the act goes ahead once it passes", async () => {
    const DAY = 86_400_000;
    const told: Array<{ ballot: string; words: unknown }> = [];
    noticeVote = k49Vote(told);
    const closer = crowdpoolNoticeCloser(() => ({ pool, governanceLifecycle: () => "members" }));
    try {
      const votesBefore = await ballotCount();
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn(), goodsIn(8_000_00)]));
      holders = new Set(["u-steward"]);
      const agree = (valueMinor: number | null) => call("POST", `/api/admin/crowdpool/offers/${mine}/parts/g1/agree`, { user: "u-steward", body: { valueMinor } });
      const first = await agree(7_000_00);
      expect([first.status, first.body.error], JSON.stringify(first.body)).toEqual([409, "NOTICE_NEEDED"]);
      expect([(await ballotCount()) - votesBefore, told.length]).toEqual([0, 0]);
      // The panel: what members will read, the steward by first name, counts and totals, the rule in people.
      const read = await panel(mine);
      expect(read.body).toMatchObject({ needed: true, notice: null, lotId: null, canOpen: true, rule: { rollSize: 3, turnoutPct: 20 } });
      expect(read.body.words.title).toBe("Stop Sam from answering their own offer?");
      expect(read.body.words.doc).toContain("The offer names 1 person.");
      expect(read.body.words.doc).toContain("At least 1 of 3 vote, and more say yes than no.");
      expect(read.body.words.doc).not.toContain("Steward");
      // Only the words read open it, and nine presses open one vote and ring once.
      expect((await openPanel(mine, { wordsHash: "not-these" })).body.error).toBe("NOTICE_WORDS_CHANGED");
      const opened = await openPanel(mine, { wordsHash: read.body.wordsHash });
      expect(opened.body).toMatchObject({ opened: true, notice: { state: "open" } });
      for (let i = 0; i < 8; i++) expect((await openPanel(mine, { wordsHash: read.body.wordsHash })).body.opened).toBe(false);
      expect([(await ballotCount()) - votesBefore, told.length]).toEqual([1, 1]);
      const ballot = (await ballotById(pool, opened.body.notice.ballotId))!;
      expect(ballot).toMatchObject({ subjectType: "crowdpool_notice", subjectRef: `u-steward@${opened.body.notice.id}`, method: "majority", quorumPct: 20, openedBy: "sys:crowdpool-notice" });
      // The steward is not on the roll; the members are, one vote each.
      const [roll] = (await pool.query("SELECT `user_id`, `weight` FROM `ballot_electorate` WHERE `ballot_id` = ? ORDER BY `user_id`", [ballot.id])) as any; // module-review-ok: fixture SQL, the frozen roll
      expect(roll.map((r: any) => [r.user_id, Number(r.weight)])).toEqual([["u-ana", 1], ["u-bo", 1], ["u-wren", 1]]);
      // While it runs: information, nothing moves.
      expect((await agree(7_000_00)).body.error).toBe("NOTICE_RUNNING");
      // Voted down; once its days are over the answer to the offer goes ahead, value and shortlist both.
      await closer.settle(ballot, "failed", "", "sys");
      clock = new Date(Date.now() + 8 * DAY);
      const valued = await agree(7_000_00);
      expect(valued.status, JSON.stringify(valued.body)).toBe(200);
      expect(valued.body.notice).toMatchObject({ state: "passed" });
      const goes = await steward("shortlisted", mine);
      expect(goes.status, JSON.stringify(goes.body)).toBe(200);
      // Answers it never covered are somebody else's.
      expect((await steward("declined", mine, { reason: "no" })).body.error).toBe("NOTICE_NOT_COVERED");
      expect((await agree(null)).body.error).toBe("NOTICE_NOT_COVERED");
      expect((await offerById(pool, mine))!.offer.state).toBe("shortlisted");
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 1 (finding 1): a stop that is winning survives the steward's save; its vote runs its days, and carried at the real close it stops them", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    noticeVote = k49Vote(told);
    try {
      const votesBefore = await ballotCount();
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const opened = await openNoticeOn(mine);
      const ballotId = String(opened.body.notice.ballotId);
      await yesFrom(ballotId, ["u-ana", "u-bo", "u-wren"]);
      // Three yes, none no; the steward saves their own offer. The notice ends; its vote does not, and the roll is told once.
      expect((await call("PUT", `/api/crowdpool/offers/${mine}`, { user: "u-steward", body: bodyOf([roleIn({ years: 4 })]) })).status).toBe(200);
      expect((await ballotById(pool, ballotId))!.status).toBe("open");
      expect(endedBells(told)).toHaveLength(1);
      // Nobody closes it early, the system included; no fresh notice opens while it runs, and the press waits on it.
      expect((await closeBallot(pool, { ballotId, closedBy: NOTICE_SYSTEM, outcomeNote: "The notice ended.", closerMayCloseEarly: true })).ok).toBe(false);
      expect((await panel(mine)).body).toMatchObject({ canOpen: false, blocked: "VOTE_STILL_COUNTS" });
      expect((await openNoticeOn(mine)).body.error).toBe("NOTICE_RUNNING");
      expect((await steward("shortlisted", mine)).body.error).toBe("NOTICE_RUNNING");
      expect((await ballotCount()) - votesBefore).toBe(1);
      // The real close: carried, it stops the steward, though the notice had ended.
      expect((await closeForReal(ballotId)).outcome).toBe("passed");
      expect((await call("GET", `/api/admin/crowdpool/offers/${mine}`, { user: "u-steward" })).body.notices?.[0]).toMatchObject({ state: "stopped" });
      expect((await steward("shortlisted", mine)).body.error).toBe("NOTICE_STOPPED");
      expect((await openNoticeOn(mine)).body.error).toBe("NOTICE_STOPPED");
      expect((await panel(mine)).body.blocked).toBe("STOPPED");
      // Final, whatever is changed or sent again: their next offer too.
      const other = await sent("seats", { user: "u-steward" }, bodyOf([roleIn({ id: "r2" })]));
      expect((await openNoticeOn(other)).body.error).toBe("NOTICE_STOPPED");
      expect((await ballotCount()) - votesBefore).toBe(1);
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 1 (finding 11): somebody else's decline mid-vote ends the notice and tells the roll; the vote runs on and still stops the steward", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    noticeVote = k49Vote(told);
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const ballotId = String((await openNoticeOn(mine)).body.notice.ballotId);
      await yesFrom(ballotId, ["u-ana", "u-bo"]);
      // Another steward, named on nothing, declines it.
      holders = new Set(["u-steward", "u-other"]);
      expect((await call("POST", `/api/admin/crowdpool/offers/${mine}/move`, { user: "u-other", body: { to: "declined", reason: "no place this round" } })).status).toBe(200);
      expect(endedBells(told)).toHaveLength(1);
      expect((await ballotById(pool, ballotId))!.status).toBe("open");
      holders = new Set(["u-steward"]);
      expect((await closeForReal(ballotId)).outcome).toBe("passed");
      const next = await sent("seats", { user: "u-steward" }, bodyOf([roleIn({ id: "r3" })]));
      expect((await openNoticeOn(next)).body.error).toBe("NOTICE_STOPPED");
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 1 (finding 1): a save after the vote closed and before it is read opens no fresh notice; read, the carried vote stops the steward", async () => {
    noticeVote = k49Vote();
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const ballotId = String((await openNoticeOn(mine)).body.notice.ballotId);
      await yesFrom(ballotId, ["u-ana", "u-bo", "u-wren"]);
      const closed = await closeForReal(ballotId, { read: false });
      expect(closed.outcome).toBe("passed");
      expect((await call("PUT", `/api/crowdpool/offers/${mine}`, { user: "u-steward", body: bodyOf([roleIn({ years: 4 })]) })).status).toBe(200);
      expect((await openNoticeOn(mine)).body.error).toBe("NOTICE_RUNNING");
      await closed.read!();
      expect((await steward("shortlisted", mine)).body.error).toBe("NOTICE_STOPPED");
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 2 (finding 2): a partner named on the stopped offer, who holds the power too, neither opens a fresh notice on it nor answers it", async () => {
    noticeVote = k49Vote();
    try {
      // Made by the steward, naming u-other (who holds the power as well) by the address their account holds.
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self", name: "Sam" }, { ref: "h2", name: "Other", email: "other@example.test" }] }));
      holders = new Set(["u-steward", "u-other"]);
      const ballotId = String((await openNoticeOn(mine)).body.notice.ballotId);
      await yesFrom(ballotId, ["u-ana", "u-bo", "u-wren"]);
      expect((await closeForReal(ballotId)).outcome).toBe("passed");
      expect((await openNoticeOn(mine, "u-other")).body.error).toBe("NOTICE_STOPPED");
      expect((await call("POST", `/api/admin/crowdpool/offers/${mine}/move`, { user: "u-other", body: { to: "shortlisted" } })).body.error).toBe("NOTICE_STOPPED");
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 3 (finding 3): members read the person's stated figure, the most the steward may agree, never a lower one agreed before", async () => {
    noticeVote = k49Vote();
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn(), goodsIn(80_000_00)]));
      // Another steward, named on nothing, agrees the goods low first.
      holders = new Set(["u-steward", "u-other"]);
      expect((await call("POST", `/api/admin/crowdpool/offers/${mine}/parts/g1/agree`, { user: "u-other", body: { valueMinor: 1_000_00 } })).status).toBe(200);
      holders = new Set(["u-steward"]);
      const doc = String((await panel(mine)).body.words.doc);
      expect(doc).toContain("equipment €80,000.00");
      expect(doc).not.toContain("€1,000.00");
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 5: an offer whose lot needs its goods valued can open a notice, judged on the stated value; none in reach says why", async () => {
    noticeVote = k49Vote();
    try {
      // Lot b1's category asks €120,000; the role counts €90,000, so only the goods, valued as stated, reach it.
      const body = (minor: number) => bodyOf([roleIn(), goodsIn(minor)], { place: { kind: "lot", categoryId: "cat-b", preferredLotIds: ["b1"] } });
      const reaches = await sent("lots", { user: "u-steward" }, body(50_000_00));
      holders = new Set(["u-steward"]);
      const read = await panel(reaches);
      expect(read.body).toMatchObject({ lotId: "b1", canOpen: true, blocked: null });
      // No lot it asks for can be given to it (another offer holds b1): the panel says so, in place of a dead button.
      const taken = await sent("lots", { user: "u-wren" }, body(50_000_00));
      expect((await call("POST", `/api/admin/crowdpool/offers/${taken}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 50_000_00 } })).status).toBe(200);
      expect((await steward("shortlisted", taken, { lotId: "b1" })).status).toBe(200);
      const another = await sent("lots", { user: "u-steward" }, body(60_000_00));
      expect((await panel(another)).body).toMatchObject({ lotId: null, canOpen: false, blocked: "NO_LOT_IN_REACH" });
    } finally {
      noticeVote = undefined;
    }
  });

  /** A steward's own lot offer with a passed notice on lot a1 (its vote closed for real with nobody voting), the floors at one cent. */
  async function ownOfferPassedOnA1(preferred: string[] = ["a1"]) {
    const mine = await sent("lots", { user: "u-steward" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: preferred } }));
    holders = new Set(["u-steward"]);
    const opened = await openNoticeOn(mine);
    expect(opened.body.notice.lotId).toBe("a1");
    expect((await closeForReal(String(opened.body.notice.ballotId))).outcome).toBe("no_quorum");
    clock = new Date(Date.now() + 8 * 86_400_000);
    const c = (await campaignById(pool, ids.lots))!;
    await updateCampaign(pool, c.id, writeOf({ ...c.settings, acceptFloors: { valueMinor: 1, cashMinor: 0 } }, "lots", { status: c.status, title: c.title }));
    return { mine, notice: opened.body.notice as { id: string } };
  }
  const acceptAllPreview = () => call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/accept-all`, { user: "u-steward", query: { preview: "1" } });
  const acceptAllPress = (expect_: string[]) => call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/accept-all`, { user: "u-steward", body: { expect: expect_ } });

  it("K51 point 4 (finding 4): accept all takes the steward's own offer that already holds the lot its passed notice names", async () => {
    noticeVote = k49Vote();
    try {
      const { mine } = await ownOfferPassedOnA1();
      expect((await steward("shortlisted", mine, { lotId: "a1" })).status).toBe(200);
      const preview = await acceptAllPreview();
      expect([preview.body.skipped, preview.body.preview.toAccept]).toEqual([[], [mine]]);
      const r = await acceptAllPress([mine]);
      expect([r.status, r.body.accepted], JSON.stringify(r.body)).toEqual([200, [mine]]);
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 8, a rule no test guarded: accept all leaves out the steward's own offer held on a lot its notice does not name", async () => {
    noticeVote = k49Vote();
    try {
      const { mine } = await ownOfferPassedOnA1(["a1", "a2"]);
      // Another steward, named on nothing, places it on a2.
      holders = new Set(["u-steward", "u-other"]);
      expect((await call("POST", `/api/admin/crowdpool/offers/${mine}/move`, { user: "u-other", body: { to: "shortlisted", lotId: "a2" } })).status).toBe(200);
      holders = new Set(["u-steward"]);
      const preview = await acceptAllPreview();
      expect(preview.body.skipped).toEqual([{ offer: mine, code: "NOTICE_NOT_COVERED" }]);
      expect(preview.body.preview.toAccept).not.toContain(mine);
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 8, a rule no test guarded: accept all checks the steward's notice again under the campaign's lock", async () => {
    noticeVote = k49Vote();
    try {
      const { mine, notice } = await ownOfferPassedOnA1();
      expect((await steward("shortlisted", mine, { lotId: "a1" })).status).toBe(200);
      expect((await acceptAllPreview()).body.preview.toAccept).toEqual([mine]);
      // The press passes its checks before the lock; the notice's permission is taken back while it waits on the campaign.
      const r = await whileHeld(campaignHeld(ids.lots), () => acceptAllPress([mine]), (conn) =>
        conn.query("UPDATE `crowdpool_notices` SET `state` = 'ended', `end_reason` = 'offer-changed', `live_key` = `id` WHERE `id` = ?", [notice.id]), // module-review-ok: fixture SQL standing in for the notice ending
      );
      expect([r.status, r.body.error], JSON.stringify(r.body)).toEqual([409, "PREVIEW_STALE"]);
      expect((await offerById(pool, mine))!.offer.state).toBe("shortlisted");
    } finally {
      noticeVote = undefined;
    }
  });

  it("K49 point 6: no delegated vote passes through anybody the offer names; a chain around them carries as ever", async () => {
    noticeVote = k49Vote();
    const clear = () => pool.query("DELETE FROM `delegations`"); // module-review-ok: fixture SQL, no chain from another case
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const opened = await openPanel(mine, { wordsHash: (await panel(mine)).body.wordsHash });
      const ballotId = String(opened.body.notice.ballotId);
      await clear();
      // Ana follows the steward, who follows Bo: a chain through somebody the offer names. Wren follows Bo directly.
      for (const [from, to] of [["u-ana", "u-steward"], ["u-steward", "u-bo"], ["u-wren", "u-bo"]]) {
        expect((await setDelegation(pool, from, to)).ok, `${from} -> ${to}`).toBe(true);
        expect((await acceptDelegations(pool, to, from)).changed, `${to} accepts ${from}`).toBe(1);
      }
      expect((await castVote(pool, ballotId, "u-bo", "yes")).ok).toBe(true);
      const [rows] = (await pool.query("SELECT `user_id`, `choice`, `followed_user_id` FROM `ballot_votes` WHERE `ballot_id` = ? ORDER BY `user_id`", [ballotId])) as any; // module-review-ok: fixture SQL, the votes the stop vote holds
      expect(rows.map((r: any) => [r.user_id, r.choice, r.followed_user_id])).toEqual([
        ["u-bo", "yes", null],
        ["u-wren", "yes", "u-bo"],
      ]);
    } finally {
      noticeVote = undefined;
      await clear();
    }
  });

  it("K49 (the review's L2) and K51 point 1: a campaign that closes ends its member notices' permission; their votes run on and still count", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    noticeVote = k49Vote(told);
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const opened = await openPanel(mine, { wordsHash: (await panel(mine)).body.wordsHash });
      expect(opened.body.opened).toBe(true);
      expect((await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "closed" } })).status).toBe(200);
      expect((await call("GET", `/api/admin/crowdpool/offers/${mine}`, { user: "u-steward" })).body.notice).toMatchObject({ state: "ended", endReason: "offer-ended", voteStillCounts: true });
      expect((await ballotById(pool, opened.body.notice.ballotId))!.status).toBe("open");
      expect(endedBells(told)).toHaveLength(1);
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 8, a rule no test guarded: the governance switch tells its listeners, and the notice's listener takes back the permission only", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    noticeVote = { ...k49Vote(told), governanceLifecycle: () => effectiveLifecycle("governance") };
    try {
      await loadModuleSettings(pool);
      expect((await setModuleLifecycle("governance", "members", null, { sharedPasswordPosture: () => false })).ok).toBe(true);
      let heard = 0;
      onModuleLifecycleChange(async () => {
        heard++;
        if (noticeVote) await endNoticesIfVotingClosed(pool, noticeVote);
      });
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const opened = await openNoticeOn(mine);
      expect(opened.body.opened).toBe(true);
      expect((await setModuleLifecycle("governance", "preview", null, { sharedPasswordPosture: () => false })).ok).toBe(true);
      expect(heard).toBe(1);
      expect((await call("GET", `/api/admin/crowdpool/offers/${mine}`, { user: "u-steward" })).body.notice).toMatchObject({ state: "ended", endReason: "vote-unlanded" });
      expect((await ballotById(pool, opened.body.notice.ballotId))!.status).toBe("open");
      // The switch ends every running notice in the village (earlier cases leave theirs); this one's roll is told once.
      expect(endedBells(told).filter((t) => (t as { ballot?: string }).ballot === opened.body.notice.ballotId)).toHaveLength(1);
      expect((await setModuleLifecycle("governance", "members", null, { sharedPasswordPosture: () => false })).ok).toBe(true);
    } finally {
      noticeVote = undefined;
    }
  });

  it("K51 point 8, a rule no test guarded: no delegated vote passes through somebody the offer names by address only", async () => {
    noticeVote = k49Vote();
    const clear = () => pool.query("DELETE FROM `delegations`"); // module-review-ok: fixture SQL, no chain from another case
    try {
      // The voters' accounts, as the users table holds them, so an address on the offer names one of them.
      for (const id of ["u-wren", "u-ana", "u-bo"]) await pool.query("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?, ?, ?, 'x') ON DUPLICATE KEY UPDATE `email` = VALUES(`email`)", [id, USERS[id].name, USERS[id].email]); // module-review-ok: fixture SQL, the voters' accounts
      // The offer names Ana by her address only (a holder with no account).
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self", name: "Sam" }, { ref: "h2", name: "Ana", email: "anabel@example.test" }] }));
      holders = new Set(["u-steward"]);
      const ballotId = String((await openNoticeOn(mine)).body.notice.ballotId);
      await clear();
      // Wren follows Ana, who follows Bo: a chain through somebody the offer names by address.
      for (const [from, to] of [["u-wren", "u-ana"], ["u-ana", "u-bo"]]) {
        expect((await setDelegation(pool, from, to)).ok, `${from} -> ${to}`).toBe(true);
        expect((await acceptDelegations(pool, to, from)).changed, `${to} accepts ${from}`).toBe(1);
      }
      expect((await castVote(pool, ballotId, "u-bo", "yes")).ok).toBe(true);
      const [rows] = (await pool.query("SELECT `user_id` FROM `ballot_votes` WHERE `ballot_id` = ? ORDER BY `user_id`", [ballotId])) as any; // module-review-ok: fixture SQL, the votes the stop vote holds
      expect(rows.map((r: any) => r.user_id)).toEqual(["u-bo"]);
    } finally {
      noticeVote = undefined;
      await clear();
    }
  });

  it("K49 point 10 (M1): accept all leaves out the steward's own offer with no passed notice, says so, and accepts the rest", async () => {
    noticeVote = k49Vote();
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      const theirs = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
      for (const id of [mine, theirs]) expect((await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-other", body: { to: "shortlisted" } })).status).toBe(200);
      holders = new Set(["u-steward"]);
      const c = (await campaignById(pool, ids.seats))!;
      await updateCampaign(pool, c.id, writeOf({ ...c.settings, acceptFloors: { valueMinor: 90_000_00, cashMinor: 0 } }, "seats"));
      const preview = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", query: { preview: "1" } });
      expect(preview.body.preview.toAccept).toEqual([theirs]);
      expect(preview.body.skipped).toEqual([{ offer: mine, code: "NOTICE_NEEDED" }]);
      const r = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: preview.body.preview.toAccept } });
      expect([r.status, r.body.accepted, r.body.skipped], JSON.stringify(r.body)).toEqual([200, [theirs], [{ offer: mine, code: "NOTICE_NEEDED" }]]);
      expect([(await offerById(pool, mine))!.offer.state, (await offerById(pool, theirs))!.offer.state]).toEqual(["shortlisted", "accepted"]);
    } finally {
      noticeVote = undefined;
    }
  });

  it("K49 point 12 (M3): a steward is the person every address they hold names, the one their device proved too", async () => {
    // An offer made with wren@; u-other's account address is other@, and their device proved wren@ at the entrance.
    const theirs = await sent("seats", { visitor: "wren@example.test" }, bodyOf([roleIn()]));
    holders = new Set(["u-other", "u-steward"]);
    const asOther = (visitor: string | null) => call("POST", `/api/admin/crowdpool/offers/${theirs}/move`, { user: "u-other", visitor, body: { to: "shortlisted" } });
    expect((await asOther("wren@example.test")).body.error).toBe("OWN_OFFER");
    expect((await asOther(null)).status).toBe(200);
  });

  it("K49 point 12 (M2): a holder of the power named on the offer by address only is named on it, never somebody else", async () => {
    // Sam's household offer names Wren by address only; Wren holds the power too. Nobody else can answer it.
    const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self", name: "Sam" }, { ref: "h2", name: "Wren", email: "wren@example.test" }] }));
    holders = new Set(["u-steward", "u-wren"]);
    expect((await steward("shortlisted", mine)).body.error).toBe("NOTICE_NEEDED");
    holders = new Set(["u-steward", "u-wren", "u-other"]);
    expect((await steward("shortlisted", mine)).body.error).toBe("OWN_OFFER");
  });

  it("a visitor's role, or one below the member rung, becomes an open role proposal from the proved address", async () => {
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const fromVisitor = await acceptedOffer({ visitor: "wren@example.test" }, bodyOf([roleIn()]));
    await call("POST", `/api/crowdpool/offers/${fromVisitor}/confirm`, { visitor: "wren@example.test", body: await yesTo(fromVisitor, v1) });
    expect(opened).toEqual([{ offerId: fromVisitor, partId: "r1", email: "wren@example.test", proved: true }]);
    expect((await offerById(pool, fromVisitor))!.partLinks.r1.openProposalId).toBe("op-r1");
    const fromGuest = await acceptedOffer({ user: "u-guest" }, bodyOf([roleIn()]));
    await call("POST", `/api/crowdpool/offers/${fromGuest}/confirm`, { user: "u-guest", body: await yesTo(fromGuest, v1) });
    expect(opened.map((o) => o.offerId)).toEqual([fromVisitor, fromGuest]);
    expect(tagged).toEqual([]);
  });

  it("R25: equity already held counts toward the minimum, less what a lease locks, snapshot as the offer is sent", async () => {
    held["u-ana"] = 40_000;
    const short = bodyOf([roleIn({ commitmentPct: 30, years: 1 })]);
    const id = await sent("seats", { user: "u-ana" }, short);
    expect((await offerById(pool, id))!.offer.heldUnits).toEqual([{ holderRef: "self", units: 40_000, decimals: 0 }]);
    // A lease locking 30,000 leaves 10,000 free: not enough for a second offer's minimum.
    await pool.query("INSERT INTO `crowdpool_lot_leases` (`id`, `campaign_id`, `lot_id`, `offer_id`, `user_id`, `units`, `holds`) VALUES ('cl-1', ?, 'a1', ?, 'u-ana', 30000, 1)", [ids.seats, id]); // module-review-ok: fixture SQL, FLOW writes leases
    held["u-bo"] = 40_000;
    await pool.query("INSERT INTO `crowdpool_lot_leases` (`id`, `campaign_id`, `lot_id`, `offer_id`, `user_id`, `units`, `holds`) VALUES ('cl-2', ?, 'a2', ?, 'u-bo', 30000, 1)", [ids.seats, id]); // module-review-ok: fixture SQL
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-bo", body: short });
    const s2 = await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, { user: "u-bo" });
    expect(s2.status).toBe(422);
    expect(s2.body.codes).toContain("VALUE_BELOW_MINIMUM");
  });

  it("ENGINE-15: a CSV's dry run stores nothing, a file with a problem imports nothing, and imported lots wait to be confirmed", async () => {
    const csv = "lot,category,category_minimum,lot_minimum\nE1,Category E,70000,\nE2,Category E,70000,80000\n";
    const dry = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", query: { dryRun: "1" }, body: { csv } });
    expect(dry.body).toMatchObject({ dryRun: true, problems: [] });
    expect(dry.body.lots.map((l: any) => [l.id, l.confirmed])).toEqual([["e1", false], ["e2", false]]);
    expect((await campaignById(pool, ids.lots))!.settings.lots.map((l) => l.id)).not.toContain("e1");
    const bad = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv: "lot,category,category_minimum\nE1,Category E,70000\nE2,Category E,90000\n" } });
    expect(bad.status).toBe(422);
    expect(bad.body.problems).toEqual([{ line: 3, code: "CATEGORY_MINIMUM_DIFFERS", column: "category_minimum" }]);
    expect((await campaignById(pool, ids.lots))!.settings.categories.map((c) => c.id)).not.toContain("category-e");
    const real = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv } });
    expect(real.body).toMatchObject({ added: ["e1", "e2"], categoriesAdded: ["category-e"] });
    const after = (await campaignById(pool, ids.lots))!;
    expect(after.settings.lots.filter((l) => l.id.startsWith("e")).every((l) => l.confirmed === false && l.source === "csv")).toBe(true);
    expect((await call("POST", "/api/admin/crowdpool/lots/confirm", { user: "u-steward", body: { campaignId: ids.lots, lotIds: ["e1"] } })).body.confirmed).toBe(1);
  });

  it("K34: a category's description is kept as the contract returns it, read by stewards and the public, refused by its reason, and brought by a CSV", async () => {
    const before = (await campaignById(pool, ids.lots))!;
    const cats = before.settings.categories.map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor }));
    const lots = before.settings.lots.map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor, placeRef: l.placeRef }));
    const put = (categories: unknown[]) => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/lots`, { user: "u-steward", body: { categories, lots } });
    const [first, ...rest] = cats;
    // A contact detail is refused by its reason, and nothing is written.
    const refused = await put([{ ...first, description: "Call 555 123 4567 to reserve." }, ...rest]);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ error: "BAD_BODY", field: `categories.${first!.id}.description`, reason: "CONTACT_DETAIL" });
    expect((await campaignById(pool, ids.lots))!.settings.categories.some((k) => k.description !== undefined)).toBe(false);
    // Kept as the contract's verdict returns it; a blank one says nothing.
    const kept = await put([{ ...first, description: "  Each comes with\n  its condo built.  " }, ...rest.map((k) => ({ ...k, description: "" }))]);
    expect(kept.status, JSON.stringify(kept.body)).toBe(200);
    expect(kept.body.problems).not.toContain("categories");
    const CONDO = "Each comes with its condo built.";
    expect(kept.body.campaign.settings.categories.map((k: any) => k.description ?? null)).toEqual([CONDO, ...rest.map(() => null)]);
    // The steward's read carries it, and so does the public read: in the settings the builder checks, and beside its
    // category in the list the page draws.
    const room = await call("GET", `/api/admin/crowdpool/campaigns/${ids.lots}`, { user: "u-steward" });
    expect(room.body.campaign.settings.categories[0].description).toBe(CONDO);
    const read = await call("GET", "/api/crowdpool/village/lots");
    expect(read.body.categories.map((k: any) => [k.id, k.description ?? null])).toEqual(cats.map((k, i) => [k.id, i === 0 ? CONDO : null]));
    expect(read.body.settings.categories[0].description).toBe(CONDO);
    // "Cat A" is the CSV's name for cat-a (its slug), at cat-a's minimum.
    expect([first!.id, first!.minimumMinor]).toEqual(["cat-a", 5_000_000]);
    // A CSV: a new category brings its own; one the campaign has must be described as the campaign describes it, or
    // nothing is written; a blank field keeps the campaign's.
    const differs = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv: "lot,category,category_minimum,category_description\nF1,Cat A,50000,Something else.\n" } });
    expect(differs.status).toBe(422);
    expect(differs.body.problems).toEqual([{ line: 0, code: "CATEGORY_DESCRIPTION_DIFFERS", column: "category_description", category: first!.id }]);
    expect((await campaignById(pool, ids.lots))!.settings.lots.map((l) => l.id)).not.toContain("f1");
    const badCsv = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv: "lot,category,category_minimum,category_description\nG1,Category G,70000,Write to sales@example.test\n" } });
    expect(badCsv.status).toBe(422);
    expect(badCsv.body.problems).toEqual([{ line: 2, code: "BAD_DESCRIPTION", column: "category_description", reason: "CONTACT_DETAIL" }]);
    const csv = "lot,category,category_minimum,category_description\nG1,Category G,70000,A garden plot with water.\nF1,Cat A,50000,\n";
    const real = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv } });
    expect(real.status, JSON.stringify(real.body)).toBe(200);
    expect(real.body.categoriesAdded).toEqual(["category-g"]);
    const after = (await campaignById(pool, ids.lots))!.settings.categories;
    expect(after.find((k) => k.id === "category-g")?.description).toBe("A garden plot with water.");
    expect(after.find((k) => k.id === first!.id)?.description).toBe(CONDO);
  });

  it("K34: one category's description is set, cleared and refused alone, and a lot table that leaves it out keeps it", async () => {
    const url = (categoryId: string, campaignId = ids.lots) => `/api/admin/crowdpool/campaigns/${campaignId}/categories/${categoryId}/description`;
    const CONDO = "Each comes with its condo built.";
    // Only a holder of crowdpool.manage.
    expect((await call("PUT", url("cat-a"), { user: "u-wren", body: { description: CONDO } })).status).toBe(403);
    // Kept as the contract's verdict returns it; the answer is the campaign and its problems.
    const set = await call("PUT", url("cat-a"), { user: "u-steward", body: { description: `  Each comes with\n its condo built. ` } });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(set.body.campaign.settings.categories.find((k: any) => k.id === "cat-a").description).toBe(CONDO);
    expect(set.body.problems).not.toContain("categories");
    // A lot another steward typed meanwhile is untouched: the edit writes the one category, nothing else.
    const lotsBefore = (await campaignById(pool, ids.lots))!.settings.lots;
    expect(set.body.campaign.settings.lots).toEqual(lotsBefore);
    // Refused by the contract's reason, and nothing changes.
    const refused = await call("PUT", url("cat-a"), { user: "u-steward", body: { description: "Call 555 123 4567 to reserve." } });
    expect(refused.status).toBe(400);
    expect(refused.body).toEqual({ error: "BAD_DESCRIPTION", reason: "CONTACT_DETAIL" });
    expect((await call("PUT", url("cat-a"), { user: "u-steward", body: {} })).body).toEqual({ error: "BAD_BODY", field: "description" });
    expect((await campaignById(pool, ids.lots))!.settings.categories.find((k) => k.id === "cat-a")?.description).toBe(CONDO);
    // An unknown category, or one of another campaign, is 404.
    expect((await call("PUT", url("cat-z"), { user: "u-steward", body: { description: CONDO } })).body).toEqual({ error: "NO_CATEGORY" });
    expect((await call("PUT", url("cat-a", ids.seats), { user: "u-steward", body: { description: CONDO } })).status).toBe(404);
    // The lot table, written by an editor that knows nothing of descriptions, keeps it.
    const c = (await campaignById(pool, ids.lots))!;
    const lots = c.settings.lots.map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor, placeRef: l.placeRef }));
    const table = await call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/lots`, { user: "u-steward", body: { categories: c.settings.categories.map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor })), lots } });
    expect(table.status, JSON.stringify(table.body)).toBe(200);
    expect(table.body.campaign.settings.categories.find((k: any) => k.id === "cat-a").description).toBe(CONDO);
    // null clears it, and the public read shows the label alone.
    const cleared = await call("PUT", url("cat-a"), { user: "u-steward", body: { description: null } });
    expect(cleared.status).toBe(200);
    expect("description" in cleared.body.campaign.settings.categories.find((k: any) => k.id === "cat-a")).toBe(false);
    expect((await call("GET", "/api/crowdpool/village/lots")).body.categories.find((k: any) => k.id === "cat-a").description).toBeUndefined();
  });

  it("a role's commitment is live only while its offer is confirmed or delivering and nothing pauses it", async () => {
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn()]));
    expect(await commitmentStillLive(pool, { offerId: id, partId: "r1" })).toBe(false);
    await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: await yesTo(id, v1) });
    expect(await commitmentStillLive(pool, { offerId: id, partId: "r1" })).toBe(true);
    await pool.query("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `paused_at`) VALUES ('d-p', ?, 'r1', '2027-01-01', 100, ?)", [id, new Date()]); // module-review-ok: fixture SQL, FLOW pauses
    expect(await commitmentStillLive(pool, { offerId: id, partId: "r1" })).toBe(false);
    await pool.query("DELETE FROM `crowdpool_deliveries` WHERE `id` = 'd-p'"); // module-review-ok: fixture SQL
    expect((await leaving(id)).status).toBe(200);
    expect(await commitmentStillLive(pool, { offerId: id, partId: "r1" })).toBe(false);
  });

  // ── K6 by email, K10, K12, add-ons, first come ────────────────────────────

  it("K6: a steward is matched to an offer made from their own verified address", async () => {
    const id = await sent("seats", { visitor: "sam@example.test" }, bodyOf([roleIn()]));
    const r = await steward("shortlisted", id);
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("OWN_OFFER");
  });

  it("K12: no campaign sets its public floor below 3", async () => {
    const c = (await campaignById(pool, ids.seats))!;
    const body = { slug: "seats", title: "Seats", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 2 };
    const r = await call("PUT", `/api/admin/crowdpool/campaigns/${c.id}`, { user: "u-steward", body });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("publicFloor");
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${c.id}`, { user: "u-steward", body: { ...body, publicFloor: 3 } })).status).toBe(200);
  });

  it("K20 (d): a part over the cap since the village lowered its raise is never shortlisted (v1.2.4)", async () => {
    const c = (await campaignById(pool, ids.seats))!;
    // Ten times the seat (50,000) is 500,000; the village's raise (K21, a game variable) lets a 600,000 tractor be sent.
    expect(c.settings.partValueCapWhole).toBeNull();
    expect((await setVariable(pool, "crowdpool.part_value_cap_whole", "1000000")).ok).toBe(true);
    try {
      const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(600_000_00)]));
      // The raise is withdrawn: the part can never be accepted now, so it holds no place on the shortlist.
      expect((await setVariable(pool, "crowdpool.part_value_cap_whole", "")).ok).toBe(true);
      const r = await steward("shortlisted", id);
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ error: "VALUE_ABOVE_CAP", parts: ["g1"] });
    } finally {
      await setVariable(pool, "crowdpool.part_value_cap_whole", "");
    }
  });

  it("v1.2.4: a steward sets the token rate exactly, as a decimal of up to six places or as a fraction", async () => {
    const c = (await campaignById(pool, ids.seats))!;
    const body = { slug: "seats", title: "Seats", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 };
    const put = (tokensPerUnit: unknown) => call("PUT", `/api/admin/crowdpool/campaigns/${c.id}`, { user: "u-steward", body: { ...body, tokensPerUnit } });
    expect((await put(16.06)).status).toBe(200);
    expect((await campaignById(pool, c.id))!.table.tokensPerUnit).toBe(16.06);
    expect(carryRateKey((await campaignById(pool, c.id))!.table.tokensPerUnit)).toBe("803/50");
    expect((await put({ numerator: 5, denominator: 7 })).status).toBe(200);
    expect((await campaignById(pool, c.id))!.table.tokensPerUnit).toEqual({ numerator: 5, denominator: 7 });
    expect((await call("GET", "/api/crowdpool/village/seats")).body.table.tokensPerUnit).toEqual({ numerator: 5, denominator: 7 });
    for (const bad of [0.0000001, 0, -3, 2_000_000, { numerator: 5, denominator: 0 }, { numerator: 5.5, denominator: 7 }, { numerator: 5, denominator: 7, extra: 1 }, "5/7"]) {
      const r = await put(bad);
      expect([r.status, r.body.field], JSON.stringify(bad)).toEqual([400, "tokensPerUnit"]);
    }
    expect((await campaignById(pool, c.id))!.table.tokensPerUnit).toEqual({ numerator: 5, denominator: 7 });
    // A decimal again clears the fraction.
    expect((await put(3)).status).toBe(200);
    expect((await campaignById(pool, c.id))!.table.tokensPerUnit).toBe(3);
  });

  it("K21: the per-part cap's raise is the village's game variable, read into every campaign; no steward body sets it", async () => {
    const c = (await campaignById(pool, ids.seats))!;
    const body = { slug: "seats", title: "Seats", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 };
    expect((await setVariable(pool, "crowdpool.part_value_cap_whole", "9000000")).ok).toBe(true);
    try {
      expect((await call("PUT", `/api/admin/crowdpool/campaigns/${c.id}`, { user: "u-steward", body: { ...body, partValueCapWhole: 1 } })).status).toBe(200);
      expect((await campaignById(pool, c.id))!.settings.partValueCapWhole).toBe(9_000_000);
      const made = await call("POST", "/api/admin/crowdpool/campaigns", { user: "u-steward", body: { ...body, slug: "seats-new", partValueCapWhole: 1 } });
      expect(made.status).toBe(201);
      expect((await campaignById(pool, made.body.campaign.id))!.settings.partValueCapWhole).toBe(9_000_000);
    } finally {
      await setVariable(pool, "crowdpool.part_value_cap_whole", "");
    }
    expect((await campaignById(pool, c.id))!.settings.partValueCapWhole).toBeNull();
  });

  it("the room's reads name the people on an offer (admin only); the public read still names nobody without the tick", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self", name: "Wren" }, { ref: "h2", name: "Partner Typed", email: "partner@example.test" }] }));
    const one = await call("GET", `/api/admin/crowdpool/offers/${id}`, { user: "u-steward" });
    expect(one.status).toBe(200);
    // W17: and the address a steward reaches each at (the account's, else the one the maker typed).
    expect(one.body.names).toEqual({
      maker: "Wren Halloway",
      makerEmail: "Wren@Example.test",
      holders: [
        { ref: "self", name: "Wren", accountName: "Wren Halloway", email: "Wren@Example.test" },
        { ref: "h2", name: "Partner Typed", accountName: null, email: "partner@example.test" },
      ],
    });
    const board = await call("GET", `/api/admin/crowdpool/campaigns/${ids.seats}/board`, { user: "u-steward" });
    expect(board.body.offers.find((o: any) => o.offer.id === id).names.maker).toBe("Wren Halloway");
    // Behind the power: a member without it reads nothing, and the public read carries no name.
    expect((await call("GET", `/api/admin/crowdpool/offers/${id}`, { user: "u-ana" })).status).toBe(403);
    const pub = JSON.stringify((await call("GET", "/api/crowdpool/village/seats")).body);
    for (const leak of ["Wren Halloway", "Partner Typed"]) expect(pub).not.toContain(leak);
  });

  it("K32: once a co-founder confirms, no part's value moves; an add-on is valued on its own", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(10_000_00)]));
    const agree = (part: string, body: Record<string, unknown>) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/${part}/agree`, { user: "u-steward", body });
    expect((await agree("g1", { valueMinor: 8_000_00 })).status).toBe(200);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    // Before the yes, a steward may still revalue, and a figure may wait for a second key.
    expect((await agree("g1", { valueMinor: 7_000_00 })).status).toBe(200);
    expect(await proposePartValue(pool, id, "g1", 6_000_00, "u-steward")).toBe(true);
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: await yesTo(id, v1) })).status).toBe(200);
    for (const body of [{ valueMinor: 3_000_00 }, { valueMinor: null }]) {
      const r = await agree("g1", body);
      expect([r.status, r.body.error], JSON.stringify(body)).toEqual([409, "VALUE_LOCKED_AT_CONFIRM"]);
    }
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g1")?.agreedValueMinor).toBe(7_000_00);
    // The store holds the same line for any caller: agree, propose and the second key all find no row. The second key
    // matches the figure proposed before the yes and comes from another steward, so only K32 can refuse it.
    expect(await agreePartValue(pool, id, "g1", 1, "u-other")).toBe(false);
    expect(await proposePartValue(pool, id, "g1", 1, "u-other")).toBe(false);
    expect(await secondKeyPartValue(pool, id, "g1", 6_000_00, "u-other")).toBe(false);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g1")?.agreedValueMinor).toBe(7_000_00);
    // A change is an add-on, valued and answered on its own.
    expect((await call("POST", `/api/crowdpool/offers/${id}/add-ons`, { user: "u-wren", body: { part: goodsIn(2_000_00, { id: "g2" }) } })).status).toBe(201);
    expect((await agree("g2", { valueMinor: 1_500_00 })).status).toBe(200);
    expect((await agree("g2", { addOn: "accepted" })).status).toBe(200);
    expect((await agree("g2", { valueMinor: 1_000_00 })).body.error).toBe("VALUE_LOCKED_AT_CONFIRM");
  });

  it("K35: the yes names the values read: a figure lowered after the read refuses it (OFFER_CHANGED), and FLOW hears of the move", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(10_000_00)]));
    const agree = (part: string, body: Record<string, unknown>) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/${part}/agree`, { user: "u-steward", body });
    const g1 = (body: any) => body.offer.parts.find((p: any) => p.id === "g1").agreedValueMinor;
    expect((await agree("g1", { valueMinor: 8_000_00 })).status).toBe(200);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    // The person reads 8,000.00; a steward then lowers it to 2,000.00, and FLOW is told with the new version.
    const read = await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" });
    expect(g1(read.body)).toBe(8_000_00);
    events.length = 0;
    expect((await agree("g1", { valueMinor: 2_000_00 })).status).toBe(200);
    const told = events.filter((e) => e.kind === "offer-value-changed");
    expect(told).toEqual([
      {
        kind: "offer-value-changed",
        campaignId: ids.seats,
        offerId: id,
        partId: "g1",
        state: "accepted",
        valueVersion: expect.stringMatching(/^val-[0-9a-f]{32}$/),
        actId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        part: { kind: "equipment", unit: "tractor", roleId: null },
        fromMinor: 8_000_00,
        toMinor: 2_000_00,
        currency: "EUR",
      },
    ]);
    // The yes against 8,000.00 is refused, and nothing is confirmed.
    const refused = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: v1.contentHash, valueVersion: read.body.valueVersion } });
    expect([refused.status, refused.body.error]).toEqual([409, "OFFER_CHANGED"]);
    expect((await offerById(pool, id))!.offer.state).toBe("accepted");
    expect(events.map((e) => e.kind)).not.toContain("offer-confirmed");
    // Read again: 2,000.00, under the version FLOW was told, and that yes lands.
    const again = await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" });
    expect(g1(again.body)).toBe(2_000_00);
    expect(again.body.valueVersion).toBe((told[0] as any).valueVersion);
    const ok = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: v1.contentHash, valueVersion: again.body.valueVersion } });
    expect(ok.status).toBe(200);
    expect((await offerById(pool, id))!.offer.state).toBe("confirmed");
    // A yes with no version at all is a bad body.
    const bare = await acceptedOffer({ user: "u-ana" }, bodyOf([roleIn()]));
    expect((await call("POST", `/api/crowdpool/offers/${bare}/confirm`, { user: "u-ana", body: { agreementId: v1.id, agreementHash: v1.contentHash } })).body).toEqual({ error: "BAD_BODY", field: "valueVersion" });
  });

  it("K35: an add-on is accepted only once a steward agreed its value (VALUE_NOT_AGREED), and is then valued, scheduled and counted", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(10_000_00)]));
    const agree = (part: string, body: Record<string, unknown>) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/${part}/agree`, { user: "u-steward", body });
    expect((await agree("g1", { valueMinor: 8_000_00 })).status).toBe(200);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: await yesTo(id, v1) })).status).toBe(200);
    expect((await call("POST", `/api/crowdpool/offers/${id}/add-ons`, { user: "u-wren", body: { part: goodsIn(2_000_00, { id: "g2" }) } })).status).toBe(201);
    // ADV's repro: accepted unvalued, it could never be valued, declined, scheduled or recorded. Now it is refused.
    const early = await agree("g2", { addOn: "accepted" });
    expect([early.status, early.body]).toEqual([409, { error: "VALUE_NOT_AGREED", offer: id, parts: ["g2"] }]);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g2")?.addOn).toBe("pending");
    expect((await agree("g2", { valueMinor: 1_500_00 })).status).toBe(200);
    expect((await agree("g2", { addOn: "accepted" })).status).toBe(200);
    const g2 = (await offerById(pool, id))!.offer.parts.find((p) => p.id === "g2");
    expect([g2?.addOn, g2?.agreedValueMinor]).toEqual(["accepted", 1_500_00]);
  });

  it("K36: on an accepted offer a counted value is changed but never cleared (VALUE_REQUIRED_AFTER_ACCEPT), and the yes re-runs the offer's own checks", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(10_000_00)]));
    const agree = (part: string, body: Record<string, unknown>) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/${part}/agree`, { user: "u-steward", body });
    const part = async (p: string) => (await offerById(pool, id))!.offer.parts.find((x) => x.id === p);
    expect((await agree("g1", { valueMinor: 8_000_00 })).status).toBe(200);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    // ADV's g1: the clear is refused and the figure stays; a change still lands.
    events.length = 0;
    const cleared = await agree("g1", { valueMinor: null });
    expect([cleared.status, cleared.body]).toEqual([409, { error: "VALUE_REQUIRED_AFTER_ACCEPT", state: "accepted", partId: "g1" }]);
    expect((await part("g1"))?.agreedValueMinor).toBe(8_000_00);
    expect(events.filter((e) => e.kind === "offer-value-changed")).toEqual([]);
    expect((await agree("g1", { valueMinor: 7_000_00 })).status).toBe(200);
    // The store holds the same line for any caller.
    expect(await agreePartValue(pool, id, "g1", null, "u-other")).toBe(false);
    expect((await part("g1"))?.agreedValueMinor).toBe(7_000_00);
    // K39 d: a 0 is a clear, by the route and by the store.
    const zero = await agree("g1", { valueMinor: 0 });
    expect([zero.status, zero.body.error]).toEqual([409, "VALUE_REQUIRED_AFTER_ACCEPT"]);
    expect(await agreePartValue(pool, id, "g1", 0, "u-other")).toBe(false);
    expect((await part("g1"))?.agreedValueMinor).toBe(7_000_00);
    // ADV's g2: an add-on valued and accepted is held the same way; one still waiting may have its figure cleared.
    for (const g of ["g2", "g3"]) expect((await call("POST", `/api/crowdpool/offers/${id}/add-ons`, { user: "u-wren", body: { part: goodsIn(2_000_00, { id: g }) } })).status).toBe(201);
    expect((await agree("g2", { valueMinor: 1_500_00 })).status).toBe(200);
    expect((await agree("g2", { addOn: "accepted" })).status).toBe(200);
    const g2 = await agree("g2", { valueMinor: null });
    expect([g2.status, g2.body.error]).toEqual([409, "VALUE_REQUIRED_AFTER_ACCEPT"]);
    expect((await part("g2"))?.agreedValueMinor).toBe(1_500_00);
    expect((await agree("g3", { valueMinor: 1_000_00 })).status).toBe(200);
    expect((await agree("g3", { valueMinor: null })).status).toBe(200);
    expect((await part("g3"))?.agreedValueMinor).toBeNull();
    expect((await agree("g3", { addOn: "declined" })).status).toBe(200);
    // The read says the yes may land; then the seat's value is raised threefold. The version stays, the read says why,
    // and the yes with the first read is refused with the contract's code. Nothing is confirmed.
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const read = await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" });
    expect(read.body.confirmCheck).toEqual({ ok: true });
    const c = (await campaignById(pool, ids.seats))!;
    await updateCampaign(pool, c.id, writeOf({ ...c.settings, valuePerSeatMinor: c.settings.valuePerSeatMinor * 3 }, "seats", { status: c.status, title: c.title }));
    const again = await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" });
    expect(again.body.valueVersion).toBe(read.body.valueVersion);
    expect(again.body.confirmCheck).toEqual({ ok: false, code: "VALUE_BELOW_MINIMUM" });
    const refused = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: v1.contentHash, valueVersion: read.body.valueVersion } });
    expect([refused.status, refused.body]).toEqual([409, { error: "VALUE_BELOW_MINIMUM" }]);
    expect((await offerById(pool, id))!.offer.state).toBe("accepted");
    expect(events.map((e) => e.kind)).not.toContain("offer-confirmed");
    // The seat's value back, the same yes lands.
    await updateCampaign(pool, c.id, writeOf(c.settings, "seats", { status: c.status, title: c.title }));
    const ok = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: v1.contentHash, valueVersion: read.body.valueVersion } });
    expect(ok.status).toBe(200);
    expect((await offerById(pool, id))!.offer.state).toBe("confirmed");
  });

  it("K39 c: the yes waits for a settings save in flight and judges the campaign it commits (ADV round 6, Q5)", async () => {
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn()]));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const body = await yesTo(id, v1);
    const c = (await campaignById(pool, ids.seats))!;
    const keep = { status: c.status, title: c.title };
    // A steward's save raises the seat's value x3 and has not committed: it holds the campaign row.
    const save = await pool.getConnection();
    try {
      await save.beginTransaction();
      await updateCampaign(save, c.id, writeOf({ ...c.settings, valuePerSeatMinor: c.settings.valuePerSeatMinor * 3 }, "seats", keep));
      let answered = false;
      const yes = call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body }).then((r) => ((answered = true), r));
      await new Promise((r) => setTimeout(r, 400));
      // The yes waits on its shared lock on the campaign row; it neither lands on the old seat nor answers yet.
      expect(answered).toBe(false);
      await save.commit();
      const r = await yes;
      expect([r.status, r.body]).toEqual([409, { error: "VALUE_BELOW_MINIMUM" }]);
    } finally {
      save.release();
    }
    expect((await offerById(pool, id))!.offer.state).toBe("accepted");
    // The seat put back, the same yes lands.
    await updateCampaign(pool, c.id, writeOf(c.settings, "seats", keep));
    expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body })).status).toBe(200);
  });

  it("K39 c: the yes, a settings save and accept all raced: none waits on another in a ring", async () => {
    // Every offer is made before the first accept all: once it accepts, the campaign is `accepting` and takes no new
    // offer (R4). The saves move the seat's value between figures the role still reaches, so in every round all three
    // presses WRITE (the yes moves its offer, the save its campaign row, accept all an offer and the campaign), and the
    // race is between three writers, never against a refusal that took no lock.
    const c = (await campaignById(pool, ids.seats))!;
    const floors = { ...c.settings, acceptFloors: { valueMinor: 1, cashMinor: 0 } };
    await updateCampaign(pool, c.id, writeOf(floors, "seats", { status: c.status, title: c.title }));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const makers = ["u-wren", "u-ana", "u-bo"];
    const rounds: Array<{ yesOffer: string; next: string; maker: string }> = [];
    for (let round = 0; round < 6; round++) {
      const maker = makers[round % 3];
      rounds.push({ maker, yesOffer: await acceptedOffer({ user: maker }, bodyOf([roleIn()])), next: await sent("seats", { user: makers[(round + 1) % 3] }, bodyOf([roleIn()])) });
    }
    const seats = [c.settings.valuePerSeatMinor, Math.round(c.settings.valuePerSeatMinor * 1.2)];
    for (const [round, { yesOffer, next, maker }] of rounds.entries()) {
      await steward("shortlisted", next);
      const body = await yesTo(yesOffer, v1);
      const now = (await campaignById(pool, ids.seats))!;
      const [yes, , all] = await Promise.all([
        call("POST", `/api/crowdpool/offers/${yesOffer}/confirm`, { user: maker, body }),
        updateCampaign(pool, c.id, writeOf({ ...floors, valuePerSeatMinor: seats[round % 2] }, "seats", { status: now.status, title: now.title })),
        call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: [next] } }),
      ]);
      // All three wrote: none died on a deadlock or a lock wait, and none was refused.
      expect(yes.status, `round ${round}: ${JSON.stringify(yes.body)}`).toBe(200);
      expect(all.status, `round ${round}: ${JSON.stringify(all.body)}`).toBe(200);
      expect(all.body.accepted).toEqual([next]);
      expect((await offerById(pool, yesOffer))!.offer.state).toBe("confirmed");
      expect((await campaignById(pool, ids.seats))!.settings.valuePerSeatMinor).toBe(seats[round % 2]);
    }
    expect((await campaignById(pool, ids.seats))!.status).toBe("accepting");
  });

  // ── K50 (the review of the locks at 67317499) ──────────────────────────────

  it("K50 finding 8, forced (K52 point 6): the first press waits at its write holding the lot's check; the second queues behind it and hears LOT_TAKEN", async () => {
    const one = await lotOffer("lots", "u-wren");
    const two = await lotOffer("lots", "u-ana");
    const h = pauseAt(pool, OFFER_UPDATE);
    routePool = h.pool;
    let a: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    let b: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    let how = "";
    try {
      // The first press holds its locks and has passed its check: it waits at its offer's UPDATE.
      a = steward("shortlisted", one, { lotId: "a1" });
      await h.reached;
      // Under the exclusive lock the second press queues on the campaign row; under a shared one it would find a1 free
      // and land before the first writes (the review: green 1 run in 3 while the order was left to chance).
      b = steward("shortlisted", two, { lotId: "a1" });
      how = await waitsOrDone(b);
      h.release();
      const [ra, rb] = await Promise.all([a, b]);
      expect([ra.status, rb.status, rb.body?.error, rb.body?.field], JSON.stringify([ra.body, rb.body])).toEqual([200, 409, "LOT_TAKEN", "lotId"]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([a, b]);
    }
    expect(how).toBe("waits");
    expect(await holdersOf(ids.lots, "a1")).toEqual([one]);
  });

  it("K50 finding 1 (a): a yes that loses a deadlock to a removal's locks is asked again and lands whole, confirmed with its event once", async () => {
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn()]));
    const body = await yesTo(id, v1);
    const h = pauseAt(pool, /^INSERT INTO `crowdpool_offer_events`/);
    routePool = h.pool;
    const other = await pool.getConnection();
    let yes: Promise<{ status: number; body: any }> = Promise.resolve({ status: 0, body: null });
    try {
      yes = call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body });
      // The yes holds the campaign's row (shared) and the offer's, has moved the offer, and stops before its event.
      await h.reached;
      // A transaction standing in for a TEST campaign's removal: heavier than the yes (it has written more rows), it holds
      // the range of this offer's events, as a removal's delete of events does, then asks for the offer's row.
      await other.beginTransaction();
      for (let i = 0; i < 40; i++) await other.query("INSERT INTO `crowdpool_updates` (`id`, `campaign_id`, `title`, `body`) VALUES (?, ?, 'w', 'w')", [`k50-weight-${i}`, ids.lots]); // module-review-ok: fixture SQL, rows that make the stand-in the heavier side
      await other.query("SELECT `id` FROM `crowdpool_offer_events` WHERE `offer_id` = ? FOR UPDATE", [id]); // module-review-ok: fixture SQL, the range a removal's delete holds
      const offerRow = other.query("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? FOR UPDATE", [id]); // module-review-ok: fixture SQL, the offer's row the removal asks for next
      offerRow.catch(() => undefined); // awaited below; a rejection is read there, never left unhandled
      await untilWaiting(1);
      // Released, the yes asks for the range the stand-in holds: a ring, and the lighter side, the yes, is rolled back.
      h.release();
      await offerRow; // granted once the yes rolled back: the stand-in never lost the race
      await other.rollback();
      const r = await yes;
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    } finally {
      h.release();
      await other.rollback().catch(() => undefined);
      other.release();
      routePool = null;
      await Promise.allSettled([yes]);
    }
    // Asked again, the yes landed whole: confirmed, with its event once, and nothing of the lost attempt left behind.
    expect((await offerById(pool, id))!.offer.state).toBe("confirmed");
    const [[moved]] = (await pool.query("SELECT COUNT(*) AS n FROM `crowdpool_offer_events` WHERE `offer_id` = ? AND `kind` = 'moved' AND `to_state` = 'confirmed'", [id])) as any; // module-review-ok: fixture SQL, the yes's events
    expect(Number(moved.n)).toBe(1);
  });

  it("K50 finding 1 (c): accept all is one transaction under the campaign's exclusive lock, everybody in its set or nobody", async () => {
    const a = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const b = await sent("seats", { user: "u-ana" }, bodyOf([roleIn()]));
    await steward("shortlisted", a);
    await steward("shortlisted", b);
    const c = (await campaignById(pool, ids.seats))!;
    await updateCampaign(pool, c.id, writeOf({ ...c.settings, acceptFloors: { valueMinor: 1, cashMinor: 0 } }, "seats", { status: c.status, title: c.title }));
    const preview = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", query: { preview: "1" } });
    expect([...preview.body.preview.toAccept].sort()).toEqual([a, b].sort());
    // The press passes its checks, then meets b's row held; its person withdraws it meanwhile.
    const r = await whileHeld(
      { sql: "SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? FOR UPDATE", args: [b] },
      () => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: preview.body.preview.toAccept } }),
      (conn) => conn.query("UPDATE `crowdpool_offers` SET `state` = 'withdrawn' WHERE `id` = ?", [b]), // module-review-ok: fixture SQL standing in for the person's withdrawal
    );
    expect([r.status, r.body.error], JSON.stringify(r.body)).toEqual([409, "PREVIEW_STALE"]);
    expect((await offerById(pool, a))!.offer.state).toBe("shortlisted");
    expect((await campaignById(pool, ids.seats))!.status).toBe("open");
    expect(events.some((e) => e.kind === "offers-accepted")).toBe(false);
  });

  it("K50 finding 6: accept all on a campaign a removal took while it waited answers 404 CAMPAIGN_GONE, never a 200 with nobody in it", async () => {
    const a = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    await steward("shortlisted", a);
    const c = (await campaignById(pool, ids.seats))!;
    await updateCampaign(pool, c.id, writeOf({ ...c.settings, acceptFloors: { valueMinor: 1, cashMinor: 0 } }, "seats", { status: c.status, title: c.title }));
    const preview = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", query: { preview: "1" } });
    expect(preview.body.preview.toAccept).toEqual([a]);
    const r = await whileHeld(campaignHeld(ids.seats), () => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: [a] } }), removeRow(ids.seats));
    expect([r.status, r.body]).toEqual([404, { error: "CAMPAIGN_GONE" }]);
    expect((await offerById(pool, a))!.offer.state).toBe("shortlisted");
    expect(events.some((e) => e.kind === "offers-accepted")).toBe(false);
  });

  it("K50 finding 4: a campaign write that waited on a removal writes nothing and answers 404 CAMPAIGN_GONE", async () => {
    const count = async (table: string, id: string) => Number(((await pool.query(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE \`campaign_id\` = ?`, [id])) as any)[0][0].n); // module-review-ok: fixture SQL, rows a door wrote
    const doors = [
      { name: "an update", table: "crowdpool_updates", go: (id: string) => call("POST", `/api/admin/crowdpool/campaigns/${id}/updates`, { user: "u-steward", body: { title: "News", body: "The well is dug." } }) },
      { name: "the agreement", table: "crowdpool_agreements", go: (id: string) => call("POST", `/api/admin/crowdpool/campaigns/${id}/agreement`, { user: "u-steward", body: { title: "Co-founder agreement", body: "The words." } }) },
      { name: "the approvals", table: "crowdpool_approvals", go: (id: string) => call("POST", `/api/admin/crowdpool/campaigns/${id}/approvals`, { user: "u-steward", body: { note: "Council met." } }) },
      { name: "the needs", table: "crowdpool_needs", go: (id: string) => call("PUT", `/api/admin/crowdpool/campaigns/${id}/needs`, { user: "u-steward", body: { needs: [{ kind: "role", label: "Hosts", unit: "people", wanted: 2 }] } }) },
    ];
    for (const [i, d] of doors.entries()) {
      const id = await campaign(`gone-${i}`, seatSettings());
      const before = await count(d.table, id);
      const r = await whileHeld(campaignHeld(id), () => d.go(id), removeRow(id));
      expect([r.status, r.body], d.name).toEqual([404, { error: "CAMPAIGN_GONE" }]);
      expect(await count(d.table, id), d.name).toBe(before);
    }
  });

  it("K50 finding 4: the member notice that waited on a removal opens nothing, no notice and no vote", async () => {
    noticeVote = k49Vote();
    try {
      const votesBefore = await ballotCount();
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const read = await panel(mine);
      expect(read.body.canOpen).toBe(true);
      const r = await whileHeld(campaignHeld(ids.seats), () => openPanel(mine, { wordsHash: read.body.wordsHash }), removeRow(ids.seats));
      expect([r.status, r.body]).toEqual([404, { error: "CAMPAIGN_GONE" }]);
      const [rows] = (await pool.query("SELECT COUNT(*) AS n FROM `crowdpool_notices` WHERE `offer_id` = ?", [mine])) as any; // module-review-ok: fixture SQL, notices written
      expect([Number(rows[0].n), (await ballotCount()) - votesBefore]).toEqual([0, 0]);
    } finally {
      noticeVote = undefined;
    }
  });

  // ── K52 (the second review of the locks, at 61a1875f): a steward's press checks what it writes, under the lock ──

  /** Where a steward's press takes the campaign row (exclusively) and a person's (shared): its lock transaction's first statement. */
  const CAMPAIGN_LOCK = /^SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = \? (FOR UPDATE|LOCK IN SHARE MODE)$/;
  /** Where a press writes its offer: past its locks and its check (the review: "pause at the offer's UPDATE"). */
  const OFFER_UPDATE = /^UPDATE `crowdpool_offers` SET/;
  type Answer = { status: number; body: any };
  const lotOffer = (slug: string, who: string) => sent(slug, { user: who }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"] } }));
  const holdLot = (offerId: string, lotId: string | null) => call("POST", `/api/admin/crowdpool/offers/${offerId}/lot`, { user: "u-steward", body: { lotId } });
  const freedPlace = (offerId: string, lotId?: string) => call("POST", `/api/admin/crowdpool/offers/${offerId}/offer-place`, { user: "u-steward", body: lotId ? { lotId } : {} });
  /** The offers that hold `lotId` in the shortlisted tier, as the lot table judges it: never more than one. */
  const holdersOf = async (campaignId: string, lotId: string) =>
    (await offersOfCampaign(pool, campaignId, { withDrafts: false })).filter((o) => o.offer.place.kind === "lot" && o.offer.place.assignedLotId === lotId && inTier(o.offer.state, "shortlisted")).map((o) => o.offer.id);
  /**
   * Accept all's floors lowered, so a set of one offer can be accepted, and the preview a steward then presses on. With
   * `firstCome`, the contract's plan gives each offer its lot (R27), so accept all is a door that gives one.
   */
  async function acceptAllReady(campaignId: string, slug: string, o: { firstCome?: boolean } = {}): Promise<string[]> {
    const c = (await campaignById(pool, campaignId))!;
    const w = writeOf({ ...c.settings, acceptFloors: { valueMinor: 1, cashMinor: 0 } }, slug, { status: c.status, title: c.title });
    await updateCampaign(pool, c.id, o.firstCome ? { ...w, settings: { ...w.settings, lotAssignment: "first-come" } } : w);
    const preview = await call("POST", `/api/admin/crowdpool/campaigns/${campaignId}/accept-all`, { user: "u-steward", query: { preview: "1" } });
    expect(preview.body.preview.ok, JSON.stringify(preview.body)).toBe(true);
    return preview.body.preview.toAccept;
  }
  /** How many transactions on this schema wait on a lock now, counted as `untilWaiting` counts them. */
  async function lockWaiters(): Promise<number> {
    const [rows] = (await pool.query( // module-review-ok: InnoDB's own lock table, read for this scratch schema
      "SELECT COUNT(*) AS n FROM information_schema.innodb_trx t JOIN information_schema.processlist p ON p.id = t.trx_mysql_thread_id WHERE t.trx_state = 'LOCK WAIT' AND p.db = DATABASE() AND p.command = 'Query' AND p.info = t.trx_query",
    )) as any;
    return Number(rows[0]?.n ?? 0);
  }
  /**
   * K52 point 6: whether `press` queues on a lock or finishes first, polled as `untilWaiting` polls. A press behind another
   * press's exclusive lock answers "waits"; one that slips past it, under a shared lock, answers "done".
   */
  async function waitsOrDone(press: Promise<unknown>, timeoutMs = 15_000): Promise<"waits" | "done"> {
    let done = false;
    press.then(
      () => (done = true),
      () => (done = true),
    );
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (done) return "done";
      if ((await lockWaiters()) >= 1) return "waits";
      if (Date.now() > deadline) throw new Error(`the press neither waited on a lock nor finished within ${timeoutMs} ms`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  /**
   * K52 point 6: the pool's own reads (`pool.query`, never a transaction's), held at the first one matching `re`; with
   * `afterCommit`, only once some transaction this pool handed out has committed, so a route's read after its write is held.
   */
  const pauseQueryAt = (base: mysql.Pool, re: RegExp, o: { afterCommit?: boolean } = {}) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let hit!: () => void;
    const reached = new Promise<void>((r) => (hit = r));
    let armed = !o.afterCommit;
    let spent = false;
    const p: any = Object.create(base);
    p.getConnection = async () => {
      const real = await base.getConnection();
      if (!o.afterCommit) return real;
      return new Proxy(real, {
        get(t: any, prop) {
          if (prop === "commit")
            return async (...a: any[]) => {
              const out = await t.commit(...a);
              armed = true;
              return out;
            };
          const v = t[prop];
          return typeof v === "function" ? v.bind(t) : v;
        },
      });
    };
    p.query = async (sql: any, args?: any) => {
      if (armed && !spent && re.test(typeof sql === "string" ? sql : String(sql?.sql ?? ""))) {
        spent = true;
        hit();
        await gate;
      }
      return args === undefined ? (base as any).query(sql) : (base as any).query(sql, args);
    };
    return { pool: p as mysql.Pool, reached, release };
  };

  it("K52 point 1 (the review's finding 2): three presses on one lot; the one that read first checks again under its lock and writes nothing", async () => {
    const x = await lotOffer("lots", "u-wren");
    const y = await lotOffer("lots", "u-ana");
    const h = pauseAt(pool, CAMPAIGN_LOCK);
    routePool = h.pool;
    let third: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      // X's shortlist reads first, while X holds no lot, so it names none; it stops before its lock.
      third = steward("shortlisted", x);
      await h.reached;
      // Meanwhile one colleague holds a1 for X, and another shortlists Y on a1: both land.
      const held = await holdLot(x, "a1");
      expect(held.status, JSON.stringify(held.body)).toBe(200);
      const onY = await steward("shortlisted", y, { lotId: "a1" });
      expect(onY.status, JSON.stringify(onY.body)).toBe(200);
      h.release();
      const r = await third;
      // K53 point 1: the offer it read holds a lot now, so it is held to what its steward read before the lot is judged.
      expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "NOT_A_MOVE"]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([third]);
    }
    expect((await offerById(pool, x))!.offer.state).toBe("submitted");
    expect(await holdersOf(ids.lots, "a1")).toEqual([y]);
  });

  it("K52 point 6: a lot already assigned is checked: a shortlist naming no lot, and a freed place on the lot it holds, hear LOT_TAKEN", async () => {
    const x = await lotOffer("lots", "u-wren");
    const y = await lotOffer("lots", "u-ana");
    const w = await lotOffer("lots", "u-bo");
    expect((await holdLot(x, "a1")).status).toBe(200);
    expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
    expect((await holdLot(w, "a1")).status).toBe(200);
    expect((await steward("shortlisted", y, { lotId: "a1" })).status).toBe(200);
    const sx = await steward("shortlisted", x);
    expect([sx.status, sx.body.error], JSON.stringify(sx.body)).toEqual([409, "LOT_TAKEN"]);
    const fw = await freedPlace(w);
    expect([fw.status, fw.body.error], JSON.stringify(fw.body)).toEqual([409, "LOT_TAKEN"]);
    expect(await holdersOf(ids.lots, "a1")).toEqual([y]);
  });

  it("K52 point 1 (the review's finding 6): a shortlist that waited while the person edited judges the offer as edited, and writes nothing", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const h = pauseAt(pool, CAMPAIGN_LOCK);
    routePool = h.pool;
    let press: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      press = steward("shortlisted", id);
      await h.reached;
      // The person adds a part nobody has valued yet, and it lands before the shortlist's lock.
      const edit = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), goodsIn(8_000_00)]) });
      expect(edit.status, JSON.stringify(edit.body)).toBe(200);
      h.release();
      const r = await press;
      expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "VALUE_NOT_AGREED"]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([press]);
    }
    expect((await offerById(pool, id))!.offer.state).toBe("submitted");
  });

  it("K52 point 1: a value agreed while the person lowered their figure is judged on the figure as it stands, and refused", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(8_000_00)]));
    const h = pauseAt(pool, CAMPAIGN_LOCK);
    routePool = h.pool;
    let press: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      press = call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 7_000_00 } });
      await h.reached;
      const edit = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), goodsIn(5_000_00)]) });
      expect(edit.status, JSON.stringify(edit.body)).toBe(200);
      h.release();
      const r = await press;
      expect([r.status, r.body?.error, r.body?.ceilingMinor], JSON.stringify(r.body)).toEqual([422, "VALUE_ABOVE_STATED", 5_000_00]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([press]);
    }
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g1")).toMatchObject({ statedValueMinor: 5_000_00, agreedValueMinor: null });
  });

  it("K52 point 6: accept all holds the campaign exclusively; a person's own press queues behind it, and the set lands whole", async () => {
    const a = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const b = await sent("seats", { user: "u-ana" }, bodyOf([roleIn()]));
    expect((await steward("shortlisted", a)).status).toBe(200);
    expect((await steward("shortlisted", b)).status).toBe(200);
    const set = await acceptAllReady(ids.seats, "seats");
    expect([...set].sort()).toEqual([a, b].sort());
    const h = pauseAt(pool, OFFER_UPDATE);
    routePool = h.pool;
    let press: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    let withdraw: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    let how = "";
    try {
      press = call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: set } });
      // Accept all holds the campaign's row and stops at its first offer's UPDATE; B's person withdraws meanwhile.
      await h.reached;
      withdraw = call("POST", `/api/crowdpool/offers/${b}/withdraw`, { user: "u-ana" });
      how = await waitsOrDone(withdraw);
      h.release();
      const r = await press;
      expect([r.status, [...(r.body.accepted ?? [])].sort()], JSON.stringify(r.body)).toEqual([200, [a, b].sort()]);
      const w = await withdraw;
      expect([w.status, w.body?.error], JSON.stringify(w.body)).toEqual([409, "NOT_A_MOVE"]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([press, withdraw]);
    }
    expect(how).toBe("waits");
    expect([(await offerById(pool, a))!.offer.state, (await offerById(pool, b))!.offer.state]).toEqual(["accepted", "accepted"]);
  });

  it("K52 point 1: accept all judges its set again under its lock; an offer shortlisted while it waited makes it PREVIEW_STALE, and nobody is accepted", async () => {
    const a = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const b = await sent("seats", { user: "u-ana" }, bodyOf([roleIn()]));
    expect((await steward("shortlisted", a)).status).toBe(200);
    const set = await acceptAllReady(ids.seats, "seats");
    expect(set).toEqual([a]);
    const h = pauseAt(pool, CAMPAIGN_LOCK);
    routePool = h.pool;
    let press: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      // The press checked the set it was shown, then stops before its lock; a colleague shortlists B meanwhile.
      press = call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: set } });
      await h.reached;
      expect((await steward("shortlisted", b)).status).toBe(200);
      h.release();
      const r = await press;
      expect([r.status, r.body?.error, [...(r.body?.preview?.toAccept ?? [])].sort()], JSON.stringify(r.body)).toEqual([409, "PREVIEW_STALE", [a, b].sort()]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([press]);
    }
    expect([(await offerById(pool, a))!.offer.state, (await offerById(pool, b))!.offer.state]).toEqual(["shortlisted", "shortlisted"]);
  });

  it("K52 point 6: 'hold this lot' and the freed place, either one paused at its write, never give one lot twice", async () => {
    for (const first of ["hold", "place"] as const) {
      const slug = `k52-${first}`;
      const id = await campaign(slug, lotSettings());
      const x = await lotOffer(slug, "u-wren");
      expect((await steward("shortlisted", x)).status).toBe(200);
      const w = await lotOffer(slug, "u-ana");
      expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
      const presses = { hold: () => holdLot(x, "a1"), place: () => freedPlace(w, "a1") };
      const h = pauseAt(pool, OFFER_UPDATE);
      routePool = h.pool;
      let one: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      let two: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      try {
        one = presses[first]();
        await h.reached;
        two = presses[first === "hold" ? "place" : "hold"]();
        const how = await waitsOrDone(two);
        h.release();
        const [r1, r2] = await Promise.all([one, two]);
        expect([r1.status, r2.status, r2.body?.error, how], `${first} first: ${JSON.stringify([r1.body, r2.body])}`).toEqual([200, 409, "LOT_TAKEN", "waits"]);
      } finally {
        h.release();
        routePool = null;
        await Promise.allSettled([one, two]);
      }
      expect(await holdersOf(id, "a1"), first).toEqual([first === "hold" ? x : w]);
    }
  });

  it("K52 point 2 (the review's finding 3): a lot-table save that passed LOT_HELD and waited never removes the lot a door gave meanwhile", async () => {
    const doors: Array<{ name: string; ready: (slug: string, id: string) => Promise<() => Promise<Answer>> }> = [
      { name: "a shortlist naming the lot", ready: async (slug) => { const x = await lotOffer(slug, "u-wren"); return () => steward("shortlisted", x, { lotId: "a1" }); } },
      {
        name: "hold this lot",
        ready: async (slug) => {
          const x = await lotOffer(slug, "u-wren");
          expect((await steward("shortlisted", x)).status).toBe(200);
          return () => holdLot(x, "a1");
        },
      },
      {
        name: "the freed place",
        ready: async (slug) => {
          const w = await lotOffer(slug, "u-wren");
          expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
          return () => freedPlace(w, "a1");
        },
      },
      {
        name: "accept all",
        ready: async (slug, id) => {
          const x = await lotOffer(slug, "u-wren");
          expect((await steward("shortlisted", x)).status).toBe(200);
          const set = await acceptAllReady(id, slug, { firstCome: true });
          return () => call("POST", `/api/admin/crowdpool/campaigns/${id}/accept-all`, { user: "u-steward", body: { expect: set } });
        },
      },
    ];
    for (const [i, d] of doors.entries()) {
      const slug = `k52-table-${i}`;
      const id = await campaign(slug, lotSettings());
      const give = await d.ready(slug, id);
      const c = (await campaignById(pool, id))!;
      const body = {
        categories: c.settings.categories.map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor })),
        lots: c.settings.lots.filter((l) => l.id !== "a1").map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor, placeRef: l.placeRef })),
      };
      const h = pauseAt(pool, CAMPAIGN_LOCK);
      routePool = h.pool;
      let save: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      try {
        // The save finds a1 held by nobody, then stops before its lock; the door gives a1 and lands.
        save = call("PUT", `/api/admin/crowdpool/campaigns/${id}/lots`, { user: "u-steward", body });
        await h.reached;
        const given = await give();
        expect(given.status, `${d.name}: ${JSON.stringify(given.body)}`).toBe(200);
        h.release();
        const r = await save;
        expect([r.status, r.body], d.name).toEqual([409, { error: "LOT_HELD", lots: ["a1"] }]);
      } finally {
        h.release();
        routePool = null;
        await Promise.allSettled([save]);
      }
      expect((await campaignById(pool, id))!.settings.lots.map((l) => l.id), d.name).toContain("a1");
      expect(await holdersOf(id, "a1"), d.name).toHaveLength(1);
    }
  });

  it("K52 point 1: the lot table's whole check runs under its lock: a description saved meanwhile stands, and a lot drafted meanwhile under one of its ids refuses it", async () => {
    const tableOf = async (extra: Array<Record<string, unknown>> = []) => {
      const c = (await campaignById(pool, ids.lots))!;
      return {
        categories: c.settings.categories.map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor })),
        lots: [...c.settings.lots.map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor, placeRef: l.placeRef })), ...extra],
      };
    };
    const meanwhile = [
      {
        name: "a description saved",
        body: () => tableOf(),
        go: () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/categories/cat-a/description`, { user: "u-steward", body: { description: "Near the river." } }),
        expect: [200, undefined],
        after: async () => expect((await campaignById(pool, ids.lots))!.settings.categories.find((k) => k.id === "cat-a")?.description).toBe("Near the river."),
      },
      {
        name: "a lot drafted under one of the table's ids",
        body: () => tableOf([{ id: "e1", label: "E1", categoryId: "cat-a", minimumMinor: null, placeRef: null }]),
        go: () => call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv: "lot,category,category_minimum,lot_minimum\nE1,Category E,70000,\n" } }),
        expect: [400, "BAD_BODY"],
        after: async () => expect((await campaignById(pool, ids.lots))!.settings.lots.find((l) => l.id === "e1")).toMatchObject({ source: "csv", confirmed: false }),
      },
    ];
    for (const m of meanwhile) {
      const body = await m.body();
      const h = pauseAt(pool, CAMPAIGN_LOCK);
      routePool = h.pool;
      let save: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      try {
        save = call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/lots`, { user: "u-steward", body });
        await h.reached;
        const landed = await m.go();
        expect(landed.status, `${m.name}: ${JSON.stringify(landed.body)}`).toBe(200);
        h.release();
        const r = await save;
        expect([r.status, r.body?.error], `${m.name}: ${JSON.stringify(r.body)}`).toEqual(m.expect);
      } finally {
        h.release();
        routePool = null;
        await Promise.allSettled([save]);
      }
      await m.after();
    }
  });

  it("K52 point 3 (the review's finding 7): a settings save writes settings only, so a colleague's close and unshare made while it waited stand", async () => {
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/share`, { user: "u-steward", body: { shared: true } })).status).toBe(200);
    const body = { slug: "seats", title: "Seats, renamed", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 };
    const h = pauseAt(pool, CAMPAIGN_LOCK);
    routePool = h.pool;
    let save: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      save = call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}`, { user: "u-steward", body });
      await h.reached;
      expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/share`, { user: "u-steward", body: { shared: false } })).status).toBe(200);
      expect((await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "closed" } })).status).toBe(200);
      h.release();
      const r = await save;
      expect([r.status, r.body.campaign?.status, r.body.campaign?.shared], JSON.stringify(r.body)).toEqual([200, "closed", false]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([save]);
    }
    const after = (await campaignById(pool, ids.seats))!;
    expect([after.title, after.status, after.shared]).toEqual(["Seats, renamed", "closed", false]);
  });

  it("K52 point 4: every admin campaign write that waited on a removal answers 404 CAMPAIGN_GONE", async () => {
    const doors: Array<{ name: string; lots?: boolean; go: (id: string, slug: string) => Promise<Answer> }> = [
      { name: "the settings save", go: (id, slug) => call("PUT", `/api/admin/crowdpool/campaigns/${id}`, { user: "u-steward", body: { slug, title: "Seats", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 } }) },
      { name: "the status", go: (id) => call("POST", `/api/admin/crowdpool/campaigns/${id}/status`, { user: "u-steward", body: { to: "closed" } }) },
      { name: "the share", go: (id) => call("PUT", `/api/admin/crowdpool/campaigns/${id}/share`, { user: "u-steward", body: { shared: true } }) },
      { name: "the guides", go: (id) => call("PUT", `/api/admin/crowdpool/campaigns/${id}/guides`, { user: "u-steward", body: { guides: { equipment: { unit: "tractor", valuePerUnitMinor: 100 } } } }) },
      { name: "the lot table", lots: true, go: (id) => call("PUT", `/api/admin/crowdpool/campaigns/${id}/lots`, { user: "u-steward", body: { categories: [{ id: "cat-a", label: "Category A", minimumMinor: 50_000_00 }], lots: [] } }) },
      { name: "a CSV", lots: true, go: (id) => call("POST", `/api/admin/crowdpool/campaigns/${id}/lots/import`, { user: "u-steward", body: { csv: "lot,category,category_minimum,lot_minimum\nE1,Category E,70000,\n" } }) },
      { name: "a description", lots: true, go: (id) => call("PUT", `/api/admin/crowdpool/campaigns/${id}/categories/cat-a/description`, { user: "u-steward", body: { description: "Near the river." } }) },
      { name: "a lot confirmed", lots: true, go: (id) => call("POST", "/api/admin/crowdpool/lots/confirm", { user: "u-steward", body: { campaignId: id, lotIds: ["a1"] } }) },
    ];
    for (const [i, d] of doors.entries()) {
      const slug = `gone52-${i}`;
      const id = await campaign(slug, d.lots ? lotSettings() : seatSettings());
      const r = await whileHeld(campaignHeld(id), () => d.go(id, slug), removeRow(id));
      expect([r.status, r.body], d.name).toEqual([404, { error: "CAMPAIGN_GONE" }]);
    }
  });

  it("K52 point 4 (the review's finding 8): a removal between a write's commit and its read answers 404 CAMPAIGN_GONE, never a 500", async () => {
    const doors: Array<{ name: string; lots?: boolean; go: (id: string, slug: string) => Promise<Answer> }> = [
      { name: "the settings save", go: (id, slug) => call("PUT", `/api/admin/crowdpool/campaigns/${id}`, { user: "u-steward", body: { slug, title: "Seats", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 } }) },
      { name: "the lot table", lots: true, go: (id) => call("PUT", `/api/admin/crowdpool/campaigns/${id}/lots`, { user: "u-steward", body: { categories: [{ id: "cat-a", label: "Category A", minimumMinor: 50_000_00 }], lots: [] } }) },
    ];
    for (const [i, d] of doors.entries()) {
      const slug = `read52-${i}`;
      const id = await campaign(slug, d.lots ? lotSettings() : seatSettings());
      const h = pauseQueryAt(pool, /FROM `crowdpool_campaigns`/, { afterCommit: true });
      routePool = h.pool;
      let press: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      try {
        press = d.go(id, slug);
        // The write has committed; the read after it waits, and the removal lands first.
        await h.reached;
        await removeRow(id)(pool as unknown as mysql.PoolConnection);
        h.release();
        const r = await press;
        expect([r.status, r.body], d.name).toEqual([404, { error: "CAMPAIGN_GONE" }]);
      } finally {
        h.release();
        routePool = null;
        await Promise.allSettled([press]);
      }
    }
  });

  /** K52 point 5: the stop vote's deps with a hook at the roll's read, which the opener reaches after its notice is written. */
  const voteWithRollHook = (told: Array<{ ballot: string; words: unknown }>, offerNow: () => string, atRoll: (noticeId: string) => Promise<void>, gov: () => ModuleLifecycle = () => "members"): StopVoteDeps => {
    const base = k49Vote(told);
    return {
      ...base,
      governanceLifecycle: gov,
      ballotSetup: async () => {
        // The panel's words read the roll too; only once the opener has written its notice does the hook run.
        const [rows] = (await pool.query("SELECT `id` FROM `crowdpool_notices` WHERE `offer_id` = ? AND `state` = 'open' AND `ballot_id` IS NULL", [offerNow()])) as any; // module-review-ok: fixture SQL, the notice the opener just wrote
        if (rows[0]) await atRoll(String(rows[0].id));
        return base.ballotSetup();
      },
    };
  };
  const noticeOf = async (noticeId: string) => ((await pool.query("SELECT `state`, `end_reason` AS endReason, `ballot_id` AS ballotId FROM `crowdpool_notices` WHERE `id` = ?", [noticeId])) as any)[0][0]; // module-review-ok: fixture SQL, the notice as stored

  it("K52 point 5 (the review's finding 9): governance read again right before the vote opens; closed meanwhile, no vote opens and the notice ends", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    let lifecycleNow: ModuleLifecycle = "members";
    let noticeId = "";
    let mine = "";
    noticeVote = voteWithRollHook(told, () => mine, async (id) => {
      noticeId = id;
      // Governance closes to members while the roll is read.
      lifecycleNow = "preview";
    }, () => lifecycleNow);
    try {
      const votesBefore = await ballotCount();
      mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const r = await openNoticeOn(mine);
      expect([r.status, r.body.error], JSON.stringify(r.body)).toEqual([409, "NOTICE_UNAVAILABLE"]);
      expect([(await ballotCount()) - votesBefore, told.length]).toEqual([0, 0]);
      expect(await noticeOf(noticeId)).toMatchObject({ state: "ended", endReason: "no-vote", ballotId: null });
    } finally {
      noticeVote = undefined;
    }
  });

  it("K52 point 5: a notice that ended before its vote could open opens no vote and is said to have ended", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    let noticeId = "";
    let mine = "";
    noticeVote = voteWithRollHook(told, () => mine, async (id) => {
      noticeId = id;
      // A colleague's decline ends it while the roll is read.
      await pool.query("UPDATE `crowdpool_notices` SET `state` = 'ended', `state_at` = ?, `end_reason` = 'offer-ended', `live_key` = `id` WHERE `id` = ?", [new Date(), id]); // module-review-ok: fixture SQL standing in for endNotice on a decline
    });
    try {
      const votesBefore = await ballotCount();
      mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const r = await openNoticeOn(mine);
      expect([r.status, r.body.error, r.body.notice?.state], JSON.stringify(r.body)).toEqual([409, "NOTICE_ENDED", "ended"]);
      expect([(await ballotCount()) - votesBefore, told.length]).toEqual([0, 0]);
      expect(await noticeOf(noticeId)).toMatchObject({ state: "ended", endReason: "offer-ended", ballotId: null });
    } finally {
      noticeVote = undefined;
    }
  });

  it("K52 point 5 (the review's finding 4): a notice that ends while its vote's id is stored keeps the vote, is said to have ended, and the roll hears both", async () => {
    const told: Array<{ ballot: string; words: unknown }> = [];
    noticeVote = k49Vote(told);
    const h = pauseQueryAt(pool, /^UPDATE `crowdpool_notices` SET `ballot_id`/);
    try {
      const votesBefore = await ballotCount();
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const read = await panel(mine);
      routePool = h.pool;
      const opening = openPanel(mine, { wordsHash: read.body.wordsHash });
      // The vote is open; its id is about to be stored on the notice. A decline ends the notice first.
      await h.reached;
      const [[n]] = (await pool.query("SELECT `id` FROM `crowdpool_notices` WHERE `offer_id` = ? AND `state` = 'open'", [mine])) as any; // module-review-ok: fixture SQL, the notice the opener wrote
      await pool.query("UPDATE `crowdpool_notices` SET `state` = 'ended', `state_at` = ?, `end_reason` = 'offer-ended', `live_key` = `id` WHERE `id` = ?", [new Date(), n.id]); // module-review-ok: fixture SQL standing in for endNotice on a decline
      h.release();
      const r = await opening;
      expect([r.status, r.body.error, r.body.notice?.state], JSON.stringify(r.body)).toEqual([409, "NOTICE_ENDED", "ended"]);
      expect((await ballotCount()) - votesBefore).toBe(1);
      const stored = await noticeOf(n.id);
      expect(stored.ballotId).not.toBeNull();
      expect((await ballotById(pool, stored.ballotId))!.status).toBe("open");
      // The vote runs and counts (K51 point 1): the roll is told it opened, then that the notice ended.
      expect(told.map((t) => [t.ballot, (t.words as { key: string }).key])).toEqual([
        [stored.ballotId, "roll.crowdpoolNotice"],
        [stored.ballotId, "roll.crowdpoolNoticeEnded"],
      ]);
    } finally {
      h.release();
      routePool = null;
      noticeVote = undefined;
    }
  });

  it("K52 point 5: the vote's id is on the notice before the roll's bell rings", async () => {
    const atBell: Array<string | null> = [];
    const base = k49Vote();
    noticeVote = {
      ...base,
      notifyRoll: async (b, input) => {
        const [rows] = (await pool.query("SELECT `ballot_id` AS ballotId FROM `crowdpool_notices` WHERE `ballot_id` = ?", [b.id])) as any; // module-review-ok: fixture SQL, the notice as stored when the bell rings
        atBell.push(rows[0]?.ballotId ?? null);
        return base.notifyRoll(b, input);
      },
    };
    try {
      const mine = await sent("seats", { user: "u-steward" }, bodyOf([roleIn()]));
      holders = new Set(["u-steward"]);
      const r = await openNoticeOn(mine);
      expect([r.status, r.body.opened], JSON.stringify(r.body)).toEqual([200, true]);
      expect(atBell.length).toBe(1);
      expect(atBell[0]).not.toBeNull();
    } finally {
      noticeVote = undefined;
    }
  });

  // ── K53 (the third review of the locks, at 96bb4933): the locks land on their own ─────────────────────────────────

  /** K53 point 9: the report's own probe, `paused(re, press, meanwhile)`: `press` held at its first statement matching `re`. */
  async function paused(re: RegExp, press: () => Promise<Answer>, meanwhile: () => Promise<unknown>): Promise<Answer> {
    const h = pauseAt(pool, re);
    routePool = h.pool;
    let out: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      out = press();
      await h.reached;
      await meanwhile();
      h.release();
      return await out;
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([out]);
    }
  }
  const draftOf = async (body: unknown, user = "u-wren") => {
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user, body });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    return made.body.offer.id as string;
  };
  const eventsOf = async (offerId: string, kind: string) => Number(((await pool.query("SELECT COUNT(*) AS n FROM `crowdpool_offer_events` WHERE `offer_id` = ? AND `kind` = ?", [offerId, kind])) as any)[0][0].n); // module-review-ok: fixture SQL, an offer's history

  it("K53 point 1 (the review's N1): a decline that read the offer submitted, and waited while a colleague shortlisted it, writes nothing", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const r = await paused(CAMPAIGN_LOCK, () => steward("declined", id, { reason: "x" }), async () => {
      const other = await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-other", body: { to: "shortlisted" } });
      expect(other.status, JSON.stringify(other.body)).toBe(200);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "NOT_A_MOVE"]);
    expect((await offerById(pool, id))!.offer.state).toBe("shortlisted");
  });

  it("K53 point 1 (N1, the lot): a lot cleared after a colleague shortlisted the offer on it writes nothing", async () => {
    const x = await lotOffer("lots", "u-wren");
    const r = await paused(CAMPAIGN_LOCK, () => holdLot(x, null), async () => {
      const onA1 = await steward("shortlisted", x, { lotId: "a1" });
      expect(onA1.status, JSON.stringify(onA1.body)).toBe(200);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "NOT_A_MOVE"]);
    expect(await holdersOf(ids.lots, "a1")).toEqual([x]);
  });

  it("K53 point 1: a value another steward agreed while this press waited is never overwritten (VALUE_MOVED)", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(8_000_00)]));
    const agree = (user: string, valueMinor: number) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user, body: { valueMinor } });
    const r = await paused(CAMPAIGN_LOCK, () => agree("u-steward", 7_000_00), async () => expect((await agree("u-other", 6_000_00)).status).toBe(200));
    expect([r.status, r.body?.error, r.body?.agreedValueMinor], JSON.stringify(r.body)).toEqual([409, "VALUE_MOVED", 6_000_00]);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g1")?.agreedValueMinor).toBe(6_000_00);
  });

  it("K53 point 2 (the review's N3): Send that waited while the campaign closed, or its minimum was raised, is refused, and the offer stays a draft", async () => {
    const settings = { slug: "seats", title: "Seats", mode: "seats", currency: "EUR", valuePerSeatMinor: 50_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 };
    const meanwhile = [
      { name: "the campaign closed", go: () => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "closed" } }), expect: [409, "NOT_TAKING_OFFERS"] },
      { name: "its minimum raised", go: () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}`, { user: "u-steward", body: settings }), expect: [422, "OFFER_REFUSED"] },
    ];
    for (const m of meanwhile) {
      const id = await draftOf(bodyOf([roleIn()]));
      const r = await paused(CAMPAIGN_LOCK, () => call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" }), async () => {
        const landed = await m.go();
        expect(landed.status, `${m.name}: ${JSON.stringify(landed.body)}`).toBe(200);
      });
      expect([r.status, r.body?.error], `${m.name}: ${JSON.stringify(r.body)}`).toEqual(m.expect);
      expect((await offerById(pool, id))!.offer.state, m.name).toBe("draft");
      // The next case starts from an open campaign at its own minimum.
      await pool.query("UPDATE `crowdpool_campaigns` SET `status` = 'open' WHERE `id` = ?", [ids.seats]); // module-review-ok: fixture SQL, the campaign opened again
    }
  });

  it("K53 point 2 (N3): a draft saved in a second tab while the offer was sent is judged as sent, so cash of 0 is refused", async () => {
    const id = await draftOf(bodyOf([roleIn(), cashIn(100_00)]));
    const r = await paused(CAMPAIGN_LOCK, () => call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), cashIn(0)]) }), async () => {
      const sentNow = await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" });
      expect(sentNow.status, JSON.stringify(sentNow.body)).toBe(200);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([422, "CASH_AMOUNT_ZERO"]);
    const rec = (await offerById(pool, id))!;
    expect([rec.offer.state, rec.offer.parts.find((p) => p.kind === "cash")]).toEqual(["submitted", expect.objectContaining({ amountMinor: 100_00 })]);
  });

  it("K53 point 2 (N3): an add-on that waited while its person withdrew the offer adds nothing", async () => {
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn()]));
    const r = await paused(CAMPAIGN_LOCK, () => call("POST", `/api/crowdpool/offers/${id}/add-ons`, { user: "u-wren", body: { part: cashIn(50_00, { id: "c9" }) } }), async () => {
      expect((await call("POST", `/api/crowdpool/offers/${id}/withdraw`, { user: "u-wren" })).status).toBe(200);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "NOT_A_MOVE"]);
    expect((await offerById(pool, id))!.offer.parts.some((p) => p.id === "c9")).toBe(false);
  });

  it("K53 point 2: a yes that waited while the stewards changed the agreement is refused (AGREEMENT_CHANGED), and nothing is confirmed", async () => {
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn()]));
    const body = await yesTo(id, v1);
    const r = await paused(CAMPAIGN_LOCK, () => call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body }), async () => {
      const v2 = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/agreement`, { user: "u-steward", body: { title: "Co-founder agreement", body: "The new words." } });
      expect(v2.status, JSON.stringify(v2.body)).toBe(201);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "AGREEMENT_CHANGED"]);
    expect((await offerById(pool, id))!.offer.state).toBe("accepted");
  });

  it("K53 point 3 (the review's N4): a lot held for a submitted or a waitlisted offer stays in the table", async () => {
    const x = await lotOffer("lots", "u-wren");
    const w = await lotOffer("lots", "u-ana");
    expect((await holdLot(x, "a1")).status).toBe(200);
    expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
    expect((await holdLot(w, "a2")).status).toBe(200);
    const c = (await campaignById(pool, ids.lots))!;
    const without = (gone: string[]) => ({
      categories: c.settings.categories.map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor })),
      lots: c.settings.lots.filter((l) => !gone.includes(l.id)).map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor, placeRef: l.placeRef })),
    });
    for (const [lot, who] of [["a1", "submitted"], ["a2", "waitlisted"]] as const) {
      const r = await call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/lots`, { user: "u-steward", body: without([lot]) });
      expect([r.status, r.body], who).toEqual([409, { error: "LOT_HELD", lots: [lot] }]);
    }
    expect((await campaignById(pool, ids.lots))!.settings.lots.map((l) => l.id)).toEqual(expect.arrayContaining(["a1", "a2"]));
  });

  it("K53 point 4 (the review's N5): a person's save that moves the offer to another category clears the lot it held, with its event", async () => {
    const x = await lotOffer("lots", "u-wren");
    expect((await holdLot(x, "a1")).status).toBe(200);
    const moved = await call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: bodyOf([roleIn({ commitmentPct: 100 })], { place: { kind: "lot", categoryId: "cat-b", preferredLotIds: ["b1"] } }) });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    const rec = (await offerById(pool, x))!;
    expect(rec.offer.place).toMatchObject({ kind: "lot", categoryId: "cat-b", assignedLotId: null });
    expect(await eventsOf(x, "lot-cleared")).toBe(1);
    // A save that keeps the category keeps the lot.
    expect((await holdLot(x, "b1")).status).toBe(200);
    expect((await call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: bodyOf([roleIn({ commitmentPct: 100, years: 4 })], { place: { kind: "lot", categoryId: "cat-b", preferredLotIds: ["b1"] } }) })).status).toBe(200);
    expect((await offerById(pool, x))!.offer.place).toMatchObject({ assignedLotId: "b1" });
    expect(await eventsOf(x, "lot-cleared")).toBe(1);
  });

  it("K53 point 4: the lot an offer already holds is judged at every shortlist and freed place: one gone, or of another category, asks for a lot", async () => {
    for (const held of ["b1", "zz"]) {
      const x = await lotOffer("lots", "u-wren");
      // A stand-in for a lot held before K53: of another category (b1), or no longer in the table (zz).
      await pool.query("UPDATE `crowdpool_offers` SET `assigned_lot_id` = ? WHERE `id` = ?", [held, x]); // module-review-ok: fixture SQL, a lot held before K53
      const r = await steward("shortlisted", x);
      expect([r.status, r.body?.error], `${held}: ${JSON.stringify(r.body)}`).toEqual([409, "LOT_UNASSIGNED"]);
      expect((await steward("waitlisted", x, { reason: "waiting" })).status).toBe(200);
      const placed = await freedPlace(x);
      expect([placed.status, placed.body?.error], `${held}: ${JSON.stringify(placed.body)}`).toEqual([409, "LOT_UNASSIGNED"]);
      expect((await offerById(pool, x))!.offer.state).toBe("waitlisted");
      await steward("declined", x, { reason: "next case" });
    }
  });

  it("K53 point 5 (the review's N8): a decline that waited while the person named the steward on the offer writes nothing: it is the steward's own", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const r = await paused(CAMPAIGN_LOCK, () => steward("declined", id, { reason: "x" }), async () => {
      const named = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self", name: "Wren" }, { ref: "h2", name: "Sam", email: "sam@example.test" }] }) });
      expect(named.status, JSON.stringify(named.body)).toBe(200);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([403, "OWN_OFFER"]);
    expect((await offerById(pool, id))!.offer.state).toBe("submitted");
  });

  it("K53 point 5: accept all judges whose offers they are again under its lock", async () => {
    const a = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    expect((await steward("shortlisted", a)).status).toBe(200);
    const set = await acceptAllReady(ids.seats, "seats");
    const r = await paused(CAMPAIGN_LOCK, () => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: set } }), () =>
      // A stand-in: no door names anybody on a shortlisted offer, so the holder row is written as a removal's stand-in is.
      pool.query("INSERT INTO `crowdpool_offer_holders` (`offer_id`, `ref`, `name`, `email_key`, `sort`) VALUES (?, 'h9', 'Sam', 'sam@example.test', 9)", [a]), // module-review-ok: fixture SQL, the steward named on the offer meanwhile
    );
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([403, "OWN_OFFER"]);
    expect((await offerById(pool, a))!.offer.state).toBe("shortlisted");
  });

  it("K53 point 6 (the review's N10): two campaigns made at once with one slug, or a slug saved meanwhile, answer SLUG_TAKEN", async () => {
    const body = (slug: string) => ({ slug, title: "Twin", mode: "seats", currency: "EUR", valuePerSeatMinor: 5_000_000, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 });
    const h = pauseQueryAt(pool, /^INSERT INTO `crowdpool_campaigns`/);
    routePool = h.pool;
    let first: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      first = call("POST", "/api/admin/crowdpool/campaigns", { user: "u-steward", body: body("twin") });
      await h.reached;
      expect((await call("POST", "/api/admin/crowdpool/campaigns", { user: "u-steward", body: body("twin") })).status).toBe(201);
      h.release();
      const r = await first;
      expect([r.status, r.body], JSON.stringify(r.body)).toEqual([409, { error: "SLUG_TAKEN" }]);
    } finally {
      h.release();
      routePool = null;
      await Promise.allSettled([first]);
    }
    const other = await campaign("twin-other", seatSettings());
    const r = await paused(CAMPAIGN_LOCK, () => call("PUT", `/api/admin/crowdpool/campaigns/${other}`, { user: "u-steward", body: body("twin-2") }), async () => {
      expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}`, { user: "u-steward", body: body("twin-2") })).status).toBe(200);
    });
    expect([r.status, r.body], JSON.stringify(r.body)).toEqual([409, { error: "SLUG_TAKEN" }]);
  });

  it("K53 point 7: a press that waits past 5 s for a lock says it is busy and writes nothing, and its connection's lock wait goes back before the pool hands it on", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const [[g]] = (await pool.query("SELECT @@GLOBAL.innodb_lock_wait_timeout AS w")) as any; // module-review-ok: the server's own lock wait, read for this test
    const one = testPool(db, { connectionLimit: 1 });
    routePool = one;
    const holder = await pool.getConnection();
    try {
      await holder.beginTransaction();
      await holder.query("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [ids.seats]); // module-review-ok: fixture SQL, a stuck holder of the campaign row
      for (const press of [() => steward("shortlisted", id), () => call("POST", `/api/crowdpool/offers/${id}/withdraw`, { user: "u-wren" })]) {
        const t0 = Date.now();
        const r = await press();
        const waited = Date.now() - t0;
        expect([r.status, r.body]).toEqual([503, { error: "BUSY" }]);
        expect(waited).toBeGreaterThanOrEqual(4_500);
        expect(waited).toBeLessThan(12_000);
        // The pool's one connection, the one the press used: its lock wait is the server's again.
        const [[w]] = (await one.query("SELECT @@SESSION.innodb_lock_wait_timeout AS w")) as any; // module-review-ok: the connection's own lock wait
        expect(Number(w.w)).toBe(Number(g.w));
      }
    } finally {
      await holder.rollback();
      holder.release();
      routePool = null;
      await one.end();
    }
    expect((await offerById(pool, id))!.offer.state).toBe("submitted");
  }, 60_000);

  // ── K55: a steward's press names what its page showed ──────────────────────────────────────────────────────────────

  /** K55 point 1: the offer's mark as the steward's page read it (the one offer's read; the board carries the same). */
  const markShown = async (offerId: string) => {
    const read = await call("GET", `/api/admin/crowdpool/offers/${offerId}`, { user: "u-steward" });
    expect(read.body.mark, JSON.stringify(read.body)).toMatch(/^[0-9a-f]{32}$/);
    return read.body.mark as string;
  };
  const CHANGED = { error: "OFFER_CHANGED", field: "basedOn" };

  it("K55 point 2 (the answer): a decline from a page that showed the offer submitted, after a colleague shortlisted it, writes nothing", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const shown = await markShown(id);
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-other", body: { to: "shortlisted" } })).status).toBe(200);
    const r = await steward("declined", id, { reason: "x", basedOn: shown });
    expect([r.status, r.body]).toEqual([409, CHANGED]);
    expect((await offerById(pool, id))!.offer.state).toBe("shortlisted");
  });

  it("K55 point 2 (hold a lot): a lot held from a page that showed none, after a colleague held another, writes nothing", async () => {
    const x = await lotOffer("lots", "u-wren");
    const shown = await markShown(x);
    expect((await call("POST", `/api/admin/crowdpool/offers/${x}/lot`, { user: "u-other", body: { lotId: "a1" } })).status).toBe(200);
    const r = await call("POST", `/api/admin/crowdpool/offers/${x}/lot`, { user: "u-steward", body: { lotId: "a2", basedOn: shown } });
    expect([r.status, r.body]).toEqual([409, CHANGED]);
    expect((await offerById(pool, x))!.offer.place).toMatchObject({ assignedLotId: "a1" });
  });

  it("K55 point 2 (a value): a value agreed on words the person has since changed writes nothing", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(8_000_00)]));
    const shown = await markShown(id);
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), goodsIn(7_500_00, { unit: "a newer tractor" })]) })).status).toBe(200);
    const r = await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 7_000_00, basedOn: shown } });
    expect([r.status, r.body]).toEqual([409, CHANGED]);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g1")?.agreedValueMinor ?? null).toBe(null);
  });

  it("K55 point 2 (a freed place): a place offered from a page that showed no lot held, after a colleague held one, writes nothing", async () => {
    const w = await lotOffer("lots", "u-wren");
    expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
    const shown = await markShown(w);
    expect((await call("POST", `/api/admin/crowdpool/offers/${w}/lot`, { user: "u-other", body: { lotId: "a1" } })).status).toBe(200);
    const r = await call("POST", `/api/admin/crowdpool/offers/${w}/offer-place`, { user: "u-steward", body: { lotId: "a2", basedOn: shown } });
    expect([r.status, r.body]).toEqual([409, CHANGED]);
    expect((await offerById(pool, w))!.offer.state).toBe("waitlisted");
  });

  it("K55 point 4: a steward's own second press, with the mark the first one answered, lands", async () => {
    const x = await lotOffer("lots", "u-wren");
    const first = await steward("shortlisted", x, { basedOn: await markShown(x) });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.mark).toMatch(/^[0-9a-f]{32}$/);
    const second = await call("POST", `/api/admin/crowdpool/offers/${x}/lot`, { user: "u-steward", body: { lotId: "a1", basedOn: first.body.mark } });
    expect(second.status, JSON.stringify(second.body)).toBe(200);
    expect(await holdersOf(ids.lots, "a1")).toEqual([x]);
  });

  it("K55 point 2: the mark is judged again inside the lock: the person's edit while the press waited refuses it", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(8_000_00)]));
    const shown = await markShown(id);
    const r = await paused(CAMPAIGN_LOCK, () => steward("declined", id, { reason: "x", basedOn: shown }), async () => {
      // The state and the lot stay as they were (K53 point 1 sees nothing); what the person wrote moved.
      const edited = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), goodsIn(7_500_00)]) });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    });
    expect([r.status, r.body]).toEqual([409, CHANGED]);
    expect((await offerById(pool, id))!.offer.state).toBe("submitted");
  });

  // ── K56: the second read of the locks (adv-report-locks-b8732575) ─────────────────────────────────────────────────

  /** The seats campaign's settings as a steward saves them, in `currency`. */
  const seatsIn = (currency: string) => ({ slug: "seats", title: "Seats", mode: "seats", currency, valuePerSeatMinor: 50_000_00, targets: { cashMinor: 0, seats: 40 }, publicFloor: 3 });
  const putSettings = (id: string, body: unknown) => call("PUT", `/api/admin/crowdpool/campaigns/${id}`, { user: "u-steward", body });
  const submit = (offerId: string, user = "u-wren") => call("POST", `/api/crowdpool/offers/${offerId}/submit`, { user });
  const SETTLED = { error: "CURRENCY_SETTLED" };

  it("K56 point 1 (the review's A1): a campaign's currency is settled when it opens, so a change is refused in each of the review's three orders", async () => {
    const jpy = seatsIn("JPY");
    // A: Send waits at its lock while the currency is changed.
    const a = await draftOf(bodyOf([roleIn()]));
    const ra = await paused(CAMPAIGN_LOCK, () => submit(a), async () => expect([(await putSettings(ids.seats, jpy)).body]).toEqual([SETTLED]));
    expect(ra.status, JSON.stringify(ra.body)).toBe(200);
    // B: a change, then Send, with nothing sent before it (no draft decides anything).
    const b = await draftOf(bodyOf([roleIn()]), "u-ana");
    const rb = await putSettings(ids.seats, jpy);
    expect([rb.status, rb.body]).toEqual([409, SETTLED]);
    expect((await submit(b, "u-ana")).status).toBe(200);
    // C: a save typed in EUR waits at its lock while the currency is changed.
    const c = await draftOf(bodyOf([roleIn()]), "u-bo");
    const rc = await paused(CAMPAIGN_LOCK, () => call("PUT", `/api/crowdpool/offers/${c}`, { user: "u-bo", body: bodyOf([goodsIn(6_000_000), cashIn(2_000_000)]) }), async () => expect([(await putSettings(ids.seats, jpy)).body]).toEqual([SETTLED]));
    expect(rc.status, JSON.stringify(rc.body)).toBe(200);
    expect((await campaignById(pool, ids.seats))!.settings.currency).toBe("EUR");
    // A closed campaign keeps it too; only a draft changes its own.
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "closed" } })).status).toBe(200);
    expect((await putSettings(ids.seats, jpy)).body).toEqual(SETTLED);
    await pool.query("DELETE FROM `crowdpool_offers` WHERE `campaign_id` = ?", [ids.seats]); // module-review-ok: fixture SQL, the campaign back to no offer
    await pool.query("UPDATE `crowdpool_campaigns` SET `status` = 'draft' WHERE `id` = ?", [ids.seats]); // module-review-ok: fixture SQL, a campaign not yet opened
    const draft = await putSettings(ids.seats, jpy);
    expect(draft.status, JSON.stringify(draft.body)).toBe(200);
    expect((await campaignById(pool, ids.seats))!.settings.currency).toBe("JPY");
  });

  it("K56 point 1: the currency is judged under the settings save's exclusive lock: a campaign opened while the save waited keeps its currency", async () => {
    await pool.query("UPDATE `crowdpool_campaigns` SET `status` = 'draft' WHERE `id` = ?", [ids.seats]); // module-review-ok: fixture SQL, a campaign not yet opened
    const r = await paused(CAMPAIGN_LOCK, () => putSettings(ids.seats, seatsIn("JPY")), async () => {
      const opened = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-other", body: { to: "open" } });
      expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    });
    expect([r.status, r.body]).toEqual([409, SETTLED]);
    expect((await campaignById(pool, ids.seats))!.settings.currency).toBe("EUR");
  });

  /** K56 point 2: how many sessions on this schema wait for a named lock now (`GET_LOCK` is no InnoDB lock wait). */
  async function namedLockWaiters(): Promise<number> {
    const [rows] = (await pool.query( // module-review-ok: the server's own process list, read for this scratch schema
      "SELECT COUNT(*) AS n FROM information_schema.processlist WHERE db = DATABASE() AND command = 'Query' AND info LIKE 'SELECT GET\\_LOCK(%'",
    )) as any;
    return Number(rows[0]?.n ?? 0);
  }
  const isFree = async (name: string) => Number(((await pool.query("SELECT IS_FREE_LOCK(?) AS f", [name])) as any)[0][0].f); // module-review-ok: a named lock's state
  /** R25's minimum, met only with the 40,000 units u-wren holds: a role at 30% for one year. */
  const short = () => bodyOf([roleIn({ commitmentPct: 30, years: 1 })]);

  it("K56 point 2 (the review's A2): what the holders hold is read inside Send, so a second Send counts what the first counted", async () => {
    held["u-wren"] = 40_000;
    const a = await draftOf(short());
    const b = await draftOf(short());
    const ra = await paused(CAMPAIGN_LOCK, () => submit(a), async () => expect((await submit(b)).status).toBe(200));
    expect([ra.status, ra.body?.error, ra.body?.codes], JSON.stringify(ra.body)).toEqual([422, "OFFER_REFUSED", ["VALUE_BELOW_MINIMUM"]]);
    expect((await offerById(pool, a))!.offer.state).toBe("draft");
  });

  it("K56 point 2: two Sends counting one person's equity take turns under its named lock, in one campaign and in two", async () => {
    held["u-wren"] = 40_000;
    await campaign("seats2", seatSettings());
    for (const second of ["seats", "seats2"]) {
      const a = await draftOf(short());
      const made = await call("POST", `/api/crowdpool/village/${second}/offers`, { user: "u-wren", body: short() });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const b = made.body.offer.id as string;
      // The first is held at its write: past its named lock, its read and its check.
      const h = pauseAt(pool, OFFER_UPDATE);
      routePool = h.pool;
      let first: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      let other: Promise<Answer> = Promise.resolve({ status: 0, body: null });
      try {
        first = submit(a);
        await h.reached;
        let done = false;
        other = submit(b).finally(() => (done = true));
        for (const deadline = Date.now() + 4_000; !done && (await namedLockWaiters()) < 1; ) {
          if (Date.now() > deadline) throw new Error(`${second}: the second Send neither waited for the named lock nor finished`);
          await new Promise((r) => setTimeout(r, 50));
        }
        expect(done, `${second}: the second Send finished while the first held the account's lock`).toBe(false);
        h.release();
        const [ra, rb] = await Promise.all([first, other]);
        expect(ra.status, `${second}: ${JSON.stringify(ra.body)}`).toBe(200);
        expect([rb.status, rb.body?.codes], `${second}: ${JSON.stringify(rb.body)}`).toEqual([422, ["VALUE_BELOW_MINIMUM"]]);
      } finally {
        h.release();
        routePool = null;
        await Promise.allSettled([first, other]);
      }
      // The next case starts with nothing counted.
      expect((await call("POST", `/api/crowdpool/offers/${a}/withdraw`, { user: "u-wren" })).status).toBe(200);
    }
  });

  it("K56 point 2: a Send whose named lock is not granted within 5 s says busy and stays a draft; the lock goes with its transaction, sent or refused", async () => {
    held["u-wren"] = 40_000;
    const a = await draftOf(short());
    const name = heldLockName("u-wren");
    const other = await pool.getConnection();
    try {
      await other.query("SELECT GET_LOCK(?, 0)", [name]); // module-review-ok: another session counting u-wren's equity
      const t0 = Date.now();
      const r = await submit(a);
      const waited = Date.now() - t0;
      expect([r.status, r.body]).toEqual([503, { error: "BUSY" }]);
      expect(waited).toBeGreaterThanOrEqual(4_500);
      expect(waited).toBeLessThan(12_000);
    } finally {
      await other.query("SELECT RELEASE_LOCK(?)", [name]); // module-review-ok: that session done
      other.release();
    }
    expect((await offerById(pool, a))!.offer.state).toBe("draft");
    expect((await submit(a)).status).toBe(200);
    expect(await isFree(name)).toBe(1);
    const b = await draftOf(short());
    expect((await submit(b)).status).toBe(422);
    expect(await isFree(name)).toBe(1);
  }, 60_000);

  it("K56 point 2: an account that came to hold equity while Send waited holds no lock Send took: busy, and the next press counts it", async () => {
    // A role that meets the minimum alone, so Send reaches its lock with nobody holding any equity.
    const a = await draftOf(bodyOf([roleIn()]));
    const r = await paused(CAMPAIGN_LOCK, () => submit(a), async () => {
      held["u-wren"] = 40_000;
    });
    expect([r.status, r.body]).toEqual([503, { error: "BUSY" }]);
    expect((await offerById(pool, a))!.offer.state).toBe("draft");
    expect((await submit(a)).status).toBe(200);
    expect((await offerById(pool, a))!.offer.heldUnits).toEqual([{ holderRef: "self", units: 40_000, decimals: 0 }]);
  });

  it("K56 point 3 (the review's A3): a holder named by a save that waited while the offer was sent is asked", async () => {
    const x = await draftOf(bodyOf([roleIn()]));
    const two = bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Bo", email: "bo@example.test" }] });
    const r = await paused(CAMPAIGN_LOCK, () => call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: two }), async () => expect((await submit(x)).status).toBe(200));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(events.filter((e) => e.kind === "holder-confirm-requested" && e.offerId === x).map((e: any) => e.holderRef)).toEqual(["h2"]);
  });

  it("K56 point 3 (the review's A8): the place in line is worked out from the offer as it stands under the lock", async () => {
    const inB = bodyOf([roleIn({ commitmentPct: 100 })], { place: { kind: "lot", categoryId: "cat-b", preferredLotIds: ["b1"] } });
    const x = await sent("lots", { user: "u-wren" }, inB);
    const first = (await offerById(pool, x))!.committedAt;
    clock = new Date("2026-12-13T15:00:00.000Z");
    const inA = bodyOf([roleIn({ commitmentPct: 100 })], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"] } });
    const keepB = bodyOf([roleIn({ commitmentPct: 100, years: 4 })], { place: { kind: "lot", categoryId: "cat-b", preferredLotIds: ["b1"] } });
    // The save keeping cat-b waits; meanwhile another tab moves the offer down to cat-a, which keeps its place.
    const r = await paused(CAMPAIGN_LOCK, () => call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: keepB }), async () => {
      expect((await call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: inA })).status).toBe(200);
      expect((await offerById(pool, x))!.committedAt).toEqual(first);
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // Back up into the dearer cat-b: a new place, from the save.
    const rec = (await offerById(pool, x))!;
    expect([rec.offer.place.kind === "lot" && rec.offer.place.categoryId, new Date(rec.committedAt!).toISOString()]).toEqual(["cat-b", clock.toISOString()]);
  });

  /** The lots campaign's table as a steward saves it, with `moved` lots given another category. */
  const tableMoving = async (moved: Record<string, string>) => {
    const c = (await campaignById(pool, ids.lots))!;
    return {
      categories: c.settings.categories.map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor })),
      lots: c.settings.lots.map((l) => ({ id: l.id, label: l.label, categoryId: moved[l.id] ?? l.categoryId, minimumMinor: l.minimumMinor, placeRef: l.placeRef })),
    };
  };
  const putLots = async (body: unknown) => {
    const r = await call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/lots`, { user: "u-steward", body });
    return { status: r.status, body: r.body };
  };

  it("K56 point 4 (the review's A4): a lot table that moves a held lot to a category its offer is not in is refused, an accepted offer's included", async () => {
    const x = await lotOffer("lots", "u-wren");
    expect((await steward("shortlisted", x, { lotId: "a1" })).status).toBe(200);
    expect(await putLots(await tableMoving({ a1: "cat-b" }))).toEqual({ status: 409, body: { error: "LOT_HELD", lots: ["a1"] } });
    const w = await lotOffer("lots", "u-ana");
    expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
    expect((await freedPlace(w, "a2")).status).toBe(200);
    expect((await offerById(pool, w))!.offer.state).toBe("accepted");
    expect(await putLots(await tableMoving({ a2: "cat-d" }))).toEqual({ status: 409, body: { error: "LOT_HELD", lots: ["a2"] } });
    const c = (await campaignById(pool, ids.lots))!;
    expect(c.settings.lots.filter((l) => ["a1", "a2"].includes(l.id)).map((l) => l.categoryId)).toEqual(["cat-a", "cat-a"]);
    // A lot nobody holds moves.
    expect((await putLots(await tableMoving({ a3: "cat-b" }))).status).toBe(200);
  });

  it("K56 point 6 (the review's A6): opening and closing wait at most 5 s for the campaign row, then say busy", async () => {
    const holder = await pool.getConnection();
    try {
      await holder.beginTransaction();
      await holder.query("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [ids.seats]); // module-review-ok: fixture SQL, a stuck holder of the campaign row
      const t0 = Date.now();
      const r = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "closed" } });
      const waited = Date.now() - t0;
      expect([r.status, r.body]).toEqual([503, { error: "BUSY" }]);
      expect(waited).toBeGreaterThanOrEqual(4_500);
      expect(waited).toBeLessThan(12_000);
    } finally {
      await holder.rollback();
      holder.release();
    }
    expect((await campaignById(pool, ids.seats))!.status).toBe("open");
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "closed" } })).status).toBe(200);
  }, 60_000);

  it("K56 point 7 (the review's B1): clearing a held lot skips the holder check, and a steward clears the lot their own offer holds; giving one keeps every check", async () => {
    const x = await lotOffer("lots", "u-wren");
    const own = await lotOffer("lots", "u-steward");
    expect((await holdLot(x, "a1")).status).toBe(200);
    const two = bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Bo", email: "bo@example.test" }], place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"] } });
    expect((await call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: two })).status).toBe(200);
    expect((await holdLot(x, "a2")).body).toMatchObject({ error: "HOLDER_UNVERIFIED" });
    const cleared = await holdLot(x, null);
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    expect((await offerById(pool, x))!.offer.place).toMatchObject({ assignedLotId: null });
    expect((await putLots(await tableMoving({ a1: "cat-b" }))).status).toBe(200);
    // The steward's own offer: a colleague gives it a lot; the steward clears it, and may not give one.
    expect((await call("POST", `/api/admin/crowdpool/offers/${own}/lot`, { user: "u-other", body: { lotId: "a2" } })).status).toBe(200);
    expect((await holdLot(own, "a3")).body).toMatchObject({ error: "OWN_OFFER" });
    const mine = await holdLot(own, null);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect((await offerById(pool, own))!.offer.place).toMatchObject({ assignedLotId: null });
  });

  it("K56 point 8 (the review's B2): a role whose link waited past 5 s is said and written once the row is free, and the next role is still asked for", async () => {
    const id = await acceptedOffer({ user: "u-bo" }, bodyOf([roleIn({ id: "r1" }), roleIn({ id: "r2", commitmentPct: 30, years: 2 })]));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const yes = await yesTo(id, v1);
    const said: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void said.push(a.map(String).join(" ")));
    const h = pauseQueryAt(pool, /FROM `crowdpool_offers` WHERE `id`/, { afterCommit: true });
    routePool = h.pool;
    const holder = await pool.getConnection();
    let press: Promise<Answer> = Promise.resolve({ status: 0, body: null });
    try {
      press = call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-bo", body: yes });
      // The yes has committed; the roles' read waits while the offer's row is taken.
      await h.reached;
      await holder.beginTransaction();
      await holder.query("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? FOR UPDATE", [id]); // module-review-ok: fixture SQL, a stuck holder of the offer row
      h.release();
      for (const deadline = Date.now() + 15_000; !said.some((l) => l.includes(`${id}/r1`)); ) {
        if (Date.now() > deadline) throw new Error("the first role's busy link was never said");
        await new Promise((r) => setTimeout(r, 100));
      }
      await holder.commit();
      const r = await press;
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    } finally {
      h.release();
      await holder.rollback().catch(() => undefined);
      holder.release();
      routePool = null;
      log.mockRestore();
      await Promise.allSettled([press]);
    }
    expect(tagged.map((t) => t.partId)).toEqual(["r1", "r2"]);
    const rec = (await offerById(pool, id))!;
    expect([rec.partLinks.r1.applicationId, rec.partLinks.r2.applicationId]).toEqual(["sa-r1", "sa-r2"]);
    expect(await eventsOf(id, "role-application")).toBe(2);
  }, 60_000);

  // ── K57: the third read of the locks (adv-report-locks-f3aea132) ───────────────────────────────────────────────────

  /** Within `ms`, or a failure naming the door: a press that never answers holds its pool for good. */
  const within = <T,>(p: Promise<T>, ms: number, what: string): Promise<T> =>
    Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${what} did not answer within ${ms} ms`)), ms))]);
  /** A pool whose last press may never have answered: ended, or given up on after 2 s. */
  const endSoon = (p: mysql.Pool) => Promise.race([p.end(), new Promise((r) => setTimeout(r, 2_000))]);
  /** K57 C1: village equity in a member's hands the honest way, out of its faucet through `mint`, on the ledger's own rows. */
  let minted = 0;
  const giveEquity = async (userId: string, units: number) => {
    await loadTokenRegistry(pool);
    await pool.query("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)", [userId, userId, `${userId}@examples.invalid`]); // module-review-ok: fixture SQL, the member the ledger pays
    await pool.query("INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES (?,?,?,?,0)", [memberAccount(userId), "member", userId, userId]); // module-review-ok: fixture SQL, the member's account
    const r = await mint(pool, { toUserId: userId, tokenSlug: EARNED_EQUITY_TOKEN, amount: units, from: faucetFor(EARNED_EQUITY_TOKEN)!, source: "test", idempotencyKey: `k57-equity:${userId}:${++minted}`, description: "seed" });
    expect(r.ok, JSON.stringify(r)).toBe(true);
  };
  const useRealEquity = async () => {
    await loadTokenRegistry(pool);
    realEquity = equityHeldFrom(() => routePool ?? pool);
  };

  it("K57 C1 (the review's HIGH): Send reads equity on its own connection: one Send on a pool of one answers, and counts the ledger's units", async () => {
    await giveEquity("u-wren", 40_000);
    await useRealEquity();
    const a = await draftOf(short());
    const one = testPool(db, { connectionLimit: 1 });
    routePool = one;
    try {
      const r = await within(submit(a), 15_000, "one Send on a pool of one");
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    } finally {
      routePool = null;
      await endSoon(one);
    }
    expect((await offerById(pool, a))!.offer.heldUnits).toEqual([{ holderRef: "self", units: 40_000, decimals: 0 }]);
  }, 60_000);

  it("K57 C1: eight Sends at once on a pool of eight all answer, in two campaigns, with the production reader", async () => {
    await useRealEquity();
    await campaign("seats2", seatSettings());
    const drafts: string[] = [];
    for (const slug of ["seats", "seats2"]) {
      for (let i = 0; i < 4; i++) {
        const made = await call("POST", `/api/crowdpool/village/${slug}/offers`, { user: "u-wren", body: bodyOf([roleIn()]) });
        expect(made.status, JSON.stringify(made.body)).toBe(201);
        drafts.push(made.body.offer.id);
      }
    }
    const eight = testPool(db, { connectionLimit: 8 });
    routePool = eight;
    try {
      const all = await within(Promise.all(drafts.map((d) => submit(d))), 30_000, "eight Sends at once");
      expect(all.map((r) => r.status)).toEqual(drafts.map(() => 200));
      // And the village's other pages answer meanwhile.
      expect(await within(eight.query("SELECT 1 AS one"), 5_000, "an unrelated read")).toBeTruthy(); // module-review-ok: an unrelated read on the same pool
    } finally {
      routePool = null;
      await endSoon(eight);
    }
  }, 90_000);

  it("K57 C1: every door that takes a crowdpool transaction answers on a pool of one connection, with the production equity reader", async () => {
    await giveEquity("u-wren", 40_000);
    await useRealEquity();
    const wren = { user: "u-wren" };
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    type Door = { name: string; prep: () => Promise<any>; go: (x: any) => Promise<Answer>; status: number };
    const doors: Door[] = [
      { name: "making an offer", prep: async () => null, go: () => call("POST", "/api/crowdpool/village/seats/offers", { user: "u-ana", body: bodyOf([roleIn()]) }), status: 201 },
      { name: "saving an edit", prep: () => draftOf(bodyOf([roleIn()]), "u-ana"), go: (o) => call("PUT", `/api/crowdpool/offers/${o}`, { user: "u-ana", body: bodyOf([roleIn(), goodsIn(5_000_00)]) }), status: 200 },
      { name: "sending, with equity held", prep: () => draftOf(short()), go: (o) => submit(o), status: 200 },
      { name: "withdrawing", prep: () => sent("seats", { user: "u-ana" }, bodyOf([roleIn()])), go: (o) => call("POST", `/api/crowdpool/offers/${o}/withdraw`, { user: "u-ana" }), status: 200 },
      { name: "the name choice", prep: () => sent("seats", { user: "u-ana" }, bodyOf([roleIn()])), go: (o) => call("PUT", `/api/crowdpool/offers/${o}/show-name`, { user: "u-ana", body: { show: false } }), status: 200 },
      { name: "a holder's link", prep: async () => {
          const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-bo", body: bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Partner", email: "partner@example.test" }] }) });
          expect((await submit(made.body.offer.id, "u-bo")).status).toBe(200);
          return (events.find((e: any) => e.kind === "holder-confirm-requested" && e.offerId === made.body.offer.id && e.holderRef === "h2") as any).token;
        }, go: (token) => call("POST", "/api/crowdpool/holders/confirm", { body: { token } }), status: 200 },
      { name: "the yes", prep: async () => {
          const id = await acceptedOffer({ user: "u-bo" }, bodyOf([roleIn({ id: "r1" })]));
          return { id, body: await yesTo(id, v1) };
        }, go: (x) => call("POST", `/api/crowdpool/offers/${x.id}/confirm`, { user: "u-bo", body: x.body }), status: 200 },
      { name: "a leaving", prep: async () => {
          const id = await acceptedOffer({ user: "u-bo" }, bodyOf([roleIn({ id: "r1" })]));
          expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-bo", body: await yesTo(id, v1) })).status).toBe(200);
          return id;
        }, go: (o) => leaving(o), status: 200 },
      { name: "an add-on", prep: async () => {
          const id = await sent("seats", wren, bodyOf([goodsIn(1_000_00)], { place: { kind: "none" } }));
          expect((await steward("waitlisted", id, { reason: "waiting" })).status).toBe(200);
          expect((await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 1_000_00 } })).status).toBe(200);
          expect((await freedPlace(id)).status).toBe(200);
          return id;
        }, go: (o) => call("POST", `/api/crowdpool/offers/${o}/add-ons`, { ...wren, body: { part: cashIn(50_00, { id: "c9" }) } }), status: 201 },
      { name: "a steward's answer", prep: () => sent("seats", { user: "u-guest" }, bodyOf([roleIn()])), go: (o) => steward("shortlisted", o), status: 200 },
      { name: "holding a lot", prep: () => lotOffer("lots", "u-ana"), go: (o) => holdLot(o, "a1"), status: 200 },
      { name: "clearing it", prep: async () => {
          const o = await sent("lots", { user: "u-ana" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a2"] } }));
          expect((await holdLot(o, "a2")).status).toBe(200);
          return o;
        }, go: (o) => holdLot(o, null), status: 200 },
      { name: "a value", prep: () => sent("seats", { user: "u-guest" }, bodyOf([roleIn(), goodsIn(8_000_00)])), go: (o) => call("POST", `/api/admin/crowdpool/offers/${o}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 7_000_00 } }), status: 200 },
      { name: "the freed place", prep: async () => {
          const w = await sent("lots", { user: "u-ana" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a3"] } }));
          expect((await steward("waitlisted", w, { reason: "waiting" })).status).toBe(200);
          return w;
        }, go: (w) => freedPlace(w, "a3"), status: 200 },
      { name: "accept all", prep: async () => {
          const x = await sent("seats", { user: "u-guest" }, bodyOf([roleIn()]));
          expect((await steward("shortlisted", x)).status).toBe(200);
          return acceptAllReady(ids.seats, "seats");
        }, go: (set) => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: set } }), status: 200 },
      { name: "the settings", prep: async () => null, go: () => putSettings(ids.seats, seatsIn("EUR")), status: 200 },
      { name: "the lot table", prep: async () => null, go: async () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/lots`, { user: "u-steward", body: await tableMoving({}) }), status: 200 },
      { name: "a CSV", prep: async () => null, go: () => call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/lots/import`, { user: "u-steward", body: { csv: "lot,category,category_minimum\nE1,Category E,70000\n" } }), status: 200 },
      { name: "confirming lots", prep: async () => null, go: () => call("POST", "/api/admin/crowdpool/lots/confirm", { user: "u-steward", body: { campaignId: ids.lots, lotIds: ["e1"] } }), status: 200 },
      { name: "a category's description", prep: async () => null, go: () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/categories/cat-a/description`, { user: "u-steward", body: { description: "Near the river." } }), status: 200 },
      { name: "the needs", prep: async () => null, go: () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/needs`, { user: "u-steward", body: { needs: [{ kind: "role", label: "Hosts", unit: "people", wanted: 2 }] } }), status: 200 },
      { name: "the guides", prep: async () => null, go: () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/guides`, { user: "u-steward", body: { guides: { equipment: { unit: "tractor", valuePerUnitMinor: 100 } } } }), status: 200 },
      { name: "sharing", prep: async () => null, go: () => call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}/share`, { user: "u-steward", body: { shared: true } }), status: 200 },
      { name: "closing", prep: async () => null, go: () => call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/status`, { user: "u-steward", body: { to: "closed" } }), status: 200 },
      { name: "opening", prep: async () => null, go: () => call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/status`, { user: "u-steward", body: { to: "open" } }), status: 200 },
    ];
    for (const d of doors) {
      const x = await d.prep();
      const one = testPool(db, { connectionLimit: 1 });
      routePool = one;
      try {
        const r = await within(d.go(x), 10_000, d.name);
        expect(r.status, `${d.name}: ${JSON.stringify(r.body)}`).toBe(d.status);
      } finally {
        routePool = null;
        await endSoon(one);
      }
    }
  }, 240_000);

  it("K57 C2 (the review's C2): a steward clears their own offer's lot only while it is submitted or waitlisted, judged before the lock and inside it", async () => {
    const both = bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1", "a2"] } });
    const asOther = (id: string, path: string, body: unknown) => call("POST", `/api/admin/crowdpool/offers/${id}/${path}`, { user: "u-other", body });
    // Waitlisted, the steward's own clear lands (B1 stands), and a1 is free again.
    const waiting = await sent("lots", { user: "u-steward" }, both);
    expect((await asOther(waiting, "move", { to: "waitlisted", reason: "waiting" })).status).toBe(200);
    expect((await asOther(waiting, "lot", { lotId: "a1" })).status).toBe(200);
    const cleared = await holdLot(waiting, null);
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    // The review's order: a colleague shortlists the steward's own offer on a2; clearing it would move a rival's a1.
    const own = await sent("lots", { user: "u-steward" }, both);
    const rival = await sent("lots", { user: "u-wren" }, both);
    expect((await asOther(own, "move", { to: "shortlisted", lotId: "a2" })).status).toBe(200);
    expect((await steward("shortlisted", rival, { lotId: "a1" })).status).toBe(200);
    const shortlisted = await holdLot(own, null);
    expect([shortlisted.status, shortlisted.body?.error], JSON.stringify(shortlisted.body)).toEqual([403, "OWN_OFFER"]);
    expect((await offerById(pool, own))!.offer.place).toMatchObject({ assignedLotId: "a2" });
    // Inside the lock: submitted when the clear was pressed, shortlisted by a colleague while it waited.
    const mine = await sent("lots", { user: "u-steward" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a3"] } }));
    expect((await asOther(mine, "lot", { lotId: "a3" })).status).toBe(200);
    const r = await paused(CAMPAIGN_LOCK, () => holdLot(mine, null), async () => expect((await asOther(mine, "move", { to: "shortlisted" })).status).toBe(200));
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([403, "OWN_OFFER"]);
    expect((await offerById(pool, mine))!.offer.place).toMatchObject({ assignedLotId: "a3" });
  });

  it("K57 C3: a draft campaign's currency moves to one with other decimals only while it stores no amount, judged under the settings save's lock", async () => {
    await pool.query("UPDATE `crowdpool_campaigns` SET `status` = 'draft' WHERE `id` = ?", [ids.seats]); // module-review-ok: fixture SQL, a campaign not yet opened
    const HELD = (held: string[]) => ({ status: 409, body: { error: "CURRENCY_AMOUNTS_HELD", held } });
    const put = async (currency: string) => {
      const r = await putSettings(ids.seats, seatsIn(currency));
      return { status: r.status, body: r.body?.error ? r.body : null };
    };
    // A value guide, then a need in money: each keeps the decimals as they are.
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/guides`, { user: "u-steward", body: { guides: { equipment: { unit: "tractor", valuePerUnitMinor: 500_000 } } } })).status).toBe(200);
    expect(await put("JPY")).toEqual(HELD(["guides"]));
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/needs`, { user: "u-steward", body: { needs: [{ kind: "cash", label: "Seed money", unit: null, wanted: 2_000_000 }] } })).status).toBe(200);
    expect(await put("JPY")).toEqual(HELD(["guides", "needs"]));
    // The same decimals: the numbers stay as typed, so it stands.
    expect((await put("USD")).status).toBe(200);
    expect((await put("EUR")).status).toBe(200);
    // Taken out, the change lands.
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/guides`, { user: "u-steward", body: { guides: {} } })).status).toBe(200);
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/needs`, { user: "u-steward", body: { needs: [] } })).status).toBe(200);
    expect((await put("JPY")).status).toBe(200);
    expect((await put("EUR")).status).toBe(200);
    // Under the lock: a guide saved while the change waited refuses it.
    const r = await paused(CAMPAIGN_LOCK, () => putSettings(ids.seats, seatsIn("JPY")), async () => {
      expect((await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/guides`, { user: "u-other", body: { guides: { equipment: { unit: "tractor", valuePerUnitMinor: 500_000 } } } })).status).toBe(200);
    });
    expect([r.status, r.body]).toEqual([409, { error: "CURRENCY_AMOUNTS_HELD", held: ["guides"] }]);
    expect((await campaignById(pool, ids.seats))!.settings.currency).toBe("EUR");
    // A lot campaign's categories and a lot's own minimum count too.
    await pool.query("UPDATE `crowdpool_campaigns` SET `status` = 'draft' WHERE `id` = ?", [ids.lots]); // module-review-ok: fixture SQL, a campaign not yet opened
    const lots = await call("PUT", `/api/admin/crowdpool/campaigns/${ids.lots}`, { user: "u-steward", body: { ...seatsIn("JPY"), slug: "lots", title: "Lots", mode: "lots", valuePerSeatMinor: 0 } });
    expect([lots.status, lots.body], JSON.stringify(lots.body)).toEqual([409, { error: "CURRENCY_AMOUNTS_HELD", held: ["categories", "lots"] }]);
  });

  it("K57 C4: opening's whole check runs again inside the lock that opens: a currency taken out while Open waited keeps it a draft", async () => {
    await pool.query("UPDATE `crowdpool_campaigns` SET `status` = 'draft' WHERE `id` = ?", [ids.seats]); // module-review-ok: fixture SQL, a campaign not yet opened
    const r = await paused(CAMPAIGN_LOCK, () => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "open" } }), async () => {
      expect((await putSettings(ids.seats, seatsIn(""))).status).toBe(200);
    });
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "SETTINGS_INCOMPLETE"]);
    expect((await campaignById(pool, ids.seats))!.status).toBe("draft");
    // And the next save mends it.
    expect((await putSettings(ids.seats, seatsIn("EUR"))).status).toBe(200);
    expect((await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/status`, { user: "u-steward", body: { to: "open" } })).status).toBe(200);
  });

  it("K57 C5: accept all carries each offer's mark; one that moved since the page drew it answers PREVIEW_STALE, before the lock and inside it", async () => {
    const x = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(30_000_00)]));
    expect((await call("POST", `/api/admin/crowdpool/offers/${x}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 30_000_00 } })).status).toBe(200);
    expect((await steward("shortlisted", x)).status).toBe(200);
    const set = await acceptAllReady(ids.seats, "seats");
    const shown = await markShown(x);
    const lower = (v: number) => call("POST", `/api/admin/crowdpool/offers/${x}/parts/g1/agree`, { user: "u-other", body: { valueMinor: v } });
    const press = (marks?: Record<string, string>) => call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/accept-all`, { user: "u-steward", body: { expect: set, ...(marks ? { marks } : {}) } });
    // Before the lock: a colleague lowered a part after the page drew it.
    expect((await lower(20_000_00)).status).toBe(200);
    const before = await press({ [x]: shown });
    expect([before.status, before.body?.error], JSON.stringify(before.body)).toEqual([409, "PREVIEW_STALE"]);
    // Inside it: the part lowered while the press waited.
    const fresh = await markShown(x);
    const r = await paused(CAMPAIGN_LOCK, () => press({ [x]: fresh }), async () => expect((await lower(10_000_00)).status).toBe(200));
    expect([r.status, r.body?.error], JSON.stringify(r.body)).toEqual([409, "PREVIEW_STALE"]);
    expect((await offerById(pool, x))!.offer.state).toBe("shortlisted");
    // The mark the page holds now lands; with no marks the press works as before.
    expect((await press({ [x]: await markShown(x) })).status).toBe(200);
  });

  it("K57 C6: a role's pay copied in by the person's save moves the mark, so a press from the page before refuses (OFFER_CHANGED)", async () => {
    const x = await sent("seats", { user: "u-wren" }, bodyOf([roleIn({ commitmentPct: 100 })]));
    const shown = await markShown(x);
    const card = CARDS["role-a"];
    CARDS["role-a"] = { ...card, band: { amount: 1_200, currency: "EUR", per: "month" } };
    try {
      const saved = await call("PUT", `/api/crowdpool/offers/${x}`, { user: "u-wren", body: bodyOf([roleIn({ commitmentPct: 100 })]) });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    } finally {
      CARDS["role-a"] = card;
    }
    const r = await steward("shortlisted", x, { basedOn: shown });
    expect([r.status, r.body]).toEqual([409, CHANGED]);
    expect((await offerById(pool, x))!.offer.state).toBe("submitted");
  });

  it("K41 a: a core part is never agreed at 0, and an add-on valued 0 while it waits is never accepted", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(10_000_00)]));
    const agree = (part: string, body: Record<string, unknown>) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/${part}/agree`, { user: "u-steward", body });
    // ADV's Z2: before acceptance a 0 on g1 is refused by the route and by the store.
    const zero = await agree("g1", { valueMinor: 0 });
    expect([zero.status, zero.body]).toEqual([409, { error: "VALUE_ZERO_CORE_PART", state: "submitted", partId: "g1" }]);
    expect(await agreePartValue(pool, id, "g1", 0, "u-other")).toBe(false);
    expect((await agree("g1", { valueMinor: 8_000_00 })).status).toBe(200);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    // ADV's Z3: an add-on may be valued 0 while it waits, and is then declined, never accepted.
    expect((await call("POST", `/api/crowdpool/offers/${id}/add-ons`, { user: "u-wren", body: { part: goodsIn(2_000_00, { id: "g2" }) } })).status).toBe(201);
    expect((await agree("g2", { valueMinor: 0 })).status).toBe(200);
    const accepted = await agree("g2", { addOn: "accepted" });
    expect([accepted.status, accepted.body]).toEqual([409, { error: "VALUE_ZERO_ADD_ON", offer: id, parts: ["g2"] }]);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g2")?.addOn).toBe("pending");
    expect((await agree("g2", { addOn: "declined" })).status).toBe(200);
  });

  it("K44 a: a draft may hold cash of 0 while it is written, but it is never sent, edited into a sent offer or added", async () => {
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([roleIn(), cashIn(0)]) });
    expect(made.status).toBe(201);
    const id = made.body.offer.id as string;
    const send = await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" });
    expect([send.status, send.body]).toEqual([422, { error: "CASH_AMOUNT_ZERO", parts: ["c1"] }]);
    expect((await offerById(pool, id))!.offer.state).toBe("draft");
    // The person writes an amount, and the offer is sent; an edit back to 0 is then refused.
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), cashIn(5_000_00)]) })).status).toBe(200);
    expect((await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" })).status).toBe(200);
    const back = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), cashIn(0)]) });
    expect([back.status, back.body]).toEqual([422, { error: "CASH_AMOUNT_ZERO", parts: ["c1"] }]);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "c1")).toMatchObject({ amountMinor: 5_000_00 });
    // An add-on of cash 0, on an accepted offer, is refused at its door.
    const accepted = await acceptedOffer({ user: "u-ana" }, bodyOf([roleIn()]));
    const addOn = await call("POST", `/api/crowdpool/offers/${accepted}/add-ons`, { user: "u-ana", body: { part: cashIn(0, { id: "c9" }) } });
    expect([addOn.status, addOn.body]).toEqual([422, { error: "CASH_AMOUNT_ZERO", parts: ["c9"] }]);
  });

  it("K46: a TEST mark is set only before any offer, rides every read, and keeps the campaign off the hub", async () => {
    expect(await setTestMark(pool, ids.seats, true, "u-steward")).toBe("set");
    expect(await readTestMark(pool, ids.seats)).toBe(true);
    const c = (await campaignById(pool, ids.seats))!;
    expect([c.test, (c.settings as any).test]).toEqual([true, true]);
    // The room's reads and the member's.
    const room = await call("GET", `/api/admin/crowdpool/campaigns/${ids.seats}`, { user: "u-steward" });
    expect([room.body.campaign.test, room.body.campaign.settings.test]).toEqual([true, true]);
    expect((await call("GET", "/api/admin/crowdpool/campaigns", { user: "u-steward" })).body.campaigns.find((x: any) => x.id === ids.seats).test).toBe(true);
    const page = await call("GET", "/api/crowdpool/village/seats");
    expect([page.body.test, page.body.settings.test]).toEqual([true, true]);
    expect((await call("GET", "/api/crowdpool/village")).body.campaigns.find((x: any) => x.slug === "seats").test).toBe(true);
    // Never shared to the hub.
    const share = await call("PUT", `/api/admin/crowdpool/campaigns/${ids.seats}/share`, { user: "u-steward", body: { shared: true } });
    expect([share.status, share.body]).toEqual([409, { error: "TEST_NOT_SHARED" }]);
    expect((await campaignById(pool, ids.seats))!.shared).toBe(false);
    // Once an offer exists the mark is locked, either way; the maker's read carries it.
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    expect((await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).body.campaign.test).toBe(true);
    expect(await setTestMark(pool, ids.seats, false, "u-steward")).toBe("locked");
    expect(await setTestMark(pool, ids.lots, true, "u-steward")).toBe("set");
    expect(await readTestMark(pool, ids.seats)).toBe(true);
    // Fail closed (SPEC's edge): a mark row whose value is not a JSON object still marks its campaign.
    await pool.query("UPDATE `app_config` SET `value` = ? WHERE `config_key` = ?", ["[]", `crowdpool-test-campaign:${ids.lots}`]); // module-review-ok: fixture SQL, a damaged mark row
    expect(await readTestMark(pool, ids.lots)).toBe(true);
    expect((await campaignById(pool, ids.lots))!.settings.test).toBe(true);
  });

  it("K46: a mark being set and an offer being made never both pass the other: each waits for the other's lock", async () => {
    const held = async () => {
      const real = await pool.getConnection();
      let open!: () => void;
      const gate = new Promise<void>((r) => (open = r));
      const conn: any = {
        query: real.query.bind(real),
        beginTransaction: real.beginTransaction.bind(real),
        rollback: real.rollback.bind(real),
        release: () => real.release(),
        commit: async () => {
          await gate;
          await real.commit();
        },
      };
      return { pool: { getConnection: async () => conn } as any, open };
    };
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const body = { seatKind: "person", holders: [{ ref: "self", userId: "u-wren", name: "Wren" }], place: { kind: "seat" }, parts: [] } as any;
    // Every held transaction is let go in `finally`, so a failing check never leaves one open on its connection.
    // An offer being made holds its lock until it commits: the mark waits, then counts it and is refused.
    const making = await held();
    let marked: string | null = null;
    const offer = insertOffer(making.pool, { campaignId: ids.seats, userId: "u-wren", emailKey: null, body });
    let mark: Promise<unknown> = Promise.resolve();
    try {
      await wait(200);
      mark = setTestMark(pool, ids.seats, true, "u-steward").then((m) => (marked = m));
      await wait(400);
      expect(marked).toBeNull();
    } finally {
      making.open();
      await Promise.allSettled([offer, mark]);
    }
    expect(marked).toBe("locked");
    // A mark being set holds the campaign row until it commits: the offer waits, and is made after the mark.
    const marking = await held();
    let made = false;
    const setting = setTestMark(marking.pool, ids.lots, true, "u-steward");
    let second: Promise<unknown> = Promise.resolve();
    try {
      await wait(200);
      second = insertOffer(pool, { campaignId: ids.lots, userId: "u-ana", emailKey: null, body: { ...body, place: { kind: "none" } } }).then((x) => ((made = true), x));
      await wait(400);
      expect(made).toBe(false);
    } finally {
      marking.open();
      await Promise.allSettled([setting, second]);
    }
    expect(await setting).toBe("set");
    expect(made).toBe(true);
    expect(await setTestMark(pool, ids.lots, false, "u-steward")).toBe("locked");
  });

  it("K64: an address opens no offer another account made from it, and still opens it for somebody known by the address alone", async () => {
    // Wren made it while the address was theirs; it is Gale's proved address now.
    const id = (await insertOffer(pool, { campaignId: ids.seats, userId: "u-wren", emailKey: "gale@example.test", body: { seatKind: "person", holders: [{ ref: "self", userId: "u-wren", name: "Wren" }], place: { kind: "none" }, parts: [] } as any }))!;
    const mine = async (who: Call) => (await call("GET", "/api/crowdpool/village/seats/mine", who)).body.offers.map((o: any) => o.offer.id).includes(id);
    expect([await mine({ user: "u-guest" }), await mine({ user: "u-wren" }), await mine({ visitor: "gale@example.test" })]).toEqual([false, true, true]);
    for (const [method, path] of [["GET", `/api/crowdpool/offers/${id}`], ["POST", `/api/crowdpool/offers/${id}/withdraw`]] as const) {
      const r = await call(method, path, { user: "u-guest" });
      expect([r.status, r.body.error], path).toEqual([404, "NO_OFFER"]);
    }
    expect((await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).status).toBe(200);
    expect((await offerById(pool, id))!.offer.state).toBe("draft");
    await pool.query("DELETE FROM `crowdpool_offers` WHERE `id` = ?", [id]); // module-review-ok: fixture SQL, this case takes its own row out
  });

  it("K46 (e): an admin removes a TEST campaign whole, and one whose delivery issued is refused", async () => {
    // The lots campaign: marked, with interest and an offer, removed whole through every lane's seam.
    expect(await setTestMark(pool, ids.lots, true, "u-steward")).toBe("set");
    expect(await addInterest(pool, { campaignId: ids.lots, emailKey: "wren@example.test", userId: "u-wren", categoryId: "cat-a" })).toBe(true);
    await insertOffer(pool, { campaignId: ids.lots, userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [{ ref: "self", userId: "u-wren", name: "Wren" }], place: { kind: "none" }, parts: [] } as any });
    const lotsBefore = (await campaignById(pool, ids.lots))!.settings.lots.length;
    seamLog.length = 0;
    const wrong = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/remove-test`, { user: "u-steward", body: { confirm: "seats" } });
    expect([wrong.status, wrong.body]).toEqual([400, { error: "CONFIRM_MISMATCH" }]);
    const r = await call("POST", `/api/admin/crowdpool/campaigns/${ids.lots}/remove-test`, { user: "u-steward", body: { confirm: "lots" } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.removed).toEqual({ offers: 1, lots: lotsBefore, deliveries: 0, letters: 0, jobs: 0, moneyIn: 0 });
    expect(seamLog).toEqual(["flow.reachedLedger", "econ.reachedLedger", "flow.remove:1", "econ.remove:1"]);
    expect(await campaignById(pool, ids.lots)).toBeNull();
    expect(await readTestMark(pool, ids.lots)).toBe(false);
    expect(await offersOfCampaign(pool, ids.lots, { withDrafts: true })).toEqual([]);
    // Not an admin's repair power: refused at the gate.
    recoverers.delete("u-steward");
    try {
      expect((await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/remove-test`, { user: "u-steward", body: { confirm: "seats" } })).status).toBe(403);
    } finally {
      recoverers.add("u-steward");
    }
    // The seats campaign: marked, and one of its deliveries issued. Nothing is removed, and the answer says why.
    expect(await setTestMark(pool, ids.seats, true, "u-steward")).toBe("set");
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    await pool.query("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `confirmed_at`, `issued_at`) VALUES (?, ?, 'r1', '2027-01-01', 100, ?, ?)", ["d-issued", id, new Date(), new Date()]); // module-review-ok: fixture SQL, a delivery that issued
    const refused = await call("POST", `/api/admin/crowdpool/campaigns/${ids.seats}/remove-test`, { user: "u-steward", body: { confirm: "seats" } });
    expect([refused.status, refused.body]).toEqual([409, { error: "TEST_REACHED_LEDGER", what: ["crowdpool_deliveries.issued"] }]);
    expect(await campaignById(pool, ids.seats)).not.toBeNull();
    expect(await offerById(pool, id)).not.toBeNull();
  });

  it("K47 (ADV's T4): a person's door that lands while a TEST campaign is removed writes nothing and answers 404, at both levels", async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    /** ADV's hooked pool: its next connection waits at the first statement matching `re` until `release`. */
    const hookAt = (base: mysql.Pool, re: RegExp) => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      let hit!: () => void;
      const reached = new Promise<void>((r) => (hit = r));
      let armed = true;
      const p: any = Object.create(base);
      p.query = (...a: any[]) => (base as any).query(...a);
      p.getConnection = async () => {
        const real = await base.getConnection();
        if (!armed) return real;
        armed = false;
        let gated = false;
        return new Proxy(real, {
          get(t: any, prop) {
            if (prop === "query")
              return async (sql: any, args?: any) => {
                if (!gated && re.test(typeof sql === "string" ? sql : String(sql?.sql ?? ""))) {
                  gated = true;
                  hit();
                  await gate;
                }
                return args === undefined ? t.query(sql) : t.query(sql, args);
              };
            const v = t[prop];
            return typeof v === "function" ? v.bind(t) : v;
          },
        });
      };
      return { pool: p as mysql.Pool, reached, release };
    };
    const orphans = async () => {
      let n = 0;
      for (const t of ["crowdpool_offer_holders", "crowdpool_offer_parts", "crowdpool_offer_events"]) {
        const [[r]] = (await pool.query(`SELECT COUNT(*) AS n FROM \`${t}\` x LEFT JOIN \`crowdpool_offers\` o ON o.\`id\` = x.\`offer_id\` WHERE o.\`id\` IS NULL`)) as any; // module-review-ok: fixture SQL, rows whose offer is gone
        n += Number(r.n);
      }
      return n;
    };
    const wren = { user: "u-wren" };
    /** A TEST campaign of its own for each race, marked before any offer. */
    let made = 0;
    const testCampaign = async () => {
      const slug = `k47-${++made}`;
      const id = await campaign(slug, seatSettings());
      expect(await setTestMark(pool, id, true, "u-steward")).toBe("set");
      return { id, slug };
    };
    const draft = async (slug: string) => {
      const r = await call("POST", `/api/crowdpool/village/${slug}/offers`, { ...wren, body: bodyOf([roleIn()]) });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.offer.id as string;
    };
    const doors: Array<{ name: string; prep: (c: { id: string; slug: string }) => Promise<string | null>; go: (c: { slug: string }, offerId: string | null) => Promise<{ status: number; body: any }> }> = [
      { name: "making an offer", prep: async () => null, go: (c) => call("POST", `/api/crowdpool/village/${c.slug}/offers`, { ...wren, body: bodyOf([roleIn()]) }) },
      { name: "saving an edit", prep: (c) => draft(c.slug), go: (_c, o) => call("PUT", `/api/crowdpool/offers/${o}`, { ...wren, body: bodyOf([roleIn(), goodsIn(5_000_00)]) }) },
      { name: "sending", prep: (c) => draft(c.slug), go: (_c, o) => call("POST", `/api/crowdpool/offers/${o}/submit`, wren) },
      {
        name: "an add-on",
        prep: async (c) => {
          const id = await sent(c.slug, wren, bodyOf([goodsIn(1_000_00)], { place: { kind: "none" } }));
          expect((await steward("waitlisted", id, { reason: "waiting" })).status).toBe(200);
          expect((await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 1_000_00 } })).status).toBe(200);
          expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
          return id;
        },
        go: (_c, o) => call("POST", `/api/crowdpool/offers/${o}/add-ons`, { ...wren, body: { part: cashIn(50_00, { id: "c9" }) } }),
      },
      // K48: the person's other doors and a steward's, each with its history event under the same two locks.
      { name: "withdrawing", prep: (c) => sent(c.slug, wren, bodyOf([roleIn()])), go: (_c, o) => call("POST", `/api/crowdpool/offers/${o}/withdraw`, wren) },
      { name: "the name choice", prep: (c) => sent(c.slug, wren, bodyOf([roleIn()])), go: (_c, o) => call("PUT", `/api/crowdpool/offers/${o}/show-name`, { ...wren, body: { show: false } }) },
      { name: "a steward's move", prep: (c) => sent(c.slug, wren, bodyOf([roleIn()])), go: (_c, o) => steward("shortlisted", o!) },
    ];
    for (const level of ["REPEATABLE READ", "READ COMMITTED"]) {
      const levelPool = testPool(db, { connectionLimit: 6 });
      (levelPool as any).pool.on("connection", (cn: any) => cn.query(`SET SESSION TRANSACTION ISOLATION LEVEL ${level}`));
      try {
        const [[lv]] = (await levelPool.query("SELECT @@SESSION.transaction_isolation AS l")) as any; // module-review-ok: fixture SQL, the level this pass runs at
        expect(lv.l).toBe(level.replace(" ", "-"));
        routePool = levelPool;
        for (const d of doors) {
          const c = await testCampaign();
          const offerId = await d.prep(c);
          // The removal holds the campaign row exclusively from its first statement; held here, at its last delete.
          const h = hookAt(levelPool, /^DELETE FROM \`crowdpool_campaigns\`/);
          const removal = removeTestCampaign(h.pool, c.id, []);
          let answered = false;
          let door: Promise<{ status: number; body: any }> = Promise.resolve({ status: 0, body: null });
          try {
            await Promise.race([h.reached, wait(10_000).then(() => Promise.reject(new Error("the removal never reached its last delete")))]);
            door = d.go(c, offerId).then((r) => ((answered = true), r));
            await wait(400);
            expect(answered, `${level}, ${d.name}: it waits for the removal`).toBe(false);
          } finally {
            h.release();
            await Promise.allSettled([removal, door]);
          }
          expect((await removal).outcome, `${level}, ${d.name}`).toBe("removed");
          const r = await door;
          expect([r.status, r.body], `${level}, ${d.name}`).toEqual([404, { error: "CAMPAIGN_GONE" }]);
          expect(await campaignById(pool, c.id)).toBeNull();
          expect(await offersOfCampaign(pool, c.id, { withDrafts: true }), `${level}, ${d.name}`).toEqual([]);
          expect(await orphans(), `${level}, ${d.name}`).toBe(0);
        }
        // The other order: an offer being made holds the campaign's lock first. The removal waits, then takes it whole.
        const c = await testCampaign();
        const h = hookAt(levelPool, /^INSERT INTO \`crowdpool_offers\`/);
        routePool = h.pool;
        let removed = false;
        let removal: Promise<unknown> = Promise.resolve();
        const door = doors[0]!.go(c, null);
        try {
          await Promise.race([h.reached, wait(10_000).then(() => Promise.reject(new Error("the offer never reached its insert")))]);
          removal = removeTestCampaign(pool, c.id, []).then((x) => ((removed = true), x));
          await wait(400);
          expect(removed, `${level}: the removal waits for the offer being made`).toBe(false);
        } finally {
          h.release();
          await Promise.allSettled([removal, door]);
          routePool = levelPool;
        }
        expect(await removal).toMatchObject({ outcome: "removed", offers: 1 });
        // Made, then removed with the rest: its answer is the offer, or that its campaign is gone, never a 500.
        const r = await door;
        expect([201, 404], JSON.stringify(r.body)).toContain(r.status);
        if (r.status === 404) expect(r.body).toEqual({ error: "CAMPAIGN_GONE" });
        expect(await offersOfCampaign(pool, c.id, { withDrafts: true })).toEqual([]);
        expect(await orphans(), level).toBe(0);
      } finally {
        routePool = null;
        await levelPool.end();
      }
    }
  });

  it("an add-on is accepted only if the offer still passes with it: a no-role offer gains no cash (K7)", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([goodsIn(1_000_00)], { place: { kind: "none" } }));
    await steward("waitlisted", id, { reason: "waiting" });
    // K19: no place is offered while the goods are at their maker's own figure.
    const early = await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" });
    expect(early.status).toBe(409);
    expect(early.body).toMatchObject({ error: "VALUE_NOT_AGREED", parts: ["g1"] });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 1_000_00 } })).status).toBe(200);
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    expect((await call("POST", `/api/crowdpool/offers/${id}/add-ons`, { user: "u-wren", body: { part: cashIn(5_000_00, { id: "c9" }) } })).status).toBe(201);
    const r = await call("POST", `/api/admin/crowdpool/offers/${id}/parts/c9/agree`, { user: "u-steward", body: { addOn: "accepted" } });
    expect(r.status).toBe(422);
    expect(r.body.codes).toContain("CASH_NEEDS_ROLE");
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "c9")?.addOn).toBe("pending");
  });

  it("K10 canPlace: a lot whose own minimum the offer does not reach is refused", async () => {
    // 3,000 a month at 50% for 3 years: 54,000, enough for a1 (50,000) and short of a3 (60,000).
    const id = await sent("lots", { user: "u-wren" }, bodyOf([roleIn({ years: 3 })], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a3", "a1"] } }));
    const far = await steward("shortlisted", id, { lotId: "a3" });
    expect(far.status).toBe(409);
    expect(far.body.error).toBe("LOT_OUT_OF_REACH");
    expect((await steward("shortlisted", id, { lotId: "a1" })).status).toBe(200);
  });

  it("K18: stewards value down, never up; a role with no price of its own takes a second key under the largest place", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), roleIn({ id: "r9", roleId: "role-b" }), goodsIn(10_000_00)]));
    const agree = (part: string, user: string, body: Record<string, unknown>) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/${part}/agree`, { user, body });
    // A thing: never above what the person stated, even with two stewards.
    const up = await agree("g1", "u-steward", { valueMinor: 999_999_999 });
    expect(up.status).toBe(422);
    expect(up.body).toMatchObject({ error: "VALUE_ABOVE_STATED", ceilingMinor: 10_000_00 });
    expect((await agree("g1", "u-other", { valueMinor: 10_000_01 })).body.error).toBe("VALUE_ABOVE_STATED");
    expect((await agree("g1", "u-steward", { valueMinor: 8_000_00 })).status).toBe(200);
    expect((await offerById(pool, id))!.offer.parts.find((p) => p.id === "g1")?.agreedValueMinor).toBe(8_000_00);
    // A priced role: never above what the contract computes for it.
    expect((await agree("r1", "u-steward", { valueMinor: 90_000_01 })).body.error).toBe("VALUE_ABOVE_STATED");
    // A role with no price: two keys, never above the largest place's minimum (a seat, here).
    expect((await agree("r9", "u-steward", { valueMinor: 50_000_01 })).body.error).toBe("VALUE_OVER_CAP");
    const proposed = await agree("r9", "u-steward", { valueMinor: 20_000_00 });
    expect(proposed.status).toBe(202);
    expect(proposed.body.secondKeyNeeded).toBe(true);
    expect((await agree("r9", "u-steward", { valueMinor: 20_000_00, secondKey: true })).body.error).toBe("SECOND_KEY_SAME_PERSON");
    expect((await agree("r9", "u-other", { valueMinor: 20_000_00, secondKey: true })).status).toBe(200);
    const r9 = (await offerById(pool, id))!.offer.parts.find((p) => p.id === "r9")!;
    expect([r9.agreedValueMinor, r9.agreedBy, r9.agreedSecondKeyBy]).toEqual([20_000_00, "u-steward", "u-other"]);
    // The contract counts it because two different people keyed it (hasSecondKey), never one steward twice.
    const c = (await campaignById(pool, ids.seats))!;
    expect(partValue(r9, c.settings, c.table).valueMinor).toBe(20_000_00);
  });

  it("R55: a role with no listed pay is sent at its person's figure, and one steward agrees it at or under that figure", async () => {
    const figure = (minor: unknown) => bodyOf([roleIn({ roleId: "role-b", statedValueMinor: minor })]);
    // With no figure the offer never reaches its place, as before; a figure that is no whole amount is refused by its field.
    const none = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: bodyOf([roleIn({ roleId: "role-b" })]) });
    const short = await call("POST", `/api/crowdpool/offers/${none.body.offer.id}/submit`, { user: "u-wren" });
    expect([short.status, short.body.codes]).toEqual([422, ["VALUE_BELOW_MINIMUM"]]);
    for (const bad of [-1, 1.5, "60000"]) expect((await call("PUT", `/api/crowdpool/offers/${none.body.offer.id}`, { user: "u-wren", body: figure(bad) })).body).toEqual({ error: "BAD_BODY", field: "parts.r1.statedValueMinor" });
    expect((await call("PUT", `/api/crowdpool/offers/${none.body.offer.id}`, { user: "u-wren", body: figure(60_000_00) })).status).toBe(200);
    expect((await call("POST", `/api/crowdpool/offers/${none.body.offer.id}/submit`, { user: "u-wren" })).status).toBe(200);
    const id = none.body.offer.id as string;
    const part = async () => (await offerById(pool, id))!.offer.parts[0]!;
    expect(await part()).toMatchObject({ kind: "role", roleId: "role-b", band: null, statedValueMinor: 60_000_00 });
    // K19: it counts for the village only once a steward agrees it, one key, never up (K18).
    expect((await steward("shortlisted", id)).body).toMatchObject({ error: "VALUE_NOT_AGREED", parts: ["r1"] });
    const agree = (valueMinor: number) => call("POST", `/api/admin/crowdpool/offers/${id}/parts/r1/agree`, { user: "u-steward", body: { valueMinor } });
    expect((await agree(60_000_01)).body).toMatchObject({ error: "VALUE_ABOVE_STATED", ceilingMinor: 60_000_00 });
    expect((await agree(55_000_00)).status).toBe(200);
    expect(await part()).toMatchObject({ agreedValueMinor: 55_000_00, agreedBy: "u-steward", statedValueMinor: 60_000_00 });
    expect((await steward("shortlisted", id)).status).toBe(200);
  });

  it("R55: a figure sent for a role its card prices changes nothing: the card's pay counts", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn({ statedValueMinor: 400_000_00 })]));
    const rec = (await offerById(pool, id))!;
    const c = (await campaignById(pool, ids.seats))!;
    expect(partValue(rec.offer.parts[0]!, c.settings, c.table)).toEqual({ valueMinor: 90_000_00, agreed: true });
  });

  it("L3: what a person writes about a part is kept whole up to the field's own limit (0473)", async () => {
    const words = "permaculture design, water harvesting and soil restoration for dry tropical forest";
    expect(words.length).toBeGreaterThan(40);
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), goodsIn(1_000_00, { kind: "knowledge", unit: words }), goodsIn(1_000_00, { id: "g2", unit: "w".repeat(OFFER_WORDS_MAX) })]));
    expect((await offerById(pool, id))!.offer.parts.slice(1).map((p) => (p as { unit?: string }).unit)).toEqual([words, "w".repeat(OFFER_WORDS_MAX)]);
    // Longer is refused by its field, never cut: what was kept before stands.
    const long = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn(), goodsIn(1_000_00, { unit: "w".repeat(OFFER_WORDS_MAX + 1) })]) });
    expect([long.status, long.body]).toEqual([400, { error: "BAD_BODY", field: "parts.g1.unit" }]);
    expect((await offerById(pool, id))!.offer.parts).toHaveLength(3);
  });

  it("accept all gives lots first come, first served: the earliest to commit gets the lot both ranked first", async () => {
    const c = (await campaignById(pool, ids.lots))!;
    await updateCampaign(pool, c.id, writeOf({ ...c.settings, lotAssignment: "first-come", acceptFloors: { valueMinor: 1, cashMinor: 0 } }, "lots", {}));
    await pool.query("UPDATE `crowdpool_campaigns` SET `lot_assignment` = 'first-come' WHERE `id` = ?", [c.id]); // module-review-ok: fixture SQL, writeOf pins steward
    clock = new Date("2026-12-12T10:00:00.000Z");
    const early = await sent("lots", { user: "u-ana" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1", "a2"] } }));
    clock = new Date("2026-12-12T11:00:00.000Z");
    const late = await sent("lots", { user: "u-bo" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1", "a2"] } }));
    await steward("shortlisted", late);
    await steward("shortlisted", early);
    const preview = await call("POST", `/api/admin/crowdpool/campaigns/${c.id}/accept-all`, { user: "u-steward", query: { preview: "1" } });
    expect(preview.body.preview.plannedLots.map((p: any) => [p.offerId, p.lotId]).sort()).toEqual([[early, "a1"], [late, "a2"]].sort());
    const press = await call("POST", `/api/admin/crowdpool/campaigns/${c.id}/accept-all`, { user: "u-steward", body: { expect: preview.body.preview.toAccept } });
    expect(press.status, JSON.stringify(press.body)).toBe(200);
    expect((await offerById(pool, early))!.offer.place).toMatchObject({ assignedLotId: "a1" });
    expect((await offerById(pool, late))!.offer.place).toMatchObject({ assignedLotId: "a2" });
  });

  // ── K16 and the leases ────────────────────────────────────────────────────

  it("K16 timing, K33 and K19: Send refuses a holder nobody can reach; an unconfirmed one with an address is sent and asked; no steward move until each confirms and every stated part is valued", async () => {
    const body = (holders: unknown[]) => bodyOf([roleIn(), goodsIn(10_000_00)], { seatKind: "household", holders });
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: body([{ ref: "self" }, { ref: "h2", name: "Partner", email: "Partner@Example.test" }, { ref: "h3", name: "No address" }]) });
    expect(made.status).toBe(201);
    const id = made.body.offer.id as string;
    // A draft asks nobody, and an unconfirmed holder never stops Send (K16 timing). The maker reads ahead of Send
    // that h3, with no account and no address, would stop it (K33).
    expect(events.filter((e) => e.kind === "holder-confirm-requested" && e.offerId === id)).toEqual([]);
    expect(made.body.check.refusals.map((r: any) => [r.code, r.ref])).toEqual([["HOLDER_UNREACHABLE", "h3"]]);
    // K33: Send refuses, naming h3, and nothing moves or goes out.
    const unreachable = await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" });
    expect(unreachable.status).toBe(422);
    expect(unreachable.body).toMatchObject({ error: "OFFER_REFUSED", codes: ["HOLDER_UNREACHABLE"] });
    expect(unreachable.body.check.refusals.map((r: any) => r.ref)).toEqual(["h3"]);
    expect(JSON.stringify(unreachable.body)).not.toContain("partner@example.test");
    expect((await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).body.offer.state).toBe("draft");
    expect(events.filter((e) => e.kind === "holder-confirm-requested" && e.offerId === id)).toEqual([]);
    // An address on file is enough, confirmed or not: h3 is given one and the offer is sent.
    const three = [{ ref: "self" }, { ref: "h2", name: "Partner", email: "Partner@Example.test" }, { ref: "h3", name: "Third", email: "Third@Example.test" }];
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: body(three) })).status).toBe(200);
    expect((await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" })).status).toBe(200);
    const asks = events.filter((e) => e.kind === "holder-confirm-requested" && e.offerId === id);
    expect(asks.map((e: any) => [e.holderRef, e.email])).toEqual([["h2", "partner@example.test"], ["h3", "third@example.test"]]);
    // K33 on an edit: a sent offer keeps passing, so taking h3's address away is refused and nothing is written.
    const dropped = await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: body([three[0], three[1], { ref: "h3", name: "Third" }]) });
    expect(dropped.status).toBe(422);
    expect(dropped.body).toMatchObject({ error: "OFFER_REFUSED", codes: ["HOLDER_UNREACHABLE"] });
    expect((await call("GET", `/api/crowdpool/offers/${id}`, { user: "u-wren" })).body.holders.find((h: any) => h.ref === "h3").email).toBe("third@example.test");
    // Every steward move refuses while anybody named is unconfirmed.
    const shortlist = await steward("shortlisted", id);
    expect(shortlist.status).toBe(409);
    expect(shortlist.body).toMatchObject({ error: "HOLDER_UNVERIFIED", holders: ["h2", "h3"] });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 5_000_00 } })).body.error).toBe("HOLDER_UNVERIFIED");
    const wrongLink = ["never", "sent", "by", "anyone"].join("-") + "-abcdefgh";
    expect((await call("POST", "/api/crowdpool/holders/confirm", { body: { token: wrongLink } })).status).toBe(404);
    // h2 presses their link; h3 does not.
    const confirmed = await call("POST", "/api/crowdpool/holders/confirm", { body: { token: (asks[0] as any).token } });
    expect(confirmed.status).toBe(200);
    // K46: the answer names the campaign and its mark, and no person.
    expect(confirmed.body).toEqual({ ok: true, campaign: { slug: "seats", title: "Campaign seats", test: false } });
    // The link works once; a second press finds nothing.
    expect((await call("POST", "/api/crowdpool/holders/confirm", { body: { token: (asks[0] as any).token } })).status).toBe(404);
    expect((await steward("shortlisted", id)).body).toMatchObject({ error: "HOLDER_UNVERIFIED", holders: ["h3"] });
    // The maker removes the unconfirmed holder; the confirmed one keeps their confirmation through the edit.
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: body([{ ref: "self" }, { ref: "h2", name: "Partner", email: "partner@example.test" }]) })).status).toBe(200);
    // K19: the tractor is still at its maker's own figure, so a steward values it before shortlisting.
    const unvalued = await steward("shortlisted", id);
    expect(unvalued.status).toBe(409);
    expect(unvalued.body).toMatchObject({ error: "VALUE_NOT_AGREED", parts: ["g1"] });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 8_000_00 } })).status).toBe(200);
    expect((await steward("shortlisted", id)).status).toBe(200);
  });

  it("K16: the holder's link works signed out and hides while the module is off or in preview", async () => {
    // The page the email links to opens for a stranger, as an applicant's confirm link does.
    expect(pageBehindEntrance("/crowdpool/holders/confirm?token=abc")).toBe(false);
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Partner", email: "partner@example.test" }] }), { confirm: false });
    const ask = events.find((e) => e.kind === "holder-confirm-requested" && e.offerId === id) as any;
    for (const hidden of ["off", "preview"] as const) {
      lifecycle = hidden;
      const r = await call("POST", "/api/crowdpool/holders/confirm", { body: { token: ask.token } });
      expect([r.status, r.body.error], hidden).toEqual([404, "not_found"]);
    }
    expect((await offerById(pool, id))!.holders.find((h) => h.ref === "h2")?.verifiedAt).toBeNull();
    lifecycle = "members";
    // Nobody signed in: the token is the only credential.
    expect((await call("POST", "/api/crowdpool/holders/confirm", { user: null, body: { token: ask.token } })).status).toBe(200);
    expect((await offerById(pool, id))!.holders.find((h) => h.ref === "h2")?.verifiedAt).not.toBeNull();
  });

  it("K16 closes the household hole: a steward named on a member's offer is matched by their address, typed or confirmed", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Sam", email: "sam@example.test" }] }), { confirm: false });
    // Typed, not yet confirmed: the steward is already treated as named on it, the safer side, before K16 answers.
    expect((await steward("shortlisted", id)).body.error).toBe("OWN_OFFER");
    // Another holder still waits for the confirmation (K16).
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-other", body: { to: "shortlisted" } })).body.error).toBe("HOLDER_UNVERIFIED");
    await confirmHolders(id);
    const r = await steward("shortlisted", id);
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("OWN_OFFER");
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-other", body: { to: "shortlisted" } })).status).toBe(200);
  });

  it("K26: K6 matches the person, not the spelling: a steward named by a plus-alias is still on their own offer", async () => {
    // Sam the steward signs in as sam@example.test; the household offer names them as Sam+cp@Example.test.
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Sam", email: "Sam+cp@Example.test" }] }));
    expect((await offerById(pool, id))!.holders.find((h) => h.ref === "h2")?.verifiedAt).not.toBeNull();
    const r = await steward("shortlisted", id);
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("OWN_OFFER");
    // Full-width letters fold the same way (NFKC first).
    const wide = await sent("seats", { user: "u-ana" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Sam", email: "\uFF53\uFF41\uFF4D+x@example.test" }] }));
    expect((await steward("shortlisted", wide)).body.error).toBe("OWN_OFFER");
    // Another steward is not Sam.
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/move`, { user: "u-other", body: { to: "shortlisted" } })).status).toBe(200);
    // The ruling's scope: every +tag, upper case, full-width plus and at sign, a trailing dot, punycode and Unicode.
    const caps = await sent("seats", { user: "u-bo" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Sam", email: "SAM+a+b@EXAMPLE.TEST." }] }));
    expect((await steward("shortlisted", caps)).body.error).toBe("OWN_OFFER");
    expect(personKeyOf("sam+cp\uFF20Example.TEST")).toBe("sam@example.test");
    expect(personKeyOf("STEWARD+a+b@Example.Test.")).toBe("steward@example.test");
    expect(personKeyOf("sam\uFF0Bcp\uFF20example.test")).toBe("sam@example.test");
    expect(personKeyOf("sam@m\u00FCnchen.example")).toBe(personKeyOf("sam@xn--mnchen-3ya.example"));
    expect(personKeyOf("s.am@example.test")).not.toBe(personKeyOf("sam@example.test"));
    expect(personKeyOf(" Sam@example.test ")).toBe("sam@example.test");
    expect(personKeyOf("+only@example.test")).toBe("+only@example.test");
    expect(personKeyOf("someone.else@example.test")).not.toBe(personKeyOf("sam@example.test"));
    expect(personKeyOf(null)).toBeNull();
  });

  it("an unvalued offer hears VALUE_NOT_AGREED at shortlisting, never a lot's reach judged on unagreed values", async () => {
    // A one-year role (18,000) and a tractor stated at 40,000 reach a1 (50,000) as stated, never as counted.
    const id = await sent("lots", { user: "u-wren" }, bodyOf([roleIn({ years: 1 }), goodsIn(40_000_00)], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"] } }));
    const early = await steward("shortlisted", id, { lotId: "a1" });
    expect(early.status).toBe(409);
    expect(early.body).toMatchObject({ error: "VALUE_NOT_AGREED", parts: ["g1"] });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 40_000_00 } })).status).toBe(200);
    expect((await steward("shortlisted", id, { lotId: "a1" })).status).toBe(200);
  });

  it("K19: shortlisting and a place from the waitlist re-check the place's minimum on agreed values", async () => {
    // As stated, 18,000 of role and a 40,000 tractor reach the seat (50,000); valued at 20,000 they no longer do.
    const body = bodyOf([roleIn({ years: 1 }), goodsIn(40_000_00)]);
    const agree = (offerId: string) => call("POST", `/api/admin/crowdpool/offers/${offerId}/parts/g1/agree`, { user: "u-steward", body: { valueMinor: 20_000_00 } });
    const id = await sent("seats", { user: "u-wren" }, body);
    expect((await agree(id)).status).toBe(200);
    const short = await steward("shortlisted", id);
    expect(short.status).toBe(409);
    expect(short.body).toMatchObject({ error: "VALUE_BELOW_MINIMUM" });
    const waiting = await sent("seats", { user: "u-ana" }, body);
    expect((await agree(waiting)).status).toBe(200);
    await steward("waitlisted", waiting, { reason: "waiting" });
    const placed = await call("POST", `/api/admin/crowdpool/offers/${waiting}/offer-place`, { user: "u-steward" });
    expect(placed.status).toBe(409);
    expect(placed.body).toMatchObject({ error: "VALUE_BELOW_MINIMUM" });
  });

  it("a published name never carries a number or an address in disguise, nor a bidi override (v1.2.5, v1.2.7)", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const show = (displayName: string) => call("PUT", `/api/crowdpool/offers/${id}/show-name`, { user: "u-wren", body: { show: true, displayName } });
    // Each refusal carries the contract's reason (K28, nameVerdict).
    for (const [what, name, reason] of [
      ["full-width digits", "Wren \uFF15\uFF15\uFF15 \uFF11\uFF12\uFF13\uFF14", "CONTACT_DETAIL"],
      ["a zero-width split", "Wren 555\u200B123\u200B4", "HIDDEN_CHARACTER"],
      ["a full-width at sign", "wren\uFF20example.test", "CONTACT_DETAIL"],
      ["an override hiding an address", "\u202Etset.elpmaxe@nerw", "CONTACT_DETAIL"],
      // v1.2.7: an address in invisible tag characters behind a visible name, and a variation-selector payload.
      ["a tag-character address", "Pia One" + Array.from("pia@example.test").map((c) => String.fromCodePoint(0xe0000 + c.codePointAt(0)!)).join(""), "HIDDEN_CHARACTER"],
      ["a variation-selector payload", "Pia One\uFE00\uFE01\uFE02", "HIDDEN_CHARACTER"],
    ] as const) {
      const r = await show(name);
      expect([r.status, r.body.error, r.body.reason], what).toEqual([400, "NAME_NOT_PUBLISHABLE", reason]);
    }
    // A name with an override inside is published without it.
    expect((await show("Wren\u202E H.")).status).toBe(200);
    const stored = (await offerById(pool, id))!.displayName ?? "";
    expect(stored).toBe("Wren H.");
    expect(stored).not.toContain("\u202E");
  });

  it("REC-17: a household partner reads the offer they are named on, with only their own part", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn(), cashIn(5_000_00, { holderRef: "h2" })], { seatKind: "household", holders: [{ ref: "self", name: "Wren" }, { ref: "h2", name: "Partner", email: "partner@example.test" }] }));
    const partner = await call("GET", "/api/crowdpool/village/seats/named", { visitor: "partner@example.test" });
    expect(partner.status).toBe(200);
    expect(partner.body.offers).toHaveLength(1);
    expect(partner.body.offers[0]).toMatchObject({ offer: { id }, namedBy: "Wren", holders: [{ ref: "h2", name: "Partner", verified: true }] });
    expect(partner.body.offers[0].parts.map((p: any) => p.id)).toEqual(["c1"]);
    expect(JSON.stringify(partner.body)).not.toContain("wren@example.test");
    // The maker reads their own offer in the maker view, and a stranger is named on nothing.
    expect((await call("GET", "/api/crowdpool/village/seats/named", { user: "u-wren" })).body.offers).toEqual([]);
    expect((await call("GET", "/api/crowdpool/village/seats/named", { user: "u-bo" })).body.offers).toEqual([]);
    expect((await call("GET", "/api/crowdpool/village/seats/named")).status).toBe(401);
  });

  it("R42: a sent offer keeps its place in line within a category, takes a new one in a dearer one, and on entering one again", async () => {
    const at = (iso: string) => { clock = new Date(iso); };
    const offerIn = (place: Record<string, unknown>) => bodyOf([roleIn({ years: 5 }), cashIn(40_000_00)], { place });
    const inCat = (categoryId: string, preferredLotIds: string[] = []) => offerIn({ kind: "lot", categoryId, preferredLotIds });
    const put = (body: unknown) => call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body });
    const placeOf = async () => (await offerById(pool, id))!.committedAt;
    at("2026-12-12T10:00:00.000Z");
    const id = await sent("lots", { user: "u-wren" }, inCat("cat-a"));
    expect(await placeOf()).toBe("2026-12-12T10:00:00.000Z");
    at("2026-12-12T11:00:00.000Z");
    expect((await put(inCat("cat-a", ["a1"]))).status).toBe(200); // the same category: the place stands
    expect(await placeOf()).toBe("2026-12-12T10:00:00.000Z");
    at("2026-12-12T12:00:00.000Z");
    expect((await put(inCat("cat-b"))).status).toBe(200); // dearer (120,000 against 50,000): a new place, from now
    expect(await placeOf()).toBe("2026-12-12T12:00:00.000Z");
    at("2026-12-12T13:00:00.000Z");
    expect((await put(inCat("cat-a"))).status).toBe(200); // cheaper: the place stands
    expect(await placeOf()).toBe("2026-12-12T12:00:00.000Z");
    at("2026-12-12T14:00:00.000Z");
    expect((await put(offerIn({ kind: "none" }))).status).toBe(200); // leaving every category: the place stands
    expect(await placeOf()).toBe("2026-12-12T12:00:00.000Z");
    at("2026-12-12T15:00:00.000Z");
    expect((await put(inCat("cat-a"))).status).toBe(200); // entering a category again: a new place, from now
    expect(await placeOf()).toBe("2026-12-12T15:00:00.000Z");
  });

  it("an address changed in an edit is asked again: a draft waits for Send, a sent offer is asked at once and waits for the press", async () => {
    const holdersAt = (email: string) => bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Partner", email }] });
    const made = await call("POST", "/api/crowdpool/village/seats/offers", { user: "u-wren", body: holdersAt("partner@example.test") });
    const id = made.body.offer.id as string;
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: holdersAt("elsewhere@example.test") })).status).toBe(200);
    const asked = () => events.filter((e) => e.kind === "holder-confirm-requested" && e.offerId === id).map((e: any) => e.email);
    expect(asked()).toEqual([]);
    expect((await call("POST", `/api/crowdpool/offers/${id}/submit`, { user: "u-wren" })).status).toBe(200);
    expect(asked()).toEqual(["elsewhere@example.test"]);
    await confirmHolders(id);
    // The same address keeps its confirmation through an edit, and nobody is asked again.
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: holdersAt("elsewhere@example.test") })).status).toBe(200);
    expect(asked()).toEqual(["elsewhere@example.test"]);
    // Before shortlisting a sent offer may take a new address: it is asked at once, and no steward moves until it confirms.
    expect((await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: holdersAt("third@example.test") })).status).toBe(200);
    expect(asked()).toEqual(["elsewhere@example.test", "third@example.test"]);
    expect((await steward("shortlisted", id)).body).toMatchObject({ error: "HOLDER_UNVERIFIED", holders: ["h2"] });
    await confirmHolders(id);
    expect((await steward("shortlisted", id)).status).toBe(200);
  });

  it("the confirmation links one maker's saves send are bounded", async () => {
    const id = await sent("seats", { user: "u-wren" }, bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "P", email: "p0@example.test" }] }), { confirm: false });
    for (let n = 1; n <= HOLDER_ASKS_PER_HOUR + 5; n++) {
      await call("PUT", `/api/crowdpool/offers/${id}`, { user: "u-wren", body: bodyOf([roleIn()], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "P", email: `p${n}@example.test` }] }) });
    }
    expect(events.filter((e) => e.kind === "holder-confirm-requested" && e.offerId === id)).toHaveLength(HOLDER_ASKS_PER_HOUR);
  });

  it("an offer that ends, or whose lot moves, frees its lease exactly once", async () => {
    const id = await sent("lots", { user: "u-wren" }, bodyOf([roleIn()], { place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1", "a2"] } }));
    await steward("shortlisted", id, { lotId: "a1" });
    const lease = (n: string, lot: string) => pool.query("INSERT INTO `crowdpool_lot_leases` (`id`, `campaign_id`, `lot_id`, `offer_id`, `user_id`, `units`, `holds`) VALUES (?, ?, ?, ?, 'u-wren', 100, 1)", [n, ids.lots, lot, id]); // module-review-ok: fixture SQL, FLOW writes leases
    await lease("cl-a1", "a1");
    // The steward moves the lot: the lease on the old lot ends, nothing else.
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/lot`, { user: "u-steward", body: { lotId: "a2" } })).status).toBe(200);
    expect(ended).toEqual(["cl-a1"]);
    await lease("cl-a2", "a2");
    expect((await call("POST", `/api/crowdpool/offers/${id}/withdraw`, { user: "u-wren" })).status).toBe(200);
    expect(ended).toEqual(["cl-a1", "cl-a2"]);
    expect((await call("POST", `/api/crowdpool/offers/${id}/withdraw`, { user: "u-wren" })).status).toBe(409);
    expect(ended).toEqual(["cl-a1", "cl-a2"]);
  });

  it("R45: the public read is live, the same moment as the room's, and says the village's today", async () => {
    await sent("seats", { user: "u-wren" }, bodyOf([roleIn()]));
    const before = await call("GET", "/api/crowdpool/village/seats");
    expect(before.body.tally.offered.offers).toBe(1);
    expect(before.body.today).toBe(TODAY);
    await sent("seats", { user: "u-ana" }, bodyOf([roleIn()]));
    expect((await call("GET", "/api/crowdpool/village/seats")).body.tally.offered.offers).toBe(2);
    const board = await call("GET", `/api/admin/crowdpool/campaigns/${ids.seats}/board`, { user: "u-steward" });
    expect(board.body.tally.offered.offers).toBe(2);
    todayOverride = TODAY_NEXT;
    try {
      expect((await call("GET", "/api/crowdpool/village/seats")).body.today).toBe(TODAY_NEXT);
    } finally {
      todayOverride = null;
    }
  });

  it("a name shows only with its person's tick, and leaves the public page the moment they untick it", async () => {
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn()]));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: await yesTo(id, v1) })).status).toBe(200);
    expect((await call("PUT", `/api/crowdpool/offers/${id}/show-name`, { user: "u-wren", body: { show: true, displayName: "Wren H." } })).status).toBe(200);
    expect((await call("GET", "/api/crowdpool/village/seats")).body.cofounders.named.map((n: any) => n.displayName)).toEqual(["Wren H."]);
    expect((await call("PUT", `/api/crowdpool/offers/${id}/show-name`, { user: "u-wren", body: { show: false } })).status).toBe(200);
    const gone = await call("GET", "/api/crowdpool/village/seats");
    expect(gone.body.cofounders.named).toEqual([]);
    expect(JSON.stringify(gone.body)).not.toContain("Wren H.");
  });
});
