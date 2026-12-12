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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { adminGateWasConsulted, markAdminGate } from "../lib/adminGate";
import { apiBehindEntrance } from "../../shared/entrance";
import { acceptAll, checkOffer, type CampaignSettings, type Offer, type OfferPart } from "../../shared/crowdpool";
import { lotSettings, settings as seatSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import { addAgreementVersion, campaignById, insertCampaign, recordApprovals, replaceLotTable, updateCampaign, type CampaignWrite } from "../repos/crowdpool";
import { offerById, offersOfCampaign } from "../repos/crowdpoolOffers";
import { register as registerVillage, roleCardsFrom, type RoleCardTerms } from "./crowdpoolVillage";
import { register as registerAdmin } from "./crowdpoolAdmin";
import { onCrowdpoolEvent, type CrowdpoolEvent } from "./crowdpoolEvents";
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
  "u-wren": { id: "u-wren", name: "Wren Halloway", email: "Wren@Example.test", role: "member" },
  "u-ana": { id: "u-ana", name: "Anabel Quintero", email: "anabel@example.test", role: "member" },
  "u-bo": { id: "u-bo", name: "Bo Ruiz", email: "bo@example.test", role: "member" },
  "u-steward": { id: "u-steward", name: "Sam Steward", email: "sam@example.test", role: "member" },
  "u-other": { id: "u-other", name: "Other Steward", email: "other@example.test", role: "member" },
};
let holders = new Set<string>();
let clock = new Date("2026-12-12T15:00:00.000Z");
const TODAY = "2026-12-12";

interface Call {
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
  const out: { status: number; body: any; gated: boolean } = { status: 200, body: undefined, gated: false };
  const res: any = {
    status(c: number) {
      out.status = c;
      return res;
    },
    json(b: any) {
      out.body = JSON.parse(JSON.stringify(b));
      return res;
    },
  };
  const req: any = { user: o.user ? USERS[o.user] : null, visitorKey: o.visitor ?? null, params, body: o.body ?? {}, query: o.query ?? {}, headers: {} };
  await r.h(req, res);
  out.gated = adminGateWasConsulted(req);
  return out;
}

/** The role cards the routes copy from: a priced card with a least commitment of 30, and an unpriced one. */
const CARDS: Record<string, RoleCardTerms> = {
  "role-a": { band: { amount: 3000, currency: "EUR", per: "month" }, commitmentMin: 30 },
  "role-b": { band: null, commitmentMin: null },
};
const tagged: Array<{ offerId: string; partId: string }> = [];
const failTagging = new Set<string>();

// What a co-founder's browser sends.
const roleIn = (over: Record<string, unknown> = {}) => ({ id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 5, ...over });
const cashIn = (minor: number, over: Record<string, unknown> = {}) => ({ id: "c1", kind: "cash", amountMinor: minor, years: 1, ...over });
const goodsIn = (minor: number, over: Record<string, unknown> = {}) => ({ id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: minor, years: 1, ...over });
const bodyOf = (parts: unknown[], over: Record<string, unknown> = {}) => ({ seatKind: "person", holders: [{ ref: "self", name: "Wren" }], place: { kind: "seat" }, parts, ...over });

/** The same body as the contract reads it: the card's band copied in, holders by ref. */
function asOffer(body: any): Pick<Offer, "seatKind" | "holders" | "place" | "parts"> {
  const parts: OfferPart[] = body.parts.map((p: any) => (p.kind === "role" ? { ...p, needId: p.needId ?? null, band: CARDS[p.roleId]?.band ?? null, commitmentMin: CARDS[p.roleId]?.commitmentMin ?? null } : { ...p, needId: p.needId ?? null }));
  const place = body.place.kind === "lot" ? { ...body.place, preferredLotIds: body.place.preferredLotIds ?? [], assignedLotId: null } : body.place;
  return { seatKind: body.seatKind, holders: body.holders.map((h: any) => ({ ref: h.ref })), place, parts };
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
  const ids: Record<string, string> = {};
  const events: CrowdpoolEvent[] = [];

  async function campaign(slug: string, s: CampaignSettings, over: Partial<CampaignWrite> = {}) {
    const id = await insertCampaign(pool, writeOf(s, slug, over), "u-steward");
    if (s.mode === "lots") await replaceLotTable(pool, id, s.categories, s.lots.map((l) => ({ ...l, source: "hand" as const, confirmed: true })), "u-steward");
    if (s.approvals) await recordApprovals(pool, id, s.approvals.recordedBy, s.approvals.note, new Date(s.approvals.recordedAt));
    ids[slug] = id;
    return id;
  }

  /** Makes, sends and answers an offer for a maker, returning its id. */
  async function sent(slug: string, maker: Call, body: unknown) {
    const made = await call("POST", `/api/crowdpool/village/${slug}/offers`, { ...maker, body });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const s = await call("POST", `/api/crowdpool/offers/${made.body.offer.id}/submit`, maker);
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    return made.body.offer.id as string;
  }
  const steward = (to: string, offerId: string, extra: Record<string, unknown> = {}) =>
    call("POST", `/api/admin/crowdpool/offers/${offerId}/move`, { user: "u-steward", body: { to, ...extra } });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const common = {
      getPool: () => pool,
      authedUser: async (req: any) => req.user ?? null,
      today: () => TODAY,
      now: () => clock,
    };
    registerVillage(app, {
      ...common,
      verifiedAddress: async (req: any) => req.visitorKey ?? null,
      overLimit: async () => false,
      instanceId: () => "inst-test",
      villageName: () => "A test village",
      origin: () => "https://village.example.test",
      roleCards: async (roleIds) => new Map(roleIds.filter((r) => CARDS[r]).map((r) => [r, CARDS[r]])),
      createTaggedApplication: async ({ offer, part }) => {
        if (failTagging.has(part.id)) throw new Error("the roles seam is down");
        tagged.push({ offerId: offer.offer.id, partId: part.id });
        return { applicationId: `sa-${part.id}` };
      },
    });
    registerAdmin(app, {
      ...common,
      guardCapability: async (req: any, res: any, cap: string) => {
        markAdminGate(req);
        if (cap === "crowdpool.manage" && req.user && holders.has(req.user.id)) return true;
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
    for (const t of ["crowdpool_campaigns", "crowdpool_lot_categories", "crowdpool_lots", "crowdpool_interest", "crowdpool_offers", "crowdpool_offer_holders", "crowdpool_offer_parts", "crowdpool_offer_events", "crowdpool_agreements", "crowdpool_needs", "crowdpool_approvals", "crowdpool_acknowledgements"]) {
      await pool.query(`DELETE FROM \`${t}\``); // module-review-ok: fixture SQL empties the scratch schema's crowdpool tables
    }
    holders = new Set(["u-steward", "u-other"]);
    clock = new Date("2026-12-12T15:00:00.000Z");
    tagged.length = 0;
    failTagging.clear();
    events.length = 0;
    await campaign("seats", seatSettings());
    await campaign("lots", lotSettings());
  });

  // ── ENGINE-3 ──────────────────────────────────────────────────────────────

  it("the campaign read and every co-founder read sit behind the visitor gate", () => {
    for (const p of ["/api/crowdpool/village/seats", "/api/crowdpool/village/seats/agreement", "/api/crowdpool/village/seats/mine", "/api/crowdpool/offers/co-1", "/api/crowdpool/status/abcdefghijklmnopqrstuvwxyz"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
    }
  });

  it("the read carries no name, address or per-offer figure, and below the floor no total", async () => {
    const UNIQUE = 1_234_567;
    const id = await sent("seats", { visitor: "wren@example.test" }, bodyOf([roleIn(), cashIn(UNIQUE)], { holders: [{ ref: "self", name: "Wren Halloway" }, { ref: "h2", name: "Partner Name" }] }));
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

  // ── ENGINE-6b ─────────────────────────────────────────────────────────────

  async function acceptedOffer(maker: Call, body: unknown) {
    const id = await sent("seats", maker, body);
    await steward("waitlisted", id, { reason: "waiting" });
    expect((await call("POST", `/api/admin/crowdpool/offers/${id}/offer-place`, { user: "u-steward" })).status).toBe(200);
    return id;
  }

  it("confirming records the agreement by version, makes one tagged application per role, and a second confirm is a no-op", async () => {
    const id = await acceptedOffer({ user: "u-wren" }, bodyOf([roleIn({ id: "r1" }), roleIn({ id: "r2", holderRef: "h2", commitmentPct: 30, years: 2 })], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2", name: "Partner" }] }));
    expect((await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: {} })).body.error).toBe("NO_AGREEMENT");
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    const stale = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: "0".repeat(64) } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("AGREEMENT_CHANGED");
    const ok = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: v1.contentHash } });
    expect(ok.status).toBe(200);
    const rec = (await offerById(pool, id))!;
    expect(rec.offer.state).toBe("confirmed");
    expect([rec.agreementTextId, rec.agreementTextHash]).toEqual([v1.id, v1.contentHash]);
    expect(tagged).toEqual([{ offerId: id, partId: "r1" }, { offerId: id, partId: "r2" }]);
    expect(rec.partLinks.r1.applicationId).toBe("sa-r1");
    const again = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-wren", body: { agreementId: v1.id, agreementHash: v1.contentHash } });
    expect(again.status).toBe(200);
    expect(again.body.already).toBe(true);
    expect(tagged).toHaveLength(2);
    // After confirming, the person no longer withdraws on their own (REC-26).
    const w = await call("POST", `/api/crowdpool/offers/${id}/withdraw`, { user: "u-wren" });
    expect(w.status).toBe(409);
    expect(w.body.code).toBe("NOT_YOURS");
  });

  it("a role whose application could not be made is made on the next press, and a made one never twice", async () => {
    const id = await acceptedOffer({ user: "u-bo" }, bodyOf([roleIn({ id: "r1" }), roleIn({ id: "r2", holderRef: "h2", commitmentPct: 30, years: 2 })], { seatKind: "household", holders: [{ ref: "self" }, { ref: "h2" }] }));
    const v1 = await addAgreementVersion(pool, ids.seats, "Co-founder agreement", "The words.", "u-steward");
    failTagging.add("r2");
    const first = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-bo", body: { agreementId: v1.id, agreementHash: v1.contentHash } });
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
    const late = await call("POST", `/api/crowdpool/offers/${id}/confirm`, { user: "u-ana", body: { agreementId: v1.id, agreementHash: v1.contentHash } });
    expect(late.status).toBe(409);
    expect(late.body.error).toBe("WINDOW_PASSED");
    expect((await offerById(pool, id))!.offer.state).toBe("accepted");
  });

  // ── The role cards the server copies from ─────────────────────────────────

  it("a role is offered only from a listed, open card, with its band and least commitment", async () => {
    await createOrgRole(pool, { id: "r-host", name: "Host", seats: 1 });
    await createOrgRole(pool, { id: "r-hidden", name: "Hidden", seats: 1 });
    await pool.query("UPDATE `org_roles` SET `commitment_min` = 40 WHERE `id` = 'r-host'"); // module-review-ok: fixture SQL sets the card's least commitment
    await pool.query("UPDATE `org_roles` SET `listed` = 0 WHERE `id` = 'r-hidden'"); // module-review-ok: fixture SQL hides a card
    const band = { amount: 2500, currency: "EUR", per: "month" as const };
    await saveSections(pool, "r-host", { ...EMPTY_SECTIONS, payCeiling: band }, "u-steward");
    const cards = await roleCardsFrom(() => pool)(["r-host", "r-hidden", "r-none"]);
    expect(Array.from(cards.keys())).toEqual(["r-host"]);
    expect(cards.get("r-host")).toEqual({ band, commitmentMin: 40 });
  });
});
