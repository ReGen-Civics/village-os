/**
 * THE VILLAGE'S OWN CROWDPOOL: THE STEWARD'S ROUTES (crowdpool lane ENGINE, tasks ENGINE-6 and
 * ENGINE-11). The co-founder's routes are server/routes/crowdpoolVillage.ts. Deliveries, their
 * second key and tokens are lane FLOW's (server/lib/crowdpoolDelivery.ts).
 *
 *   GET  /api/admin/crowdpool/campaigns                       the campaigns, each with what is blank
 *   POST /api/admin/crowdpool/campaigns                       a new campaign, as a draft
 *   GET  /api/admin/crowdpool/campaigns/:id                   one campaign whole, for the room
 *   PUT  /api/admin/crowdpool/campaigns/:id                   its settings, written whole
 *   PUT  /api/admin/crowdpool/campaigns/:id/lots              its categories and hand-typed lots
 *   PUT  /api/admin/crowdpool/campaigns/:id/categories/:categoryId/description  one category's description (K34)
 *   PUT  /api/admin/crowdpool/campaigns/:id/needs             its needs (REC-11)
 *   PUT  /api/admin/crowdpool/campaigns/:id/guides            per-unit value guides
 *   POST /api/admin/crowdpool/campaigns/:id/status            open it, close it
 *   POST /api/admin/crowdpool/campaigns/:id/agreement         a new version of the co-founder agreement (Q20)
 *   POST /api/admin/crowdpool/campaigns/:id/updates           news for the co-founders (REC-37)
 *   PUT  /api/admin/crowdpool/campaigns/:id/share             "Share on the hub" (C2)
 *   GET  /api/admin/crowdpool/campaigns/:id/board             the shortlist board
 *   POST /api/admin/crowdpool/campaigns/:id/accept-all        "accept all shortlisted offers" (R4); ?preview=1
 *   POST /api/admin/crowdpool/lots/confirm                    confirm drafted lots (R23)
 *   GET  /api/admin/crowdpool/offers/:id                      one offer whole, names and log included
 *   POST /api/admin/crowdpool/offers/:id/move                 shortlist, waitlist, decline, each with a reason
 *   POST /api/admin/crowdpool/offers/:id/leaving              a confirmed co-founder leaves (K63); { dryRun: true } shows it first
 *   POST /api/admin/crowdpool/offers/:id/lot                  assign or clear its lot
 *   POST /api/admin/crowdpool/offers/:id/parts/:partId/agree  an agreed value, or an add-on's answer
 *   POST /api/admin/crowdpool/offers/:id/offer-place          a freed place to the next on the waitlist (R12)
 *
 * ── WHO ──────────────────────────────────────────────────────────────────
 * Every route asks the one gate for `crowdpool.manage` (`guardCapability`, which marks the admin
 * default-deny) before it reads or writes anything; admins pass as the gate says, a role that
 * carries the power passes, and with no live holder a village vote takes the act (0.3). Under
 * `/api/admin/crowdpool`, so `requireModule("crowdpool")` answers 404 while the module is off.
 *
 * ── NOBODY MOVES THEIR OWN OFFER PAST A STEWARD STEP ─────────────────────
 * A steward who made an offer of their own is refused on it here (`OWN_OFFER`): shortlisting,
 * placing, agreeing a value or offering a place to one's own offer is a conflict, and another
 * holder (or the village) answers it. Every move asks `canMove(from, to, "steward", reason)`; a
 * move to `accepted` happens only through "accept all" or a freed place offered in waitlist order,
 * never one by one. "Accept all" is the contract's `acceptAll`, and the press must carry the very
 * list its preview showed (I.21: a binding preview), so nobody is emailed whom the steward did not
 * see.
 *
 * Answers are codes: this file's `CrowdpoolAdminCode`, the contract's `RefusalCode`s,
 * `AcceptAllCode`s and `MoveVerdict` codes. The room words them.
 */
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  acceptAll,
  minorDigits,
  APPRAISED_KINDS,
  canMove,
  cashPerOpenPlace,
  checkOffer,
  defaultCampaignSettings,
  descriptionVerdict,
  offersOpen,
  parseLotCsv,
  agreedValueCeiling,
  canPlace,
  personKeyOf,
  rateFraction,
  shortlistCheck,
  type TokenRate,
  unverifiedHolders,
  effectiveTargets,
  inTier,
  isCalendarDay,
  visibleText,
  PART_WORKED_RULES,
  type PartWorkedRule,
  LOT_ASSIGNMENTS,
  lotConflicts,
  needFill,
  needsValuation,
  OFFER_STATES,
  offerValue,
  partCounts,
  partValue,
  preferenceQueue,
  publicTally,
  settingsProblems,
  tallyOf,
  toTallyRow,
  waitlistOrder,
  type CampaignSettings,
  type DescriptionRefusal,
  type Lot,
  type LotCategory,
  type Offer,
  type OfferPart,
  type OfferState,
  type PartKind,
  type ValueTable,
  TEST_MARK_VOTE_PATH,
} from "../../shared/crowdpool";
import type { Capability } from "../../shared/capabilities";
import { emitCrowdpoolEvent, type CrowdpoolEvent } from "./crowdpoolEvents";
import { ackWordsOf } from "./crowdpoolAck";
import { offerBodyMark } from "./crowdpoolVillage";
import type { CrowdpoolAdminCode } from "../../shared/crowdpoolRoutes";
import { emailKeyOf } from "../../shared/comms/address";
import { offerNamesPerson } from "../lib/crowdpoolOwnOffer";
import {
  acknowledgementOf,
  addAgreementVersion,
  addDraftLots,
  addUpdate,
  approvalsLog,
  CAMPAIGN_STATUSES,
  campaignById,
  confirmLots,
  currentAgreement,
  DEFAULT_MAX_YEARS,
  insertCampaign,
  interestCount,
  listCampaigns,
  setCategoryDescription,
  moveCampaignStatus,
  needsOf,
  recordApprovals,
  replaceLotTableLocked,
  replaceNeeds,
  replaceValueGuides,
  removeTestCampaign,
  setTestMark,
  leftOf,
  setPartWorked,
  CampaignBusyError,
  CampaignGoneError,
  mergeCategoriesLocked,
  updateCampaignSettings,
  withCampaignWrite,
  shareCampaignIf,
  slugTaken,
  updateCampaign,
  updatesOf,
  type CampaignRecord,
  type CampaignRowStatus,
  type CampaignWrite,
  type StoredNeed,
} from "../repos/crowdpool";
import {
  acceptAddOnIf,
  agreePartValueIf,
  answerAddOn,
  isClear,
  proposePartValue,
  secondKeyPartValueIf,
  appendOfferEvent,
  assignLot,
  holdingLeasesOfOffer,
  moveOffer,
  offerById,
  offerEvents,
  offersOfCampaign,
  offerValueVersion,
  type MoveStamps,
  type OfferRecord,
} from "../repos/crowdpoolOffers";
import { liveNoticeOfOffer, liveNoticesOfCampaign, noticesOfOffer, noticeView } from "../repos/crowdpoolNotices";
import { PressRefused, underCampaignLock, type GoneRow } from "../repos/crowdpoolOffers";
import { leaveOn, leavingFacts, leavingPlan, outOfRange, setEndedAside, shownMark } from "../lib/crowdpoolLeaving";
import type { MoneyInSeam } from "../lib/crowdpoolDelivery";
import { scheduleOffer } from "../lib/crowdpoolSchedule";
import { endNoticeAndTell, namedOn, noticeAllows, type NoticeVerdict, type StopVoteDeps } from "../lib/crowdpoolNotice";
import type { NoticeAct } from "../../shared/crowdpoolNotice";
import { registerNoticePanel } from "./crowdpoolNoticePanel";

export { CROWDPOOL_ADMIN_CODES, type CrowdpoolAdminCode } from "../../shared/crowdpoolRoutes";

export const MANAGE: Capability = "crowdpool.manage";

/** K11, K12: the fewest offers a public tier needs before its totals show. No village sets it lower. */
export const PUBLIC_FLOOR_MIN = 3;

export interface CrowdpoolAdminDeps {
  getPool(): Pool;
  /** K60 G3: money_in's refusal, in its own words, of cash in a currency (ECON's `cashCurrencyRefusal`); absent, none is said. */
  cashRefusal?(currency: string): Promise<string | null>;
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  /** The member behind the request, for the conflict rule and the record. Asked only after the gate passed. */
  authedUser(req: Request): Promise<any | null>;
  /**
   * Who holds `crowdpool.manage` now, without the admin short-circuit (server/lib/holdersNow.ts). K6 reads
   * it: a steward never acts on their own offer while another holder exists. Absent: nobody else is known.
   */
  liveHoldersOf?(capability: string): Promise<string[]>;
  /** The village's IANA zone, which the room reads every date in (ROOM's gap 1). */
  timezone?(): string;
  /** K65: a season's first day (YYYY-MM-DD) on the village's calendar, or null for one it does not hold. */
  seasonStart?(seasonId: string): string | null;
  /** K10: the address the presser's device proved at the entrance, for the one press here that posts to a ledger (K63). */
  verifiedAddress?(req: Request): Promise<string | null>;
  /** K66: money_in, asked what became of a record before a leaving is read. Absent or null: only what the morning's heal set aside is known. */
  moneyIn?(): Pick<MoneyInSeam, "status"> | null;
  /** Lane FLOW's `endLotLease`, injected at composition: ends a lease and frees its units once (R19, ADV K-9). */
  endLotLease?(leaseId: string, endedBy: string): Promise<{ ok: boolean }>;
  /** A member's account, for the names the room shows beside each person (admin only). Absent: no account names. */
  userById?(id: string): Promise<any | null>;
  /** K46 (e): lanes FLOW's and ECON's removal seams, injected at composition. A missing one refuses the removal. */
  testCampaignSeams?: Partial<Record<TestRemovalLane, import("../repos/crowdpool").TestCampaignSeam>>;
  /**
   * K49: the village vote that can stop a member notice (the ballot engine, wired in server/index.ts). Absent: no notice
   * opens outside a TEST campaign, and a steward on their own offer with nobody else holding the power stays refused.
   */
  noticeVote?: StopVoteDeps;
  /** K49 point 12, the review's M3: the address this device proved at the entrance. K6 matches it as well as the account's. */
  verifiedAddress?(req: Request): Promise<string | null>;
  today(): string;
  now(): Date;
}

// ── Reading a settings body ─────────────────────────────────────────────────

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const REF = /^[A-Za-z0-9_-]{1,80}$/;
const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
/** A token rate a steward may set (v1.2.4): exact, positive, at most a million tokens per unit of currency. */
function rateOk(v: unknown): boolean {
  if (typeof v === "number") {
    const r = rateFraction(v);
    return r !== null && BigInt(1_000_000) % r.den === BigInt(0) && v <= 1_000_000;
  }
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).sort().join(",") !== "denominator,numerator") return false;
  const f = v as { numerator: unknown; denominator: unknown };
  if (!intIn(f.numerator, 1, 1_000_000_000_000) || !intIn(f.denominator, 1, 1_000_000_000_000)) return false;
  return f.numerator <= f.denominator * 1_000_000;
}
const intIn = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const twoPlaces = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max && Math.abs(Math.round(v * 100) - v * 100) < 1e-9;
const words = (v: unknown, max: number): string | null | false => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return false;
  const t = v.trim();
  return t === "" ? null : t.length > max ? false : t;
};
/**
 * K34: a category's description from a steward's body. Absent, null or blank says nothing (as a blank CSV field
 * does); anything else is what the contract's `descriptionVerdict` returns, or its refusal. Pure.
 */
export function categoryDescriptionFrom(raw: unknown): { ok: true; description: string | null } | { ok: false; reason: DescriptionRefusal } {
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) return { ok: true, description: null };
  const verdict = descriptionVerdict(raw);
  return verdict.ok ? { ok: true, description: verdict.description } : { ok: false, reason: verdict.reason };
}

/**
 * K34: the body of one category's description edit (ROOM's editor). `{ description: null }` clears it; a string is what
 * the contract's `descriptionVerdict` returns, or refused by its reason (a blank one is EMPTY). Anything else is no
 * body at all. Pure.
 */
export function descriptionEditOf(body: unknown): { ok: true; description: string | null } | { ok: false; code: "BAD_BODY" } | { ok: false; code: "BAD_DESCRIPTION"; reason: DescriptionRefusal } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, code: "BAD_BODY" };
  const raw = (body as Record<string, unknown>).description;
  if (raw === null) return { ok: true, description: null };
  if (typeof raw !== "string") return { ok: false, code: "BAD_BODY" };
  const verdict = descriptionVerdict(raw);
  return verdict.ok ? { ok: true, description: verdict.description } : { ok: false, code: "BAD_DESCRIPTION", reason: verdict.reason };
}

/** Absent takes the fallback; null stays null (blank); anything else must pass `ok`. */
function field<T>(raw: Record<string, any>, key: string, ok: (v: unknown) => boolean, fallback: T | null): T | null | false {
  if (!(key in raw) || raw[key] === undefined) return fallback;
  if (raw[key] === null) return null;
  return ok(raw[key]) ? (raw[key] as T) : false;
}

export type CampaignBodyResult = { ok: true; write: CampaignWrite } | { ok: false; field: string };

/**
 * A campaign body, read whole. Every village figure may be blank, and a blank figure fails closed
 * (`settingsProblems`): a campaign with one takes no offers. A ruled default fills a field that is
 * absent (R2 cash 0, R20 seven years, R8 one year, R12 fourteen days, R29 the tallies); a field sent
 * as null stays blank where blank is an answer.
 */
export function readCampaignBody(raw: unknown, status: CampaignRowStatus, shared: boolean): CampaignBodyResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "body" };
  const b = raw as Record<string, any>;
  const fail = (f: string): CampaignBodyResult => ({ ok: false, field: f });
  if (typeof b.slug !== "string" || !SLUG.test(b.slug)) return fail("slug");
  const title = words(b.title, 200);
  if (!title) return fail("title");
  const summary = words(b.summary, 4000);
  if (summary === false) return fail("summary");
  if (b.mode !== "lots" && b.mode !== "seats") return fail("mode");
  const currency = b.currency === null || b.currency === undefined || b.currency === "" ? "" : typeof b.currency === "string" && /^[A-Za-z]{3}$/.test(b.currency) ? b.currency.toUpperCase() : null;
  if (currency === null) return fail("currency");
  const t = b.targets && typeof b.targets === "object" ? b.targets : {};
  const f = b.acceptFloors && typeof b.acceptFloors === "object" ? b.acceptFloors : {};
  const valuePerSeat = field<number>(b, "valuePerSeatMinor", isWhole, 0);
  const minCash = field<number>(b, "minCashPerPlaceMinor", isWhole, 0);
  const maxYears = field<number>(b, "maxYears", (v) => twoPlaces(v, 0.01, 99), DEFAULT_MAX_YEARS);
  const minRoleYears = field<number>(b, "minRoleYears", (v) => twoPlaces(v, 0.01, 99), 1);
  const targetValue = field<number>(t, "valueMinor", isWhole, null);
  const targetCash = field<number>(t, "cashMinor", isWhole, 0);
  const seats = field<number>(t, "seats", (v) => intIn(v, 0, 100_000), 0);
  const floorValue = field<number>(f, "valueMinor", isWhole, null);
  const floorCash = field<number>(f, "cashMinor", isWhole, null);
  const confirmWindow = field<number>(b, "confirmWindowDays", (v) => intIn(v, 1, 365), 14);
  const answerWithin = field<number>(b, "answerWithinDays", (v) => intIn(v, 1, 365), null);
  // K11, K12: the public floor is a platform minimum of 3 no village can lower.
  const publicFloor = field<number>(b, "publicFloor", (v) => intIn(v, PUBLIC_FLOOR_MIN, 100), 3);
  const behind = field<number>(b, "behindAfterDays", (v) => intIn(v, 0, 3650), 30);
  const commentWindow = field<number>(b, "commentWindowDays", (v) => intIn(v, 1, 365), null);
  const closesOn = field<string>(b, "closesOn", (v) => typeof v === "string" && DAY.test(v), null);
  const extendedTo = field<string>(b, "extendedTo", (v) => typeof v === "string" && DAY.test(v), null);
  // v1.2.4: a decimal with at most six places (the column's own, so it reads back exactly as typed), or an exact
  // fraction of positive whole numbers for a rate no decimal holds. Never above a million tokens per unit.
  const rate = field<TokenRate>(b, "tokensPerUnit", rateOk, null);
  const checks: Array<[string, unknown]> = [
    ["valuePerSeatMinor", valuePerSeat], ["minCashPerPlaceMinor", minCash], ["maxYears", maxYears], ["minRoleYears", minRoleYears],
    ["targets.valueMinor", targetValue], ["targets.cashMinor", targetCash], ["targets.seats", seats], ["acceptFloors.valueMinor", floorValue],
    ["acceptFloors.cashMinor", floorCash], ["confirmWindowDays", confirmWindow], ["answerWithinDays", answerWithin], ["publicFloor", publicFloor],
    ["behindAfterDays", behind], ["commentWindowDays", commentWindow], ["closesOn", closesOn], ["extendedTo", extendedTo], ["tokensPerUnit", rate],
  ];
  for (const [name, v] of checks) if (v === false) return fail(name);
  // Fields that cannot be blank: blank reads as their ruled default.
  for (const [name, v] of [["minCashPerPlaceMinor", minCash], ["maxYears", maxYears], ["minRoleYears", minRoleYears], ["publicFloor", publicFloor]] as const) {
    if (v === null) return fail(name);
  }
  const publicBasis = b.publicBasis === undefined ? "confirmed" : b.publicBasis;
  if (publicBasis !== "shortlisted" && publicBasis !== "confirmed") return fail("publicBasis");
  const pt = b.publicTallies === undefined ? defaultCampaignSettings().publicTallies : b.publicTallies;
  if (!pt || typeof pt !== "object" || !(["offered", "shortlisted", "confirmed", "delivered"] as const).every((k) => typeof pt[k] === "boolean")) return fail("publicTallies");
  const lotAssignment = b.lotAssignment === undefined ? "first-come" : b.lotAssignment;
  if (!(LOT_ASSIGNMENTS as readonly string[]).includes(lotAssignment)) return fail("lotAssignment");
  const criteria = words(b.assignmentCriteria, 2000);
  if (criteria === false) return fail("assignmentCriteria");
  const disclaimer = words(b.disclaimer, 600);
  if (disclaimer === false) return fail("disclaimer");
  const ackText = words(b.ackText, 2000);
  if (ackText === false) return fail("ackText");
  const investorUrl = words(b.investorUrl, 300);
  if (investorUrl === false || (investorUrl !== null && !/^https:\/\/\S+$/.test(investorUrl))) return fail("investorUrl");

  // Every field passed the checks above, so none is `false` from here on.
  const n = (v: number | null | false): number | null => (v === false ? null : v);
  const d = (v: string | null | false): string | null => (v === false ? null : v);
  const settings: Omit<CampaignSettings, "categories" | "lots" | "approvals"> = {
    mode: b.mode,
    currency,
    valuePerSeatMinor: n(valuePerSeat) ?? 0,
    minCashPerPlaceMinor: n(minCash) ?? 0,
    maxYears: n(maxYears) ?? DEFAULT_MAX_YEARS,
    targets: { valueMinor: n(targetValue), cashMinor: n(targetCash) ?? 0, seats: n(seats) ?? 0 },
    acceptFloors: { valueMinor: n(floorValue), cashMinor: n(floorCash) },
    minRoleYears: n(minRoleYears) ?? 1,
    confirmWindowDays: n(confirmWindow),
    publicBasis,
    publicTallies: { offered: pt.offered, shortlisted: pt.shortlisted, confirmed: pt.confirmed, delivered: pt.delivered },
    lotAssignment,
    assignmentCriteria: criteria,
    behindAfterDays: n(behind),
    commentWindowDays: n(commentWindow),
    closesOn: d(closesOn),
    extendedTo: d(extendedTo),
    publicFloor: n(publicFloor) ?? 3,
    // K20 (d), K21: the per-part cap's raise is the village's game variable, read with the campaign; a steward's
    // body never carries it, and nothing here stores it.
    partValueCapWhole: null,
  };
  return {
    ok: true,
    write: {
      slug: b.slug,
      title,
      summary,
      status,
      shared,
      disclaimer,
      ackText,
      investorUrl,
      answerWithinDays: n(answerWithin),
      settings,
      tokensPerUnit: rate === false ? null : rate,
    },
  };
}

/** An id from the village's own name: lowercase letters and digits joined by hyphens. */
export function slugOf(name: string): string {
  return name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

// ── Views ───────────────────────────────────────────────────────────────────

function campaignSummary(c: CampaignRecord) {
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    status: c.status,
    shared: c.shared,
    // K46: the room draws the TEST banner from it.
    test: c.test,
    mode: c.settings.mode,
    problems: settingsProblems(c.settings),
    updatedAt: c.updatedAt,
  };
}

/** K46 (e): a lane's removal seam (the store's type: it runs inside ENGINE's removal transaction). */
export type { TestCampaignSeam } from "../repos/crowdpool";

/** K46 (e): the database's answers to a lost race (a deadlock, a lock wait, MariaDB's snapshot check): asking again is safe. */
export const TEST_REMOVAL_RACES: ReadonlySet<string> = new Set(["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT", "ER_CHECKREAD"]);

/** K46 (e): the lanes whose seams the removal needs. A removal with any of them missing is refused, never half done. */
export const TEST_REMOVAL_LANES = ["flow", "econ"] as const;
export type TestRemovalLane = (typeof TEST_REMOVAL_LANES)[number];

/** K46: the answer to a settings write's `test` field, when the mark could not change as asked. */
export function testMarkRefusal(outcome: Awaited<ReturnType<typeof setTestMark>>): "TEST_MARK_LOCKED" | "TEST_NOT_SHARED" | "NO_CAMPAIGN" | null {
  if (outcome === "locked") return "TEST_MARK_LOCKED";
  if (outcome === "shared") return "TEST_NOT_SHARED";
  if (outcome === "no-campaign") return "NO_CAMPAIGN";
  return null;
}

/**
 * K32: the values a co-founder confirmed against are the deal. Once the offer is in the confirmed tier (confirmed,
 * delivering, complete), no part's value is agreed, re-agreed, proposed, second-keyed or cleared: a change is a new
 * agreement (withdraw and offer again) or an add-on, which is valued and accepted on its own, so an add-on still
 * waiting for its answer stays open. The store holds the same line (`VALUE_OPEN`). Pure.
 */
export function valueLockedAtConfirm(state: OfferState, part: Pick<OfferPart, "addOn">): boolean {
  return inTier(state, "confirmed") && part.addOn !== "pending";
}

/**
 * K36 b: between acceptance and the person's yes, a part that counts (every core part, and an add-on once accepted:
 * the contract's `partCounts`) may have its value changed, which moves the value version (K35), but never cleared. A
 * cleared part would wait for valuation, and the yes would then lock it unvalued for good (ADV round 4). K39 d: a 0 is a
 * clear too (`isClear`), by an agreement, a proposal or a second key: it leaves nothing to schedule. A waiting or
 * declined add-on counts for nothing yet, so its figure stays the steward's to clear, as K32 leaves it open. Pure; the
 * route runs it on the offer as it stands under the offer's lock.
 */
export function valueRequiredAfterAccept(state: OfferState, part: OfferPart, valueMinor: number | null): boolean {
  return isClear(valueMinor) && state === "accepted" && partCounts(part);
}

/** K36 b, K39 d and K41 a: why a steward's value write is refused on the offer as it stands, as the route answers it. */
export interface ValueWriteRefusal {
  code: "VALUE_REQUIRED_AFTER_ACCEPT" | "VALUE_ZERO_CORE_PART";
  extra: { state: OfferState; partId: string };
}

/**
 * K41 a: nothing counted is worth 0. On an accepted offer a counted part is never cleared or set to 0 (K36 b, K39 d:
 * `VALUE_REQUIRED_AFTER_ACCEPT`, as before). And a core part is never agreed at 0 in ANY state (`VALUE_ZERO_CORE_PART`):
 * a core part worth nothing is taken out of the offer with the person, never counted at 0, which would survive the
 * offer of a place and the yes with nothing to schedule (ADV round 7, Z2). An add-on may be valued 0 while it waits;
 * it is then declined, never accepted at 0 (`addOnAcceptRefusal`). Pure; the route runs it under the offer's lock, and
 * the store holds the same lines for any caller (`VALUE_CLEARABLE`, `VALUE_NONZERO_CORE`).
 */
export function valueWriteRefusal(state: OfferState, part: OfferPart, valueMinor: number | null): ValueWriteRefusal | null {
  if (valueRequiredAfterAccept(state, part, valueMinor)) return { code: "VALUE_REQUIRED_AFTER_ACCEPT", extra: { state, partId: part.id } };
  if (valueMinor === 0 && part.addOn === undefined) return { code: "VALUE_ZERO_CORE_PART", extra: { state, partId: part.id } };
  return null;
}

/** Why a steward may not accept an add-on now, as the route answers it; null when they may. */
export type AddOnRefusal =
  | { status: 409; code: "VALUE_NOT_AGREED" | "VALUE_ZERO_ADD_ON"; extra: { offer: string; parts: string[] } }
  | { status: 422; code: "OFFER_REFUSED"; extra: { codes: string[] } };

/**
 * K35 and K19 for add-ons: an add-on counts from the moment it is accepted, so the offer must still pass with it
 * (`checkOffer`; a no-role offer gains no cash, K7), and an add-on the village values (goods, help, a role the contract
 * cannot price) is accepted only once a steward agreed its value (`needsValuation`, the shortlist's own rule). An
 * add-on accepted unvalued could never be valued afterwards (K32 locks every answered part of a confirmed offer), nor
 * scheduled, nor recorded. Pure; the route runs it on the offer as it stands under the offer's lock.
 */
export function addOnAcceptRefusal(offer: Offer, partId: string, settings: CampaignSettings, table: ValueTable, asOf: string): AddOnRefusal | null {
  const withIt: Offer = { ...offer, parts: offer.parts.map((p) => (p.id === partId ? { ...p, addOn: "accepted" as const } : p)) };
  const check = checkOffer(withIt, settings, table, asOf);
  if (!check.ok) return { status: 422, code: "OFFER_REFUSED", extra: { codes: check.refusals.map((r) => r.code) } };
  if (needsValuation(withIt, settings, table).includes(partId)) return { status: 409, code: "VALUE_NOT_AGREED", extra: { offer: offer.id, parts: [partId] } };
  // K41 a: an add-on worth nothing is declined, never accepted at 0: counted, it would have nothing to schedule (Z3).
  const it = withIt.parts.find((p) => p.id === partId);
  if (it && partValue(it, settings, table).valueMinor === 0) return { status: 409, code: "VALUE_ZERO_ADD_ON", extra: { offer: offer.id, parts: [partId] } };
  return null;
}

/** W21: one part's figure as the person reads it, before and after a steward's write, and the part as a letter names it. */
export interface ValueMove {
  partId: string;
  /** The part by its kind, the person's own unit word (goods) and its role (a role), as FLOW's letters name a part. */
  part: { kind: PartKind; unit: string | null; roleId: string | null };
  /** The figure the contract counts for the part (`partValue`), in minor units; null where it counts none. */
  fromMinor: number | null;
  toMinor: number | null;
}

/**
 * K35 and W21: whether a steward's write moved the figure the person reads for one part, on an offer not yet in the
 * confirmed tier (K35: a change before the yes is told). The figure is the contract's `partValue`: a part nobody has
 * valued yet already counts at the person's own stated figure, so a steward agreeing that very figure moves nothing
 * the person sees and is no move (walk 3, W21), and neither is who keyed a figure or when. The value version still
 * moves on such a write (the yes names whether a figure is agreed); only the letter waits for a real change. Pure.
 */
export function valueMoveBeforeConfirm(before: Pick<Offer, "parts">, after: Pick<Offer, "parts" | "state">, partId: string, settings: CampaignSettings, table: ValueTable): ValueMove | null {
  if (inTier(after.state, "confirmed")) return null;
  const was = before.parts.find((p) => p.id === partId);
  const now = after.parts.find((p) => p.id === partId);
  if (!was || !now) return null;
  const fromMinor = partValue(was, settings, table).valueMinor;
  const toMinor = partValue(now, settings, table).valueMinor;
  if (fromMinor === toMinor) return null;
  const unit = "unit" in now && typeof now.unit === "string" && now.unit.trim() !== "" ? now.unit.trim() : null;
  return { partId, part: { kind: now.kind, unit, roleId: now.kind === "role" ? now.roleId : null }, fromMinor, toMinor };
}

/** K35, W21 and K39 a: the event a steward's value write sends, as the route emits it. */
export type ValueChangedEvent = Extract<CrowdpoolEvent, { kind: "offer-value-changed" }>;

/**
 * K39 a: the value event of one committed write, built from the offer as it stood under the offer's lock either side of
 * that write (`before`, `after`: the store's locked reads), never from a read after the lock is released, where another
 * steward's write may already have landed (ADV round 6, W21b and W21c). Null when the write moved no figure the person
 * reads (W21) or the offer is in the confirmed tier (K35). `actId` names this one write, so FLOW keys the letter by
 * the move and a figure that returns to an earlier one is still told (K39 b). Pure.
 */
export function valueChangedEventOf(campaign: Pick<CampaignRecord, "id" | "settings" | "table">, before: OfferRecord, after: OfferRecord | null, partId: string, actId: string): ValueChangedEvent | null {
  if (!after) return null;
  const move = valueMoveBeforeConfirm(before.offer, after.offer, partId, campaign.settings, campaign.table);
  if (!move) return null;
  return {
    kind: "offer-value-changed",
    campaignId: campaign.id,
    offerId: after.offer.id,
    partId,
    state: after.offer.state,
    valueVersion: offerValueVersion(after.offer, campaign.settings, campaign.table),
    actId,
    part: move.part,
    fromMinor: move.fromMinor,
    toMinor: move.toMinor,
    currency: campaign.settings.currency,
  };
}

/**
 * The names a steward sees for the people on one offer, and the address they reach each at: admin only, never public.
 * The person's "show my name" tick (R15) governs the PUBLIC list alone; a steward always knows who is on an offer and
 * how to reach them (walk 3, W17).
 */
export interface StewardNames {
  /** The maker: their account's name, else the name they typed for themselves, else null. */
  maker: string | null;
  /** W17: where a steward reaches the maker: their account's address, else the address the offer was made with. */
  makerEmail: string | null;
  /**
   * Each holder by ref: the name the maker typed, the account's own name where the holder has one, and the address a
   * steward reaches them at (the account's, else the one the maker typed for them).
   */
  holders: Array<{ ref: string; name: string | null; accountName: string | null; email: string | null }>;
}

/** A member's account as the room's names read it: its name and its address, either possibly absent. */
export interface StewardAccount {
  name: string | null;
  email: string | null;
}

/**
 * The room's names for an offer (the integration gap wave, W17): stewards need people and a way to reach them, not
 * account ids. `account` answers an account id with that account's name and address, or null. Pure, so the rule is
 * held without a database.
 */
export function stewardNamesOf(rec: Pick<OfferRecord, "userId" | "emailKey" | "holders">, account: (userId: string) => StewardAccount | null): StewardNames {
  const named = (v: string | null | undefined) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
  const accountOf = (id: string | null | undefined) => (typeof id === "string" && id !== "" ? account(id) : null);
  const self = rec.holders.find((h) => h.ref === "self");
  const holders = rec.holders.map((h) => {
    const a = accountOf(h.userId);
    return { ref: h.ref, name: named(h.name), accountName: named(a?.name), email: named(a?.email) ?? named(h.emailKey) };
  });
  const makerAccount = accountOf(rec.userId);
  const maker = named(makerAccount?.name) ?? named(self?.name);
  const makerEmail = named(makerAccount?.email) ?? named(rec.emailKey) ?? named(self?.emailKey);
  return { maker, makerEmail, holders };
}

async function stewardOffer(pool: Pool, campaign: CampaignRecord, rec: OfferRecord, asOf?: string, names?: StewardNames) {
  const value = offerValue(rec.offer, campaign.settings, campaign.table);
  return {
    offer: rec.offer,
    holders: rec.holders,
    madeBy: { member: rec.userId !== null, address: rec.emailKey },
    names: names ?? stewardNamesOf(rec, () => null),
    value: { valueMinor: value.valueMinor, cashMinor: value.cashMinor, unpriced: value.unpriced, unagreed: value.unagreed, setAside: value.setAside },
    check: checkOffer(rec.offer, campaign.settings, campaign.table, asOf),
    reason: rec.stateReason,
    alternative: rec.stateAlternative,
    waitlistPosition: rec.waitlistPosition,
    committedAt: rec.committedAt,
    completedAt: rec.completedAt,
    acceptedAt: rec.acceptedAt,
    confirmedAt: rec.confirmedAt,
    // K63: the last day, and what was counted of the role period that was running.
    left: leftOf(campaign, rec.offer.id),
    agreement: rec.agreementTextId ? { id: rec.agreementTextId, hash: rec.agreementTextHash } : null,
    partLinks: rec.partLinks,
    showName: rec.showName,
    displayName: rec.displayName,
  };
}

// ── The routes ──────────────────────────────────────────────────────────────

/**
 * K50 finding 1 (c): accept all found its set changed under the lock, or (K52 point 1) its check refused it there; the
 * transaction rolls back and nothing is written.
 */
/**
 * K55 point 1: one mark for an offer as a steward's page shows it: its state, the lot it holds, what its person wrote
 * (`offerBodyMark`), and each part's agreed value, proposed value and add-on answer. Opaque to the page, which sends it
 * back as `basedOn` with a press on that offer; any of them moved since makes another mark (`OFFER_CHANGED`). K57 C6:
 * also each part's counted value under the campaign's settings and guides (`offerValueVersion`), so a role's pay or a
 * guide that moves the figure the page shows moves the mark.
 */
export function stewardMark(rec: Pick<OfferRecord, "offer" | "holders" | "partLinks">, campaign: Pick<CampaignRecord, "settings" | "table">): string {
  const o = rec.offer;
  const parts = o.parts.map((p) => [p.id, p.agreedValueMinor ?? null, rec.partLinks?.[p.id]?.pendingValueMinor ?? null, p.addOn ?? null]);
  const lot = o.place.kind === "lot" ? o.place.assignedLotId ?? null : null;
  const counted = offerValueVersion(o, campaign.settings, campaign.table);
  return crypto.createHash("sha256").update(JSON.stringify([o.state, lot, offerBodyMark(rec), parts, counted])).digest("hex").slice(0, 32);
}

/** K53 point 5: an offer in accept all's set came to name the steward while the press waited; nothing was written. */
class AcceptAllOwn extends Error {
  constructor(readonly offers: OfferRecord[]) {
    super("OWN_OFFER");
  }
}

class AcceptAllStale extends Error {
  constructor(
    readonly extra: Record<string, unknown>,
    readonly code: CrowdpoolAdminCode = "PREVIEW_STALE",
  ) {
    super(code);
  }
}

/** K63 point 2: what a settings body says of an unfinished role period: undefined when it says nothing, null when it is no answer. */
const partWorkedIn = (body: unknown): PartWorkedRule | undefined | null => {
  const v = (body as { partWorked?: unknown } | null)?.partWorked;
  return v === undefined ? undefined : (PART_WORKED_RULES as readonly unknown[]).includes(v) ? (v as PartWorkedRule) : null;
};

export function register(app: Express, deps: CrowdpoolAdminDeps): void {
  const pool = () => deps.getPool();
  const no = (res: Response, status: number, code: CrowdpoolAdminCode, extra: Record<string, unknown> = {}) => res.status(status).json({ error: code, ...extra });
  const { guardCapability } = deps;
  /**
   * K32: why the store refused a value move. When the person confirmed between this route's read and its write, the
   * store's own WHERE refused it under the offer's lock; the steward is told the deal is locked, not that nothing changed.
   */
  const afterRefusedValue = async (offerId: string, partId: string): Promise<CrowdpoolAdminCode> => {
    const fresh = await offerById(pool(), offerId);
    const p = fresh?.offer.parts.find((x) => x.id === partId);
    return fresh && p && valueLockedAtConfirm(fresh.offer.state, p) ? "VALUE_LOCKED_AT_CONFIRM" : "NOTHING_CHANGED";
  };
  /**
   * K35: after a steward's value write, the offer is read again; a value the person has still to say yes to that moved
   * is told to FLOW, which writes to the person. The new version travels with it, so a second move is a second letter.
   */
  const tellIfValueMoved = async (campaign: CampaignRecord, before: OfferRecord, after: OfferRecord | null, partId: string): Promise<void> => {
    // K39 a: built from the store's reads under the lock; emitted once the write has committed, so a rolled-back write tells nobody.
    const event = valueChangedEventOf(campaign, before, after, partId, crypto.randomUUID());
    if (event) await emitCrowdpoolEvent(event);
  };
  /** K36 b, K39 d and K41 a, judged under the lock: a write that would empty a counted part, or set a core part to 0. */
  const refusedWrite = (partId: string, v: number | null) => (fresh: OfferRecord): ValueWriteRefusal | null => {
    const p = fresh.offer.parts.find((x) => x.id === partId);
    return p ? valueWriteRefusal(fresh.offer.state, p, v) : null;
  };
  /** An offer as a steward reads it, with the people's names (admin only, behind `crowdpool.manage`). */
  const stewardView = async (campaign: CampaignRecord, rec: OfferRecord) => {
    const ids = Array.from(new Set([rec.userId, ...rec.holders.map((h) => h.userId)].filter((id): id is string => typeof id === "string" && id !== "")));
    const found = new Map<string, StewardAccount>();
    for (const id of ids) {
      const u = deps.userById ? await deps.userById(id) : null;
      found.set(id, { name: u && typeof u.name === "string" ? u.name : null, email: u && typeof u.email === "string" ? u.email : null });
    }
    // K55 point 1: the board, the one offer and every press's answer carry the offer's mark.
    const view = { ...(await stewardOffer(pool(), campaign, rec, deps.today(), stewardNamesOf(rec, (id) => found.get(id) ?? null))), mark: stewardMark(rec, campaign) };
    // K49, ROOM's gap 8: the offer's member notices, newest first; `notice` is the one running or passed, else the newest.
    const now = deps.now();
    const notices = (await noticesOfOffer(pool(), rec.offer.id, 10)).map((n) => noticeView(n, now));
    const notice = notices.find((n) => n.state === "open" || n.state === "passed") ?? notices[0] ?? null;
    return { ...view, notice, notices };
  };
  const actorId = async (req: Request): Promise<string | null> => (await actorOf(req))?.id ?? null;
  /** `emailKey` is the account's own address, `emailKeys` every one they hold. */
  type Steward = { id: string; emailKey: string | null; emailKeys: readonly string[] };
  /**
   * The person pressing, by account and by EVERY address they hold (K6, K10; K49 point 12, the review's M3): the
   * account's own and the one their device proved at the entrance, both, never one in place of the other.
   */
  const actorOf = async (req: Request): Promise<Steward | null> => {
    const u = await deps.authedUser(req);
    if (!u?.id) return null;
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    const keys = [typeof u.email === "string" && u.email ? emailKeyOf(u.email) : null, typeof proved === "string" && proved ? emailKeyOf(proved) : null];
    return { id: String(u.id), emailKey: keys[0], emailKeys: keys.filter((k): k is string => typeof k === "string" && k !== "") };
  };
  async function campaignOf(req: Request, res: Response, key = "id"): Promise<CampaignRecord | null> {
    const c = await campaignById(pool(), String(req.params[key] ?? req.body?.campaignId ?? ""));
    if (!c) no(res, 404, "NO_CAMPAIGN");
    return c;
  }

  /**
   * The offer and its campaign, refusing a steward on their own offer (the conflict rule, K6). With `notice`, a steward on
   * their own offer with nobody else holding the power is let through as `own`: the route checks every other rule, and
   * its write goes ahead only on a passed member notice that covers it (K49, `stewardPress`). Every other route refuses
   * them here, as before.
   */
  async function offerOf(req: Request, res: Response, opts: { ownAllowed?: (rec: OfferRecord) => boolean; notice?: boolean } = {}): Promise<Owned | null> {
    const rec = await offerById(pool(), String(req.params.id ?? ""));
    if (!rec || rec.offer.state === "draft") {
      no(res, 404, "NO_OFFER");
      return null;
    }
    const campaign = await campaignById(pool(), rec.offer.campaignId);
    if (!campaign) {
      no(res, 404, "NO_CAMPAIGN");
      return null;
    }
    const who = await actorOf(req);
    const actor = who?.id ?? null;
    if (!opts.ownAllowed?.(rec) && who !== null && isMine(rec, who)) {
      if (!opts.notice || (await otherHolders([rec], who.id)).length > 0) {
        await ownOfferRefusal(res, [rec], who.id);
        return null;
      }
      return { rec, campaign, actor, who, own: true };
    }
    return { rec, campaign, actor, who, own: false };
  }

  /** K55 point 2: `basedOn` is the offer's mark as the steward's page showed it (`stewardMark`); absent, the press works as before. */
  /**
   * K56 point 7, K57 C2: `ownAllowed`, whether a steward may make this press on their own offer as it stands (clearing a lot
   * while it is submitted or waitlisted, which gives nobody anything), judged before the lock and inside it.
   */
  /** `own`: the offer names the steward and nobody else can answer it, so the press waits for a member notice (K49). */
  type Owned = { rec: OfferRecord; campaign: CampaignRecord; actor: string | null; who: Steward | null; own: boolean; basedOn?: string | null; ownAllowed?: (rec: OfferRecord) => boolean };
  /** K55 point 2: the mark a press names, from its body: none, one, or a bad body (answered here, `false`). */
  const basedOnOf = (res: Response, body: unknown): string | null | false => {
    const v = (body as { basedOn?: unknown } | null)?.basedOn;
    if (v === undefined || v === null) return null;
    if (typeof v === "string" && /^[0-9a-f]{32}$/.test(v)) return v;
    no(res, 400, "BAD_BODY", { field: "basedOn" });
    return false;
  };
  /** K55 point 2: the offer moved since the steward's page showed it; nothing was written, and the page reads it again. */
  const changedSince: Refusal = { status: 409, code: "OFFER_CHANGED", extra: { field: "basedOn" } };
  type Locked<V> = { ok: true; value: V } | { ok: false; gone: GoneRow };
  /** K53 point 1: the lot an offer holds, or none. */
  const heldLotOf = (r: OfferRecord): string | null => (r.offer.place.kind === "lot" ? r.offer.place.assignedLotId ?? null : null);
  /**
   * K49 point 3: an act on an offer that names the steward, with nobody else to answer it, goes ahead only on a passed
   * member notice that covers it, checked under the campaign lock in the transaction that writes, on the offer and the
   * campaign as they stand under that lock (an edit between the read and the write is seen: the review's L1). There is
   * no claim to put back: a passed notice covers its acts until it expires.
   */
  type NoticeWait = { notice: NoticeVerdict & { ok: false } };
  /** K52 point 1: what a check judges: the campaign, the offer, and its rivals (the offer among them as read with them). */
  type PressView = { campaign: CampaignRecord; rec: OfferRecord; offers: OfferRecord[] };
  type Checked<P> = { ok: true; plan: P } | { ok: false; refusal: Refusal };
  const refused = (refusal: Refusal): { ok: false; refusal: Refusal } => ({ ok: false, refusal });
  /**
   * K52 point 1: ONE steward press that writes on a campaign's offers or lots. `check` is the press's WHOLE check (the
   * state, the lot, the holders proved, the values agreed) on a view of the campaign, the offer and its rivals. It runs
   * once before the lock, for the quick answer, and again INSIDE, under the campaign row's EXCLUSIVE lock and the offer's,
   * on all three read again there; only then do the member notice's rule (an own offer, K49 point 3) and `write` run, on
   * what the inside check planned. No press decides its lock, or skips a check, from what it read before. A person's own
   * presses keep the shared lock (`underCampaignLock` without `exclusive`).
   */
  async function stewardPress<P, T>(
    o: Owned,
    check: (v: PressView) => Checked<P>,
    act: (plan: P) => NoticeAct,
    write: (conn: import("../repos/crowdpool").Db, plan: P, v: PressView) => Promise<T>,
  ): Promise<Locked<{ refused: Refusal } | { own: OfferRecord } | NoticeWait | { done: T }>> {
    // K55 point 2: a press that names the offer as its page showed it is held to that, before the lock and inside it.
    const basedOn = o.basedOn ?? null;
    if (basedOn !== null && stewardMark(o.rec, o.campaign) !== basedOn) return { ok: true, value: { refused: changedSince } };
    const before = check({ campaign: o.campaign, rec: o.rec, offers: await offersOfCampaign(pool(), o.campaign.id, { withDrafts: false }) });
    if (!before.ok) return { ok: true, value: { refused: before.refusal } };
    return underCampaignLock(
      pool(),
      o.campaign.id,
      o.rec.offer.id,
      async (conn): Promise<{ refused: Refusal } | { own: OfferRecord } | NoticeWait | { done: T }> => {
        const campaign = (await campaignById(conn, o.campaign.id))!;
        const rec = (await offerById(conn, o.rec.offer.id))!;
        // K53 point 5 (the review's N8): whose offer it is, judged again here; one that came to name the steward is theirs.
        // One that named them already, with nobody else to answer it, waits for its member notice below (K49 point 3).
        if (!o.own && !o.ownAllowed?.(rec) && o.who !== null && isMine(rec, o.who)) return { own: rec };
        if (basedOn !== null && stewardMark(rec, campaign) !== basedOn) return { refused: changedSince };
        // K53 point 1 (N1): the press is held to what its steward read. Another state, or another lot held, writes nothing.
        if (rec.offer.state !== o.rec.offer.state || heldLotOf(rec) !== heldLotOf(o.rec)) {
          return { refused: { status: 409, code: "NOT_A_MOVE", extra: { code: "NOT_A_MOVE", from: rec.offer.state } } };
        }
        const offers = (await offersOfCampaign(conn, o.campaign.id, { withDrafts: false })).map((x) => (x.offer.id === rec.offer.id ? rec : x));
        const view = { campaign, rec, offers };
        const inside = check(view);
        if (!inside.ok) return { refused: inside.refusal };
        if (o.own) {
          const verdict = await noticeAllows(conn, { campaign, rec, by: o.actor ?? "steward", act: act(inside.plan), now: deps.now() });
          if (!verdict.ok) return { notice: verdict };
        }
        return { done: await write(conn, inside.plan, view) };
      },
      { exclusive: true },
    );
  }
  /** The review's finding 11: an offer that ended, by anybody's press, takes its notice's permission back; the roll hears it once. */
  const endNoticeOf = async (offerId: string): Promise<void> => {
    const live = await liveNoticeOfOffer(pool(), offerId);
    if (live) await endNoticeAndTell(pool(), deps.noticeVote, live, "offer-ended", deps.now());
  };
  /** What a waiting press answers: information, and the way to the panel when no notice runs (K49 point 1). */
  const noticeRefusal = (res: Response, o: Owned, v: NoticeVerdict & { ok: false }) =>
    no(res, 409, v.code, { offers: [o.rec.offer.id], notice: v.notice ? noticeView(v.notice, deps.now()) : null });

  /**
   * Whether the actor is anybody the offer names (K6, K10): its maker or any holder, matched by account, or the
   * maker matched by the verified address the offer was made with. A household member named only by a typed
   * name, with no account, cannot be matched by anything the server holds.
   */
  // K26: the person, not the spelling. The rule is `offerNamesPerson` (server/lib/crowdpoolOwnOffer.ts), which the notice of a
  // sent offer reads too; asked here for EVERY address the steward holds (K49 point 12).
  const isMine = (rec: OfferRecord, who: Steward) => [who.emailKey, ...who.emailKeys].some((emailKey) => offerNamesPerson(rec, { id: who.id, emailKey }));

  /** K16: the holders still unconfirmed. While any is, the offer is not shortlisted, valued, placed or accepted. */
  const unverified = (rec: OfferRecord) => unverifiedHolders(rec.offer);
  /** K52 point 1: a press's refusal as its check finds it, before the lock or inside it; `refuse` answers it. */
  type Refusal = { status: number; code: CrowdpoolAdminCode; extra: Record<string, unknown> };
  const refuse = (res: Response, r: Refusal) => no(res, r.status, r.code, r.extra);
  const unverifiedRefusal = (rec: OfferRecord): Refusal | null => {
    const refs = unverified(rec);
    return refs.length === 0 ? null : { status: 409, code: "HOLDER_UNVERIFIED", extra: { offer: rec.offer.id, holders: refs } };
  };
  const refuseUnverified = (res: Response, rec: OfferRecord): boolean => {
    const r = unverifiedRefusal(rec);
    if (r) refuse(res, r);
    return r !== null;
  };
  /**
   * K19 and K16: the contract's `shortlistCheck` on the offer as it would stand (at `lotId` when one is given), before
   * a steward shortlists it or accepts it. Every person named is verified, every stated part is valued, and the
   * agreed values plus village equity held reach the place's minimum (at a lot, `LOT_OUT_OF_REACH`, K10's word).
   */
  const shortlistRefusal = (campaign: CampaignRecord, rec: OfferRecord, lotId?: string | null, o: { reach?: boolean } = {}): Refusal | null => {
    const placed = lotId && rec.offer.place.kind === "lot" ? { ...rec.offer, place: { ...rec.offer.place, assignedLotId: lotId } } : rec.offer;
    const v = shortlistCheck(placed, campaign.settings, campaign.table);
    if (v.ok) return null;
    // The first pass (`reach: false`) answers everything but the place's minimum, so an unvalued offer hears
    // VALUE_NOT_AGREED before any lot's reach is judged on values a steward has not agreed yet (ADV at b6359e7d).
    if (o.reach === false && v.code === "VALUE_BELOW_MINIMUM") return null;
    if (v.code === "HOLDER_UNVERIFIED") return { status: 409, code: "HOLDER_UNVERIFIED", extra: { offer: rec.offer.id, holders: v.refs } };
    if (v.code === "VALUE_NOT_AGREED" || v.code === "VALUE_ABOVE_CAP" || v.code === "BAD_PART") return { status: 409, code: v.code, extra: { offer: rec.offer.id, parts: v.partIds } };
    return { status: 409, code: placed.place.kind === "lot" && placed.place.assignedLotId ? "LOT_OUT_OF_REACH" : "VALUE_BELOW_MINIMUM", extra: { offer: rec.offer.id } };
  };
  const refuseShortlist = (res: Response, campaign: CampaignRecord, rec: OfferRecord, lotId?: string | null, o: { reach?: boolean } = {}): boolean => {
    const r = shortlistRefusal(campaign, rec, lotId, o);
    if (r) refuse(res, r);
    return r !== null;
  };
  const lotRefusalOf = (code: CrowdpoolAdminCode): Refusal => ({ status: code === "BAD_BODY" ? 400 : 409, code, extra: { field: "lotId" } });
  /** K53 point 4: the lot an offer already holds, refused: gone or of another category, it asks for a lot to be chosen. */
  const heldLotRefusal = (code: CrowdpoolAdminCode): Refusal => lotRefusalOf(code === "BAD_BODY" ? "LOT_UNASSIGNED" : code);

  /** R19, ADV K-9: an offer that ends, or whose lot moves, frees every lease it holds, exactly once. */
  async function endLeases(offerId: string, endedBy: string, keepLotId: string | null = null): Promise<void> {
    if (!deps.endLotLease) return;
    for (const l of await holdingLeasesOfOffer(pool(), offerId)) {
      if (keepLotId !== null && l.lotId === keepLotId) continue;
      const r = await deps.endLotLease(l.id, endedBy);
      if (!r.ok) console.error(`[crowdpool] lease ${l.id} of ${offerId} did not end`);
    }
  }

  /**
   * K6: a steward never acts on their own offer. While another holder of the power exists, they answer it
   * (`OWN_OFFER`, with how many could). With nobody else, a door the member notice does not cover is refused with its
   * own code (`OWN_OFFER_NO_OTHER_HOLDER`) and nothing moves.
   */
  async function ownOfferRefusal(res: Response, offers: readonly OfferRecord[], actor: string): Promise<void> {
    const others = await otherHolders(offers, actor);
    if (others.length > 0) no(res, 403, "OWN_OFFER", { offers: offers.map((o) => o.offer.id), otherHolders: others.length });
    else no(res, 409, "OWN_OFFER_NO_OTHER_HOLDER", { offers: offers.map((o) => o.offer.id), votePath: { tier: "village", subject: "crowdpool.manage", where: "Admin, Store, Crowdpool room" } });
  }

  /**
   * K48: a steward's write and its history event in ONE transaction, under the campaign row's shared lock and then the
   * offer's (`underCampaignLock`), so a TEST campaign's removal racing it leaves no stray event: the write lands wholly
   * before the removal (and is removed with the rest), or finds the campaign or the offer gone and writes nothing.
   */
  const gone = (res: Response, what: GoneRow) =>
    // K53 point 7: a lock not granted within 5 s is busy, and nothing was written. (A steward's press refuses inside
    // `stewardPress` and never throws `PressRefused`; one that did is answered as it says.)
    what instanceof PressRefused
      ? no(res, what.refusal.status, what.refusal.code as CrowdpoolAdminCode, what.refusal.extra)
      : what === "busy"
        ? no(res, 503, "BUSY")
        : no(res, 404, what === "campaign" ? "CAMPAIGN_GONE" : "OFFER_GONE");
  /** K48: the steward's view after a write, read once it committed; an offer removed in between answers 404 with what is gone, never a 500. */
  const viewAfter = async (res: Response, campaign: CampaignRecord, offerId: string, extra: Record<string, unknown> = {}, status = 200): Promise<void> => {
    const fresh = await offerById(pool(), offerId);
    if (!fresh) {
      gone(res, (await campaignById(pool(), campaign.id)) ? "offer" : "campaign");
      return;
    }
    res.status(status).json({ ...(await stewardView(campaign, fresh)), ...extra });
  };

  /**
   * K52 point 4: the read after a write. A campaign a TEST removal took meanwhile answers CAMPAIGN_GONE, never a 500 on
   * the missing row nor a 200 with nothing in it. Read AFTER the lists a route answers with, so a campaign still here
   * proves they were read whole.
   */
  const readBack = async (res: Response, id: string): Promise<CampaignRecord | null> => {
    const back = await campaignById(pool(), id);
    if (!back) gone(res, "campaign");
    return back;
  };

  /** K50 finding 4: a campaign write whose campaign a TEST removal took meanwhile wrote nothing, and answers 404. */
  const campaignWrite = async <T>(res: Response, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> => {
    try {
      return { ok: true, value: await fn() };
    } catch (err) {
      if (err instanceof CampaignGoneError) {
        gone(res, "campaign");
        return { ok: false };
      }
      // K53 point 7: the campaign row was not granted within 5 s; nothing was written.
      if (err instanceof CampaignBusyError) {
        gone(res, "busy");
        return { ok: false };
      }
      throw err;
    }
  };

  /** K6: who else holds the power and is named on none of these offers. */
  async function otherHolders(offers: readonly OfferRecord[], actor: string): Promise<string[]> {
    // K49 point 12, the review's M2: a holder named on the offer by address only is named on it too, never somebody else.
    const ids = new Set<string>([actor]);
    const keys = new Set<string>();
    for (const o of offers) {
      const named = namedOn(o);
      named.userIds.forEach((id) => ids.add(id));
      named.emailKeys.forEach((k) => keys.add(k));
    }
    const holders = deps.liveHoldersOf ? await deps.liveHoldersOf(MANAGE) : [];
    const out: string[] = [];
    for (const h of holders) {
      if (ids.has(h)) continue;
      const u = keys.size > 0 && deps.userById ? await deps.userById(h) : null;
      const key = personKeyOf(typeof u?.email === "string" ? u.email : null);
      if (key !== null && keys.has(key)) continue;
      out.push(h);
    }
    return out;
  }

  /** ROOM's gap 2: whether the maker and each holder with an account acknowledged the words in force (R32). */
  async function acknowledgementsOf(c: CampaignRecord, rec: OfferRecord) {
    const version = ackWordsOf(c).version;
    const out: Array<{ who: string; acknowledgedAt: string | null }> = [];
    out.push({ who: "maker", acknowledgedAt: (await acknowledgementOf(pool(), { userId: rec.userId, emailKey: rec.emailKey }, version))?.at ?? null });
    for (const h of rec.holders) if (h.userId && h.userId !== rec.userId) out.push({ who: h.ref, acknowledgedAt: (await acknowledgementOf(pool(), { userId: h.userId, emailKey: null }, version))?.at ?? null });
    return out;
  }

  /** Lots held by an offer in the shortlisted tier (shortlisted, accepted, confirmed and on), other than `except`. */
  const heldLots = (offers: readonly OfferRecord[], except: string) =>
    new Set(offers.filter((o) => o.offer.id !== except && o.offer.place.kind === "lot" && o.offer.place.assignedLotId && inTier(o.offer.state, "shortlisted")).map((o) => (o.offer.place as { assignedLotId: string }).assignedLotId));

  /**
   * K53 point 3 (the review's N4): the lots the table keeps, every one an offer holds while it is live (submitted and
   * waitlisted too) or held in the shortlisted tier. Who may be GIVEN a lot is `heldLots`, unchanged.
   */
  const keptLots = (offers: readonly OfferRecord[]) =>
    new Set(offers.filter((o) => o.offer.place.kind === "lot" && o.offer.place.assignedLotId && (o.offer.state === "submitted" || o.offer.state === "waitlisted" || inTier(o.offer.state, "shortlisted"))).map((o) => (o.offer.place as { assignedLotId: string }).assignedLotId));

  /** Whether `lotId` may be given to this offer: a confirmed lot of its category nobody in the shortlisted tier holds. */
  function lotRefusal(campaign: CampaignRecord, rec: OfferRecord, offers: readonly OfferRecord[], lotId: string): CrowdpoolAdminCode | null {
    if (rec.offer.place.kind !== "lot") return "BAD_BODY";
    const lot = campaign.settings.lots.find((l) => l.id === lotId);
    if (!lot || lot.categoryId !== rec.offer.place.categoryId) return "BAD_BODY";
    if (heldLots(offers, rec.offer.id).has(lotId)) return "LOT_TAKEN";
    // K10: the contract's canPlace. A lot whose own minimum the offer does not reach is refused, never assigned and then refused.
    const place = canPlace(rec.offer, lotId, campaign.settings, campaign.table);
    if (!place.ok) return place.code === "VALUE_BELOW_MINIMUM" ? "LOT_OUT_OF_REACH" : place.code === "HOLDER_UNVERIFIED" ? "HOLDER_UNVERIFIED" : "BAD_BODY";
    return null;
  }

  app.get("/api/admin/crowdpool/campaigns", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    res.json({ campaigns: (await listCampaigns(pool())).map(campaignSummary) });
  });

  app.post("/api/admin/crowdpool/campaigns", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const read = readCampaignBody(req.body, "draft", false);
    if (!read.ok) return no(res, 400, "BAD_BODY", { field: read.field });
    const partWorked = partWorkedIn(req.body);
    if (partWorked === null) return no(res, 400, "BAD_BODY", { field: "partWorked" });
    if (await slugTaken(pool(), read.write.slug)) return no(res, 409, "SLUG_TAKEN");
    const by = await actorId(req);
    let id: string;
    try {
      id = await insertCampaign(pool(), read.write, by, deps.now());
    } catch (err) {
      // K53 point 6 (the review's N10): a campaign made meanwhile under the same slug: the unique index answers.
      if ((err as { code?: unknown } | null)?.code === "ER_DUP_ENTRY") return no(res, 409, "SLUG_TAKEN");
      throw err;
    }
    // K46: a new campaign holds no offer, so the mark is set as asked.
    if (req.body?.test === true) await setTestMark(pool(), id, true, await actorId(req), deps.now());
    if (partWorked !== undefined && !(await campaignWrite(res, () => withCampaignWrite(pool(), id, (conn) => setPartWorked(conn, id, partWorked)))).ok) return;
    const c = await readBack(res, id);
    if (!c) return;
    res.status(201).json({ campaign: c, problems: settingsProblems(c.settings) });
  });

  app.get("/api/admin/crowdpool/campaigns/:id", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    res.json({
      campaign: c,
      problems: settingsProblems(c.settings),
      needs: await needsOf(pool(), c.id),
      agreement: await currentAgreement(pool(), c.id),
      updates: await updatesOf(pool(), c.id),
      interest: await interestCount(pool(), c.id),
      approvalsLog: await approvalsLog(pool(), c.id),
      offersOpen: offersOpen(c.settings, deps.today()),
      timeZone: deps.timezone?.() ?? null,
      today: deps.today(),
      ackVersion: ackWordsOf(c).version,
      // K60 G3: money_in's own words when it takes no cash in this currency, said while the campaign is set up.
      cashRefusal: deps.cashRefusal && /^[A-Z]{3}$/.test(c.settings.currency) ? await deps.cashRefusal(c.settings.currency) : null,
    });
  });

  // Written whole. Once an offer has been sent, the mode and the currency hold: changing either would
  // change what every sent offer is measured against.
  app.put("/api/admin/crowdpool/campaigns/:id", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const read = readCampaignBody(req.body, c.status, c.shared);
    if (!read.ok) return no(res, 400, "BAD_BODY", { field: read.field });
    const partWorked = partWorkedIn(req.body);
    if (partWorked === null) return no(res, 400, "BAD_BODY", { field: "partWorked" });
    if (await slugTaken(pool(), read.write.slug, c.id)) return no(res, 409, "SLUG_TAKEN");
    /**
     * What the save may not change, before the lock and again inside it: how it runs once an offer is sent, and (K56 point
     * 1, A1) the currency once the campaign has opened. Only a draft campaign, which holds no offer, changes its currency,
     * so no figure is ever read in another one and no stranger's draft decides it.
     */
    const lockedBy = async (db: import("../repos/crowdpool").Db): Promise<Refusal | null> => {
      const now = (await campaignById(db, c.id)) ?? c;
      const to = read.write.settings.currency;
      if (to !== now.settings.currency) {
        if (now.status !== "draft") return { status: 409, code: "CURRENCY_SETTLED", extra: {} };
        // K57 C3: a currency with another number of decimals would read every amount already stored at another scale.
        if (minorDigits(to) !== minorDigits(now.settings.currency)) {
          const held = [
            now.settings.categories.length > 0 ? "categories" : null,
            now.settings.lots.some((l) => l.minimumMinor !== null) ? "lots" : null,
            Object.keys(now.table.guides).length > 0 ? "guides" : null,
            (await needsOf(db, c.id)).some((n) => n.kind === "cash") ? "needs" : null,
          ].filter((x): x is string => x !== null);
          if (held.length > 0) return { status: 409, code: "CURRENCY_AMOUNTS_HELD", extra: { held } };
        }
      }
      // K63 point 2: settled when the campaign opens, as its currency is: the person reads it before they confirm.
      if (partWorked !== undefined && now.status !== "draft" && partWorked !== (now.settings.partWorked ?? "kept")) return { status: 409, code: "PART_WORKED_SETTLED", extra: {} };
      const sent = (await offersOfCampaign(db, c.id, { withDrafts: false })).length > 0;
      return sent && read.write.settings.mode !== now.settings.mode ? { status: 409, code: "SETTINGS_LOCKED", extra: {} } : null;
    };
    const early = await lockedBy(pool());
    if (early) return refuse(res, early);
    // K46: the TEST mark changes only while the campaign holds no offer, under its row's lock; first, so a refusal writes nothing.
    if (req.body?.test !== undefined) {
      if (typeof req.body.test !== "boolean") return no(res, 400, "BAD_BODY", { field: "test" });
      // K53 point 7: a lock not granted within 5 s is busy.
      const by = await actorId(req);
      const setMark = await campaignWrite(res, () => setTestMark(pool(), c.id, req.body.test, by, deps.now()));
      if (!setMark.ok) return;
      const marked = testMarkRefusal(setMark.value);
      if (marked === "NO_CAMPAIGN") return gone(res, "campaign");
      if (marked) return no(res, 409, marked, marked === "TEST_MARK_LOCKED" ? { votePath: { ...TEST_MARK_VOTE_PATH } } : {});
    }
    // K52 point 3: the save writes settings only, never `status` nor `shared` (a colleague's close or share stands); its
    // check runs again under the campaign row's exclusive lock.
    const saved = await campaignWrite(res, () =>
      withCampaignWrite(pool(), c.id, async (conn) => {
        const locked = await lockedBy(conn);
        if (locked) return locked;
        try {
          await updateCampaignSettings(conn, c.id, read.write, deps.now());
          if (partWorked !== undefined) await setPartWorked(conn, c.id, partWorked);
        } catch (err) {
          // K53 point 6 (N10): a slug another campaign took meanwhile, by the unique index's own answer.
          if ((err as { code?: unknown } | null)?.code === "ER_DUP_ENTRY") return "slug" as const;
          throw err;
        }
        return "saved" as const;
      }),
    );
    if (!saved.ok) return;
    if (saved.value === "slug") return no(res, 409, "SLUG_TAKEN");
    if (saved.value !== "saved") return refuse(res, saved.value);
    // K52 point 4: a removal after the write answers as gone, never a 500 on the missing row.
    const back = await readBack(res, c.id);
    if (!back) return;
    res.json({ campaign: back, problems: settingsProblems(back.settings) });
  });

  // The categories and the lots a steward types by hand (confirmed as they land). A lot an offer
  // holds in the shortlisted tier cannot be taken out from under it.
  app.put("/api/admin/crowdpool/campaigns/:id/lots", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const rawCats = Array.isArray(req.body?.categories) ? req.body.categories : null;
    const rawLots = Array.isArray(req.body?.lots) ? req.body.lots : null;
    if (!rawCats || !rawLots || rawCats.length > 50 || rawLots.length > 2000) return no(res, 400, "BAD_BODY", { field: rawCats ? "lots" : "categories" });
    const categories: LotCategory[] = [];
    /** K34: the categories the body leaves undescribed; each keeps the description it has when the table is written. */
    const keepsDescription = new Set<string>();
    for (const x of rawCats) {
      const label = words(x?.label, 120);
      const id = typeof x?.id === "string" && REF.test(x.id) ? x.id : label ? slugOf(label) : "";
      if (!label || !id || !isWhole(x?.minimumMinor) || categories.some((k) => k.id === id)) return no(res, 400, "BAD_BODY", { field: "categories" });
      // K34: stored as the contract's verdict returns it, or refused by its reason. A body that leaves the
      // description out keeps the one the category has, so an editor that knows nothing of it clears nothing.
      const described = x?.description === undefined ? { ok: true as const, description: null } : categoryDescriptionFrom(x.description);
      if (!described.ok) return no(res, 400, "BAD_BODY", { field: `categories.${id}.description`, reason: described.reason });
      if (x?.description === undefined) keepsDescription.add(id);
      categories.push({ id, label, minimumMinor: x.minimumMinor, ...(described.description === null ? {} : { description: described.description }) });
    }
    const lots: Lot[] = [];
    for (const x of rawLots) {
      const label = words(x?.label, 120);
      const id = typeof x?.id === "string" && REF.test(x.id) ? x.id : label ? slugOf(label) : "";
      const minimum = x?.minimumMinor === null || x?.minimumMinor === undefined ? null : isWhole(x.minimumMinor) ? x.minimumMinor : false;
      const placeRef = x?.placeRef === null || x?.placeRef === undefined || x?.placeRef === "" ? null : typeof x.placeRef === "string" && x.placeRef.length <= 64 ? x.placeRef : false;
      if (!label || !id || minimum === false || placeRef === false || !categories.some((k) => k.id === x?.categoryId) || lots.some((l) => l.id === id)) return no(res, 400, "BAD_BODY", { field: "lots" });
      lots.push({ id, label, categoryId: x.categoryId, minimumMinor: minimum, placeRef, source: "hand", confirmed: true });
    }
    /**
     * K52 points 1 and 2: the table's whole check, on the campaign and its offers as a read holds them: once for the quick
     * answer, and again inside the lock that replaces the table, where no lot can be given meanwhile. A hand lot never
     * takes a drafted lot's id, a lot an offer holds is never removed, and an undescribed category keeps the description
     * it has there (a description saved meanwhile stands).
     */
    const tableCheck = async (db: import("../repos/crowdpool").Db): Promise<{ ok: false; refusal: Refusal } | { ok: true; categories: LotCategory[] }> => {
      const now = (await campaignById(db, c.id)) ?? c;
      const clash = lots.find((l) => now.settings.lots.some((x) => x.id === l.id && x.source !== "hand"));
      if (clash) return refused({ status: 400, code: "BAD_BODY", extra: { field: "lots", lot: clash.id } });
      const kept = new Set([...lots.map((l) => l.id), ...now.settings.lots.filter((l) => l.source !== "hand").map((l) => l.id)]);
      const offersNow = await offersOfCampaign(db, c.id, { withDrafts: false });
      const dropped = Array.from(keptLots(offersNow)).filter((id) => !kept.has(id));
      if (dropped.length > 0) return refused({ status: 409, code: "LOT_HELD", extra: { lots: dropped } });
      // K56 point 4 (A4): nor is a lot an offer holds moved to a category the offer is not in, an accepted offer's included.
      const moved = offersNow.flatMap((o) => {
        if (o.offer.place.kind !== "lot" || !o.offer.place.assignedLotId || keptLots([o]).size === 0) return [];
        const held = o.offer.place.assignedLotId;
        const typed = lots.find((l) => l.id === held);
        return typed && typed.categoryId !== o.offer.place.categoryId ? [held] : [];
      });
      if (moved.length > 0) return refused({ status: 409, code: "LOT_HELD", extra: { lots: moved } });
      const described = (k: LotCategory): LotCategory => {
        if (!keepsDescription.has(k.id)) return k;
        const has = now.settings.categories.find((x) => x.id === k.id)?.description;
        return has ? { ...k, description: has } : k;
      };
      return { ok: true, categories: categories.map(described) };
    };
    const early = await tableCheck(pool());
    if (!early.ok) return refuse(res, early.refusal);
    const by = await actorId(req);
    const written = await campaignWrite(res, () =>
      withCampaignWrite(pool(), c.id, async (conn) => {
        const inside = await tableCheck(conn);
        if (inside.ok) await replaceLotTableLocked(conn, c.id, inside.categories, lots, by, deps.now());
        return inside;
      }),
    );
    if (!written.ok) return;
    if (!written.value.ok) return refuse(res, written.value.refusal);
    // K52 point 4: a removal after the write answers as gone, never a 500 on the missing row.
    const back = await readBack(res, c.id);
    if (!back) return;
    res.json({ campaign: back, problems: settingsProblems(back.settings) });
  });

  // K34: one category's description alone, so the room's editor never resends the lot table (ROOM's ask): a lot
  // another steward has just typed is never dropped by a description edit.
  app.put("/api/admin/crowdpool/campaigns/:id/categories/:categoryId/description", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const edit = descriptionEditOf(req.body);
    if (!edit.ok) return edit.code === "BAD_BODY" ? no(res, 400, "BAD_BODY", { field: "description" }) : no(res, 400, "BAD_DESCRIPTION", { reason: edit.reason });
    const described = await campaignWrite(res, () => setCategoryDescription(pool(), c.id, String(req.params.categoryId ?? ""), edit.description));
    if (!described.ok) return;
    if (!described.value) return no(res, 404, "NO_CATEGORY");
    const back = await readBack(res, c.id);
    if (!back) return;
    res.json({ campaign: back, problems: settingsProblems(back.settings) });
  });

  app.put("/api/admin/crowdpool/campaigns/:id/needs", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const raw = Array.isArray(req.body?.needs) ? req.body.needs : null;
    if (!raw || raw.length > 200) return no(res, 400, "BAD_BODY", { field: "needs" });
    const needs: Array<Omit<StoredNeed, "id"> & { id?: string | null }> = [];
    for (const n of raw) {
      const label = words(n?.label, 200);
      const unit = words(n?.unit, 40);
      const kind = String(n?.kind) as PartKind;
      if (!label || unit === false || !["role", "cash", ...APPRAISED_KINDS].includes(kind) || !twoPlaces(n?.wanted, 0, 1e15)) return no(res, 400, "BAD_BODY", { field: "needs" });
      if (n?.dueOn !== undefined && n?.dueOn !== null && !(typeof n.dueOn === "string" && DAY.test(n.dueOn))) return no(res, 400, "BAD_BODY", { field: "needs" });
      // REC-11: a thing asked for says how many, of what, by when.
      if ((APPRAISED_KINDS as readonly string[]).includes(kind) && (!unit || !n?.dueOn)) return no(res, 400, "BAD_BODY", { field: "needs", need: label });
      needs.push({ id: typeof n?.id === "string" ? n.id : null, kind, label, wanted: n.wanted, unit, dueOn: n?.dueOn ?? null, roleId: kind === "role" && typeof n?.roleId === "string" ? n.roleId : null });
    }
    if (!(await campaignWrite(res, () => replaceNeeds(pool(), c.id, needs))).ok) return;
    const after = await needsOf(pool(), c.id);
    if (!(await readBack(res, c.id))) return;
    res.json({ needs: after });
  });

  app.put("/api/admin/crowdpool/campaigns/:id/guides", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const raw = req.body?.guides && typeof req.body.guides === "object" ? req.body.guides : null;
    if (!raw) return no(res, 400, "BAD_BODY", { field: "guides" });
    const guides: ValueTable["guides"] = {};
    for (const [kind, g] of Object.entries(raw as Record<string, any>)) {
      const unit = words(g?.unit, 40);
      if (!(APPRAISED_KINDS as readonly string[]).includes(kind) || !unit || !isWhole(g?.valuePerUnitMinor)) return no(res, 400, "BAD_BODY", { field: `guides.${kind}` });
      guides[kind as keyof ValueTable["guides"]] = { unit, valuePerUnitMinor: g.valuePerUnitMinor };
    }
    if (!(await campaignWrite(res, () => replaceValueGuides(pool(), c.id, guides))).ok) return;
    const back = await readBack(res, c.id);
    if (back) res.json({ campaign: back });
  });

  // Opening needs whole settings: a campaign with a blank figure takes no offers (fails closed).
  app.post("/api/admin/crowdpool/campaigns/:id/status", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const to = req.body?.to as CampaignRowStatus;
    // A campaign that has accepted may take offers again in one press: it was already two (close, then open), and the
    // same opening checks run on it below.
    const allowed: Record<CampaignRowStatus, CampaignRowStatus[]> = { draft: ["open"], open: ["closed"], accepting: ["open", "closed"], closed: ["open"] };
    if (!(CAMPAIGN_STATUSES as readonly string[]).includes(to) || !allowed[c.status].includes(to)) return no(res, 409, "NOT_A_MOVE", { from: c.status, to });
    /** R33: offers open only once the village's approvals are on record and every setting is whole. */
    const openingRefusal = (k: CampaignRecord): Refusal | null => {
      if (to !== "open") return null;
      if (!k.settings.approvals) return { status: 409, code: "APPROVALS_MISSING", extra: {} };
      const problems = settingsProblems(k.settings);
      return problems.length > 0 ? { status: 409, code: "SETTINGS_INCOMPLETE", extra: { problems } } : null;
    };
    const early = openingRefusal(c);
    if (early) return refuse(res, early);
    // K56 point 6 (A6): through `withCampaignWrite`: the campaign row exclusively, 5 s at most, a lost race asked again.
    // K57 C4: opening's whole check again on the campaign as it stands under that lock.
    const moved = await campaignWrite(res, () =>
      withCampaignWrite(pool(), c.id, async (conn) => {
        const k = await campaignById(conn, c.id);
        const inside = k ? openingRefusal(k) : null;
        return inside ?? moveCampaignStatus(conn, c.id, c.status, to, deps.now());
      }),
    );
    if (!moved.ok) return;
    if (typeof moved.value === "object") return refuse(res, moved.value);
    if (!moved.value) return no(res, 409, "NOTHING_CHANGED");
    if (to === "open" && c.status === "draft") await emitCrowdpoolEvent({ kind: "campaign-opened", campaignId: c.id });
    // K49 (the review's L2): a campaign that closes ends its member notices, and the system closes their votes.
    if (to === "closed") for (const n of await liveNoticesOfCampaign(pool(), c.id)) await endNoticeAndTell(pool(), deps.noticeVote, n, "offer-ended", deps.now());
    const back = await readBack(res, c.id);
    if (back) res.json({ campaign: campaignSummary(back) });
  });

  app.post("/api/admin/crowdpool/campaigns/:id/agreement", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const title = words(req.body?.title, 200);
    const body = words(req.body?.body, 60_000);
    if (!title || !body) return no(res, 400, "BAD_BODY", { field: title ? "body" : "title" });
    const current = await currentAgreement(pool(), c.id);
    if (current && current.title === title && current.body === body) return no(res, 409, "NOTHING_CHANGED");
    const by = await actorId(req);
    const agreement = await campaignWrite(res, () => withCampaignWrite(pool(), c.id, (conn) => addAgreementVersion(conn, c.id, title, body, by, deps.now())));
    if (agreement.ok) res.status(201).json({ agreement: agreement.value });
  });

  app.post("/api/admin/crowdpool/campaigns/:id/updates", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const title = words(req.body?.title, 200);
    const body = words(req.body?.body, 20_000);
    if (!title || !body) return no(res, 400, "BAD_BODY", { field: title ? "body" : "title" });
    const by = await actorId(req);
    const added = await campaignWrite(res, () => withCampaignWrite(pool(), c.id, (conn) => addUpdate(conn, c.id, title, body, by, deps.now())));
    if (!added.ok) return;
    const id = added.value;
    const updates = await updatesOf(pool(), c.id);
    if (await readBack(res, c.id)) res.status(201).json({ id, updates });
  });

  app.put("/api/admin/crowdpool/campaigns/:id/share", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    if (typeof req.body?.shared !== "boolean") return no(res, 400, "BAD_BODY", { field: "shared" });
    // K46 (d): a TEST campaign is never shared to the hub, judged under the campaign row's lock.
    // K53 point 7: a lock not granted within 5 s is busy.
    const share = await campaignWrite(res, () => shareCampaignIf(pool(), c.id, req.body.shared, deps.now()));
    if (!share.ok) return;
    const shared = share.value;
    if (shared === "test") return no(res, 409, "TEST_NOT_SHARED");
    if (shared === "no-campaign") return gone(res, "campaign");
    const back = await readBack(res, c.id);
    if (back) res.json({ campaign: campaignSummary(back) });
  });

  // The shortlist board: every sent offer with its value and checks, the full tally (private here),
  // what the public reads beside it, lot conflicts and queues, the waitlist and accept all's preview.
  app.get("/api/admin/crowdpool/campaigns/:id/board", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const offers = await offersOfCampaign(pool(), c.id, { withDrafts: false });
    const rows = offers.map((o) => toTallyRow(o.offer, c.settings, c.table));
    const tally = tallyOf(rows);
    const needs = await needsOf(pool(), c.id);
    const queues: Record<string, string[]> = {};
    for (const lot of c.settings.lots) {
      const entries = offers.flatMap((o) => {
        if (o.offer.place.kind !== "lot" || !["submitted", "shortlisted", "waitlisted"].includes(o.offer.state)) return [];
        const rank = o.offer.place.preferredLotIds.indexOf(lot.id);
        return rank < 0 ? [] : [{ offerId: o.offer.id, rank: rank + 1, committedAt: o.committedAt }];
      });
      if (entries.length > 0) queues[lot.id] = preferenceQueue(entries, c.settings.lotAssignment);
    }
    const waitlist = waitlistOrder(offers.filter((o) => o.offer.state === "waitlisted").map((o) => ({ offerId: o.offer.id, position: o.waitlistPosition ?? Number.MAX_SAFE_INTEGER, waitlistedAt: o.waitlistedAt ?? o.updatedAt })));
    res.json({
      campaign: campaignSummary(c),
      offers: await Promise.all(offers.map(async (o) => ({ ...(await stewardView(c, o)), acknowledgements: await acknowledgementsOf(c, o) }))),
      tally,
      publicTally: publicTally(tally, c.settings),
      publicTallies: c.settings.publicTallies,
      targets: effectiveTargets(c.settings),
      cashPerOpenPlace: cashPerOpenPlace(c.settings, tally, c.settings.publicBasis),
      needs: needFill(needs, offers.map((o) => o.offer), c.settings.publicBasis),
      conflicts: lotConflicts(offers.map((o) => o.offer)),
      queues,
      waitlist,
      acceptAll: acceptAll(offers.map((o) => o.offer), c.settings, c.table, { asOf: deps.today() }),
    });
  });

  app.get("/api/admin/crowdpool/offers/:id", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const o = await offerOf(req, res, { ownAllowed: () => true });
    if (!o) return;
    res.json({ ...(await stewardView(o.campaign, o.rec)), acknowledgements: await acknowledgementsOf(o.campaign, o.rec), log: await offerEvents(pool(), o.rec.offer.id) });
  });

  // K49 point 1: the room's one panel for an offer that names the steward: ./crowdpoolNoticePanel.ts.
  registerNoticePanel(app, { deps, no, gone, offerOf: (req, res) => offerOf(req, res, { notice: true }), lotRefusal });

  // A steward's answer. `canMove` decides who may press it and whether it needs a reason. A move to
  // `accepted` goes only through accept all or a place offered in waitlist order.
  app.post("/api/admin/crowdpool/offers/:id/move", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const own = await offerOf(req, res, { notice: true });
    if (!own) return;
    // K55 point 2: the offer's mark as the page showed it.
    const basedOn = basedOnOf(res, req.body);
    if (basedOn === false) return;
    const o: Owned = { ...own, basedOn };
    const { rec, campaign } = o;
    const to = req.body?.to as OfferState;
    if (!(OFFER_STATES as readonly string[]).includes(to)) return no(res, 400, "BAD_BODY", { field: "to" });
    if (to === "accepted") return no(res, 409, "ACCEPT_THROUGH_ACCEPT_ALL");
    // K63 point 5: a confirmed co-founder leaves through the one door that counts the part they worked.
    if (to === "withdrawn") return no(res, 409, "WITHDRAW_THROUGH_LEAVING", { door: `/api/admin/crowdpool/offers/${rec.offer.id}/leaving` });
    const reason = words(req.body?.reason, 2000);
    const alternative = words(req.body?.alternative, 2000);
    if (reason === false || alternative === false) return no(res, 400, "BAD_BODY", { field: reason === false ? "reason" : "alternative" });
    const lotAsked = to === "shortlisted" && typeof req.body?.lotId === "string" ? (req.body.lotId as string) : null;
    const positionAsked = req.body?.waitlistPosition;
    if (to === "waitlisted" && positionAsked !== undefined && !intIn(positionAsked, 1, 100_000)) return no(res, 400, "BAD_BODY", { field: "waitlistPosition" });
    const now = deps.now();
    /** K52 point 1: the move's whole check, on the offer and its rivals as a view holds them; inside, under the lock, again. */
    const check = ({ campaign: c, rec: r, offers }: PressView): Checked<{ from: OfferState; stamps: MoveStamps; lot: string | null }> => {
      const verdict = canMove(r.offer.state, to, "steward", reason);
      if (!verdict.ok) return refused({ status: 409, code: "NOT_A_MOVE", extra: { code: verdict.code, from: r.offer.state, to } });
      const stamps: MoveStamps = { reason, alternative: to === "declined" ? alternative : null };
      if (to === "shortlisted") {
        const first = unverifiedRefusal(r) ?? shortlistRefusal(c, r, lotAsked, { reach: false });
        if (first) return refused(first);
        if (lotAsked !== null) {
          const lot = lotRefusal(c, r, offers, lotAsked);
          if (lot) return refused(lotRefusalOf(lot));
          stamps.assignedLotId = lotAsked;
        } else if (r.offer.place.kind === "lot" && r.offer.place.assignedLotId) {
          // K53 point 4 (the review's N4, N5): the lot already held is judged like one just chosen, so one that is gone,
          // or of another category, refuses (`LOT_UNASSIGNED`: choose a lot), as one another offer holds does.
          const held = lotRefusal(c, r, offers, r.offer.place.assignedLotId);
          if (held) return refused(heldLotRefusal(held));
        }
        const reach = shortlistRefusal(c, r, lotAsked);
        if (reach) return refused(reach);
      }
      if (to === "waitlisted") {
        const last = Math.max(0, ...offers.filter((x) => x.offer.state === "waitlisted").map((x) => x.waitlistPosition ?? 0));
        stamps.waitlistPosition = positionAsked ?? last + 1;
        stamps.waitlistedAt = now;
      }
      const lot = stamps.assignedLotId ?? (r.offer.place.kind === "lot" ? r.offer.place.assignedLotId ?? null : null);
      return { ok: true, plan: { from: r.offer.state, stamps, lot } };
    };
    // K49: on the steward's own offer, with nobody else to answer it, only a shortlist a passed notice covers.
    const act = (plan: { lot: string | null }): NoticeAct =>
      to === "shortlisted" ? { act: "shortlist", lotId: plan.lot } : to === "waitlisted" ? { act: "waitlist", positionAsked: positionAsked !== undefined } : { act: "other" };
    const moved = await stewardPress(o, check, act, async (conn, plan) => {
      if (!(await moveOffer(conn, rec.offer.id, plan.from, to, plan.stamps, now))) return false;
      await appendOfferEvent(conn, { offerId: rec.offer.id, kind: "moved", fromState: plan.from, toState: to, actorRole: "steward", note: reason }, now);
      return true;
    });
    if (!moved.ok) return gone(res, moved.gone);
    if ("refused" in moved.value) return refuse(res, moved.value.refused);
    if ("notice" in moved.value) return noticeRefusal(res, o, moved.value.notice);
    if ("own" in moved.value) return ownOfferRefusal(res, [moved.value.own], o.who!.id);
    if (!moved.value.done) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    if (to === "complete") await endLeases(rec.offer.id, o.actor ?? "steward");
    // The review's finding 11: an answer that ends the offer, by anybody, takes back its notice's permission and tells the
    // roll once; the vote runs its days and still counts (K51 point 1). A confirmed person's leaving does the same below.
    if (to === "declined" || to === "complete") await endNoticeOf(rec.offer.id);
    await emitCrowdpoolEvent({ kind: "offer-moved", campaignId: campaign.id, offerId: rec.offer.id, from: rec.offer.state, to });
    await viewAfter(res, campaign, rec.offer.id);
  });

  // K63 (R56): a confirmed co-founder is leaving. `{ dryRun: true }` answers what the press will do and writes nothing; the
  // press carries that answer's `shown` and does exactly it, or refuses. Every rule is in server/lib/crowdpoolLeaving.ts.
  app.post("/api/admin/crowdpool/offers/:id/leaving", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const own = await offerOf(req, res);
    if (!own) return;
    const { rec, campaign, who } = own;
    // The press posts to a ledger under the presser's name.
    if (who === null) return no(res, 400, "BAD_BODY", { field: "actor" });
    // K6, K10: by either address the presser holds, their account's (`offerOf`) or the one their device proved.
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    if (proved && isMine(rec, { id: who.id, emailKey: emailKeyOf(proved), emailKeys: [] })) return ownOfferRefusal(res, [rec], who.id);
    const basedOn = basedOnOf(res, req.body);
    if (basedOn === false) return;
    if (basedOn === null) return no(res, 400, "BAD_BODY", { field: "basedOn" });
    const lastDay: unknown = req.body?.lastDay;
    if (!isCalendarDay(lastDay)) return no(res, 400, "BAD_BODY", { field: "lastDay" });
    const clock = { today: deps.today(), timeZone: deps.timezone?.() || "UTC", seasonStart: deps.seasonStart };
    const notConfirmed = (r: OfferRecord): Refusal | null => (canMove(r.offer.state, "withdrawn", "steward").ok ? null : { status: 409, code: "LEAVING_NOT_CONFIRMED", extra: { state: r.offer.state } });
    if (stewardMark(rec, campaign) !== basedOn) return refuse(res, changedSince);
    const early = notConfirmed(rec);
    if (early) return refuse(res, early);
    // The part worked is read off the schedule. One whose writing failed at the yes is written here, as the daily sweep would
    // (once for each part, nothing when it stands), so a role is never read as having no period.
    try {
      await scheduleOffer(pool(), rec.offer.id, { timeZone: () => clock.timeZone, now: () => deps.now() });
    } catch (err) {
      if (err instanceof CampaignBusyError) return gone(res, "busy");
      throw err;
    }
    // K66 point 1: a record money_in already ended is set aside first, with no connection held, so it is asked about here.
    try {
      await setEndedAside({ pool: pool(), moneyIn: deps.moneyIn?.() ?? null }, rec.offer.id);
    } catch (err) {
      if (err instanceof CampaignBusyError) return gone(res, "busy");
      throw err;
    }
    if (req.body?.dryRun === true) {
      const conn = await pool().getConnection();
      const facts = await leavingFacts(conn, rec, clock, false).finally(() => conn.release());
      const made = leavingPlan(campaign, rec, facts, lastDay, clock);
      if (!made.ok) return refuse(res, outOfRange(made));
      const { names } = await stewardView(campaign, rec);
      // K65 point 7: everybody who gets a letter, by the name and the address a steward reads them under.
      const told = made.plan.told.map((ref) => {
        const h = names.holders.find((x) => x.ref === ref);
        return ref === "self" ? { name: names.maker, email: names.makerEmail } : { name: h?.accountName ?? h?.name ?? null, email: h?.email ?? null };
      });
      return res.json({ dryRun: true, plan: made.plan, shown: shownMark(made.plan), told });
    }
    const reason = words(req.body?.reason, 2000);
    if (reason === false) return no(res, 400, "BAD_BODY", { field: "reason" });
    if (reason === null || visibleText(reason) === "") return no(res, 400, "LEAVING_REASON_NEEDED");
    const notDone: unknown = req.body?.notDone ?? [];
    if (!Array.isArray(notDone) || notDone.length > 2000 || notDone.some((x) => typeof x !== "string")) return no(res, 400, "BAD_BODY", { field: "notDone" });
    const shown: unknown = req.body?.shown;
    if (typeof shown !== "string" || !/^[0-9a-f]{32}$/.test(shown)) return no(res, 400, "BAD_BODY", { field: "shown" });
    const now = deps.now();
    const check = ({ rec: r }: PressView): Checked<null> => {
      const no = notConfirmed(r);
      return no ? refused(no) : { ok: true, plan: null };
    };
    const left = await stewardPress({ ...own, basedOn }, check, () => ({ act: "other" }), (conn, _plan, view) =>
      leaveOn(conn as PoolConnection, { ...clock, pool: pool(), now }, view, { lastDay, reason, notDone, shown, by: who.id, byEmailKeys: [who.emailKey, proved] }),
    );
    if (!left.ok) return gone(res, left.gone);
    if ("refused" in left.value) return refuse(res, left.value.refused);
    if ("own" in left.value) return ownOfferRefusal(res, [left.value.own], who.id);
    if ("notice" in left.value) return noticeRefusal(res, own, left.value.notice);
    if (!left.value.done.ok) return refuse(res, left.value.done.refusal);
    // After the commit: the lease ends, so its units are locked no more, and the letter goes. The leaving stands either way.
    await endLeases(rec.offer.id, who.id).catch((err) => console.error(`[crowdpool] the lease of ${rec.offer.id} did not end after its leaving`, err));
    await endNoticeOf(rec.offer.id).catch((err) => console.error(`[crowdpool] the member notice of ${rec.offer.id} did not end after its leaving`, err));
    await emitCrowdpoolEvent({ kind: "offer-left", campaignId: campaign.id, offerId: rec.offer.id });
    const back = await readBack(res, campaign.id);
    if (back) await viewAfter(res, back, rec.offer.id);
  });

  app.post("/api/admin/crowdpool/offers/:id/lot", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const lotId = req.body?.lotId === null ? null : typeof req.body?.lotId === "string" ? req.body.lotId : undefined;
    // K56 point 7 (B1): clearing a lot gives nobody anything, so a steward may clear the lot their own offer holds. K57 C2:
    // only while it is submitted or waitlisted; from shortlisted on, a lot given back moves a rival's (accept all's plan).
    const ownClear = (r: OfferRecord) => lotId === null && (r.offer.state === "submitted" || r.offer.state === "waitlisted");
    const own = await offerOf(req, res, { ownAllowed: ownClear, notice: true });
    if (!own) return;
    if (lotId === undefined) return no(res, 400, "BAD_BODY", { field: "lotId" });
    // K55 point 2: the offer's mark as the page showed it.
    const basedOn = basedOnOf(res, req.body);
    if (basedOn === false) return;
    const o: Owned = { ...own, basedOn, ownAllowed: ownClear };
    const { rec, campaign } = o;
    const now = deps.now();
    /** K52 point 1: the lot press's whole check, before the lock and again inside it. */
    const check = ({ campaign: c, rec: r, offers }: PressView): Checked<{ state: OfferState }> => {
      if (!["submitted", "shortlisted", "waitlisted"].includes(r.offer.state)) return refused({ status: 409, code: "NOT_A_MOVE", extra: { code: "NOT_A_MOVE", from: r.offer.state } });
      // K56 point 7 (B1): a clear skips the holder check (it gives nobody anything); giving a lot keeps every check.
      const holders = lotId === null ? null : unverifiedRefusal(r);
      if (holders) return refused(holders);
      if (lotId !== null) {
        const lot = lotRefusal(c, r, offers, lotId);
        if (lot) return refused(lotRefusalOf(lot));
      }
      return { ok: true, plan: { state: r.offer.state } };
    };
    // K49: on the steward's own offer, only the lot its passed notice names.
    const assigned = await stewardPress(o, check, () => ({ act: "lot", lotId }), async (conn, plan) => {
      if (!(await assignLot(conn, rec.offer.id, plan.state, lotId, now))) return false;
      await appendOfferEvent(conn, { offerId: rec.offer.id, kind: lotId ? "lot-assigned" : "lot-cleared", actorRole: "steward", note: lotId }, now);
      return true;
    });
    if (!assigned.ok) return gone(res, assigned.gone);
    if ("refused" in assigned.value) return refuse(res, assigned.value.refused);
    if ("notice" in assigned.value) return noticeRefusal(res, o, assigned.value.notice);
    if ("own" in assigned.value) return ownOfferRefusal(res, [assigned.value.own], o.who!.id);
    if (!assigned.value.done) return no(res, 409, "NOTHING_CHANGED");
    await endLeases(rec.offer.id, o.actor ?? "steward", lotId);
    await viewAfter(res, campaign, rec.offer.id);
  });

  // An agreed value for an appraised or role part (cash counts at face and is never agreed), or the
  // answer to an add-on (REC-18).
  app.post("/api/admin/crowdpool/offers/:id/parts/:partId/agree", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const own = await offerOf(req, res, { notice: true });
    if (!own) return;
    // K55 point 2: the offer's mark as the page showed it.
    const basedOn = basedOnOf(res, req.body);
    if (basedOn === false) return;
    const o: Owned = { ...own, basedOn };
    const { rec, campaign } = o;
    const partId = String(req.params.partId ?? "");
    const part = rec.offer.parts.find((p) => p.id === partId);
    if (!part) return no(res, 404, "NO_OFFER");
    const actor = o.actor ?? "steward";
    const now = deps.now();
    const today = deps.today();
    const addOnAnswer = req.body?.addOn === "accepted" || req.body?.addOn === "declined" ? (req.body.addOn as "accepted" | "declined") : null;
    const v = req.body?.valueMinor;
    const keying = addOnAnswer === null && v !== null && req.body?.secondKey === true;
    type ValuePlan = { mode: "add-on" | "key" | "propose" | "agree"; ceiling: { ceilingMinor: number | null; needsSecondKey: boolean }; addOn: boolean };
    /**
     * K52 point 1: the value door's whole check, on the part as the offer holds it now (the person may have edited its
     * stated figure under a waiting press): the holders proved, the part there, cash at face, a value locked at the
     * yes, the ceiling, the second key's figure and its keyholder, a 0 the write would refuse. Before the lock and inside.
     * The store's guarded write judges the value once more on the row it writes.
     */
    const check = ({ campaign: c, rec: r }: PressView): Checked<ValuePlan> => {
      const holders = unverifiedRefusal(r);
      if (holders) return refused(holders);
      const p = r.offer.parts.find((x) => x.id === partId);
      if (!p) return refused({ status: 404, code: "NO_OFFER", extra: {} });
      // K53 point 1: a part whose value moved since the steward read it (agreed, cleared, or proposed for a second key) is
      // refused and never overwritten.
      const was = rec.offer.parts.find((x) => x.id === partId);
      const pendingOf = (x: OfferRecord) => x.partLinks[partId]?.pendingValueMinor ?? null;
      if ((was?.agreedValueMinor ?? null) !== (p.agreedValueMinor ?? null) || pendingOf(rec) !== pendingOf(r) || (was?.addOn ?? null) !== (p.addOn ?? null)) {
        return refused({ status: 409, code: "VALUE_MOVED", extra: { partId, agreedValueMinor: p.agreedValueMinor ?? null } });
      }
      const ceiling = agreedValueCeiling(p, c.settings);
      if (addOnAnswer !== null) return { ok: true, plan: { mode: "add-on", ceiling, addOn: true } };
      if (valueLockedAtConfirm(r.offer.state, p)) return refused({ status: 409, code: "VALUE_LOCKED_AT_CONFIRM", extra: { state: r.offer.state, partId: p.id } });
      if (p.kind === "cash") return refused({ status: 409, code: "CASH_AT_FACE", extra: {} });
      if (v !== null && !isWhole(v)) return refused({ status: 400, code: "BAD_BODY", extra: { field: "valueMinor" } });
      // K18: never above what the person stated (or the contract computes); a role with neither takes a second key.
      if (v !== null && (ceiling.ceilingMinor === null || v > ceiling.ceilingMinor)) return refused({ status: 422, code: ceiling.needsSecondKey ? "VALUE_OVER_CAP" : "VALUE_ABOVE_STATED", extra: { ceilingMinor: ceiling.ceilingMinor } });
      if (keying) {
        if ((r.partLinks[p.id]?.pendingValueMinor ?? null) !== v) return refused({ status: 409, code: "NOTHING_CHANGED", extra: {} });
        if (r.partLinks[p.id]?.pendingBy === actor) return refused({ status: 403, code: "SECOND_KEY_SAME_PERSON", extra: {} });
        return { ok: true, plan: { mode: "key", ceiling, addOn: Boolean(p.addOn) } };
      }
      if (v !== null && ceiling.needsSecondKey) {
        // K39 d and K41 a: a 0 proposed on an accepted offer's counted part, or on a core part at all, could only be keyed
        // into a refused write; refused at once (the key is judged again under the lock).
        const early = valueWriteRefusal(r.offer.state, p, v);
        if (early) return refused({ status: 409, code: early.code, extra: early.extra });
        return { ok: true, plan: { mode: "propose", ceiling, addOn: Boolean(p.addOn) } };
      }
      return { ok: true, plan: { mode: "agree", ceiling, addOn: Boolean(p.addOn) } };
    };
    // K49: on the steward's own offer, only a value at or under the person's own figure a passed notice covers; an
    // add-on's answer or value, a clear, and a value that needs a second key are somebody else's to give.
    const act = (plan: ValuePlan): NoticeAct =>
      plan.mode === "agree" ? { act: "value", valueMinor: v, ceilingMinor: plan.ceiling.ceilingMinor, needsSecondKey: plan.ceiling.needsSecondKey, addOn: plan.addOn } : { act: "other" };
    const done = await stewardPress(o, check, act, async (conn, plan, view) => {
      if (plan.mode === "add-on") {
        if (addOnAnswer === "accepted") {
          // K35: judged on the offer as it stands under its lock, so a value cleared meanwhile is seen (`addOnAcceptRefusal`).
          const r = await acceptAddOnIf(conn, rec.offer.id, partId, actor, (fresh) => addOnAcceptRefusal(fresh.offer, partId, view.campaign.settings, view.campaign.table, today), now);
          if (r.ok) await appendOfferEvent(conn, { offerId: rec.offer.id, partId, kind: "add-on-accepted", actorRole: "steward" }, now);
          return { mode: plan.mode, r } as const;
        }
        const ok = await answerAddOn(conn, rec.offer.id, partId, "declined", actor, now);
        if (ok) await appendOfferEvent(conn, { offerId: rec.offer.id, partId, kind: "add-on-declined", actorRole: "steward" }, now);
        return { mode: plan.mode, declined: ok } as const;
      }
      if (plan.mode === "key") {
        // K39 a and d: judged and read under the lock, so the letter's "from" is the figure the part held when the key landed.
        const r = await secondKeyPartValueIf(conn, rec.offer.id, partId, v as number, actor, refusedWrite(partId, v), now);
        if (r.ok) await appendOfferEvent(conn, { offerId: rec.offer.id, partId, kind: "value-agreed", actorRole: "second steward", note: String(v) }, now);
        return { mode: plan.mode, r } as const;
      }
      if (plan.mode === "propose") {
        const ok = await proposePartValue(conn, rec.offer.id, partId, v as number, actor);
        if (ok) await appendOfferEvent(conn, { offerId: rec.offer.id, partId, kind: "value-proposed", actorRole: "steward", note: String(v) }, now);
        return { mode: plan.mode, proposed: ok } as const;
      }
      // K36 b and K39 d: judged on the offer as it stands under its lock, so a clear (or a 0) meets an acceptance that
      // landed meanwhile. K39 a: the store answers with the offer read under the lock either side of the write.
      const r = await agreePartValueIf(conn, rec.offer.id, partId, v, actor, refusedWrite(partId, v), now);
      if (r.ok) await appendOfferEvent(conn, { offerId: rec.offer.id, partId, kind: v === null ? "value-cleared" : "value-agreed", actorRole: "steward", note: v === null ? null : String(v) }, now);
      return { mode: plan.mode, r } as const;
    });
    if (!done.ok) return gone(res, done.gone);
    if ("refused" in done.value) return refuse(res, done.value.refused);
    if ("notice" in done.value) return noticeRefusal(res, o, done.value.notice);
    if ("own" in done.value) return ownOfferRefusal(res, [done.value.own], o.who!.id);
    const out = done.value.done;
    if ("declined" in out) {
      if (!out.declined) return no(res, 409, "NOTHING_CHANGED");
      await emitCrowdpoolEvent({ kind: "add-on-answered", campaignId: campaign.id, offerId: rec.offer.id, partId, answer: "declined" });
    } else if ("proposed" in out) {
      if (!out.proposed) return no(res, 409, await afterRefusedValue(rec.offer.id, partId));
      return viewAfter(res, campaign, rec.offer.id, { secondKeyNeeded: true }, 202);
    } else if (out.mode === "add-on") {
      const r = out.r;
      if (!r.ok) return r.refusal ? no(res, r.refusal.status, r.refusal.code, r.refusal.extra) : no(res, 409, "NOTHING_CHANGED");
      await emitCrowdpoolEvent({ kind: "add-on-answered", campaignId: campaign.id, offerId: rec.offer.id, partId, answer: "accepted" });
    } else {
      const r = out.r;
      if (!r.ok) return r.refusal ? no(res, 409, r.refusal.code, r.refusal.extra) : no(res, 409, await afterRefusedValue(rec.offer.id, partId));
      await tellIfValueMoved(campaign, r.before, r.after, partId);
    }
    await viewAfter(res, campaign, rec.offer.id);
  });

  // K46 (e): an admin removes a TEST campaign whole once the test is done. The admin's repair power and the crowdpool's
  // own; the slug typed back; every lane's seam wired; nothing of it on any ledger (ENGINE's tables, FLOW's, ECON's), all
  // asked before anything is removed. Then FLOW and ECON remove theirs, and ENGINE its own in one locked transaction.
  app.post("/api/admin/crowdpool/campaigns/:id/remove-test", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    if (!(await guardCapability(req, res, "operator.recover"))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    if (!c.test) return no(res, 409, "NOT_A_TEST_CAMPAIGN");
    if (typeof req.body?.confirm !== "string" || req.body.confirm !== c.slug) return no(res, 400, "CONFIRM_MISMATCH");
    const seams = deps.testCampaignSeams ?? {};
    const unwired = TEST_REMOVAL_LANES.filter((lane) => !seams[lane]);
    if (unwired.length > 0) return no(res, 409, "TEST_REMOVAL_UNWIRED", { lanes: unwired });
    // One transaction for every lane: asked in order (ENGINE, FLOW, ECON), removed only if none reached a ledger.
    let done: Awaited<ReturnType<typeof removeTestCampaign>>;
    try {
      done = await removeTestCampaign(pool(), c.id, TEST_REMOVAL_LANES.map((lane) => seams[lane]!));
    } catch (e: any) {
      // A lost database race anywhere in the one transaction (a lane's or ENGINE's): everything was rolled back, and
      // pressing again is safe, so the steward reads that, never a raw database error.
      if (!TEST_REMOVAL_RACES.has(e?.code)) throw e;
      return no(res, 409, "TEST_REMOVAL_BUSY", { what: [String(e.code)] });
    }
    if (done.outcome === "not-test") return no(res, 409, "NOT_A_TEST_CAMPAIGN");
    if (done.outcome === "reached") return no(res, 409, "TEST_REACHED_LEDGER", { what: done.what });
    if (done.outcome === "no-campaign") return no(res, 404, "NO_CAMPAIGN");
    const removed = { offers: done.offers, lots: done.lots, deliveries: done.deliveries, letters: done.lanes.letters ?? 0, jobs: done.lanes.jobs ?? 0, moneyIn: done.lanes.moneyIn ?? 0 };
    await emitCrowdpoolEvent({ kind: "test-campaign-removed", campaignId: c.id, slug: c.slug, by: await actorId(req), removed });
    res.json({ ok: true, removed });
  });

  // R4, R11, C7: accept all, by the contract's own verdict. The press carries the list its preview
  // showed; a list that changed since is refused, so nobody is emailed whom the steward did not see.
  app.post("/api/admin/crowdpool/campaigns/:id/accept-all", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const all = await offersOfCampaign(pool(), c.id, { withDrafts: false });
    const who = await actorOf(req);
    const now = deps.now();
    // K49 point 10 (the review's M1): the steward's own shortlisted offers go in only on a passed notice that covers
    // accepting them on the lot it names; with somebody else to answer them, never. Each left out is said, and the rest
    // are accepted without it, so one steward's own offer never holds back every other co-founder.
    const mine = who === null ? [] : all.filter((o) => o.offer.state === "shortlisted" && isMine(o, who));
    const others = mine.length > 0 && who !== null ? await otherHolders(mine, who.id) : [];
    const skipped: Array<{ offer: string; code: string }> = [];
    const noticeLot = new Map<string, string | null>();
    for (const o of mine) {
      if (others.length > 0) {
        skipped.push({ offer: o.offer.id, code: "OWN_OFFER" });
        continue;
      }
      const live = await liveNoticeOfOffer(pool(), o.offer.id);
      const verdict = await noticeAllows(pool(), { campaign: c, rec: o, by: who!.id, act: { act: "accept", lotId: live?.lotId ?? null }, now });
      if (verdict.ok) noticeLot.set(o.offer.id, live?.lotId ?? null);
      else skipped.push({ offer: o.offer.id, code: verdict.code });
    }
    const leftOut = () => new Set(skipped.map((x) => x.offer));
    const verdictOf = () => acceptAll(all.filter((o) => !leftOut().has(o.offer.id)).map((o) => o.offer), c.settings, c.table, { asOf: deps.today() });
    let verdict = verdictOf();
    // A notice covers the lot it names only: an own offer the plan would place on another lot is left out too, once.
    const plannedFirst = new Map(verdict.plannedLots.map((p) => [p.offerId, p.lotId]));
    // K51 point 4: judged on the lot the offer would hold, the planned one, else the one it holds already.
    const heldLotOf = (id: string, planned: ReadonlyMap<string, string>): string | null => {
      const rec = all.find((o) => o.offer.id === id);
      return planned.get(id) ?? (rec && rec.offer.place.kind === "lot" ? rec.offer.place.assignedLotId ?? null : null);
    };
    const offLot = Array.from(noticeLot.entries()).filter(([id, lot]) => verdict.toAccept.includes(id) && heldLotOf(id, plannedFirst) !== lot);
    if (offLot.length > 0) {
      for (const [id] of offLot) skipped.push({ offer: id, code: "NOTICE_NOT_COVERED" });
      verdict = verdictOf();
    }
    if (String(req.query?.preview ?? "") === "1") return res.json({ preview: verdict, skipped });
    const expect = Array.isArray(req.body?.expect) ? [...req.body.expect].map(String).sort() : null;
    // K57 C5: each offer's mark, from the read that drew the figures the steward saw. Absent: the press works as before.
    const marks: unknown = req.body?.marks ?? null;
    if (marks !== null && (typeof marks !== "object" || Array.isArray(marks) || Object.values(marks).some((m) => typeof m !== "string"))) return no(res, 400, "BAD_BODY", { field: "marks" });
    const markOf = (id: string): string | undefined => (marks as Record<string, string> | null)?.[id];
    /**
     * K52 point 1: the set's whole check (every holder proved, the contract's yes, the set pressed on), on the plan and
     * the offers as a read holds them: once for the quick answer, and again under the lock on the offers read there.
     */
    const setRefusal = (v: typeof verdict, offersNow: readonly OfferRecord[], k: CampaignRecord): Refusal | null => {
      const inSet = offersNow.filter((o) => v.toAccept.includes(o.offer.id));
      const waitingOn = inSet.filter((o) => unverified(o).length > 0).map((o) => ({ offer: o.offer.id, holders: unverified(o) }));
      if (waitingOn.length > 0) return { status: 409, code: "HOLDER_UNVERIFIED", extra: { offers: waitingOn } };
      if (!v.ok) return { status: 409, code: "ACCEPT_ALL_SHUT", extra: { codes: v.codes, preview: v, skipped } };
      if (!expect || expect.join("\u0000") !== [...v.toAccept].sort().join("\u0000")) return { status: 409, code: "PREVIEW_STALE", extra: { preview: v, skipped } };
      if (inSet.some((o) => markOf(o.offer.id) !== undefined && markOf(o.offer.id) !== stewardMark(o, k))) return { status: 409, code: "PREVIEW_STALE", extra: { preview: v, skipped } };
      return null;
    };
    const early = setRefusal(verdict, all, c);
    if (early) return refuse(res, early);
    // K50 finding 1 (c): ONE transaction under the campaign's EXCLUSIVE lock, asked again on a lost race: everybody in
    // the set is accepted, or nobody. The campaign, its offers and each own offer's notice are read again under it, and
    // a set or a plan that no longer matches the preview pressed on is PREVIEW_STALE, with nothing written.
    const planKey = (v: typeof verdict) => [...v.toAccept].sort().join("\u0000") + "\u0001" + v.plannedLots.map((p) => `${p.offerId}=${p.lotId}`).sort().join("\u0000");
    let done: { ok: true; value: string[] } | { ok: false; gone: GoneRow };
    try {
      done = await underCampaignLock(pool(), c.id, null, async (conn) => {
        const held = await campaignById(conn, c.id);
        const fresh = await offersOfCampaign(conn, c.id, { withDrafts: false });
        if (!held) throw new AcceptAllStale({ preview: verdict, skipped });
        const again = acceptAll(fresh.filter((o) => !leftOut().has(o.offer.id)).map((o) => o.offer), held.settings, held.table, { asOf: deps.today() });
        // K53 point 5: whose offers they are, judged again here. One that came to name the steward while the press waited is
        // theirs; one that named them already goes in only on its notice, checked again below (K49).
        const ownNow = who === null ? [] : fresh.filter((o) => again.toAccept.includes(o.offer.id) && !noticeLot.has(o.offer.id) && isMine(o, who));
        if (ownNow.length > 0) throw new AcceptAllOwn(ownNow);
        const inside = setRefusal(again, fresh, held);
        if (inside) throw new AcceptAllStale(inside.extra, inside.code);
        if (planKey(again) !== planKey(verdict)) throw new AcceptAllStale({ preview: again, skipped });
        // R27, R29 item 2: by first come, first served each offer takes the lot the contract's plan gives it.
        const planned = new Map(again.plannedLots.map((p) => [p.offerId, p.lotId]));
        for (const id of again.toAccept) {
          const rec = fresh.find((o) => o.offer.id === id)!;
          const lot = planned.get(id) ?? null;
          if (noticeLot.has(id)) {
            // K49: an own offer goes in only on its notice, checked again here, on the lot it would hold (K51 point 4); one
            // that no longer covers it is a stale preview.
            const holds = lot ?? (rec.offer.place.kind === "lot" ? rec.offer.place.assignedLotId ?? null : null);
            const allowed = await noticeAllows(conn, { campaign: held, rec, by: who!.id, act: { act: "accept", lotId: holds }, now });
            if (!allowed.ok) throw new AcceptAllStale({ preview: again, skipped: [...skipped, { offer: id, code: allowed.code }] });
          }
          if (!(await moveOffer(conn, id, "shortlisted", "accepted", { acceptedAt: now, ...(lot ? { assignedLotId: lot } : {}) }, now))) throw new AcceptAllStale({ preview: again, skipped });
          await appendOfferEvent(conn, { offerId: id, kind: "moved", fromState: "shortlisted", toState: "accepted", actorRole: "steward", note: "accept all" }, now);
        }
        if (held.status === "open") await moveCampaignStatus(conn, c.id, "open", "accepting", now);
        return [...again.toAccept];
      }, { exclusive: true });
    } catch (err) {
      if (err instanceof AcceptAllStale) return no(res, 409, err.code, err.extra);
      if (err instanceof AcceptAllOwn && who !== null) return ownOfferRefusal(res, err.offers, who.id);
      throw err;
    }
    // K50 finding 6: a campaign a TEST removal took meanwhile accepted nobody and says so; never a 200 with nobody in it.
    if (!done.ok) return gone(res, done.gone);
    const accepted = done.value;
    await emitCrowdpoolEvent({ kind: "offers-accepted", campaignId: c.id, offerIds: accepted });
    res.json({ accepted, skipped, ifAllConfirm: verdict.ifAllConfirm });
  });

  // R12: a freed place goes to the waitlist IN ORDER. Only the first waiting offer may be offered it,
  // it must meet its minimum on the place it gets, and the place must be free.
  app.post("/api/admin/crowdpool/offers/:id/offer-place", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const own = await offerOf(req, res, { notice: true });
    if (!own) return;
    // K55 point 2: the offer's mark as the page showed it.
    const basedOn = basedOnOf(res, req.body);
    if (basedOn === false) return;
    const o: Owned = { ...own, basedOn };
    const { rec, campaign } = o;
    const lotBody = typeof req.body?.lotId === "string" ? (req.body.lotId as string) : null;
    const now = deps.now();
    const today = deps.today();
    /** K52 point 1: the freed place's whole check (its turn, its holders, its lot or seat, its values), before the lock and inside. */
    const check = ({ campaign: c, rec: r, offers }: PressView): Checked<{ stamps: MoveStamps; lotId: string | null }> => {
      const verdict = canMove(r.offer.state, "accepted", "steward");
      if (!verdict.ok || r.offer.state !== "waitlisted") return refused({ status: 409, code: "NOT_A_MOVE", extra: { code: verdict.ok ? "NOT_A_MOVE" : verdict.code, from: r.offer.state } });
      const order = waitlistOrder(offers.filter((x) => x.offer.state === "waitlisted").map((x) => ({ offerId: x.offer.id, position: x.waitlistPosition ?? Number.MAX_SAFE_INTEGER, waitlistedAt: x.waitlistedAt ?? x.updatedAt })));
      if (order[0] !== r.offer.id) return refused({ status: 409, code: "NOT_NEXT", extra: { next: order[0] ?? null } });
      const asked = r.offer.place.kind === "lot" ? (lotBody ?? r.offer.place.assignedLotId) : null;
      const first = unverifiedRefusal(r) ?? shortlistRefusal(c, r, asked, { reach: false });
      if (first) return refused(first);
      const tally = tallyOf(offers.map((x) => toTallyRow(x.offer, c.settings, c.table)));
      let lotId: string | null = null;
      if (r.offer.place.kind === "lot") {
        lotId = lotBody ?? r.offer.place.assignedLotId;
        if (!lotId) return refused({ status: 409, code: "LOT_UNASSIGNED", extra: {} });
        const lot = lotRefusal(c, r, offers, lotId);
        // K53 point 4: the lot it already holds, gone or of another category, asks for a lot to be chosen.
        if (lot) return refused(lotBody === null ? heldLotRefusal(lot) : lotRefusalOf(lot));
      } else if (r.offer.place.kind === "seat" && tally.shortlisted.places >= effectiveTargets(c.settings).places) {
        return refused({ status: 409, code: "NO_FREE_PLACE", extra: {} });
      }
      const reach = shortlistRefusal(c, r, lotId);
      if (reach) return refused(reach);
      const asPlaced = r.offer.place.kind === "lot" ? { ...r.offer, place: { ...r.offer.place, assignedLotId: lotId } } : r.offer;
      const offerCheck = checkOffer(asPlaced, c.settings, c.table, today);
      if (!offerCheck.ok) return refused({ status: 422, code: "OFFER_REFUSED", extra: { codes: offerCheck.refusals.map((x) => x.code) } });
      return { ok: true, plan: { stamps: { acceptedAt: now, ...(lotId ? { assignedLotId: lotId } : {}) }, lotId } };
    };
    // K49: on the steward's own offer, only a place on the lot its passed notice names (or a seat, for a seat).
    const placed = await stewardPress(o, check, (plan) => ({ act: "accept", lotId: plan.lotId }), async (conn, plan) => {
      if (!(await moveOffer(conn, rec.offer.id, "waitlisted", "accepted", plan.stamps, now))) return false;
      await appendOfferEvent(conn, { offerId: rec.offer.id, kind: "moved", fromState: "waitlisted", toState: "accepted", actorRole: "steward", note: "a freed place, offered in waitlist order" }, now);
      return true;
    });
    if (!placed.ok) return gone(res, placed.gone);
    if ("refused" in placed.value) return refuse(res, placed.value.refused);
    if ("notice" in placed.value) return noticeRefusal(res, o, placed.value.notice);
    if ("own" in placed.value) return ownOfferRefusal(res, [placed.value.own], o.who!.id);
    if (!placed.value.done) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE" });
    await emitCrowdpoolEvent({ kind: "place-offered", campaignId: campaign.id, offerId: rec.offer.id });
    await viewAfter(res, campaign, rec.offer.id);
  });

  // R33: the village records that its approvals are in place. Only a holder of the power; the record
  // names who and when, and every record stays in the log (crowdpool_approvals).
  app.post("/api/admin/crowdpool/campaigns/:id/approvals", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    const note = words(req.body?.note, 2000);
    if (!note) return no(res, 400, "BAD_BODY", { field: "note" });
    const by = await actorId(req);
    if (!by) return no(res, 400, "BAD_BODY", { field: "actor" });
    const recorded = await campaignWrite(res, () => withCampaignWrite(pool(), c.id, (conn) => recordApprovals(conn, c.id, by, note, deps.now())));
    if (!recorded.ok) return;
    const record = recorded.value;
    const log = await approvalsLog(pool(), c.id);
    if (await readBack(res, c.id)) res.status(201).json({ approvals: record, log });
  });

  // ENGINE-15, R23: lots from a CSV, every one a draft until a steward confirms it. With ?dryRun=1 it
  // answers what the file would make and stores nothing; a file with any problem imports nothing.
  app.post("/api/admin/crowdpool/campaigns/:id/lots/import", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res);
    if (!c) return;
    if (!/^[A-Z]{3}$/.test(c.settings.currency)) return no(res, 409, "SETTINGS_INCOMPLETE", { problems: ["currency"] });
    const csv = typeof req.body?.csv === "string" ? req.body.csv : null;
    if (csv === null || csv.length > 2_000_000) return no(res, 400, "BAD_BODY", { field: "csv" });
    const parsed = parseLotCsv(csv, c.settings.currency);
    const clash = parsed.lots.filter((l) => c.settings.lots.some((x) => x.id === l.id)).map((l) => l.id);
    if (String(req.query?.dryRun ?? "") === "1") return res.json({ dryRun: true, ...parsed, alreadyHeld: clash });
    if (parsed.problems.length > 0) return no(res, 422, "LOTS_REFUSED", { problems: parsed.problems });
    // K52 point 1: ONE transaction under the campaign row's exclusive lock. The file is read again on the campaign as
    // it stands there (its currency), and its categories are judged against the ones the campaign holds there, before
    // anything is written: a refused file writes no category and no lot.
    const importedOk = await campaignWrite(res, () =>
      withCampaignWrite(pool(), c.id, async (conn): Promise<{ refused: Refusal } | { categoriesAdded: string[]; added: string[]; skipped: string[] }> => {
        const held = await campaignById(conn, c.id);
        const file = held && held.settings.currency === c.settings.currency ? parsed : parseLotCsv(csv, held?.settings.currency ?? "");
        if (!held || !/^[A-Z]{3}$/.test(held.settings.currency)) return { refused: { status: 409, code: "SETTINGS_INCOMPLETE" as const, extra: { problems: ["currency"] } } };
        if (file.problems.length > 0) return { refused: { status: 422, code: "LOTS_REFUSED" as const, extra: { problems: file.problems } } };
        const merged = await mergeCategoriesLocked(conn, c.id, file.categories);
        if (merged.differing.length > 0 || merged.describedOtherwise.length > 0) {
          const problems = [
            ...merged.differing.map((id) => ({ line: 0, code: "CATEGORY_MINIMUM_DIFFERS", column: "category_minimum", category: id })),
            // K34: a file that describes a category the campaign has describes it as the campaign does.
            ...merged.describedOtherwise.map((id) => ({ line: 0, code: "CATEGORY_DESCRIPTION_DIFFERS", column: "category_description", category: id })),
          ];
          return { refused: { status: 422, code: "LOTS_REFUSED" as const, extra: { problems } } };
        }
        return { categoriesAdded: merged.added, ...(await addDraftLots(conn, c.id, file.lots, "csv")) };
      }),
    );
    if (!importedOk.ok) return;
    const imported = importedOk.value;
    if ("refused" in imported) return refuse(res, imported.refused);
    const back = await readBack(res, c.id);
    if (back) res.json({ dryRun: false, ...imported, campaign: back });
  });

  // R23: drafted lots (CSV or the founder's own agent) take no offer until a steward confirms them.
  app.post("/api/admin/crowdpool/lots/confirm", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const c = await campaignOf(req, res, "campaignId");
    if (!c) return;
    const ids = Array.isArray(req.body?.lotIds) ? req.body.lotIds.filter((x: unknown) => typeof x === "string" && REF.test(x)) : [];
    if (ids.length === 0 || ids.length > 2000) return no(res, 400, "BAD_BODY", { field: "lotIds" });
    const by = (await actorId(req)) ?? "steward";
    const confirmed = await campaignWrite(res, () => confirmLots(pool(), c.id, ids, by, deps.now()));
    if (!confirmed.ok) return;
    const changed = confirmed.value;
    const back = await readBack(res, c.id);
    if (back) res.json({ confirmed: changed, campaign: back });
  });
}
