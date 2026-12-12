/**
 * THE VILLAGE'S OWN CROWDPOOL: THE CO-FOUNDER'S ROUTES (crowdpool lane ENGINE, tasks ENGINE-3 to
 * ENGINE-6b). The steward's routes are server/routes/crowdpoolAdmin.ts; the share document is
 * lane FLOW's server/routes/crowdpoolShare.ts.
 *
 *   GET  /api/crowdpool/village/:slug                 the campaign as the public may read it
 *   GET  /api/crowdpool/village/:slug/agreement       the co-founder agreement in force
 *   GET  /api/crowdpool/village/:slug/mine            the reader's own offers here
 *   POST /api/crowdpool/village/:slug/interest        tell me when offers open (REC-03)
 *   POST /api/crowdpool/village/:slug/offers          start an offer, as a draft
 *   GET  /api/crowdpool/offers/:id                    my offer, with its checks and log
 *   PUT  /api/crowdpool/offers/:id                    change it in place, until shortlisted
 *   POST /api/crowdpool/offers/:id/submit             send it: `checkOffer` must pass
 *   POST /api/crowdpool/offers/:id/withdraw           until I confirm (REC-26)
 *   POST /api/crowdpool/offers/:id/add-ons            a part after acceptance (REC-18)
 *   POST /api/crowdpool/offers/:id/confirm            accept the co-founder agreement (Q20)
 *   PUT  /api/crowdpool/offers/:id/show-name          my tick to be named (R15)
 *   GET  /api/crowdpool/status/:token                 my offer by its private link (REC-25)
 *
 * ── WHO ──────────────────────────────────────────────────────────────────
 * Every path is under `/api/crowdpool`, so `requireModule("crowdpool")` covers it: 404 while the
 * module is off. A READ also passes the village's visitor gate (server/lib/entrance.ts): no path
 * here is in `OPEN_APIS`, so while `entrance.required` is on a stranger is refused 401 before a
 * handler runs (R29 item 6, X1: the gate stays; strangers read the ask on the hub). A WRITE asks
 * who is writing itself: a signed-in member, or a Portal visitor by the address they PROVED with a
 * code (`verifiedAddress`, the entrance's own reader). Anybody else is refused 401. An offer
 * belongs to the account or the proved address that made it, and to nobody else.
 *
 * ── THE RULES ARE THE CONTRACT'S ─────────────────────────────────────────
 * Every rule is the contract's own function, run on what is STORED: `checkOffer` on the offer read
 * back from the database, `canMove` for every move, `canEditCore` for an edit, `lapseDue` before a
 * confirmation. So the refusal codes a person sees here are `checkOffer`'s codes for the same
 * body, and the member page, which runs the same function before Send, cannot disagree with the
 * server (REC-22).
 *
 * WHAT A BODY MAY CARRY. A role's band and minimum commitment are COPIED OFF THE ROLE CARD here,
 * never taken from the request, so nobody raises their own offer by sending a bigger band. Agreed
 * values, delivered figures, an add-on's answer and an assigned lot are a steward's or the
 * server's; a body that carries them has them dropped. A holder named `self` is the maker; no
 * body can name another member's account.
 *
 * ── PRIVATE ──────────────────────────────────────────────────────────────
 * The public read is `buildShareDoc`'s output (shared/crowdpool/share.ts), the same projection the
 * hub receives: floored totals, counts, confirmed names only by their own tick, no cash need, no
 * per-offer figure, no address. The maker's own reads carry their own offer and nothing of anybody
 * else's. Answers are CODES (`CrowdpoolRouteCode` below, and the contract's `RefusalCode`); the
 * client words them.
 */
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import {
  buildShareDoc,
  canEditCore,
  canMove,
  checkOffer,
  GOODS_MODES,
  inTier,
  lapseDue,
  needFill,
  partCounts,
  PART_KINDS,
  publishableName,
  PREFERRED_LOTS_MAX,
  SEAT_KINDS,
  takesOffersOn,
  tallyOf,
  toTallyRow,
  type CampaignNeed,
  type OfferPart,
  type OfferPlace,
  type RolePart,
  type ShareDocShared,
} from "../../shared/crowdpool";
import { emailKeyOf } from "../../shared/comms/address";
import type { Capability } from "../../shared/capabilities";
import { todayIn } from "../../shared/canvasSeason";
import { listOrgRoles } from "../lib/orgChart";
import { sectionsForMany } from "../lib/roleCardSections";
import { register as registerAdmin } from "./crowdpoolAdmin";
import { emitCrowdpoolEvent } from "./crowdpoolEvents";
import type { PayCeiling } from "../../shared/roleCardSections";
import {
  addInterest,
  campaignById,
  campaignBySlug,
  currentAgreement,
  needsOf,
  type CampaignRecord,
} from "../repos/crowdpool";
import {
  addOnPart,
  appendOfferEvent,
  insertOffer,
  linkPartApplication,
  moveOffer,
  offerById,
  offerByStatusToken,
  offerEvents,
  offersByMaker,
  offersOfCampaign,
  replaceOfferBody,
  setShowName,
  setStatusTokenHash,
  statusTokenHash,
  type OfferBody,
  type OfferRecord,
  type StoredHolder,
} from "../repos/crowdpoolOffers";

/** The codes these routes answer with, beside the contract's own `RefusalCode`s. The client words each one. */
export const CROWDPOOL_ROUTE_CODES = [
  "SIGN_IN_FIRST",
  "NO_CAMPAIGN",
  "NOT_TAKING_OFFERS",
  "NOT_YOURS",
  "NO_OFFER",
  "BAD_BODY",
  "UNKNOWN_ROLE",
  "NOT_EDITABLE",
  "OFFER_REFUSED",
  "NOT_A_MOVE",
  "TOO_MANY_OFFERS",
  "SLOW_DOWN",
  "NO_AGREEMENT",
  "AGREEMENT_CHANGED",
  "WINDOW_PASSED",
  "NAME_NOT_PUBLISHABLE",
] as const;
export type CrowdpoolRouteCode = (typeof CROWDPOOL_ROUTE_CODES)[number];

/** The words every crowdpool surface carries when the village has written none of its own (R16, spec section 10). */
export const PLATFORM_DISCLAIMER =
  "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route.";

/** The most live offers one maker keeps in one campaign (a household wanting more places makes more offers, spec S15). */
export const LIVE_OFFERS_MAX = 5;
const PARTS_MAX = 30;
const HOLDERS_MAX = 12;
const INSTALMENTS_MAX = 120;
const SELF = "self";

export interface RoleCardTerms {
  band: PayCeiling | null;
  commitmentMin: number | null;
}

/** What ROLES' `createTaggedApplication` hands back (R3): the tagged seat application or open role proposal. */
export interface TaggedApplication {
  applicationId?: string | null;
  openProposalId?: string | null;
}

export interface CrowdpoolVillageDeps {
  getPool(): Pool;
  authedUser(req: Request): Promise<any | null>;
  /** The address this device PROVED with a code, as its key, or null (server/routes/entrance.ts). */
  verifiedAddress(req: Request): Promise<string | null>;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  /** Today in the village's own zone, YYYY-MM-DD. */
  today(): string;
  now(): Date;
  instanceId(): string;
  villageName(): string;
  /** The village's public origin, for the share projection's join link. */
  origin(): string;
  /** The listed role cards these ids name, with the band and least commitment an offer copies (R3, R8). */
  roleCards(roleIds: readonly string[]): Promise<Map<string, RoleCardTerms>>;
  /**
   * ROLES' seam (R3): a confirmed role becomes a seat application, or for a person with no account an
   * open role proposal, tagged `crowdpooling`, through the existing application process. Absent until
   * lane ROLES pushes it: the role is then left waiting and the log says so.
   */
  createTaggedApplication?(input: { campaign: CampaignRecord; offer: OfferRecord; part: RolePart }): Promise<TaggedApplication | null>;
}

// ── Who is asking ───────────────────────────────────────────────────────────

export interface Maker {
  userId: string | null;
  emailKey: string | null;
}

/** A member, or a Portal visitor by the address they proved. Null for everybody else. */
export async function makerOf(deps: Pick<CrowdpoolVillageDeps, "authedUser" | "verifiedAddress">, req: Request): Promise<Maker | null> {
  const user = await deps.authedUser(req);
  if (user && user.id) return { userId: String(user.id), emailKey: typeof user.email === "string" && user.email ? emailKeyOf(user.email) : null };
  const key = await deps.verifiedAddress(req);
  return key ? { userId: null, emailKey: key } : null;
}

/** Whether this offer was made by this maker: by the same account, or the same proved address. */
export function owns(maker: Maker, rec: Pick<OfferRecord, "userId" | "emailKey">): boolean {
  if (maker.userId && rec.userId && maker.userId === rec.userId) return true;
  if (maker.emailKey && rec.emailKey && maker.emailKey === rec.emailKey) return true;
  return false;
}

// ── Reading an untrusted body into an offer ─────────────────────────────────

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const REF = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** One line of words, trimmed and cut to `max`; null when blank; `false` when it is not words at all. */
const text = (v: unknown, max: number): string | null | false => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return false;
  const t = v.replace(/\s+/g, " ").trim();
  return t === "" ? null : t.slice(0, max);
};
/** A number with at most two decimals, inside [min, max]. */
const twoPlaces = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max && Math.abs(Math.round(v * 100) - v * 100) < 1e-9 ? v : null;
const whole = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);

export type BodyResult = { ok: true; body: OfferBody } | { ok: false; code: "BAD_BODY" | "UNKNOWN_ROLE"; field: string };

/**
 * Turns a request body into an offer the store can hold, or refuses it by the field that is wrong.
 * Shape only: whether the offer MEETS the rules is `checkOffer`'s answer, read on what is stored. A
 * role's band and minimum are copied off its card; a value only a steward or the server writes is
 * dropped. A body this cannot represent (an unknown part kind, a part with no years) is BAD_BODY,
 * which `checkOffer` would read as BAD_PART for the same body.
 */
export async function readOfferBody(raw: unknown, maker: Maker, cards: CrowdpoolVillageDeps["roleCards"]): Promise<BodyResult> {
  const bad = (field: string): BodyResult => ({ ok: false, code: "BAD_BODY", field });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad("body");
  const b = raw as Record<string, any>;
  if (!(SEAT_KINDS as readonly string[]).includes(b.seatKind)) return bad("seatKind");

  if (!Array.isArray(b.holders) || b.holders.length > HOLDERS_MAX) return bad("holders");
  const holders: StoredHolder[] = [];
  for (const h of b.holders) {
    if (!h || typeof h !== "object" || typeof h.ref !== "string" || !REF.test(h.ref)) return bad("holders");
    if (holders.some((x) => x.ref === h.ref)) return bad("holders");
    const name = text(h.name, 120);
    if (name === false) return bad("holders");
    holders.push({ ref: h.ref, userId: h.ref === SELF ? maker.userId : null, name });
  }

  let place: OfferPlace;
  const p = b.place;
  if (!p || typeof p !== "object") return bad("place");
  if (p.kind === "lot") {
    if (typeof p.categoryId !== "string" || !REF.test(p.categoryId)) return bad("place");
    const pref = p.preferredLotIds ?? [];
    // Up to the contract's most and two more, so `checkOffer` is the one that refuses a fourth.
    if (!Array.isArray(pref) || pref.length > PREFERRED_LOTS_MAX + 2 || pref.some((id: unknown) => typeof id !== "string" || !REF.test(id))) return bad("place");
    place = { kind: "lot", categoryId: p.categoryId, preferredLotIds: [...pref], assignedLotId: null };
  } else if (p.kind === "seat" || p.kind === "none") {
    place = { kind: p.kind };
  } else {
    return bad("place");
  }

  if (!Array.isArray(b.parts) || b.parts.length > PARTS_MAX) return bad("parts");
  const parts: OfferPart[] = [];
  const roleIds = new Set<string>();
  for (const q of b.parts) {
    if (!q || typeof q !== "object" || typeof q.id !== "string" || !ID.test(q.id) || parts.some((x) => x.id === q.id)) return bad("parts");
    if (!(PART_KINDS as readonly string[]).includes(q.kind)) return bad(`parts.${q.id}.kind`);
    const years = twoPlaces(q.years, 0.01, 99);
    if (years === null) return bad(`parts.${q.id}.years`);
    const needId = q.needId === undefined || q.needId === null ? null : typeof q.needId === "string" && ID.test(q.needId) ? q.needId : undefined;
    if (needId === undefined) return bad(`parts.${q.id}.needId`);
    const base = { id: q.id, years, needId };
    if (q.kind === "role") {
      if (typeof q.roleId !== "string" || !REF.test(q.roleId)) return bad(`parts.${q.id}.roleId`);
      if (typeof q.holderRef !== "string" || !REF.test(q.holderRef)) return bad(`parts.${q.id}.holderRef`);
      const pct = q.commitmentPct;
      if (!(typeof pct === "number" && Number.isInteger(pct) && pct >= 0 && pct <= 100)) return bad(`parts.${q.id}.commitmentPct`);
      roleIds.add(q.roleId);
      parts.push({ ...base, kind: "role", roleId: q.roleId, holderRef: q.holderRef, commitmentPct: pct, band: null, commitmentMin: null });
    } else if (q.kind === "cash") {
      const amount = whole(q.amountMinor);
      if (amount === null) return bad(`parts.${q.id}.amountMinor`);
      let instalments: Array<{ dueOn: string; amountMinor: number }> | undefined;
      if (q.instalments !== undefined && q.instalments !== null) {
        if (!Array.isArray(q.instalments) || q.instalments.length > INSTALMENTS_MAX) return bad(`parts.${q.id}.instalments`);
        instalments = [];
        for (const i of q.instalments) {
          if (!i || typeof i.dueOn !== "string" || !DAY.test(i.dueOn) || whole(i.amountMinor) === null) return bad(`parts.${q.id}.instalments`);
          instalments.push({ dueOn: i.dueOn, amountMinor: i.amountMinor });
        }
      }
      parts.push({ ...base, kind: "cash", amountMinor: amount, ...(instalments ? { instalments } : {}) });
    } else {
      if (!(GOODS_MODES as readonly string[]).includes(q.mode)) return bad(`parts.${q.id}.mode`);
      const quantity = twoPlaces(q.quantity, 0, 1e11);
      const stated = whole(q.statedValueMinor);
      const unit = text(q.unit, 40);
      if (quantity === null) return bad(`parts.${q.id}.quantity`);
      if (stated === null) return bad(`parts.${q.id}.statedValueMinor`);
      if (unit === false) return bad(`parts.${q.id}.unit`);
      parts.push({ ...base, kind: q.kind, mode: q.mode, quantity, unit: unit ?? "", statedValueMinor: stated });
    }
  }

  if (roleIds.size > 0) {
    const found = await cards(Array.from(roleIds));
    for (const part of parts) {
      if (part.kind !== "role") continue;
      const card = found.get(part.roleId);
      if (!card) return { ok: false, code: "UNKNOWN_ROLE", field: `parts.${part.id}.roleId` };
      part.band = card.band ? { ...card.band } : null;
      part.commitmentMin = card.commitmentMin;
    }
  }
  return { ok: true, body: { seatKind: b.seatKind, holders, place, parts } };
}

// ── What the public reads ───────────────────────────────────────────────────

/**
 * The campaign as anybody past the gate may read it: the share projection (`buildShareDoc`), with
 * the village's own words beside it. The same function builds what the hub receives, so the two
 * surfaces never disagree and neither carries a per-offer figure or an address.
 */
export async function publicCampaignView(pool: Pool, campaign: CampaignRecord, ctx: { instanceId: string; villageName: string; origin: string; today: string; now: Date }): Promise<{ share: ShareDocShared; takesOffers: boolean }> {
  const offers = await offersOfCampaign(pool, campaign.id, { withDrafts: false });
  const stored = await needsOf(pool, campaign.id);
  const needs: CampaignNeed[] = stored.map(({ unit: _u, dueOn: _d, ...n }) => n);
  const tally = tallyOf(offers.map((o) => toTallyRow(o.offer, campaign.settings, campaign.table)));
  const share = buildShareDoc({
    instanceId: ctx.instanceId,
    village: { name: ctx.villageName, origin: ctx.origin },
    campaign: { id: campaign.id, slug: campaign.slug, title: campaign.title, summary: campaign.summary ?? "", status: campaign.status === "draft" ? "open" : campaign.status },
    settings: campaign.settings,
    tally,
    needs,
    fills: needFill(needs, offers.map((o) => o.offer), campaign.settings.publicBasis),
    cofounders: offers.map((o) => ({ displayName: o.displayName ?? "", seatKind: o.offer.seatKind, showName: o.showName, confirmed: inTier(o.offer.state, "confirmed") })),
    disclaimer: { text: campaign.disclaimer ?? PLATFORM_DISCLAIMER, investorUrl: campaign.investorUrl },
    generatedAt: ctx.now.toISOString(),
  });
  return { share, takesOffers: campaign.status === "open" && takesOffersOn(campaign.settings, ctx.today) };
}

/** An offer as its maker reads it: the offer, the contract's answer on it, and its log. */
async function makerView(pool: Pool, campaign: CampaignRecord, rec: OfferRecord) {
  const check = checkOffer(rec.offer, campaign.settings, campaign.table);
  return {
    offer: rec.offer,
    holders: rec.holders.map((h) => ({ ref: h.ref, name: h.name, self: h.userId !== null && h.userId === rec.userId })),
    campaign: { id: campaign.id, slug: campaign.slug, title: campaign.title },
    check,
    state: {
      reason: rec.stateReason,
      alternative: rec.stateAlternative,
      waitlistPosition: rec.waitlistPosition,
      submittedAt: rec.submittedAt,
      acceptedAt: rec.acceptedAt,
      confirmedAt: rec.confirmedAt,
      confirmWindowDays: campaign.settings.confirmWindowDays,
      editable: canEditCore(rec.offer.state),
    },
    showName: rec.showName,
    displayName: rec.displayName,
    agreement: rec.agreementTextId ? { id: rec.agreementTextId, hash: rec.agreementTextHash } : null,
    log: (await offerEvents(pool, rec.offer.id)).map(({ id: _i, offerId: _o, ...e }) => e),
  };
}

// ── The routes ──────────────────────────────────────────────────────────────

export function register(app: Express, deps: CrowdpoolVillageDeps): void {
  const pool = () => deps.getPool();
  const no = (res: Response, status: number, code: CrowdpoolRouteCode, extra: Record<string, unknown> = {}) => res.status(status).json({ error: code, ...extra });

  /** The maker, or the refusal is sent and null comes back. */
  async function needMaker(req: Request, res: Response): Promise<Maker | null> {
    const m = await makerOf(deps, req);
    if (!m) res.status(401).json({ error: "SIGN_IN_FIRST" satisfies CrowdpoolRouteCode });
    return m;
  }

  /** The maker's own offer and its campaign, or the refusal is sent. The same answer for absent and not yours. */
  async function ownOffer(req: Request, res: Response): Promise<{ maker: Maker; rec: OfferRecord; campaign: CampaignRecord } | null> {
    const maker = await makerOf(deps, req);
    if (!maker) {
      res.status(401).json({ error: "SIGN_IN_FIRST" satisfies CrowdpoolRouteCode });
      return null;
    }
    const rec = await offerById(pool(), String(req.params.id ?? ""));
    if (!rec || !owns(maker, rec)) {
      no(res, 404, "NO_OFFER");
      return null;
    }
    const campaign = await campaignById(pool(), rec.offer.campaignId);
    if (!campaign) {
      no(res, 404, "NO_CAMPAIGN");
      return null;
    }
    return { maker, rec, campaign };
  }

  async function bySlug(req: Request, res: Response): Promise<CampaignRecord | null> {
    const slug = String(req.params.slug ?? "");
    const campaign = /^[a-z0-9-]{1,80}$/.test(slug) ? await campaignBySlug(pool(), slug) : null;
    // A draft campaign is the stewards' own until it opens: it reads as absent.
    if (!campaign || campaign.status === "draft") {
      no(res, 404, "NO_CAMPAIGN");
      return null;
    }
    return campaign;
  }

  const takingOffers = (c: CampaignRecord) => c.status === "open" && takesOffersOn(c.settings, deps.today());
  // ENGINE-3: the campaign read. Behind the visitor gate by not being in OPEN_APIS.
  app.get("/api/crowdpool/village/:slug", async (req, res) => {
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const view = await publicCampaignView(pool(), campaign, { instanceId: deps.instanceId(), villageName: deps.villageName(), origin: deps.origin(), today: deps.today(), now: deps.now() });
    const { share } = view;
    res.json({
      campaign: share.campaign,
      takesOffers: view.takesOffers,
      terms: { ...share.terms, minRoleYears: campaign.settings.minRoleYears, confirmWindowDays: campaign.settings.confirmWindowDays, answerWithinDays: campaign.answerWithinDays, extendedTo: campaign.settings.extendedTo },
      targets: share.targets,
      tally: share.tally,
      cashPerOpenPlace: share.cashPerOpenPlace,
      categories: share.categories,
      lots: share.lots,
      needs: share.needs,
      cofounders: share.cofounders,
      disclaimer: share.disclaimer,
      lotAssignment: { rule: campaign.settings.lotAssignment, criteria: campaign.settings.assignmentCriteria },
      generatedAt: share.generatedAt,
    });
  });

  app.get("/api/crowdpool/village/:slug/agreement", async (req, res) => {
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const a = await currentAgreement(pool(), campaign.id);
    if (!a) return no(res, 404, "NO_AGREEMENT");
    res.json({ agreement: { id: a.id, version: a.version, title: a.title, body: a.body, hash: a.contentHash } });
  });

  app.get("/api/crowdpool/village/:slug/mine", async (req, res) => {
    const maker = await needMaker(req, res);
    if (!maker) return;
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const mine = await offersByMaker(pool(), maker, campaign.id);
    res.json({ offers: await Promise.all(mine.map((o) => makerView(pool(), campaign, o))) });
  });

  // ENGINE-4: interest before offers open (REC-03). Only the asker's own address: no typed address,
  // so nobody can put a stranger on the list. The same answer whether the ask is new or a repeat.
  app.post("/api/crowdpool/village/:slug/interest", async (req, res) => {
    const maker = await needMaker(req, res);
    if (!maker) return;
    if (!maker.emailKey) return no(res, 400, "BAD_BODY", { field: "email" });
    if (await deps.overLimit(`crowdpool-interest:${maker.emailKey}`, 10, 60 * 60 * 1000)) return no(res, 429, "SLOW_DOWN");
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const categoryId = typeof req.body?.categoryId === "string" && campaign.settings.categories.some((c) => c.id === req.body.categoryId) ? req.body.categoryId : null;
    await addInterest(pool(), { campaignId: campaign.id, emailKey: maker.emailKey, userId: maker.userId, categoryId }, deps.now());
    res.json({ ok: true });
  });

  // ENGINE-5: an offer starts as a draft. A draft may fail its checks; the answer says which.
  app.post("/api/crowdpool/village/:slug/offers", async (req, res) => {
    const maker = await needMaker(req, res);
    if (!maker) return;
    if (await deps.overLimit(`crowdpool-offer:${maker.userId ?? maker.emailKey}`, 30, 60 * 60 * 1000)) return no(res, 429, "SLOW_DOWN");
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    if (!takingOffers(campaign)) return no(res, 409, "NOT_TAKING_OFFERS");
    const live = (await offersByMaker(pool(), maker, campaign.id)).filter((o) => !["withdrawn", "declined", "lapsed", "complete"].includes(o.offer.state));
    if (live.length >= LIVE_OFFERS_MAX) return no(res, 409, "TOO_MANY_OFFERS", { most: LIVE_OFFERS_MAX });
    const read = await readOfferBody(req.body, maker, deps.roleCards);
    if (!read.ok) return no(res, 400, read.code, { field: read.field });
    const id = await insertOffer(pool(), { campaignId: campaign.id, userId: maker.userId, emailKey: maker.emailKey, body: read.body }, deps.now());
    await appendOfferEvent(pool(), { offerId: id, kind: "created", toState: "draft", actorRole: "the person" }, deps.now());
    const rec = (await offerById(pool(), id))!;
    res.status(201).json(await makerView(pool(), campaign, rec));
  });

  app.get("/api/crowdpool/offers/:id", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    res.json(await makerView(pool(), own.campaign, own.rec));
  });

  // An edit in place, only while the offer may change (REC-18). Once sent, an edit that would fail
  // the checks is refused and nothing is written: a sent offer keeps passing.
  app.put("/api/crowdpool/offers/:id", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { maker, rec, campaign } = own;
    if (!canEditCore(rec.offer.state)) return no(res, 409, "NOT_EDITABLE", { state: rec.offer.state });
    const read = await readOfferBody(req.body, maker, deps.roleCards);
    if (!read.ok) return no(res, 400, read.code, { field: read.field });
    if (rec.offer.state !== "draft") {
      const check = checkOffer({ ...read.body, holders: read.body.holders.map((h) => ({ ref: h.ref })) }, campaign.settings, campaign.table);
      if (!check.ok) return no(res, 422, "OFFER_REFUSED", { codes: check.refusals.map((r) => r.code), check });
    }
    if (!(await replaceOfferBody(pool(), rec.offer.id, read.body, deps.now()))) return no(res, 409, "NOT_EDITABLE");
    await appendOfferEvent(pool(), { offerId: rec.offer.id, kind: "edited", actorRole: "the person" }, deps.now());
    res.json(await makerView(pool(), campaign, (await offerById(pool(), rec.offer.id))!));
  });

  // Sending: the contract's checks must pass on what is stored. The private status link is made here
  // and handed back once; only its hash is kept.
  app.post("/api/crowdpool/offers/:id/submit", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { rec, campaign } = own;
    const move = canMove(rec.offer.state, "submitted", "person");
    if (!move.ok) return no(res, 409, "NOT_A_MOVE", { code: move.code, state: rec.offer.state });
    if (!takingOffers(campaign)) return no(res, 409, "NOT_TAKING_OFFERS");
    const check = checkOffer(rec.offer, campaign.settings, campaign.table);
    if (!check.ok) return no(res, 422, "OFFER_REFUSED", { codes: check.refusals.map((r) => r.code), check });
    const now = deps.now();
    if (!(await moveOffer(pool(), rec.offer.id, rec.offer.state, "submitted", { submittedAt: now, committedAt: now, completedAt: now }, now))) {
      return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    }
    const token = crypto.randomBytes(24).toString("base64url");
    await setStatusTokenHash(pool(), rec.offer.id, statusTokenHash(token));
    await appendOfferEvent(pool(), { offerId: rec.offer.id, kind: "moved", fromState: rec.offer.state, toState: "submitted", actorRole: "the person" }, now);
    await emitCrowdpoolEvent({ kind: "offer-submitted", campaignId: campaign.id, offerId: rec.offer.id, statusToken: token });
    res.json({ ...(await makerView(pool(), campaign, (await offerById(pool(), rec.offer.id))!)), statusToken: token });
  });

  // One withdrawal rule (REC-26): the person withdraws on their own until they confirm.
  app.post("/api/crowdpool/offers/:id/withdraw", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { rec, campaign } = own;
    const move = canMove(rec.offer.state, "withdrawn", "person");
    if (!move.ok) return no(res, 409, "NOT_A_MOVE", { code: move.code, state: rec.offer.state });
    if (!(await moveOffer(pool(), rec.offer.id, rec.offer.state, "withdrawn", {}, deps.now()))) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    await appendOfferEvent(pool(), { offerId: rec.offer.id, kind: "moved", fromState: rec.offer.state, toState: "withdrawn", actorRole: "the person" }, deps.now());
    await emitCrowdpoolEvent({ kind: "offer-withdrawn", campaignId: campaign.id, offerId: rec.offer.id });
    res.json(await makerView(pool(), campaign, (await offerById(pool(), rec.offer.id))!));
  });

  // A part added after acceptance waits for its own answer and counts for nothing until then (REC-18).
  app.post("/api/crowdpool/offers/:id/add-ons", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { maker, rec, campaign } = own;
    if (!["accepted", "confirmed", "delivering"].includes(rec.offer.state)) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE", state: rec.offer.state });
    const read = await readOfferBody({ seatKind: rec.offer.seatKind, holders: rec.holders.map((h) => ({ ref: h.ref })), place: { kind: "none" }, parts: [req.body?.part] }, maker, deps.roleCards);
    if (!read.ok) return no(res, 400, read.code, { field: read.field });
    const part = read.body.parts[0];
    if (part.kind === "role" && !rec.holders.some((h) => h.ref === part.holderRef)) return no(res, 400, "BAD_BODY", { field: `parts.${part.id}.holderRef` });
    if (!(await addOnPart(pool(), rec.offer.id, part, deps.now()))) return no(res, 400, "BAD_BODY", { field: "part.id" });
    await appendOfferEvent(pool(), { offerId: rec.offer.id, partId: part.id, kind: "add-on", actorRole: "the person" }, deps.now());
    await emitCrowdpoolEvent({ kind: "add-on-sent", campaignId: campaign.id, offerId: rec.offer.id, partId: part.id });
    res.status(201).json(await makerView(pool(), campaign, (await offerById(pool(), rec.offer.id))!));
  });

  /**
   * Each counted role of a confirmed offer becomes an application tagged crowdpooling (R3), ONCE: a
   * role already linked to its application or open proposal is skipped. A role whose application
   * could not be made (ROLES' seam not wired yet, or it threw) is logged as waiting and is made on
   * the next confirm press, which is how a waiting role catches up.
   */
  async function tagRoles(campaign: CampaignRecord, offerId: string, now: Date): Promise<void> {
    const confirmed = await offerById(pool(), offerId);
    if (!confirmed) return;
    for (const part of confirmed.offer.parts) {
      if (part.kind !== "role" || !partCounts(part)) continue;
      const link = confirmed.partLinks[part.id];
      if (link?.applicationId || link?.openProposalId) continue;
      if (!deps.createTaggedApplication) {
        await appendOfferEvent(pool(), { offerId, partId: part.id, kind: "role-application-waiting", actorRole: "the village" }, now);
        continue;
      }
      try {
        const made = await deps.createTaggedApplication({ campaign, offer: confirmed, part });
        if (made && (made.applicationId || made.openProposalId)) {
          await linkPartApplication(pool(), offerId, part.id, made);
          await appendOfferEvent(pool(), { offerId, partId: part.id, kind: "role-application", actorRole: "the village" }, now);
        }
      } catch (e) {
        console.error(`[crowdpool] tagged application for ${offerId}/${part.id} failed: ${e instanceof Error ? e.message : String(e)}`);
        await appendOfferEvent(pool(), { offerId, partId: part.id, kind: "role-application-waiting", actorRole: "the village" }, now);
      }
    }
  }

  // ENGINE-6b: confirming is accepting the co-founder agreement by version (Q20), inside the window
  // (R12). Each counted role becomes an application tagged crowdpooling, once (R3). A second confirm
  // moves nothing; it only makes the applications of roles still waiting.
  app.post("/api/crowdpool/offers/:id/confirm", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { rec, campaign } = own;
    if (rec.offer.state === "confirmed" || rec.offer.state === "delivering" || rec.offer.state === "complete") {
      await tagRoles(campaign, rec.offer.id, deps.now());
      return res.json({ ...(await makerView(pool(), campaign, (await offerById(pool(), rec.offer.id))!)), already: true });
    }
    const move = canMove(rec.offer.state, "confirmed", "person");
    if (!move.ok) return no(res, 409, "NOT_A_MOVE", { code: move.code, state: rec.offer.state });
    const now = deps.now();
    if (rec.acceptedAt && lapseDue(new Date(rec.acceptedAt), campaign.settings.confirmWindowDays, now)) return no(res, 409, "WINDOW_PASSED");
    const agreement = await currentAgreement(pool(), campaign.id);
    if (!agreement) return no(res, 409, "NO_AGREEMENT");
    if (req.body?.agreementId !== agreement.id || req.body?.agreementHash !== agreement.contentHash) {
      return no(res, 409, "AGREEMENT_CHANGED", { agreement: { id: agreement.id, version: agreement.version, hash: agreement.contentHash } });
    }
    const moved = await moveOffer(pool(), rec.offer.id, "accepted", "confirmed", { confirmedAt: now, agreementTextId: agreement.id, agreementTextHash: agreement.contentHash }, now);
    if (!moved) {
      const again = await offerById(pool(), rec.offer.id);
      if (again && inTier(again.offer.state, "confirmed")) return res.json({ ...(await makerView(pool(), campaign, again)), already: true });
      return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    }
    await appendOfferEvent(pool(), { offerId: rec.offer.id, kind: "moved", fromState: "accepted", toState: "confirmed", actorRole: "the person", note: `agreement ${agreement.id}` }, now);
    await tagRoles(campaign, rec.offer.id, now);
    await emitCrowdpoolEvent({ kind: "offer-confirmed", campaignId: campaign.id, offerId: rec.offer.id });
    res.json(await makerView(pool(), campaign, (await offerById(pool(), rec.offer.id))!));
  });

  // R15: a person's own tick, unticked by default. The name is checked the way the share document
  // checks it, so a name that could not be published is refused here instead of vanishing there.
  app.put("/api/crowdpool/offers/:id/show-name", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const show = req.body?.show === true;
    const name = show ? publishableName(String(req.body?.displayName ?? "")) : null;
    if (show && !name) return no(res, 400, "NAME_NOT_PUBLISHABLE");
    await setShowName(pool(), own.rec.offer.id, show, name, deps.now());
    await appendOfferEvent(pool(), { offerId: own.rec.offer.id, kind: show ? "name-shown" : "name-hidden", actorRole: "the person" }, deps.now());
    res.json(await makerView(pool(), own.campaign, (await offerById(pool(), own.rec.offer.id))!));
  });

  // REC-25: the private status link. The token is the key; the same answer for a wrong token and none.
  app.get("/api/crowdpool/status/:token", async (req, res) => {
    const token = String(req.params.token ?? "");
    if (await deps.overLimit(`crowdpool-status:${statusTokenHash(token).slice(0, 16)}`, 120, 60 * 60 * 1000)) return no(res, 429, "SLOW_DOWN");
    const rec = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await offerByStatusToken(pool(), token) : null;
    if (!rec) return no(res, 404, "NO_OFFER");
    const campaign = await campaignById(pool(), rec.offer.campaignId);
    if (!campaign) return no(res, 404, "NO_OFFER");
    res.json(await makerView(pool(), campaign, rec));
  });
}

// ── Mounting both halves, from one line in server/index.ts ──────────────────

/**
 * The role cards an offer may name: listed (a card a steward hid is not offered) and open to
 * applications (a coming-soon card is closed to them, shared/roleListing.ts), with the band and the
 * least commitment the offer copies. The crowdpool's own library mark is lane ROLES' (ROLES-3).
 */
export function roleCardsFrom(getPool: () => Pool): CrowdpoolVillageDeps["roleCards"] {
  return async (roleIds) => {
    const wanted = new Set(roleIds);
    const roles = (await listOrgRoles(getPool())).filter((r) => wanted.has(r.id) && r.listed !== false && r.comingSoon !== true && r.futureVenture !== true);
    const sections = await sectionsForMany(getPool(), roles.map((r) => r.id));
    const out = new Map<string, RoleCardTerms>();
    for (const r of roles) out.set(r.id, { band: sections.get(r.id)?.payCeiling ?? null, commitmentMin: typeof r.commitmentMin === "number" ? r.commitmentMin : null });
    return out;
  };
}

export interface CrowdpoolMountDeps {
  getPool(): Pool;
  authedUser(req: Request): Promise<any | null>;
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  verifiedAddress(req: Request): Promise<string | null>;
  /** The village's zone (the season config's), for "today". */
  timezone(): string;
  instanceId(): string;
  villageName(): string;
  origin(): string;
  createTaggedApplication?: CrowdpoolVillageDeps["createTaggedApplication"];
}

/** The co-founder's routes and the steward's, mounted together behind the module's existing gates. */
export function registerCrowdpoolVillage(app: Express, d: CrowdpoolMountDeps): void {
  const now = () => new Date();
  const today = () => todayIn(d.timezone(), now());
  register(app, { ...d, today, now, roleCards: roleCardsFrom(d.getPool) });
  registerAdmin(app, { getPool: d.getPool, guardCapability: d.guardCapability, authedUser: d.authedUser, today, now });
}
