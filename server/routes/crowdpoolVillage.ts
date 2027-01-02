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
 * One exception first: POST `/api/crowdpool/holders/confirm` (K16) is mounted BEFORE that gate by
 * `registerCrowdpoolHolderConfirm`, because a named holder may have no account; it reads the lifecycle
 * itself (off and preview 404) and the token is its only credential.
 * Every other path is under `/api/crowdpool`, so `requireModule("crowdpool")` covers it: 404 while the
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
import { noSharedCache, readerLocale } from "../lib/contentTranslationRead";
import { seatsInLanguage } from "../lib/roleWords";
import {
  buildShareDoc,
  canEditCore,
  commitAfterEdit,
  availableHeldUnits,
  canMove,
  EQUITY_LEDGER_TOKENS,
  checkOffer,
  GOODS_MODES,
  inTier,
  lapseDue,
  leftFor,
  liveLots,
  needFill,
  needsAcknowledgement,
  offersOpen,
  partCounts,
  PART_KINDS,
  nameVerdict,
  PREFERRED_LOTS_MAX,
  publishableDescription,
  SEAT_KINDS,
  shortlistCheck,
  tallyOf,
  toTallyRow,
  type CampaignNeed,
  type CampaignSettings,
  type HeldTokens,
  type LotCategory,
  type Offer,
  type OfferHolder,
  type OfferPart,
  type OfferPlace,
  type OfferState,
  type RolePart,
  type ShareCategory,
  type ShareDocShared,
  type ValueTable,
} from "../../shared/crowdpool";
import { emailKeyOf } from "../../shared/comms/address";
import { ownsItsAddress } from "../lib/applicantAccount";
import { ipBucket } from "../../shared/openProposals";
import { OFFER_WORDS_MAX, PLATFORM_ACKNOWLEDGEMENT, PLATFORM_DISCLAIMER, type CrowdpoolRouteCode } from "../../shared/crowdpoolRoutes";
import type { Capability } from "../../shared/capabilities";
import { MODULES_BY_ID, type ModuleLifecycle } from "../../shared/modules";
import { todayIn } from "../../shared/canvasSeason";
import { listOrgRoles } from "../lib/orgChart";
import { balanceOf, memberAccount, tokenDef } from "../lib/ledger";
import { sectionsForMany } from "../lib/roleCardSections";
import { register as registerAdmin, type CrowdpoolAdminDeps } from "./crowdpoolAdmin";
import { emitCrowdpoolEvent } from "./crowdpoolEvents";
import { crowdpoolOpenState } from "../lib/crowdpoolOpenState";
import { ackWordsOf } from "./crowdpoolAck";
import type { PayCeiling } from "../../shared/crowdpool";
import {
  acknowledgementOf,
  ackVersionOf,
  addInterest,
  CampaignBusyError,
  campaignById,
  leftOf,
  heldLockName,
  takeNamedLocks,
  campaignBySlug,
  currentAgreement,
  listCampaigns,
  needsOf,
  recordAcknowledgement,
  updatesOf,
  type CampaignRecord,
} from "../repos/crowdpool";
import {
  addOnPart,
  appendOfferEvent,
  clearLotOutsideCategory,
  PressRefused,
  confirmHolderByToken,
  contractHolderOf,
  deliveriesOfOffer,
  holdersToAsk,
  holdingLeasesOfOffer,
  insertOffer,
  leasesOfUser,
  linkPartApplication,
  moveOffer,
  moveOfferIf,
  offerById,
  offerByStatusToken,
  offerOfHolderToken,
  offerEvents,
  offersByMaker,
  offersOfCampaign,
  offerValueVersion,
  replaceOfferBody,
  setHeld,
  setHolderConfirmToken,
  setShowName,
  setStatusTokenHash,
  statusTokenHash,
  underCampaignLock,
  type DeliveryRow,
  type GoneRow,
  type OfferBody,
  type OfferRecord,
  type StoredHolder,
} from "../repos/crowdpoolOffers";
import { liveNoticeOfOffer } from "../repos/crowdpoolNotices";
import { endNoticeAndTell, type StopVoteDeps } from "../lib/crowdpoolNotice";

export { CROWDPOOL_ROUTE_CODES, PLATFORM_ACKNOWLEDGEMENT, PLATFORM_DISCLAIMER, type CrowdpoolRouteCode } from "../../shared/crowdpoolRoutes";

/** The most status-link reads one client makes in an hour: enough to check an offer, far too few to guess one. */
export const STATUS_READS_PER_HOUR = 30;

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

/**
 * What lane ROLES' tagging calls hand back (server/lib/crowdpoolRoles.ts `TaggedAnswer`): the tagged seat
 * application or open role proposal, `existing` when a second call found the first; or the door's own
 * refusal, passed through unchanged (`members_only` sends a person below the member rung to an open role
 * proposal instead).
 */
export type TaggedAnswer =
  | { ok: true; kind: "application" | "open-proposal"; id: string; status: string; existing: boolean }
  | { ok: false; status: number; body: Record<string, unknown> };

export interface CrowdpoolVillageDeps {
  getPool(): Pool;
  authedUser(req: Request): Promise<any | null>;
  /** The address this device PROVED with a code, as its key, or null (server/routes/entrance.ts). */
  verifiedAddress(req: Request): Promise<string | null>;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  /** The caller's address, for limits keyed by client and never by what the caller sends. */
  clientIp(req: Request): string;
  /** Today in the village's own zone, YYYY-MM-DD. */
  today(): string;
  /** The village's IANA zone, which every date on the member pages is read in. */
  timezone(): string;
  now(): Date;
  instanceId(): string;
  villageName(): string;
  /** The village's public origin, for the share projection's join link. */
  origin(): string;
  /** The listed role cards these ids name, with the band and least commitment an offer copies (R3, R8). */
  roleCards(roleIds: readonly string[]): Promise<Map<string, RoleCardTerms>>;
  /** K49: the village vote of a member notice, so the person's edit or withdrawal ends a notice and closes its vote. */
  noticeVote?: StopVoteDeps;
  /** Lane ROLES' library read (`crowdpoolRoleLibrary`), served as it comes. Absent until wired: 503. */
  roleLibrary?(campaign: CampaignRecord): Promise<unknown[]>;
  /** A member's role becomes a seat application tagged crowdpooling (ROLES' `createTaggedApplication`). */
  tagRole?(input: { campaign: CampaignRecord; offer: OfferRecord; part: RolePart; candidate: any; confirmedOn: string }): Promise<TaggedAnswer>;
  /** A person with no account, or below the member rung, gets an open role proposal (ROLES' `createTaggedOpenProposal`). */
  tagOpenProposal?(input: { campaign: CampaignRecord; offer: OfferRecord; part: RolePart; holder: { name: string; email: string; addressProved: true }; confirmedOn: string }): Promise<TaggedAnswer>;
  /** A member's account, for the candidate row ROLES' door reads. */
  userById?(id: string): Promise<any | null>;
  /**
   * The village equity a member holds in the ledger, at its own scale (R25). Absent: nothing held is counted. K57 C1: read
   * on `db` when given: a press that holds a connection never asks the pool for another, or eight at once hold all eight.
   */
  equityHeld?(userId: string, db?: import("../repos/crowdpool").Db): Promise<{ balanceMinor: number; decimals: number } | null>;
  /** Lane FLOW's `endLotLease` (server/lib/crowdpoolLots.ts), injected at composition: ends a lease and frees its units once. */
  endLotLease?(leaseId: string, endedBy: string): Promise<{ ok: boolean }>;
  /** K46 (e): lanes FLOW's and ECON's seams for removing a TEST campaign, handed to the admin routes. */
  testCampaignSeams?: CrowdpoolAdminDeps["testCampaignSeams"];
}

// ── Who is asking ───────────────────────────────────────────────────────────

export interface Maker {
  userId: string | null;
  emailKey: string | null;
}

/**
 * A member, or a Portal visitor by the address they proved. Null for everybody else. A member brings their address
 * only when they own it (`ownsItsAddress`, server/lib/applicantAccount.ts): until then they are known by account alone.
 */
export async function makerOf(deps: Pick<CrowdpoolVillageDeps, "authedUser" | "verifiedAddress" | "getPool">, req: Request): Promise<Maker | null> {
  const user = await deps.authedUser(req);
  if (user && user.id) return { userId: String(user.id), emailKey: typeof user.email === "string" && user.email && (await ownsItsAddress(user, deps.getPool())) ? emailKeyOf(user.email) : null };
  const key = await deps.verifiedAddress(req);
  return key ? { userId: null, emailKey: key } : null;
}

/** Whether this offer was made by this maker: by the same account, or the same proved address. */
export function owns(maker: Maker, rec: Pick<OfferRecord, "userId" | "emailKey">): boolean {
  if (maker.userId && rec.userId && maker.userId === rec.userId) return true;
  // K64: an address opens no offer another account made; addresses change hands.
  if (maker.emailKey && rec.emailKey && maker.emailKey === rec.emailKey && !(maker.userId && rec.userId)) return true;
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
 * K44 a: the cash parts of 0 an offer carries. A person cannot send cash of 0: confirmed, it would count 0 with nothing to
 * schedule (ADV round 8). Refused at send, at an edit of a sent offer and at the add-on door (`CASH_AMOUNT_ZERO`, with
 * the parts); a draft may hold one while it is written, and the builder holds Send. Pure.
 */
export function cashAtZero(parts: readonly OfferPart[]): string[] {
  return parts.filter((p) => p.kind === "cash" && p.amountMinor === 0).map((p) => p.id);
}

/**
 * Turns a request body into an offer the store can hold, or refuses it by the field that is wrong.
 * Shape only: whether the offer MEETS the rules is `checkOffer`'s answer, read on what is stored. A
 * role's band and minimum are copied off its card; a value only a steward or the server writes is
 * dropped. A body this cannot represent (an unknown part kind, a part with no years) is BAD_BODY,
 * which `checkOffer` would read as BAD_PART for the same body.
 */
export async function readOfferBody(raw: unknown, maker: Maker, cards: CrowdpoolVillageDeps["roleCards"], now: Date = new Date()): Promise<BodyResult> {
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
    // K16: the maker is known by the account or proved address they write with; anybody else named
    // gives an address and confirms it through a link before any steward move on the offer.
    if (h.ref === SELF) {
      holders.push({ ref: h.ref, userId: maker.userId, name, emailKey: maker.emailKey, verifiedAt: now.toISOString() });
      continue;
    }
    let emailKey: string | null = null;
    if (h.email !== undefined && h.email !== null && h.email !== "") {
      if (typeof h.email !== "string" || h.email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(h.email.trim())) return bad("holders");
      emailKey = emailKeyOf(h.email);
      if (maker.emailKey && emailKey === maker.emailKey) return bad("holders");
    }
    holders.push({ ref: h.ref, userId: null, name, emailKey, verifiedAt: null });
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
    // REC-17: a cash or goods part may be named under one of the offer's holders (a household partner's own cash). The
    // contract's `checkOffer` refuses a ref the offer does not name (BAD_PART); here only its shape is read.
    const named = q.kind === "role" || q.holderRef === undefined || q.holderRef === null ? null : typeof q.holderRef === "string" && REF.test(q.holderRef) ? (q.holderRef as string) : false;
    if (q.kind === "role") {
      if (typeof q.roleId !== "string" || !REF.test(q.roleId)) return bad(`parts.${q.id}.roleId`);
      if (typeof q.holderRef !== "string" || !REF.test(q.holderRef)) return bad(`parts.${q.id}.holderRef`);
      const pct = q.commitmentPct;
      if (!(typeof pct === "number" && Number.isInteger(pct) && pct >= 0 && pct <= 100)) return bad(`parts.${q.id}.commitmentPct`);
      // R55: the figure the person proposes for a role its card does not price. Blank or 0 is none; the contract reads it
      // only where the band copied off the card below prices nothing.
      const figure = whole(q.statedValueMinor ?? 0);
      if (figure === null) return bad(`parts.${q.id}.statedValueMinor`);
      // REC-06: the season the person would start in, carried to the role's application. It was dropped here while the form said
      // "Saved" (24 Dec 2026). Whether the season is still ahead is judged where the application is made.
      const season = q.startSeasonId === undefined || q.startSeasonId === null || q.startSeasonId === "" ? null : typeof q.startSeasonId === "string" && REF.test(q.startSeasonId) ? q.startSeasonId : false;
      if (season === false) return bad(`parts.${q.id}.startSeasonId`);
      roleIds.add(q.roleId);
      parts.push({ ...base, kind: "role", roleId: q.roleId, holderRef: q.holderRef, commitmentPct: pct, band: null, commitmentMin: null, ...(figure > 0 ? { statedValueMinor: figure } : {}), ...(season ? { startSeasonId: season } : {}) });
    } else if (q.kind === "cash") {
      const amount = whole(q.amountMinor);
      if (amount === null) return bad(`parts.${q.id}.amountMinor`);
      if (named === false) return bad(`parts.${q.id}.holderRef`);
      let instalments: Array<{ dueOn: string; amountMinor: number }> | undefined;
      if (q.instalments !== undefined && q.instalments !== null) {
        if (!Array.isArray(q.instalments) || q.instalments.length > INSTALMENTS_MAX) return bad(`parts.${q.id}.instalments`);
        instalments = [];
        for (const i of q.instalments) {
          if (!i || typeof i.dueOn !== "string" || !DAY.test(i.dueOn) || whole(i.amountMinor) === null) return bad(`parts.${q.id}.instalments`);
          instalments.push({ dueOn: i.dueOn, amountMinor: i.amountMinor });
        }
      }
      parts.push({ ...base, kind: "cash", amountMinor: amount, ...(instalments ? { instalments } : {}), ...(named ? { holderRef: named } : {}) });
    } else {
      if (!(GOODS_MODES as readonly string[]).includes(q.mode)) return bad(`parts.${q.id}.mode`);
      const quantity = twoPlaces(q.quantity, 0, 1e11);
      const stated = whole(q.statedValueMinor);
      // Read whole, so words past the limit are refused below and never cut in silence (live test L3).
      const unit = text(q.unit, Infinity);
      if (quantity === null) return bad(`parts.${q.id}.quantity`);
      if (stated === null) return bad(`parts.${q.id}.statedValueMinor`);
      if (unit === false || (unit ?? "").length > OFFER_WORDS_MAX) return bad(`parts.${q.id}.unit`);
      if (named === false) return bad(`parts.${q.id}.holderRef`);
      parts.push({ ...base, kind: q.kind, mode: q.mode, quantity, unit: unit ?? "", statedValueMinor: stated, ...(named ? { holderRef: named } : {}) });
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
  return { share, takesOffers: campaign.status === "open" && offersOpen(campaign.settings, ctx.today).ok };
}

/**
 * What the public settings carry in place of the approvals record's author and words, which stay in the room.
 * Both are non-empty, so the builder's own `checkOffer` (`approvalsValid`) answers as the server's does.
 */
export const PUBLIC_APPROVALS_STAND_IN = { recordedBy: "village", note: "Approvals on record." } as const;

/**
 * K34: the public read's categories, each with its description beside it when it has one fit to show (the contract's
 * `publishableDescription`, so the rule runs again on the way out). The share projection itself carries none. Pure.
 */
export function describedCategories(shown: readonly ShareCategory[], kept: readonly LotCategory[]): Array<ShareCategory & { description?: string }> {
  return shown.map((c) => {
    const description = publishableDescription(kept.find((k) => k.id === c.id)?.description ?? null);
    return description === null ? { ...c } : { ...c, description };
  });
}

/**
 * The settings the member page's builder runs `checkOffer` on (MEMBER's ask): the campaign's own, with what
 * is not the public's taken out. Lots are the confirmed ones only (a draft is the stewards' own, R23), and
 * the approvals record keeps its existence and date while its author and words stay in the room.
 */
export function publicSettings(s: CampaignSettings): CampaignSettings {
  return {
    ...s,
    lots: liveLots(s),
    approvals: s.approvals ? { ...PUBLIC_APPROVALS_STAND_IN, recordedAt: s.approvals.recordedAt, approved: true } : null,
  };
}

export { ackWordsOf };

/** An offer as its maker reads it: the offer, the contract's answer on it, and its log. */
/** The most confirmation links one maker's saves send in an hour (K16 asks go out from the draft). */
export const HOLDER_ASKS_PER_HOUR = 20;

/**
 * The holders of an edited body as the contract sees them: the verification the store keeps on a save (same ref,
 * same address; `replaceOfferBody`) is carried, so the edit check answers what the stored offer will answer.
 */
export function holdersAsKept(body: readonly StoredHolder[], stored: readonly StoredHolder[]): OfferHolder[] {
  return body.map((h) => {
    const was = stored.find((x) => x.ref === h.ref);
    const kept = !!was?.verifiedAt && was.emailKey === h.emailKey;
    return { ...contractHolderOf(h), verifiedEmail: !!h.verifiedAt || kept };
  });
}

/**
 * Lane FLOW's maker shape for an offer's deliveries (each one's value, units, holds, held, both dates and the money-in
 * fingerprint the person says yes to, E1), registered at composition because this lane cannot import FLOW's store.
 * Absent, the maker view serves the store's states-only rows.
 */
export type MakerDeliveries = (offerId: string) => Promise<DeliveryRow[]>;
let makerDeliveries: MakerDeliveries | null = null;
export function serveMakerDeliveries(fn: MakerDeliveries | null): void {
  makerDeliveries = fn;
}

/**
 * REC-17: the refs a person is named under on somebody else's offer: by account, or by a CONFIRMED address that is
 * exactly theirs (`emailKeyOf`). `personKeyOf` (K26) only ever holds a steward back, so it is not asked here. Never `self` (the maker reads their own offer in the maker view),
 * and never an address nobody confirmed. Pure.
 */
export function namedHolderRefs(rec: Pick<OfferRecord, "holders">, who: Pick<Maker, "userId" | "emailKey">): string[] {
  const me = emailKeyOf(who.emailKey ?? "");
  return rec.holders
    .filter((h) => h.ref !== "self")
    .filter((h) => (who.userId !== null && h.userId === who.userId) || (me !== "" && !!h.verifiedAt && emailKeyOf(h.emailKey ?? "") === me))
    .map((h) => h.ref);
}

/**
 * REC-17: what a named holder reads of an offer: the campaign, the state, who named them (the name the maker typed for
 * themselves), their own entry, their OWN parts, and the deliveries of those parts with the money-in fingerprint they
 * say yes to. Never the maker's other parts, the other holders, an address, or the status link. Pure but for the rows.
 */
export function holderViewOf(campaign: Pick<CampaignRecord, "id" | "slug" | "title" | "test" | "left">, rec: OfferRecord, refs: readonly string[], deliveries: readonly DeliveryRow[]) {
  const mine = new Set(refs);
  const parts = rec.offer.parts.filter((p) => typeof p.holderRef === "string" && mine.has(p.holderRef));
  const partIds = new Set(parts.map((p) => p.id));
  const left = leftOf(campaign, rec.offer.id);
  return {
    offer: { id: rec.offer.id, state: rec.offer.state, seatKind: rec.offer.seatKind },
    campaign: { id: campaign.id, slug: campaign.slug, title: campaign.title, test: campaign.test },
    namedBy: rec.holders.find((h) => h.ref === "self")?.name ?? null,
    holders: rec.holders.filter((h) => mine.has(h.ref)).map((h) => ({ ref: h.ref, name: h.name, verified: !!h.verifiedAt })),
    parts,
    deliveries: deliveries.filter((d) => partIds.has(d.partId)),
    // K63: the last day, and what was counted of their own role period.
    left: left ? leftFor(left, partIds) : null,
  };
}

/**
 * K36 a: whether the person's yes may land on the offer as it stands: the contract's `shortlistCheck`, the rule a
 * steward met to shortlist and accept it (every person named verified, every counted part valued and none over the cap
 * or badly stated, and the agreed values plus village equity held reaching the place's minimum). A value cleared after
 * acceptance, or a minimum raised since, fails it. Field names as the admin routes answer them (`holders`, `parts`).
 */
export type ConfirmCheck =
  | { ok: true }
  | { ok: false; code: "HOLDER_UNVERIFIED"; holders: string[] }
  | { ok: false; code: "VALUE_ABOVE_CAP" | "BAD_PART" | "VALUE_NOT_AGREED"; parts: string[] }
  | { ok: false; code: "VALUE_BELOW_MINIMUM" };

/** K36 a: the contract's verdict, as the read shows it and the yes answers it. Pure. */
export function confirmCheckOf(offer: Pick<Offer, "place" | "parts" | "heldUnits" | "holders">, settings: CampaignSettings, table: ValueTable): ConfirmCheck {
  const v = shortlistCheck(offer, settings, table);
  if (v.ok) return { ok: true };
  if (v.code === "HOLDER_UNVERIFIED") return { ok: false, code: v.code, holders: v.refs };
  if (v.code === "VALUE_BELOW_MINIMUM") return { ok: false, code: v.code };
  return { ok: false, code: v.code, parts: v.partIds };
}

/**
 * K35 and K36 a: why the yes is refused on the offer as it stands under its lock, or null when it lands. The version
 * first: a page that is out of date reads the offer again before any other reason is given, because the reason may be
 * about a value it has not shown. Then the contract's own check. Pure.
 */
export function confirmRefusal(
  offer: Offer,
  settings: CampaignSettings,
  table: ValueTable,
  shownVersion: string,
): { code: Extract<CrowdpoolRouteCode, "OFFER_CHANGED" | Exclude<ConfirmCheck, { ok: true }>["code"]>; extra: Record<string, unknown> } | null {
  if (offerValueVersion(offer, settings, table) !== shownVersion) return { code: "OFFER_CHANGED", extra: {} };
  const check = confirmCheckOf(offer, settings, table);
  if (check.ok) return null;
  const { ok: _ok, code, ...extra } = check;
  return { code, extra };
}

/**
 * A mark of what the person wrote on their offer: who, the place asked for and each part as they stated it. It moves with
 * their own saves and never with a steward's agreed value, an assigned lot, a delivery or a role card's pay. A page sends
 * back the mark it opened with, so an older copy left open in another window is refused and never written over newer
 * words (live QA, 23 Dec 2026).
 */
export function offerBodyMark(rec: Pick<OfferRecord, "offer" | "holders">): string {
  const o = rec.offer;
  const place = o.place.kind === "lot" ? [o.place.kind, o.place.categoryId, o.place.preferredLotIds] : [o.place.kind];
  const parts = o.parts.map((p) => {
    const said: Record<string, unknown> = { ...p };
    for (const k of ["agreedValueMinor", "agreedBy", "agreedSecondKeyBy", "deliveredMinor", "band", "commitmentMin", "addOn"]) delete said[k];
    return Object.entries(said).filter(([, v]) => v !== null && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
  });
  return crypto.createHash("sha256").update(JSON.stringify([o.seatKind, rec.holders.map((h) => [h.ref, h.name ?? null, h.emailKey ?? null]), place, parts])).digest("hex").slice(0, 32);
}

async function makerView(pool: Pool, campaign: CampaignRecord, rec: OfferRecord, asOf?: string) {
  const check = checkOffer(rec.offer, campaign.settings, campaign.table, asOf);
  return {
    offer: rec.offer,
    holders: rec.holders.map((h) => ({ ref: h.ref, name: h.name, self: h.ref === "self", email: h.ref === "self" ? null : (h.emailKey ?? null), verified: !!h.verifiedAt })),
    campaign: { id: campaign.id, slug: campaign.slug, title: campaign.title, test: campaign.test },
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
    // K63: the last day, and what was counted of the role period that was running.
    left: leftOf(campaign, rec.offer.id),
    showName: rec.showName,
    displayName: rec.displayName,
    agreement: rec.agreementTextId ? { id: rec.agreementTextId, hash: rec.agreementTextHash } : null,
    // What the person wrote, as a mark: a save from an older copy of it is refused.
    bodyMark: offerBodyMark(rec),
    // K35: the version of the values shown here; the confirm carries it back and is refused when it moved.
    valueVersion: offerValueVersion(rec.offer, campaign.settings, campaign.table),
    // K36 a: while the yes is open (accepted), whether it may land and why not; null in every other state.
    confirmCheck: rec.offer.state === "accepted" ? confirmCheckOf(rec.offer, campaign.settings, campaign.table) : null,
    deliveries: makerDeliveries ? await makerDeliveries(rec.offer.id) : await deliveriesOfOffer(pool, rec.offer.id),
    log: (await offerEvents(pool, rec.offer.id)).map(({ id: _i, offerId: _o, ...e }) => e),
  };
}

// ── The routes ──────────────────────────────────────────────────────────────

export function register(app: Express, deps: CrowdpoolVillageDeps): void {
  const pool = () => deps.getPool();
  const no = (res: Response, status: number, code: CrowdpoolRouteCode, extra: Record<string, unknown> = {}) => res.status(status).json({ error: code, ...extra });
  /** K49, K51 point 1: an offer's live notice ends, taking back its permission only; while its vote runs, the roll is told once that it still counts. */
  const endOffersNotice = async (offerId: string, reason: "offer-changed" | "offer-ended", now: Date) => {
    const live = await liveNoticeOfOffer(pool(), offerId);
    if (live) await endNoticeAndTell(pool(), deps.noticeVote, live, reason, now);
  };
  /** K47: a write that found its campaign or offer removed while it waited wrote nothing, and says which is gone. */
  const gone = (res: Response, what: GoneRow) =>
    // K53 point 2: the press's own check refused it inside its lock; nothing was kept.
    what instanceof PressRefused
      ? no(res, what.refusal.status, what.refusal.code as CrowdpoolRouteCode, what.refusal.extra)
      : // K53 point 7: a lock not granted within 5 s is busy, and nothing was written.
        what === "busy"
        ? no(res, 503, "BUSY")
        : no(res, 404, what === "campaign" ? "CAMPAIGN_GONE" : "OFFER_GONE");

  /** K53 point 2: a press's refusal, as its check finds it before the lock or inside it. */
  type Refusal = { status: number; code: CrowdpoolRouteCode; extra: Record<string, unknown> };
  type Checked<P> = { ok: true; plan: P } | { ok: false; refusal: Refusal };
  const refused = (status: number, code: CrowdpoolRouteCode, extra: Record<string, unknown> = {}): { ok: false; refusal: Refusal } => ({ ok: false, refusal: { status, code, extra } });
  /**
   * K53 point 2: ONE press by the person. `check` is the press's whole check on the campaign and the offer; it runs before
   * the lock for the quick answer, and again INSIDE the campaign row's shared lock and the offer's, on both read there,
   * and only then does `write` run on what the inside check planned. A press never writes on what it read before its lock.
   */
  async function personPress<P, T>(
    own: { rec: OfferRecord; campaign: CampaignRecord },
    check: (v: { campaign: CampaignRecord; rec: OfferRecord }) => Checked<P>,
    write: (conn: import("../repos/crowdpool").Db, plan: P, v: { campaign: CampaignRecord; rec: OfferRecord }) => Promise<T>,
  ): Promise<{ ok: true; value: { refused: Refusal } | { done: T } } | { ok: false; gone: GoneRow }> {
    const before = check({ campaign: own.campaign, rec: own.rec });
    if (!before.ok) return { ok: true, value: { refused: before.refusal } };
    return underCampaignLock(pool(), own.campaign.id, own.rec.offer.id, async (conn): Promise<{ refused: Refusal } | { done: T }> => {
      const campaign = (await campaignById(conn, own.campaign.id))!;
      const rec = (await offerById(conn, own.rec.offer.id))!;
      const inside = check({ campaign, rec });
      if (!inside.ok) return { refused: inside.refusal };
      return { done: await write(conn, inside.plan, { campaign, rec }) };
    });
  }
  const refuse = (res: Response, r: Refusal) => no(res, r.status, r.code, r.extra);

  /**
   * K53 point 2 (the review's N3): the save's whole check, run again inside its transaction after the write and before
   * the commit, on the offer and its campaign as they stand under the lock. A draft saved in a second tab while the offer
   * was sent is judged as sent (cash of 0, the contract's rules); a refusal throws `PressRefused`, so nothing of the save
   * is kept. K53 point 4: a lot the offer holds of a category it is no longer in is cleared, with its `lot-cleared`
   * event. True when one was cleared.
   */
  async function saveJudgedInside(conn: import("../repos/crowdpool").Db, offerId: string, campaignId: string, body: OfferBody, now: Date): Promise<{ cleared: boolean; state: OfferState }> {
    const c = (await campaignById(conn, campaignId))!;
    const r = (await offerById(conn, offerId))!;
    if (r.offer.state !== "draft") {
      // K44 a: a sent offer never takes cash of 0.
      const zero = cashAtZero(body.parts);
      if (zero.length > 0) throw new PressRefused({ status: 422, code: "CASH_AMOUNT_ZERO", extra: { parts: zero } });
      const verdict = checkOffer({ ...body, holders: holdersAsKept(body.holders, r.holders), heldUnits: r.offer.heldUnits }, c.settings, c.table, deps.today());
      if (!verdict.ok) throw new PressRefused({ status: 422, code: "OFFER_REFUSED", extra: { codes: verdict.refusals.map((x) => x.code), check: verdict } });
    }
    if (!(await clearLotOutsideCategory(conn, offerId, now))) return { cleared: false, state: r.offer.state };
    await appendOfferEvent(conn, { offerId, kind: "lot-cleared", actorRole: "the person", note: null }, now);
    return { cleared: true, state: r.offer.state };
  }

  /**
   * K56 point 3 (the review's A8): a save's place in line (R42), worked out from the offer and its campaign as they stand
   * under the lock, before its write: a move another tab made meanwhile decides whether this one moves the offer into a
   * dearer category. A draft has no place in line yet.
   */
  async function placeInLineInside(conn: import("../repos/crowdpool").Db, offerId: string, campaignId: string, body: OfferBody, now: Date): Promise<string | null | undefined> {
    const c = (await campaignById(conn, campaignId))!;
    const r = (await offerById(conn, offerId))!;
    if (r.offer.state === "draft") return undefined;
    const verdict = checkOffer({ ...body, holders: holdersAsKept(body.holders, r.holders), heldUnits: r.offer.heldUnits }, c.settings, c.table, deps.today());
    return placeInLineAfterEdit(r, body.place, c.settings, !verdict.refusals.some((x) => x.code === "VALUE_BELOW_MINIMUM"), now.toISOString());
  }
  /**
   * K47: the maker's view after a write, read once the write committed. A TEST campaign removed in between leaves no
   * offer to show: the answer is 404 with what is gone, never a 500 on a missing row.
   */
  const viewAfterWrite = async (res: Response, campaign: CampaignRecord, offerId: string): Promise<Awaited<ReturnType<typeof makerView>> | null> => {
    const fresh = await offerById(pool(), offerId);
    if (fresh) return makerView(pool(), campaign, fresh, deps.today());
    gone(res, (await campaignById(pool(), campaign.id)) ? "offer" : "campaign");
    return null;
  };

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

  /** Whether the campaign takes offers today, or the code that says why not (R33: approvals first). */
  const openRefusal = (c: CampaignRecord): CrowdpoolRouteCode | null => {
    if (c.status !== "open") return "NOT_TAKING_OFFERS";
    const v = offersOpen(c.settings, deps.today());
    return v.ok ? null : v.code;
  };

  /**
   * R32: every offer write needs the person's acknowledgement of the words in force. The refusal carries
   * the words and their version, so the page can ask at once.
   */
  async function acknowledged(maker: Maker, campaign: CampaignRecord, res: Response): Promise<boolean> {
    const words = ackWordsOf(campaign);
    const ack = await acknowledgementOf(pool(), maker, words.version);
    const ref = maker.userId ? `user:${maker.userId}` : `addr:${maker.emailKey}`;
    if (!needsAcknowledgement({ ref, acknowledgement: ack }, words.version)) return true;
    no(res, 403, "ACKNOWLEDGEMENT_NEEDED", { acknowledgement: words });
    return false;
  }

  // The village's own campaigns, for the Portal and /roles doors. Drafts are the stewards' own.
  app.get("/api/crowdpool/village", async (_req, res) => {
    const all = await listCampaigns(pool());
    res.json({ campaigns: all.filter((c) => c.status !== "draft").map((c) => ({ slug: c.slug, title: c.title, status: c.status, test: c.test })) });
  });
  // ENGINE-3: the campaign read. Behind the visitor gate by not being in OPEN_APIS.
  app.get("/api/crowdpool/village/:slug", async (req, res) => {
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const view = await publicCampaignView(pool(), campaign, { instanceId: deps.instanceId(), villageName: deps.villageName(), origin: deps.origin(), today: deps.today(), now: deps.now() });
    const { share } = view;
    // R45 (Rye, 2026-12-12): the read is LIVE. Guessing who made which offer is accepted, so no daily snapshot;
    // what still holds is the public floor of 3 and a name only with its person's tick, both in the share projection.
    const today = deps.today();
    res.json({
      campaign: share.campaign,
      // K46: the member pages draw the TEST banner from it.
      test: campaign.test,
      takesOffers: view.takesOffers,
      terms: { ...share.terms, minRoleYears: campaign.settings.minRoleYears, confirmWindowDays: campaign.settings.confirmWindowDays, answerWithinDays: campaign.answerWithinDays, extendedTo: campaign.settings.extendedTo },
      targets: share.targets,
      tally: share.tally,
      cashPerOpenPlace: share.cashPerOpenPlace,
      categories: describedCategories(share.categories, campaign.settings.categories),
      lots: share.lots,
      needs: share.needs,
      cofounders: share.cofounders,
      // The village's own today, which the builder passes to `checkOffer` as `asOf`.
      today,
      disclaimer: share.disclaimer,
      lotAssignment: { rule: campaign.settings.lotAssignment, criteria: campaign.settings.assignmentCriteria },
      settings: publicSettings(campaign.settings),
      table: campaign.table,
      timezone: deps.timezone(),
      lastUpdateAt: (await updatesOf(pool(), campaign.id, 1))[0]?.postedAt ?? null,
      offersOpen: offersOpen(campaign.settings, today),
      generatedAt: share.generatedAt,
    });
  });

  // R32: whether this person must acknowledge the words in force before the crowdpool opens to them.
  // A reader who is not yet known (no account, no proved address) needs it, by definition.
  app.get("/api/crowdpool/village/:slug/acknowledgement", async (req, res) => {
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const words = ackWordsOf(campaign);
    const maker = await makerOf(deps, req);
    const ack = maker ? await acknowledgementOf(pool(), maker, words.version) : null;
    const ref = maker ? (maker.userId ? `user:${maker.userId}` : `addr:${maker.emailKey}`) : "";
    // `known` (K66): somebody is signed in, or proved an address here, so the page asks for the offers that name them.
    res.json({ needed: needsAcknowledgement({ ref, acknowledgement: ack }, words.version), known: maker !== null, text: words.text, version: words.version, acknowledgedAt: ack?.at ?? null });
  });

  // R32: record it. The press names the version it read, so words changed since are asked again.
  app.post("/api/crowdpool/village/:slug/acknowledgement", async (req, res) => {
    const maker = await needMaker(req, res);
    if (!maker) return;
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const words = ackWordsOf(campaign);
    if (req.body?.version !== words.version) return no(res, 409, "ACKNOWLEDGEMENT_NEEDED", { acknowledgement: words });
    // K48: a campaign row, under the campaign's lock, so none lands after a removal.
    const kept = await underCampaignLock(pool(), campaign.id, null, (conn) => recordAcknowledgement(conn, { userId: maker.userId, emailKey: maker.emailKey, textVersion: words.version, campaignId: campaign.id }, deps.now()));
    if (!kept.ok) return gone(res, kept.gone);
    res.json({ needed: false, version: words.version });
  });

  // Lane ROLES' library of roles a co-founder may take (ROLES-3), served as it comes, named in the reader's language
  // when the read asks for one (`X-Village-Locale`), as /api/org names them.
  app.get("/api/crowdpool/village/:slug/roles", async (req, res) => {
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    if (!deps.roleLibrary) return no(res, 503, "NO_ROLE_LIBRARY");
    const library = (await deps.roleLibrary(campaign)) as Array<{ roleId: string; band?: unknown; bandHidden?: boolean }>;
    const cards = await deps.roleCards(library.map((r) => r.roleId).filter((id) => typeof id === "string"));
    noSharedCache(res);
    res.json({ roles: await libraryInLanguage(pool(), withCrowdpoolBands(library, cards), readerLocale(req)) });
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
    res.json({ offers: await Promise.all(mine.map((o) => makerView(pool(), campaign, o, deps.today()))) });
  });

  // REC-17: the offers a person is named on by somebody else, with only their own parts and those parts' deliveries
  // (the money-in fingerprint they say yes to, E1). Signed in, or by the address they proved; behind the visitor gate.
  app.get("/api/crowdpool/village/:slug/named", async (req, res) => {
    const who = await needMaker(req, res);
    if (!who) return;
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const out = [];
    for (const rec of await offersOfCampaign(pool(), campaign.id, { withDrafts: false })) {
      const refs = namedHolderRefs(rec, who);
      if (refs.length === 0 || owns(who, rec)) continue;
      const rows = makerDeliveries ? await makerDeliveries(rec.offer.id) : await deliveriesOfOffer(pool(), rec.offer.id);
      out.push(holderViewOf(campaign, rec, refs, rows));
    }
    res.json({ offers: out });
  });

  // ENGINE-4: interest before offers open (REC-03). Only the asker's own address: no typed address,
  // so nobody can put a stranger on the list. The same answer whether the ask is new or a repeat.
  app.post("/api/crowdpool/village/:slug/interest", async (req, res) => {
    const maker = await needMaker(req, res);
    if (!maker) return;
    // Written with the account, and read back by nobody but the notice this asks for, so an address not confirmed yet will do.
    const account = maker.emailKey ? null : await deps.authedUser(req);
    const emailKey = maker.emailKey ?? emailKeyOf(String(account?.email ?? ""));
    if (!emailKey) return no(res, 400, "BAD_BODY", { field: "email" });
    if (await deps.overLimit(`crowdpool-interest:${emailKey}`, 10, 60 * 60 * 1000)) return no(res, 429, "SLOW_DOWN");
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const categoryId = typeof req.body?.categoryId === "string" && campaign.settings.categories.some((c) => c.id === req.body.categoryId) ? req.body.categoryId : null;
    // K48: a campaign row, under the campaign's lock.
    const kept = await underCampaignLock(pool(), campaign.id, null, (conn) => addInterest(conn, { campaignId: campaign.id, emailKey, userId: maker.userId, categoryId }, deps.now()));
    if (!kept.ok) return gone(res, kept.gone);
    res.json({ ok: true });
  });

  // ENGINE-5: an offer starts as a draft. A draft may fail its checks; the answer says which.
  app.post("/api/crowdpool/village/:slug/offers", async (req, res) => {
    const maker = await needMaker(req, res);
    if (!maker) return;
    if (await deps.overLimit(`crowdpool-offer:${maker.userId ?? maker.emailKey}`, 30, 60 * 60 * 1000)) return no(res, 429, "SLOW_DOWN");
    const campaign = await bySlug(req, res);
    if (!campaign) return;
    const closed = openRefusal(campaign);
    if (closed) return no(res, 409, closed);
    if (!(await acknowledged(maker, campaign, res))) return;
    const live = (await offersByMaker(pool(), maker, campaign.id)).filter((o) => !["withdrawn", "declined", "lapsed", "complete"].includes(o.offer.state));
    if (live.length >= LIVE_OFFERS_MAX) return no(res, 409, "TOO_MANY_OFFERS", { most: LIVE_OFFERS_MAX });
    const read = await readOfferBody(req.body, maker, deps.roleCards, deps.now());
    if (!read.ok) return no(res, 400, read.code, { field: read.field });
    // K47: the offer and its "created" event in one transaction under the campaign's lock; none in a campaign removed meanwhile.
    const now = deps.now();
    let id: string | null;
    try {
      id = await insertOffer(pool(), { campaignId: campaign.id, userId: maker.userId, emailKey: maker.emailKey, body: read.body }, now, (conn, offerId) =>
        appendOfferEvent(conn, { offerId, kind: "created", toState: "draft", actorRole: "the person" }, now),
      );
    } catch (err) {
      // K53 point 7: the campaign row was not granted within 5 s; nothing was made.
      if (err instanceof CampaignBusyError) return gone(res, "busy");
      throw err;
    }
    if (id === null) return gone(res, "campaign");
    const view = await viewAfterWrite(res, campaign, id);
    if (view) res.status(201).json(view);
  });

  app.get("/api/crowdpool/offers/:id", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    res.json(await makerView(pool(), own.campaign, own.rec, deps.today()));
  });

  // An edit in place, only while the offer may change (REC-18). Once sent, an edit that would fail
  // the checks is refused and nothing is written: a sent offer keeps passing.
  app.put("/api/crowdpool/offers/:id", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { maker, rec, campaign } = own;
    if (!canEditCore(rec.offer.state)) return no(res, 409, "NOT_EDITABLE", { state: rec.offer.state });
    if (!(await acknowledged(maker, campaign, res))) return;
    const read = await readOfferBody(req.body, maker, deps.roleCards, deps.now());
    if (!read.ok) return no(res, 400, read.code, { field: read.field });
    let committedAt: string | null | undefined;
    if (rec.offer.state !== "draft") {
      // K44 a: a sent offer never takes cash of 0.
      const zero = cashAtZero(read.body.parts);
      if (zero.length > 0) return no(res, 422, "CASH_AMOUNT_ZERO", { parts: zero });
      const check = checkOffer({ ...read.body, holders: holdersAsKept(read.body.holders, rec.holders), heldUnits: rec.offer.heldUnits }, campaign.settings, campaign.table, deps.today());
      if (!check.ok) return no(res, 422, "OFFER_REFUSED", { codes: check.refusals.map((r) => r.code), check });
      // R42: a move into a dearer category, or back into one, takes a new place in line.
      committedAt = placeInLineAfterEdit(rec, read.body.place, campaign.settings, !check.refusals.some((r) => r.code === "VALUE_BELOW_MINIMUM"), deps.now().toISOString());
    }
    // K53 point 4: set once this save cleared a lot of a category the offer is no longer in. K56 point 3 (A3): the state
    // the offer is in as it is saved, read inside, which decides whether a new holder is asked.
    let clearedLot = false;
    let stateInside = rec.offer.state;
    // K47: the edit and its event in one transaction, under the campaign's lock and then the offer's.
    const now = deps.now();
    const saved = await underCampaignLock(pool(), campaign.id, rec.offer.id, async (conn) => {
      // Read again under the lock: the copy this page opened may be older than another window's save.
      const basedOn = req.body?.basedOn;
      if (typeof basedOn === "string") {
        const held = await offerById(conn, rec.offer.id);
        if (held && offerBodyMark(held) !== basedOn) return "older";
      }
      committedAt = await placeInLineInside(conn, rec.offer.id, campaign.id, read.body, now);
      if (!(await replaceOfferBody(conn, rec.offer.id, read.body, now, { committedAt }))) return false;
      await appendOfferEvent(conn, { offerId: rec.offer.id, kind: "edited", actorRole: "the person" }, now);
      // K53 points 2 and 4, in this transaction before it commits: the save judged again on the offer and its campaign
      // as they stand under the lock (a refusal rolls all of it back), and a lot it held of another category cleared.
      const judged = await saveJudgedInside(conn, rec.offer.id, campaign.id, read.body, now);
      clearedLot = judged.cleared;
      stateInside = judged.state;
      return true;
    });
    if (!saved.ok) return gone(res, saved.gone);
    if (saved.value === "older") return no(res, 409, "OFFER_CHANGED", { field: "basedOn" });
    if (!saved.value) return no(res, 409, "NOT_EDITABLE");
    // K53 point 4: the leases of a lot cleared end with it.
    if (clearedLot) await endLeases(rec.offer.id, rec.userId ?? "the person");
    // K49: the offer the village was told about has changed, so its notice ends and its vote is closed.
    await endOffersNotice(rec.offer.id, "offer-changed", now);
    // K16 timing: a sent offer may take a new holder before shortlisting, and the new holder gets a link. K56 point 3 (A3):
    // sent as it is saved, read inside, so a holder named by a draft save that lands just after Send is asked.
    if (stateInside !== "draft") await askHolders(campaign, rec.offer.id, maker);
    const view = await viewAfterWrite(res, campaign, rec.offer.id);
    if (view) res.json(view);
  });

  // Sending: the contract's checks must pass on what is stored. The private status link is made here
  // and handed back once; only its hash is kept.
  app.post("/api/crowdpool/offers/:id/submit", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { maker, rec, campaign } = own;
    if (!(await acknowledged(maker, campaign, res))) return;
    const now = deps.now();
    /**
     * K53 point 2 (the review's N3): Send's whole check, before the lock and again inside it on the campaign and the offer
     * read there, so a campaign closed, a currency changed or a minimum raised while the press waited is seen. R25: the
     * village equity the holders already have counts toward the minimum, as `heldUnits` gives it.
     */
    const check = ({ campaign: c, rec: r }: { campaign: CampaignRecord; rec: OfferRecord }, heldUnits: HeldTokens[]): Checked<null> => {
      const move = canMove(r.offer.state, "submitted", "person");
      if (!move.ok) return refused(409, "NOT_A_MOVE", { code: move.code, state: r.offer.state });
      const closed = openRefusal(c);
      if (closed) return refused(409, closed);
      // K44 a: no offer is sent with cash of 0.
      const zero = cashAtZero(r.offer.parts);
      if (zero.length > 0) return refused(422, "CASH_AMOUNT_ZERO", { parts: zero });
      const verdict = checkOffer({ ...r.offer, heldUnits }, c.settings, c.table, deps.today());
      if (!verdict.ok) return refused(422, "OFFER_REFUSED", { codes: verdict.refusals.map((x) => x.code), check: verdict });
      return { ok: true, plan: null };
    };
    const quick = check({ campaign, rec }, await heldSnapshot(rec));
    if (!quick.ok) return refuse(res, quick.refusal);
    // K56 point 2 (the review's A2): the accounts whose equity this Send counts, each under a named lock of its own.
    const accounts = await heldAccounts(rec);
    const token = crypto.randomBytes(24).toString("base64url");
    // K47: the move, its snapshot, its link's hash and its event in one transaction, under the campaign's lock and then
    // the offer's. The move goes first, so a move that does not land writes nothing.
    const sent = await underCampaignLock(pool(), campaign.id, rec.offer.id, async (conn): Promise<{ refused: Refusal } | { done: boolean }> => {
      // K56 point 2: one named lock per account holding any equity, in sorted order, 5 s at most (then busy), before any
      // plain read here; released with the transaction, whatever happens. So two Sends that count one person's equity, in
      // one campaign or in two, take turns, and the second reads what the first counted.
      await takeNamedLocks(conn, accounts.map(heldLockName));
      const c = (await campaignById(conn, campaign.id))!;
      const r = (await offerById(conn, rec.offer.id))!;
      // Somebody holding equity named on the offer meanwhile is under no lock taken here: busy, and the next press takes it.
      // K57 C1: every read here on this transaction's own connection, never the pool's.
      if ((await heldAccounts(r, conn)).some((id) => !accounts.includes(id))) throw new CampaignBusyError();
      const heldUnits = await heldSnapshot(r, conn);
      const inside = check({ campaign: c, rec: r }, heldUnits);
      if (!inside.ok) return { refused: inside.refusal };
      if (!(await moveOffer(conn, rec.offer.id, rec.offer.state, "submitted", { submittedAt: now, committedAt: now, completedAt: now }, now))) return { done: false };
      await setHeld(conn, rec.offer.id, heldUnits);
      await setStatusTokenHash(conn, rec.offer.id, statusTokenHash(token));
      await appendOfferEvent(conn, { offerId: rec.offer.id, kind: "moved", fromState: rec.offer.state, toState: "submitted", actorRole: "the person" }, now);
      return { done: true };
    });
    if (!sent.ok) return gone(res, sent.gone);
    if ("refused" in sent.value) return refuse(res, sent.value.refused);
    if (!sent.value.done) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    await emitCrowdpoolEvent({ kind: "offer-submitted", campaignId: campaign.id, offerId: rec.offer.id, statusToken: token });
    await askHolders(campaign, rec.offer.id, maker);
    const view = await viewAfterWrite(res, campaign, rec.offer.id);
    if (view) res.json({ ...view, statusToken: token });
  });

  // One withdrawal rule (REC-26): the person withdraws on their own until they confirm.
  app.post("/api/crowdpool/offers/:id/withdraw", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { rec, campaign } = own;
    // K53 point 2: the move judged before the lock and again inside it.
    const check = ({ rec: r }: { rec: OfferRecord }): Checked<null> => {
      const move = canMove(r.offer.state, "withdrawn", "person");
      return move.ok ? { ok: true, plan: null } : refused(409, "NOT_A_MOVE", { code: move.code, state: r.offer.state });
    };
    // K48: the move and its event in one transaction under the campaign's lock and then the offer's.
    const now = deps.now();
    const withdrawn = await personPress(own, check, async (conn) => {
      if (!(await moveOffer(conn, rec.offer.id, rec.offer.state, "withdrawn", {}, now))) return false;
      await appendOfferEvent(conn, { offerId: rec.offer.id, kind: "moved", fromState: rec.offer.state, toState: "withdrawn", actorRole: "the person" }, now);
      return true;
    });
    if (!withdrawn.ok) return gone(res, withdrawn.gone);
    if ("refused" in withdrawn.value) return refuse(res, withdrawn.value.refused);
    if (!withdrawn.value.done) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    // K49: the offer the village was told about has ended, so its notice ends and its vote is closed.
    await endOffersNotice(rec.offer.id, "offer-ended", now);
    await endLeases(rec.offer.id, rec.userId ?? "the person");
    await emitCrowdpoolEvent({ kind: "offer-withdrawn", campaignId: campaign.id, offerId: rec.offer.id });
    const view = await viewAfterWrite(res, campaign, rec.offer.id);
    if (view) res.json(view);
  });

  // A part added after acceptance waits for its own answer and counts for nothing until then (REC-18).
  app.post("/api/crowdpool/offers/:id/add-ons", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { maker, rec, campaign } = own;
    if (!(await acknowledged(maker, campaign, res))) return;
    const read = await readOfferBody({ seatKind: rec.offer.seatKind, holders: rec.holders.map((h) => ({ ref: h.ref })), place: { kind: "none" }, parts: [req.body?.part] }, maker, deps.roleCards, deps.now());
    if (!read.ok) return no(res, 400, read.code, { field: read.field });
    const part = read.body.parts[0];
    /**
     * K53 point 2 (the review's N3): the add-on's whole check, before the lock and again inside it, so an offer withdrawn
     * while the press waited takes no add-on.
     */
    const check = ({ rec: r }: { rec: OfferRecord }): Checked<null> => {
      if (!["accepted", "confirmed", "delivering"].includes(r.offer.state)) return refused(409, "NOT_A_MOVE", { code: "NOT_A_MOVE", state: r.offer.state });
      if (part.kind === "role" && !r.holders.some((h) => h.ref === part.holderRef)) return refused(400, "BAD_BODY", { field: `parts.${part.id}.holderRef` });
      // K44 a: an add-on of cash 0 is never sent (accepted at 0 it would count nothing, K41 a).
      if (cashAtZero([part]).length > 0) return refused(422, "CASH_AMOUNT_ZERO", { parts: [part.id] });
      return { ok: true, plan: null };
    };
    // K47: the part and its event in one transaction, under the campaign's lock and then the offer's.
    const now = deps.now();
    const added = await personPress(own, check, async (conn) => {
      if (!(await addOnPart(conn, rec.offer.id, part, now))) return false;
      await appendOfferEvent(conn, { offerId: rec.offer.id, partId: part.id, kind: "add-on", actorRole: "the person" }, now);
      return true;
    });
    if (!added.ok) return gone(res, added.gone);
    if ("refused" in added.value) return refuse(res, added.value.refused);
    if (!added.value.done) return no(res, 400, "BAD_BODY", { field: "part.id" });
    await emitCrowdpoolEvent({ kind: "add-on-sent", campaignId: campaign.id, offerId: rec.offer.id, partId: part.id });
    const view = await viewAfterWrite(res, campaign, rec.offer.id);
    if (view) res.status(201).json(view);
  });

  /**
   * K16: a link to each named holder still unconfirmed and never asked. The token leaves only in the event. It goes
   * out at Send, and on any later edit before shortlisting that names somebody new (K16 timing: an unverified holder
   * never stops Send; every steward move refuses one). Bounded per maker: a holder past the bound stays unasked and
   * the next save asks again.
   */
  async function askHolders(campaign: CampaignRecord, offerId: string, maker: Maker): Promise<void> {
    for (const h of await holdersToAsk(pool(), offerId)) {
      if (await deps.overLimit(`crowdpool-holder-ask:${maker.userId ?? maker.emailKey}`, HOLDER_ASKS_PER_HOUR, 60 * 60 * 1000)) return;
      const token = crypto.randomBytes(24).toString("base64url");
      if (await setHolderConfirmToken(pool(), offerId, h.ref, h.emailKey, statusTokenHash(token), deps.now())) {
        await emitCrowdpoolEvent({ kind: "holder-confirm-requested", campaignId: campaign.id, offerId, holderRef: h.ref, email: h.emailKey, name: h.name, token });
      }
    }
  }

  /** R19, ADV K-9: an offer that ends frees every lease it holds, exactly once (FLOW's `endLotLease`). */
  async function endLeases(offerId: string, endedBy: string): Promise<void> {
    if (!deps.endLotLease) return;
    for (const l of await holdingLeasesOfOffer(pool(), offerId)) {
      const r = await deps.endLotLease(l.id, endedBy);
      if (!r.ok) console.error(`[crowdpool] lease ${l.id} of ${offerId} did not end`);
    }
  }

  /**
   * R25's snapshot: for each holder with an account, the village equity they hold, less what their leases
   * lock and what their other live offers already count (`availableHeldUnits`). Nothing when the ledger
   * read is not wired, and nothing for a holder with no account.
   */
  async function heldSnapshot(rec: OfferRecord, db: import("../repos/crowdpool").Db = pool()): Promise<HeldTokens[]> {
    if (!deps.equityHeld) return [];
    const out: HeldTokens[] = [];
    for (const h of rec.holders) {
      if (!h.userId) continue;
      const held = await deps.equityHeld(h.userId, db);
      if (!held || !(held.balanceMinor > 0)) continue;
      const others = (await offersByMaker(db, { userId: h.userId, emailKey: null })).filter((o) => o.offer.id !== rec.offer.id && !["draft", "withdrawn", "declined", "lapsed", "complete"].includes(o.offer.state));
      let countedElsewhere = 0;
      for (const o of others) for (const u of o.offer.heldUnits ?? []) if (o.holders.some((x) => x.ref === u.holderRef && x.userId === h.userId)) countedElsewhere += u.units;
      const units = availableHeldUnits(held.balanceMinor, await leasesOfUser(db, h.userId), countedElsewhere, held.decimals);
      if (units > 0) out.push({ holderRef: h.ref, units, decimals: held.decimals });
    }
    return out;
  }

  /** K56 point 2: the accounts on an offer that hold any village equity, whose counting Send takes a named lock for. */
  async function heldAccounts(rec: OfferRecord, db: import("../repos/crowdpool").Db = pool()): Promise<string[]> {
    if (!deps.equityHeld) return [];
    const out: string[] = [];
    for (const h of rec.holders) {
      if (!h.userId || out.includes(h.userId)) continue;
      const held = await deps.equityHeld(h.userId, db);
      if (held && held.balanceMinor > 0) out.push(h.userId);
    }
    return out.sort();
  }

  /**
   * Each counted role of a confirmed offer becomes an application tagged crowdpooling (R3), ONCE: a
   * role already linked to its application or open proposal is skipped, and ROLES' own calls answer a
   * repeat with the first result (`existing`). A member holder goes through the member door
   * (`tagRole`); a holder with no account, or one the door answers `members_only`, through an open role
   * proposal (`tagOpenProposal`), which needs a proved address, so only the maker's own `self` holder
   * reaches it. A role whose application could not be made (the seam not wired, a refusal, a throw) is
   * logged as waiting and is made on the next confirm press.
   */
  async function tagRoles(campaign: CampaignRecord, offerId: string, now: Date, maker: Maker): Promise<void> {
    const confirmed = await offerById(pool(), offerId);
    if (!confirmed || !["confirmed", "delivering"].includes(confirmed.offer.state)) return;
    const confirmedOn = deps.today();
    // K56 point 8 (B2): the roles whose link waited past the lock's 5 s, written again once, after the others.
    const busy: Array<{ part: RolePart; tagged: TaggedAnswer | null }> = [];
    const keep = (part: RolePart, tagged: TaggedAnswer | null) =>
      underCampaignLock(pool(), campaign.id, offerId, async (conn) => {
        if (tagged && tagged.ok) {
          await linkPartApplication(conn, offerId, part.id, tagged.kind === "application" ? { applicationId: tagged.id } : { openProposalId: tagged.id });
          await appendOfferEvent(conn, { offerId, partId: part.id, kind: tagged.kind === "application" ? "role-application" : "role-open-proposal", actorRole: "the village" }, now);
        } else {
          await appendOfferEvent(conn, { offerId, partId: part.id, kind: "role-application-waiting", actorRole: "the village", note: tagged && !tagged.ok ? String(tagged.body?.error ?? tagged.status) : null }, now);
        }
      });
    for (const part of confirmed.offer.parts) {
      if (part.kind !== "role" || !partCounts(part)) continue;
      const link = confirmed.partLinks[part.id];
      if (link?.applicationId || link?.openProposalId) continue;
      const holder = confirmed.holders.find((h) => h.ref === part.holderRef);
      let answer: TaggedAnswer | null = null;
      try {
        const candidate = holder?.userId && deps.userById ? await deps.userById(holder.userId) : null;
        const ask = async (role: RolePart): Promise<TaggedAnswer | null> => {
          const byDoor = candidate && deps.tagRole ? await deps.tagRole({ campaign, offer: confirmed, part: role, candidate, confirmedOn }) : null;
          const belowMembers = byDoor && !byDoor.ok && String(byDoor.body?.error ?? "") === "members_only";
          if ((candidate && !belowMembers) || !deps.tagOpenProposal || holder?.ref !== "self" || !maker.emailKey) return byDoor;
          return deps.tagOpenProposal({ campaign, offer: confirmed, part: role, holder: { name: holder.name ?? "", email: maker.emailKey, addressProved: true }, confirmedOn });
        };
        answer = await ask(part);
        // REC-06: the season they chose ended, or left the calendar, before the yes. The offer can no longer be changed, so
        // the role would wait for good: it is asked for in the form's own default, the first season after the yes.
        if (part.startSeasonId && answer && !answer.ok && (answer.body?.error === "start_season" || answer.body?.field === "seasonId")) answer = await ask({ ...part, startSeasonId: null });
      } catch (e) {
        console.error(`[crowdpool] tagged application for ${offerId}/${part.id} failed: ${e instanceof Error ? e.message : String(e)}`);
        answer = null;
      }
      // K48: the link and its event under the campaign's lock and the offer's; an offer removed meanwhile gets neither.
      const tagged = answer;
      const kept = await keep(part, tagged);
      if (!kept.ok) {
        if (kept.gone !== "busy") return;
        // K56 point 8 (B2): the offer's row was held past 5 s. Said in the server's log, written again once the others are
        // done, and the next role is still asked for.
        console.error(`[crowdpool] the role ${offerId}/${part.id} was asked for, and its link waited past the lock's 5 s; it is written once the offer is free, or on the next yes`);
        busy.push({ part, tagged });
      }
    }
    for (const b of busy) {
      const again = await keep(b.part, b.tagged);
      if (!again.ok && again.gone !== "busy") return;
      if (!again.ok) console.error(`[crowdpool] the role ${offerId}/${b.part.id} still waits for its link; the next yes writes it`);
    }
  }

  // ENGINE-6b: confirming is accepting the co-founder agreement by version (Q20), inside the window
  // (R12). Each counted role becomes an application tagged crowdpooling, once (R3). A second confirm
  // moves nothing; it only makes the applications of roles still waiting. K35: the yes also names the
  // values the person read (`valueVersion`, from the maker's view). The store compares it under the
  // offer's lock, which every value write takes too, so a figure a steward moved after the person read
  // it refuses the yes (OFFER_CHANGED) and nothing is confirmed. K36 a: under the same lock the yes
  // re-runs the contract's `shortlistCheck` on the offer as it stands and refuses with its code (a part
  // emptied after acceptance, a minimum raised since); the read's `confirmCheck` shows the same verdict.
  app.post("/api/crowdpool/offers/:id/confirm", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const { maker, rec, campaign } = own;
    if (!(await acknowledged(maker, campaign, res))) return;
    if (rec.offer.state === "confirmed" || rec.offer.state === "delivering" || rec.offer.state === "complete") {
      await tagRoles(campaign, rec.offer.id, deps.now(), maker);
      // K50 finding 5: a repeat press racing a removal reads the offer gone, and says so; never a 500 on the missing row.
      const view = await viewAfterWrite(res, campaign, rec.offer.id);
      return view ? res.json({ ...view, already: true }) : undefined;
    }
    const move = canMove(rec.offer.state, "confirmed", "person");
    if (!move.ok) return no(res, 409, "NOT_A_MOVE", { code: move.code, state: rec.offer.state });
    const now = deps.now();
    if (rec.acceptedAt && lapseDue(new Date(rec.acceptedAt), campaign.settings.confirmWindowDays, now)) return no(res, 409, "WINDOW_PASSED");
    const agreement = await currentAgreement(pool(), campaign.id);
    // K50 finding 7: no agreement because a TEST campaign's removal took it meanwhile is the campaign gone.
    if (!agreement) return (await campaignById(pool(), campaign.id)) ? no(res, 409, "NO_AGREEMENT") : gone(res, "campaign");
    if (req.body?.agreementId !== agreement.id || req.body?.agreementHash !== agreement.contentHash) {
      return no(res, 409, "AGREEMENT_CHANGED", { agreement: { id: agreement.id, version: agreement.version, hash: agreement.contentHash } });
    }
    const shown = req.body?.valueVersion;
    if (typeof shown !== "string" || shown === "") return no(res, 400, "BAD_BODY", { field: "valueVersion" });
    // K39 c: the campaign row is taken under a shared lock before the offer's, in the same transaction, and read beside
    // the offer; every settings write takes that row exclusively first. So the check runs on the campaign and the offer
    // as both stand at the move, and no minimum a steward raises in the same instant slips under the yes (ADV round 6).
    // K50 finding 1 (b): the move and its event in ONE transaction, under the campaign's lock and the offer's, asked
    // again on a lost race; so a press that answers is never confirmed without its event, and a removal meanwhile is gone.
    const locked = await underCampaignLock(pool(), campaign.id, rec.offer.id, async (conn) => {
      // K53 point 2: the agreement in force, read under the campaign's lock (a steward's new version takes it exclusively).
      const agreementNow = await currentAgreement(conn, campaign.id);
      const out = await moveOfferIf<NonNullable<ReturnType<typeof confirmRefusal>> | { code: "NO_CAMPAIGN" | "WINDOW_PASSED" | "AGREEMENT_CHANGED"; extra: Record<string, unknown> }, CampaignRecord | null>(
        conn,
        rec.offer.id,
        "accepted",
        "confirmed",
        // K53 point 2: its window, on the offer as it stands, and its agreement, as it stands under the campaign's lock.
        (fresh, held) =>
          !held
            ? { code: "NO_CAMPAIGN", extra: {} }
            : fresh.acceptedAt && lapseDue(new Date(fresh.acceptedAt), held.settings.confirmWindowDays, now)
              ? { code: "WINDOW_PASSED", extra: {} }
              : agreementNow === null || agreementNow.id !== agreement.id || agreementNow.contentHash !== agreement.contentHash
                ? { code: "AGREEMENT_CHANGED", extra: agreementNow ? { agreement: { id: agreementNow.id, version: agreementNow.version, hash: agreementNow.contentHash } } : {} }
                : confirmRefusal(fresh.offer, held.settings, held.table, shown),
        { confirmedAt: now, agreementTextId: agreement.id, agreementTextHash: agreement.contentHash },
        now,
        offerById,
        { lock: async () => undefined, read: (c) => campaignById(c, campaign.id) },
      );
      if (out.outcome === "moved") await appendOfferEvent(conn, { offerId: rec.offer.id, kind: "moved", fromState: "accepted", toState: "confirmed", actorRole: "the person", note: `agreement ${agreement.id}` }, now);
      return out;
    });
    if (!locked.ok) return gone(res, locked.gone);
    const moved = locked.value;
    // The new figures are read again from the offer, so the page shows what changed (or what fails) before it asks again.
    if (moved.outcome === "refused") return no(res, moved.refusal.code === "NO_CAMPAIGN" ? 404 : 409, moved.refusal.code, moved.refusal.extra);
    if (moved.outcome !== "moved") {
      const again = await offerById(pool(), rec.offer.id);
      if (again && inTier(again.offer.state, "confirmed")) return res.json({ ...(await makerView(pool(), campaign, again, deps.today())), already: true });
      return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    }
    await tagRoles(campaign, rec.offer.id, now, maker);
    await emitCrowdpoolEvent({ kind: "offer-confirmed", campaignId: campaign.id, offerId: rec.offer.id });
    const view = await viewAfterWrite(res, campaign, rec.offer.id);
    if (view) res.json(view);
  });

  // R15: a person's own tick, unticked by default. The name is checked the way the share document
  // checks it, so a name that could not be published is refused here instead of vanishing there.
  app.put("/api/crowdpool/offers/:id/show-name", async (req, res) => {
    const own = await ownOffer(req, res);
    if (!own) return;
    const show = req.body?.show === true;
    // K28: the contract's verdict, so the page can tell a pasted invisible character from a phone number.
    const verdict = show ? nameVerdict(String(req.body?.displayName ?? "")) : null;
    if (verdict && !verdict.ok) return no(res, 400, "NAME_NOT_PUBLISHABLE", { reason: verdict.reason });
    const name = verdict && verdict.ok ? verdict.name : null;
    // K48: the choice and its event in one transaction under the campaign's lock and the offer's.
    const now = deps.now();
    const set = await underCampaignLock(pool(), own.campaign.id, own.rec.offer.id, async (conn) => {
      await setShowName(conn, own.rec.offer.id, show, name, now);
      await appendOfferEvent(conn, { offerId: own.rec.offer.id, kind: show ? "name-shown" : "name-hidden", actorRole: "the person" }, now);
    });
    if (!set.ok) return gone(res, set.gone);
    const view = await viewAfterWrite(res, own.campaign, own.rec.offer.id);
    if (view) res.json(view);
  });

  // K16: the holder's confirm link is `registerCrowdpoolHolderConfirm`, mounted before the module's member gate.

  // REC-25: the private status link. The token is the key; the same answer for a wrong token and none.
  app.get("/api/crowdpool/status/:token", async (req, res) => {
    const token = String(req.params.token ?? "");
    // Keyed by the caller, never by the token: a guess at a new token is not a new allowance.
    if (await deps.overLimit(`crowdpool-status:${ipBucket(deps.clientIp(req))}`, STATUS_READS_PER_HOUR, 60 * 60 * 1000)) return no(res, 429, "SLOW_DOWN");
    const rec = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await offerByStatusToken(pool(), token) : null;
    if (!rec) return no(res, 404, "NO_OFFER");
    const campaign = await campaignById(pool(), rec.offer.campaignId);
    if (!campaign) return no(res, 404, "NO_OFFER");
    res.json(await makerView(pool(), campaign, rec, deps.today()));
  });
}

// ── Mounting both halves, from one line in server/index.ts ──────────────────

/**
 * The role cards an offer may name: listed (a card a steward hid is not offered) and open to
 * applications (a coming-soon card is closed to them, shared/roleListing.ts), with the band and the
 * least commitment the offer copies. The crowdpool's own library mark is lane ROLES' (ROLES-3).
 */
/**
 * K29: the roles an offer may name. Listed, not coming soon, not a future venture, AND marked for the crowdpool
 * (ROLES' `org_roles.crowdpool_listed`): an offer names a role from the crowdpool library or none (R3). `marked` is
 * the set of role ids the village marked; null, the mark is unknown and NO role passes (fail closed). Pure.
 */
export function crowdpoolRolesAmong<R extends { id: string; listed?: boolean | null; comingSoon?: boolean; futureVenture?: boolean }>(
  roles: readonly R[],
  wanted: ReadonlySet<string>,
  marked: ReadonlySet<string> | null,
): R[] {
  if (marked === null) return [];
  return roles.filter((r) => wanted.has(r.id) && marked.has(r.id) && r.listed !== false && r.comingSoon !== true && r.futureVenture !== true);
}

/**
 * The role cards, read from the org chart with each card's own band (never the body's). `markedForCrowdpool` is ROLES'
 * reader of the crowdpool mark (`rolesMarkedForCrowdpool`), wired at composition because the mark is ROLES' column;
 * absent, no role is marked, so every role answers UNKNOWN_ROLE until it is wired (K29, fail closed).
 */
export function roleCardsFrom(getPool: () => Pool, markedForCrowdpool?: () => Promise<ReadonlySet<string>>): CrowdpoolVillageDeps["roleCards"] {
  return async (roleIds) => {
    const marked = markedForCrowdpool ? await markedForCrowdpool() : null;
    const roles = crowdpoolRolesAmong(await listOrgRoles(getPool()), new Set(roleIds), marked);
    const sections = await sectionsForMany(getPool(), roles.map((r) => r.id));
    const out = new Map<string, RoleCardTerms>();
    for (const r of roles) out.set(r.id, { band: sections.get(r.id)?.payCeiling ?? null, commitmentMin: typeof r.commitmentMin === "number" ? r.commitmentMin : null });
    return out;
  };
}

/**
 * The library's role names and aims in the reader's language: the village's accepted, current translations, by the
 * rules `/api/org` keeps (server/lib/roleWords.ts). A Spanish offer form named all 21 of Amora's roles in English
 * while /roles named them in Spanish (walk of the live QA fixes, 24 Dec 2026).
 */
export async function libraryInLanguage<L extends { roleId: string; name?: unknown; aim?: unknown }>(db: Pool, roles: L[], locale: string | null): Promise<L[]> {
  if (!locale || roles.length === 0) return roles;
  const words = await seatsInLanguage(db, roles.map((r) => ({ id: r.roleId, name: r.name, aim: r.aim })), locale);
  return roles.map((r, i) => ({ ...r, name: words[i].name, aim: words[i].aim }));
}

/**
 * K29 and W5: the crowdpool library as the builder reads it. Only a role an offer may name is listed: the cards are
 * `roleCardsFrom`'s (marked for the crowdpool, listed, not coming soon, not a future venture), the same set Send
 * accepts, so a role marked "opening soon" never shows. Each one carries its card's band, shown, whatever the
 * village's site-wide `show_pay_ranges` says: marking a role for the crowdpool publishes that value, and a co-founder
 * cannot meet a place's minimum blind. Pure.
 */
export function withCrowdpoolBands<L extends { roleId: string; band?: unknown; bandHidden?: boolean }>(library: readonly L[], cards: ReadonlyMap<string, RoleCardTerms>): L[] {
  const out: L[] = [];
  for (const role of library) {
    const card = cards.get(role.roleId);
    if (card) out.push({ ...role, band: card.band, bandHidden: false });
  }
  return out;
}

/**
 * R25's ledger read: the village equity a member holds, each ledger token at its own scale (R18: one village
 * equity, its sources behind the scenes). Today the contract names one ledger token (`EQUITY_LEDGER_TOKENS`);
 * a second at another scale would need the contract's `displayedEquityUnits`, so it is counted only when the
 * scales agree. A read, never a write: the ledger is lane ECON's.
 */
export function equityHeldFrom(getPool: () => Pool): NonNullable<CrowdpoolVillageDeps["equityHeld"]> {
  // K57 C1: on the connection the caller holds, when it gives one; the pool only for a read outside a transaction.
  return async (userId, db) => {
    let decimals: number | null = null;
    let balanceMinor = 0;
    for (const slug of EQUITY_LEDGER_TOKENS) {
      const def = tokenDef(slug);
      if (!def) continue;
      if (decimals !== null && def.decimals !== decimals) continue;
      decimals = def.decimals;
      balanceMinor += await balanceOf(db ?? getPool(), memberAccount(userId), slug);
    }
    return decimals === null ? null : { balanceMinor, decimals };
  };
}

export interface CrowdpoolMountDeps {
  getPool(): Pool;
  /** K60 G3: money_in's refusal of cash in a currency, for the steward's settings. */
  cashRefusal?(currency: string): Promise<string | null>;
  authedUser(req: Request): Promise<any | null>;
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  clientIp(req: Request): string;
  verifiedAddress(req: Request): Promise<string | null>;
  /** The village's zone (the season config's), for "today". */
  timezone(): string;
  /** K65: a season's first day (YYYY-MM-DD) on the village's calendar, or null for one it does not hold. */
  seasonStart?(seasonId: string): string | null;
  /** K66: money_in, for a leaving. Not optional: forgotten, a payment that ended would be told as one that goes on. */
  moneyIn: NonNullable<CrowdpoolAdminDeps["moneyIn"]>;
  instanceId(): string;
  villageName(): string;
  origin(): string;
  /** Who holds a power now, without the admin short-circuit (server/lib/holdersNow.ts): K6's other holders. */
  liveHoldersOf?(capability: string): Promise<string[]>;
  roleLibrary?: CrowdpoolVillageDeps["roleLibrary"];
  tagRole?: CrowdpoolVillageDeps["tagRole"];
  tagOpenProposal?: CrowdpoolVillageDeps["tagOpenProposal"];
  userById?: CrowdpoolVillageDeps["userById"];
  equityHeld?: CrowdpoolVillageDeps["equityHeld"];
  endLotLease?: CrowdpoolVillageDeps["endLotLease"];
  /** ROLES' reader of the crowdpool mark (K29), as the ids of the roles marked. Absent: no role is marked (fail closed). */
  markedForCrowdpool?(): Promise<ReadonlySet<string>>;
  /** K46 (e): lanes FLOW's and ECON's seams for removing a TEST campaign. Absent: the removal is refused (TEST_REMOVAL_UNWIRED). */
  testCampaignSeams?: CrowdpoolAdminDeps["testCampaignSeams"];
  /** K14: the village vote that can stop a member notice. Absent: no notice opens outside a TEST campaign. */
  noticeVote?: CrowdpoolAdminDeps["noticeVote"];
}

/** What the holder's confirm link needs: no account, no address, nothing that names a person. */
export interface HolderConfirmDeps {
  getPool(): Pool;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  clientIp(req: Request): string;
  /** The module's lifecycle now. Off and preview answer 404, as `requireModule` hides them. */
  lifecycle(): ModuleLifecycle;
  now(): Date;
}

/**
 * K16, the holder's own link (ADV at `12d17f8b`). A person named on an offer may have no account, so this route is
 * mounted BEFORE the `requireModule("crowdpool")` gate, which answers 401 to anybody signed out at `members`. It reads
 * the lifecycle itself instead, like FLOW's share routes: off and preview answer 404. The token is the only
 * credential, compared by its hash, used once, and the route is limited by the caller, never by the token.
 */
export function registerCrowdpoolHolderConfirm(app: Express, deps: HolderConfirmDeps): void {
  const pool = () => deps.getPool();
  app.post("/api/crowdpool/holders/confirm", async (req, res) => {
    const life = deps.lifecycle();
    if (life !== "members" && life !== "public") return res.status(404).json({ error: "not_found" });
    if (await deps.overLimit(`crowdpool-holder:${ipBucket(deps.clientIp(req))}`, STATUS_READS_PER_HOUR, 60 * 60 * 1000)) return res.status(429).json({ error: "SLOW_DOWN" });
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return res.status(404).json({ error: "NO_OFFER" });
    // K48: the press and its event in one transaction under the campaign's lock and the offer's. The token names the
    // offer; an offer or campaign removed meanwhile confirms nothing and answers as an unknown link does.
    const now = deps.now();
    const target = await offerOfHolderToken(pool(), token);
    const done = target
      ? await underCampaignLock(pool(), target.campaignId, target.offerId, async (conn) => {
          const d = await confirmHolderByToken(conn, token, now);
          if (d) await appendOfferEvent(conn, { offerId: d.offerId, kind: "holder-confirmed", actorRole: "a named holder", note: d.ref }, now);
          return d;
        })
      : null;
    // K53 point 7: a lock not granted within 5 s is busy; the link can be pressed again.
    if (done && !done.ok && done.gone === "busy") return res.status(503).json({ error: "BUSY" });
    if (!done || !done.ok || !done.value) return res.status(404).json({ error: "NO_OFFER" });
    // K46: the confirm page has no campaign read of its own, so the answer names the campaign and its TEST mark (for
    // the banner). The campaign only, never a person: the holder's link answers nothing that names anyone.
    const rec = await offerById(pool(), done.value.offerId);
    const campaign = rec ? await campaignById(pool(), rec.offer.campaignId) : null;
    res.json({ ok: true, ...(campaign ? { campaign: { slug: campaign.slug, title: campaign.title, test: campaign.test } } : {}) });
  });
}

/**
 * R42 (X13, Rye: "New place in line"): an edited offer's place in line, by the contract's `commitAfterEdit`. A draft
 * has no place yet (Send gives it one), so its edit leaves the place alone (undefined). For a sent offer: the same
 * category, a cheaper one, or leaving every category keeps the place; a dearer category, or entering one again, takes
 * a new place from now if the edited offer meets that category's minimum, else none until it does. Pure.
 */
export function placeInLineAfterEdit(
  rec: Pick<OfferRecord, "committedAt"> & { offer: Pick<OfferRecord["offer"], "state" | "place"> },
  after: OfferPlace,
  settings: Pick<CampaignSettings, "categories">,
  meetsMinimum: boolean,
  nowIso: string,
): string | null | undefined {
  if (rec.offer.state === "draft") return undefined;
  const categoryOf = (p: OfferPlace) => (p.kind === "lot" ? p.categoryId : null);
  return commitAfterEdit(
    { categoryId: categoryOf(rec.offer.place), committedAt: rec.committedAt },
    { categoryId: categoryOf(after), meetsMinimum },
    (id) => settings.categories.find((c) => c.id === id)?.minimumMinor ?? null,
    nowIso,
  );
}

/** The co-founder's routes and the steward's, mounted together behind the module's existing gates. */
export function registerCrowdpoolVillage(app: Express, d: CrowdpoolMountDeps): void {
  const now = () => new Date();
  const today = () => todayIn(d.timezone(), now());
  // The switch is held while a campaign that is not TEST has an offer or a payment in the middle (server/lib/crowdpoolOpenState.ts).
  // Attached here, at registration, because the check needs the pool, as the redemption module attaches its own.
  MODULES_BY_ID["crowdpool"].openStateCheck = () => crowdpoolOpenState(d.getPool());
  register(app, { ...d, today, now, roleCards: roleCardsFrom(d.getPool, d.markedForCrowdpool), equityHeld: d.equityHeld ?? equityHeldFrom(d.getPool) });
  registerAdmin(app, { getPool: d.getPool, seasonStart: d.seasonStart, moneyIn: d.moneyIn, cashRefusal: d.cashRefusal, guardCapability: d.guardCapability, authedUser: d.authedUser, liveHoldersOf: d.liveHoldersOf, timezone: d.timezone, verifiedAddress: d.verifiedAddress, endLotLease: d.endLotLease, userById: d.userById, testCampaignSeams: d.testCampaignSeams, noticeVote: d.noticeVote, today, now });
}
