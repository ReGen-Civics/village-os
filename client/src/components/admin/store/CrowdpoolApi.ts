/**
 * THE CROWDPOOL ROOM'S ONE DOOR TO THE SERVER: lane ENGINE's steward routes (server/routes/crowdpoolAdmin.ts on
 * `wt/crowdpool-engine`, read at `ecbccd25`), and where they are not served yet, the paths the room asked ENGINE for,
 * each marked GAP with the request the coordinator relayed.
 *
 * Every route here is behind `requireModule("crowdpool")` and `crowdpool.manage` on the server; the room asks nothing
 * while the module is off (CrowdpoolRoom.tsx).
 *
 * THE ROOM COMPUTES EVERY FIGURE ITSELF, FROM THE CONTRACT. It reads the campaign (settings, value table, needs,
 * updates, agreement) and the board (every sent offer, as the contract's `Offer`, with the steward's facts beside it),
 * puts them together into one `BoardRead` (`roomReadOf`, pure), and runs `tallyOf`, `acceptAll`, `checkOffer` and the
 * rest on it (CrowdpoolFigures.ts). The member page runs the same functions on the same rows, so a number in the room
 * equals the member page's for the same moment. ENGINE's own figures beside the offers are never drawn.
 */
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import type { CrowdpoolNoticeView } from "@shared/crowdpoolNotice";
import { moduleOffOf } from "@/lib/moduleOff";
import type { CampaignApprovals, CampaignNeed, CampaignSettings, Offer, OfferState, PartKind, PartWorkedRule, TokenRate, ValueTable } from "@shared/crowdpool/model";
import { unverifiedHolders, type OfferCheck } from "@shared/crowdpool/checks";
import type { LotImport } from "@shared/crowdpool/lots";
import type { LeavingPlan, LeftOffer } from "@shared/crowdpool/leaving";

const c = encodeURIComponent;

/** ENGINE's steward routes, and the gaps the room asked for. */
export const CROWDPOOL_ROUTES = {
  campaigns: "/admin/crowdpool/campaigns",
  campaign: (id: string) => `/admin/crowdpool/campaigns/${c(id)}`,
  /** K46 (e): an admin removes a test campaign and everything in it (ENGINE). */
  removeTest: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/remove-test`,
  board: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/board`,
  lots: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/lots`,
  /** K34: one category's description, `{ description: string | null }` (the room's default; ENGINE asked, 13 Dec). */
  categoryDescription: (campaignId: string, categoryId: string) => `/admin/crowdpool/campaigns/${c(campaignId)}/categories/${c(categoryId)}/description`,
  status: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/status`,
  agreement: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/agreement`,
  updates: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/updates`,
  share: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/share`,
  acceptAll: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/accept-all`,
  confirmLots: "/admin/crowdpool/lots/confirm",
  offer: (id: string) => `/admin/crowdpool/offers/${c(id)}`,
  move: (id: string) => `/admin/crowdpool/offers/${c(id)}/move`,
  /** K49: the member notice's panel for an offer that names the steward: read with `?lotId=`, opened with a POST. */
  notice: (id: string) => `/admin/crowdpool/offers/${c(id)}/notice`,
  lot: (id: string) => `/admin/crowdpool/offers/${c(id)}/lot`,
  agree: (offerId: string, partId: string) => `/admin/crowdpool/offers/${c(offerId)}/parts/${c(partId)}/agree`,
  offerPlace: (id: string) => `/admin/crowdpool/offers/${c(id)}/offer-place`,
  /** K63: a confirmed co-founder leaves; `{ dryRun: true }` shows what the press will do. */
  leaving: (id: string) => `/admin/crowdpool/offers/${c(id)}/leaving`,
  /** R33: the approvals record, append only (ENGINE `e3669d36`). */
  approvals: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/approvals`,
  /** R23: the pinned CSV through ENGINE, as a dry run first (ENGINE-15). */
  importLots: (id: string, dryRun: boolean) => `/admin/crowdpool/campaigns/${c(id)}/lots/import${dryRun ? "?dryRun=1" : ""}`,
  /** ROLES' doors into the one role system (R3; `server/routes/crowdpoolRoles.ts`, `ROLE_MARK_ROUTES`). */
  roles: "/admin/crowdpool/roles",
  roleMark: (roleId: string) => `/admin/crowdpool/roles/${c(roleId)}`,
  roleSeats: (offerId: string) => `/admin/crowdpool/offers/${c(offerId)}/role-seats`,
  /** ECON's money_in steward doors (`server/routes/crowdpoolMoneyIn.ts`). */
  moneyInDebts: "/admin/crowdpool/money-in/debts",
  /** K43 a (FLOW): the money records waiting for the viewer's second key, behind `cash.pay` alone. */
  secondKeyWaits: "/admin/crowdpool/second-key-waits",
  /** One record as its stewards see it, a waiting first press included (ECON `8fe41d58`). */
  moneyInOne: (recordId: string) => `/admin/crowdpool/money-in/${c(recordId)}`,
  moneyIn: (recordId: string, act: MoneyInAct) => `/admin/crowdpool/money-in/${c(recordId)}/${act}`,
  /** FLOW's lot lease, asked again by a steward (R19, K17, K24; `server/routes/crowdpoolDeliveries.ts`). */
  lease: (id: string) => `/admin/crowdpool/offers/${c(id)}/lease`,
  /** FLOW's delivery routes (K15, `server/routes/crowdpoolDeliveries.ts`). */
  deliveries: (id: string) => `/admin/crowdpool/campaigns/${c(id)}/deliveries`,
  delivery: (id: string, act: DeliveryAct) => `/admin/crowdpool/deliveries/${c(id)}/${act}`,
  /** GAP (R35): the legal switch's state and how many held records it would issue. A READ only: K13, no route writes the dial. */
  cashTokens: "/admin/crowdpool/cash-tokens",
  /** The village's dials, the one store for them (the Greenhouse edits them). */
  variables: "/admin/variables",
  /** Who is reading, for the second key. */
  profile: "/profile",
  /** The map's own masterplan (server/routes/mapMasterplan.ts): the room reads what is kept and never uploads a second way. */
  masterplan: "/map/masterplan",
} as const;

/** The dial keys the room reads. The legal switch is ENGINE's registration (R35); the cash Voice key is ECON's `voice.cash_pct` (R36, #2500), for all cash. */
export const CASH_TOKENS_DIAL = "crowdpool.cash_tokens_on";
export const CASH_VOICE_DIAL = "voice.cash_pct";
/** Where a dial is changed: its own page in the Greenhouse, the one home of every dial. */
export const dialDoor = (key: string) => `/admin?place=greenhouse&view=dials&variable=${c(key)}`;

export type DeliveryAct = "confirm" | "second-key" | "pause";

/** A campaign's phase (`crowdpool_campaigns.status`). */
export const CAMPAIGN_PHASES = ["draft", "open", "accepting", "closed"] as const;
export type CampaignPhase = (typeof CAMPAIGN_PHASES)[number];

// ── What ENGINE answers ─────────────────────────────────────────────────────

/** `GET /admin/crowdpool/campaigns`: one row per campaign. */
export interface CampaignSummary {
  id: string;
  slug: string;
  title: string;
  status: CampaignPhase;
  shared: boolean;
  mode: CampaignSettings["mode"];
  problems: string[];
  updatedAt: string;
}

/** A campaign whole (ENGINE's `CampaignRecord`). `settings.lots` holds EVERY lot, each with its source and `confirmed`. */
export interface CampaignRecord {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: CampaignPhase;
  shared: boolean;
  firstSharedAt: string | null;
  disclaimer: string | null;
  ackText: string | null;
  investorUrl: string | null;
  answerWithinDays: number | null;
  settings: CampaignSettings;
  table: ValueTable;
  createdAt: string;
  updatedAt: string;
}

export interface AgreementVersion {
  id: string;
  version: number;
  title: string;
  body: string;
  contentHash: string;
  createdAt: string;
}

export interface CampaignUpdate {
  id: string;
  title: string;
  body: string;
  postedAt: string;
}

export interface StoredNeed extends CampaignNeed {
  unit: string | null;
  dueOn: string | null;
}

/** `GET /admin/crowdpool/campaigns/:id` (ENGINE `e3669d36` serves the zone, the day, the ack version and the log). */
export interface CampaignRead {
  campaign: CampaignRecord;
  problems: string[];
  needs: StoredNeed[];
  agreement: AgreementVersion | null;
  updates: CampaignUpdate[];
  interest: number;
  /** The village's zone (IANA), null when the server has none set, and its day in that zone. */
  timeZone?: string | null;
  today?: string;
  /** R32: the version of the acknowledgement words now in force. */
  ackVersion?: string;
  /** K60 G3: money in's own words when it takes no cash in this campaign's currency, or null. */
  cashRefusal?: string | null;
  /** R33: every approvals record, newest first. */
  approvalsLog?: CampaignApprovals[];
}

export interface StoredHolder {
  ref: string;
  userId: string | null;
  name: string | null;
  /** K16, ENGINE's own record: when this holder's account or address was confirmed; null while unverified. */
  verifiedAt?: string | null;
}

/** ENGINE's per-part links: who agreed a value, and a value proposed above the computed one waiting for a second key (K18). */
export interface PartLinkRead {
  agreedBy?: string | null;
  pendingValueMinor: number | null;
  pendingBy: string | null;
}

/** One sent offer as the steward reads it (ENGINE's `stewardOffer`). */
export interface StewardOffer {
  offer: Offer;
  holders: StoredHolder[];
  madeBy: { member: boolean; address: string | null };
  check: OfferCheck;
  reason: string | null;
  alternative: string | null;
  waitlistPosition: number | null;
  committedAt: string | null;
  completedAt: string | null;
  acceptedAt: string | null;
  confirmedAt: string | null;
  agreement: { id: string; hash: string } | null;
  showName: boolean;
  displayName: string | null;
  partLinks?: Record<string, PartLinkRead>;
  /**
   * R32, as ENGINE serves it: the offer's maker (`who: "maker"`) and each holder with an account (`who`: the holder's
   * ref), with when they acknowledged the words NOW in force (`ackVersion`), or null when they have not.
   */
  acknowledgements?: Array<{ who: string; acknowledgedAt: string | null }>;
  /**
   * K49 (ENGINE): the member notice on an offer that names the steward, with nobody else to answer it: the one running or
   * passed, else the newest (`CrowdpoolNoticeView`, shared/crowdpoolNotice.ts).
   */
  notice?: CrowdpoolNoticeView | null;
  /** K55: the offer as this read showed it, opaque; a press on the offer sends it back as `basedOn`. */
  mark?: string;
  /** K63: the last day of a person who left after confirming, and what was counted. */
  left?: LeftOffer | null;
  /**
   * ENGINE's `stewardNamesOf` (admin only, never public): the maker by their account's name, else the name they typed,
   * and each holder's account name beside the name the maker typed. Walk 3 (W17): the person's "show my name" choice is
   * about the public list only, so a steward reads these. `makerEmail` is where a steward reaches the maker (ENGINE
   * 9688a207): the account's address, else the one the offer was made with.
   */
  names?: { maker: string | null; makerEmail?: string | null; holders?: Array<{ ref: string; name: string | null; accountName: string | null; email?: string | null }> };
}

/**
 * Walk 3 (W17): the names a steward reads for one offer. Each holder by the name the maker typed, else their account's
 * name, and the maker's own holder (`self`) by the maker's name; the maker alone when no holder has one. Steward only.
 * PURE.
 */
export function stewardPeopleOf(s: Pick<StewardOffer, "holders" | "names">): { maker: string | null; email: string | null; people: Array<{ ref: string; name: string | null; userId: string | null }> } {
  const named = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
  const maker = named(s.names?.maker);
  const served = new Map((s.names?.holders ?? []).map((h) => [h.ref, h]));
  const people = s.holders.map((h) => {
    const n = served.get(h.ref);
    return { ref: h.ref, name: named(h.name) ?? named(n?.name) ?? named(n?.accountName) ?? (h.ref === "self" ? maker : null), userId: h.userId };
  });
  return { maker, email: named(s.names?.makerEmail), people };
}

/** `GET /admin/crowdpool/campaigns/:id/board`. The room reads `offers` and `waitlist`; ENGINE's figures are not drawn. */
export interface EngineBoard {
  offers: StewardOffer[];
  waitlist: string[];
}

/** One line of an offer's log (`GET /admin/crowdpool/offers/:id`, `log`): by a role, never a stranger's name. */
export interface OfferEvent {
  id: string;
  offerId: string;
  partId: string | null;
  kind: string;
  fromState: OfferState | null;
  toState: OfferState | null;
  actorRole: string | null;
  note: string | null;
  at: string;
}

/** GAP: one scheduled delivery, in FLOW's maker shape plus what the steward reads (K8: both dates). */
export interface DeliveryRow {
  id: string;
  offerId: string;
  partId: string;
  kind: PartKind;
  dueOn: string;
  valueMinor: number;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
  /** The village equity it earns, in the token's own units at `tokenDecimals`; null while the rate is blank. */
  tokenUnits: number | null;
  /** The token's decimals, from the token registry (village equity is whole units). Absent reads as 0. */
  tokenDecimals?: number;
  /**
   * What keeps it from issuing now: owe reasons, or FLOW's `awaiting-money-in`. Empty once issued. Only `reversed`
   * once money in reversed its record (FLOW 83b73a1e, K36 c), issued or not: it never issues, or its units were taken back.
   */
  holds: string[];
  issued: boolean;
  /** Confirmed, and its units wait on a hold (R35). */
  held: boolean;
  /** The accounts that gave the first key and the second (FLOW serves ids; names are a gap). */
  recordedBy: string | null;
  secondKeyBy: string | null;
  moneyInId?: string | null;
  /** The day it arrived (K8, `received_on`), and the moment its units issued. */
  receivedOn: string | null;
  issuedAt: string | null;
  /**
   * K41 c: the money-in records this delivery had before, ended declined or disowned, oldest first, so a delivery recorded
   * again keeps its earlier record in view. As the room asked FLOW for it; absent until FLOW serves it.
   */
  /**
   * K60 G1, G2: what a confirmed delivery that waits for a steward's press still waits for, read now (FLOW's `waitsNow`):
   * empty when a press settles it, `refused` when its last press was refused and may be pressed again. Absent on every
   * other delivery.
   */
  waitsNow?: string[];
  earlierMoneyIn?: Array<{ id: string; status: string; recordedBy?: string | null }> | null;
  /**
   * K35 d, as FLOW serves it: when money in answered this delivery's ask with its FIRST record as a duplicate, the
   * facts it named in `differs` (money in's own names, `MONEY_IN_FACTS`). The first record's figures are the
   * delivery's; the later ask's are not kept. Absent, null or empty: nothing differed.
   */
  moneyInDiffers?: string[] | null;
  /**
   * money in's own state for this delivery's record (`MONEY_IN_STATES`), as FLOW serves it on the list (`c641b6ea`);
   * null with no record, or when money in could not be read.
   */
  moneyInStatus?: string | null;
}

/**
 * money in's states for a record, in its own order (`MONEY_IN_STATUSES` in ECON's `shared/moneyIn.ts`, whose comment
 * says what each one is). Keyed words in the room make a state added here fail to compile until it has words.
 */
export const MONEY_IN_STATES = ["awaiting_holder_yes", "awaiting_signoff", "in_notice", "held", "signed_off", "issued", "reversed", "disowned", "declined"] as const;
export type MoneyInState = (typeof MONEY_IN_STATES)[number];

/**
 * The second key's answer when money in lost every race it allows itself on the issue (ECON's `busy`, FLOW's 503
 * `MONEY_IN_REFUSED { moneyInCode: "busy" }`). The sign-off stands and nothing was refused: the issue is asked again by
 * the next press. PURE.
 */
export const issueBusy = (r: { code: string | null; extra: Record<string, unknown> }): boolean => r.code === "MONEY_IN_REFUSED" && r.extra.moneyInCode === "busy";

/** FLOW's hold for a delivery whose money-in record was reversed (`REVERSED_HOLD`, 83b73a1e, K36 c). */
export const REVERSED_HOLD = "reversed";

/**
 * Money in reversed this delivery's record: FLOW's `reversed` hold, or money in's own state where FLOW's read has not
 * caught up. A reversed record never moves again (ECON's `MOVES.reversed` is empty), so nothing is signed or issued for
 * it. PURE.
 */
export const isReversed = (row: Pick<DeliveryRow, "holds" | "moneyInStatus">): boolean =>
  (Array.isArray(row.holds) && row.holds.includes(REVERSED_HOLD)) || row.moneyInStatus === "reversed";

/** K39 e (the coordinator, 14 Dec 2026): FLOW's hold for a delivery whose money-in record was declined, K38's twin. */
export const DECLINED_HOLD = "declined";

/**
 * Money in declined this delivery's record (a sign-off holder refused it): FLOW's `declined` hold, or money in's own state
 * where FLOW's read has not caught up. A declined record never moves again and never issued (ECON's `MOVES.declined` is
 * empty), so nothing is signed or issued for it. PURE.
 */
export const isDeclined = (row: Pick<DeliveryRow, "holds" | "moneyInStatus">): boolean =>
  (Array.isArray(row.holds) && row.holds.includes(DECLINED_HOLD)) || row.moneyInStatus === "declined";

/** K39 e widened (FLOW 6fbae63f): FLOW's hold for a delivery whose money-in record the person disowned. */
export const DISOWNED_HOLD = "disowned";

/**
 * The person disowned this delivery's record ("it is not mine"): FLOW's `disowned` hold, or money in's own state. Like a
 * declined record it never issued and never moves again (ECON's `MOVES.disowned` is empty). PURE.
 */
export const isDisowned = (row: Pick<DeliveryRow, "holds" | "moneyInStatus">): boolean =>
  (Array.isArray(row.holds) && row.holds.includes(DISOWNED_HOLD)) || row.moneyInStatus === "disowned";

/**
 * The facts money in compares when one delivery is asked for again (`deliveryDiffers` in ECON's `shared/moneyIn.ts`,
 * #2493 `c5775240`): what `differs` can name. "rate" is the token rate itself; a different amount is named once, as
 * `amountMinor`. Keyed words in the room make a name added here fail to compile until it has words.
 */
export const MONEY_IN_FACTS = ["kind", "form", "userId", "amountMinor", "currency", "earmark", "receivedOn", "rate"] as const;
export type MoneyInFact = (typeof MONEY_IN_FACTS)[number];

/**
 * K35 d: what a delivery's `moneyInDiffers` names, in money in's order, split into the facts the room has words for
 * and any other name (kept, never dropped). Null when nothing differed or the field is not a list. PURE.
 */
export function differsOf(row: Pick<DeliveryRow, "moneyInDiffers">): { known: MoneyInFact[]; other: string[] } | null {
  const raw = row.moneyInDiffers;
  if (!Array.isArray(raw)) return null;
  const names = raw.filter((n): n is string => typeof n === "string" && n !== "");
  if (names.length === 0) return null;
  const known = MONEY_IN_FACTS.filter((f) => names.includes(f));
  const other = names.filter((n) => !(MONEY_IN_FACTS as readonly string[]).includes(n));
  return { known, other: Array.from(new Set(other)) };
}

/**
 * Every refusal FLOW writes to an offer's history as kind `lease`, or answers from the retry route (`LeaseResult` and
 * `OfferLeaseOutcome` in FLOW's `server/lib/crowdpoolLots.ts`, plus the route's own `PLACE_BUSY`). Keyed words in the
 * room make a code added here fail to compile until it has words.
 */
export const LEASE_CODES = [
  "LEASE_UNITS_SHORT",
  "LEASE_RATE_UNSET",
  "LOT_NOT_HELD_FOR_PERSON",
  "LOT_ALREADY_LEASED",
  "LEDGER_LOCK_REFUSED",
  "LOT_MINIMUM_UNSET",
  "NO_ACCOUNT",
  "TOKEN_UNREGISTERED",
  "OFFER_HOLDS_NO_LOT",
  "PLACE_BUSY",
] as const;
export type LeaseCode = (typeof LEASE_CODES)[number];

/** An offer's lot lease as its newest `lease` history entry says. */
export type LeaseState =
  | { kind: "none" }
  | { kind: "leased"; leaseId: string; units: number; locked: boolean; at: string }
  | { kind: "refused"; code: LeaseCode | null; note: string; at: string };

/**
 * The lease state from an offer's history (FLOW's `noteLeaseAttempt`): the NEWEST `lease` entry by time, never the
 * first or the last in the list. Its note is a code, or `<leaseId>: N units` with `, locked` when the ledger locked
 * them. A note the room does not know reads as a refusal with no code. PURE.
 */
export function leaseStateOf(log: readonly OfferEvent[]): LeaseState {
  const leases = log.filter((e) => e.kind === "lease").sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const last = leases[leases.length - 1];
  if (!last) return { kind: "none" };
  const note = (last.note ?? "").trim();
  const held = /^(.+): (\d+) units(, locked)?$/.exec(note);
  if (held) return { kind: "leased", leaseId: held[1]!, units: Number(held[2]), locked: held[3] !== undefined, at: last.at };
  const code = (LEASE_CODES as readonly string[]).includes(note) ? (note as LeaseCode) : null;
  return { kind: "refused", code, note, at: last.at };
}

export interface CashTokens {
  on: boolean;
  /** Held records that turning the switch on would issue. */
  heldRecords: number;
  /** ECON: the units those records hold, and both counts per campaign (read only, K13). */
  heldUnits?: number;
  byCampaign?: Record<string, { records: number; units: number }>;
}

/** A role of the village's own, with the crowdpool's mark (ROLES, `CrowdpoolRoleMark`). */
export interface RoleMarkRow {
  roleId: string;
  name: string;
  circleId: string | null;
  /** The crowdpool's mark (`org_roles.crowdpool_listed`), the PUT body's word. */
  listed: boolean;
  /** The role card's own listing (0362): an unlisted card stays out of the library even when marked. */
  roleListed: boolean;
  comingSoon: boolean;
  /** What the offer builder offers now: marked AND the card listed. */
  inLibrary: boolean;
}
/** ROLES' refusals, keyed for the room's words. */
export const ROLE_MARK_CODES = ["module_off", "listed_boolean", "no_such_role", "bad_id"] as const;
export type RoleMarkCode = (typeof ROLE_MARK_CODES)[number];

/** Where one role part stands in the role system (ROLES, `CrowdpoolRoleSeat`). */
export interface RoleSeatRow {
  partId: string;
  roleId: string;
  candidateUserId: string;
  /** In chain order: the first application, then each renewal. */
  applications: Array<{ id: string; status: string; termEndsAt: string | null }>;
  /** The village did not adopt the last renewal: the steward decides whether to pause; nothing pauses on its own. */
  refusedRenewal: boolean;
}

/** ECON's money_in steward acts. */
export type MoneyInAct = "reverse" | "decline" | "write-off" | "restate-voice";
/** A reversed money_in record still owing (K17), as ECON's debts list serves it. */
export interface MoneyInDebt {
  recordId: string;
  userId: string;
  debtUnits: number;
  tokenSlug: string;
  receivedOn: string;
  endReason: string | null;
  /** A write-off waiting for its second steward (K24): who pressed first, and when (ECON `8fe41d58`). */
  writeOffFirstBy?: string | null;
  writeOffFirstAt?: string | null;
}
/** The fields of ECON's `MoneyInRecord` a press's answer shows (two-steward states, K24, K25). */
export interface MoneyInRecordSeen {
  id: string;
  status?: string;
  debtUnits?: number;
  writtenOffUnits?: number;
  writeOffFirstBy?: string | null;
  writeOffFirstAt?: string | null;
  voiceBasisMinor?: number | null;
  voiceCurrency?: string | null;
  voiceRestatedBasisMinor?: number | null;
  restateFirstBy?: string | null;
  restateFirstBasisMinor?: number | null;
  restateFirstAt?: string | null;
}
/**
 * Every refusal ECON's money_in doors answer: money_in's `MoneyInRefusalCode` and the routes' own (`reason_required`,
 * `not_a_holder`, `own_record`). Keyed for the room's words, so a code added here fails to compile until worded.
 */
export const MONEY_IN_CODES = [
  "invalid",
  "rate_unset",
  "too_large",
  "duplicate_receipt",
  "not_found",
  "not_yours",
  "not_the_record",
  "wrong_state",
  "signoff_self",
  "signoff_not_role",
  "signoff_recorder",
  "held",
  "ledger_refused",
  "writeoff_needs_two",
  "currency_unset",
  "needs_two_stewards",
  "reason_required",
  "not_a_holder",
  "own_record",
] as const;
export type MoneyInCode = (typeof MONEY_IN_CODES)[number];

// ── What the room computes from ─────────────────────────────────────────────

/** One campaign's head, as the room's heading reads it. */
export interface CampaignHead {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: CampaignPhase;
  shared: boolean;
  /** The village's zone. "UTC", and `zoneKnown` false, until ENGINE serves it. */
  timeZone: string;
  zoneKnown: boolean;
  disclaimer: string | null;
  ackText: string | null;
  investorUrl: string | null;
  answerWithinDays: number | null;
  firstSharedAt: string | null;
  agreement: AgreementVersion | null;
  ackVersion: string | null;
  cashRefusal: string | null;
  approvalsLog: CampaignApprovals[] | null;
}

/** What only the steward reads about one offer, from ENGINE's steward offer. */
export interface OfferFacts {
  offerId: string;
  /** The names on the offer. Steward only; never in a public read. */
  names: string[];
  /** Accounts on the offer, so the room can refuse a key on one's own offer before the press (K6, K9). */
  userIds: string[];
  /** Each holder by ref, with a name when one is on record, for the lines that name a holder (R32). */
  people: Array<{ ref: string; name: string | null; userId: string | null }>;
  /** Walk 3 (W17): the maker by their account's name, and where a steward reaches them (ENGINE's `makerEmail`). */
  maker?: string | null;
  makerEmail?: string | null;
  /**
   * K16: the refs of holders not yet verified persons, by the contract's `unverifiedHolders` on the offer as served,
   * so the room, ENGINE's checks and the member page read one answer. ENGINE carries `accountRef` / `verifiedEmail`.
   */
  unverified: string[];
  /** K18: a value proposed for a part and waiting for another steward's second key, by part id. */
  pending: Record<string, { valueMinor: number; by: string | null }>;
  committedAt: string | null;
  completedAt: string | null;
  stateReason: string | null;
  alternative: string | null;
  waitlistPosition: number | null;
  acceptedAt: string | null;
  confirmedAt: string | null;
  /** Null until ENGINE serves acknowledgements (R32). */
  acknowledgements: StewardOffer["acknowledgements"] | null;
  notice: StewardOffer["notice"] | null;
  /** K55: the offer's mark as the board read it, sent back with a press on it (`basedOn`); null from an older server. */
  mark: string | null;
  /** K63: the last day of a person who left after confirming, and what was counted. */
  left?: LeftOffer | null;
}

/** Everything the room computes from, put together from the reads. */
export interface BoardRead {
  campaign: CampaignHead;
  settings: CampaignSettings;
  table: ValueTable;
  needs: CampaignNeed[];
  offers: Offer[];
  facts: OfferFacts[];
  /** Null until FLOW's deliveries are served. */
  deliveries: DeliveryRow[] | null;
  updates: CampaignUpdate[];
  /** The village's day, YYYY-MM-DD. */
  today: string;
  /** ENGINE's board asks `acceptAll` with no comment window; the room asks it the same way. */
  commentWindowOpen: boolean;
  /**
   * Who is reading. K42: `cashPay` says whether they hold `cash.pay`, the second key's power, read from their own keys
   * (`/api/me/capabilities`); null or absent when those could not be read, and then nothing is hidden: every route still
   * guards itself.
   */
  /** K46: `admin` says whether they hold `operator.recover`, the admin's repair power a test campaign's removal asks. */
  you: { id: string | null; cashPay?: boolean | null; admin?: boolean | null };
  dials: { cashTokensOn: boolean | null; cashVoicePct: number | null; heldRecords: number | null; heldUnits: number | null; campaignHeld: { records: number; units: number } | null };
  /** Walk 3 (W18): each role's name by its id, from ROLES' list; absent or null until it is read. */
  roleNames?: Record<string, string> | null;
}

/** The day in a zone, YYYY-MM-DD. PURE but for the clock handed in. */
export function dayIn(timeZone: string, at: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
    const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${v("year")}-${v("month")}-${v("day")}`;
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/** The dial value in the variables answer: the same reading the Greenhouse uses (`gardenDialFrom`). PURE. */
export function dialFrom(body: unknown, key: string): unknown {
  const categories = (body as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(categories)) return undefined;
  for (const cat of categories) {
    const variables = (cat as { variables?: unknown } | null)?.variables;
    if (!Array.isArray(variables)) continue;
    for (const v of variables) {
      const row = v as { key?: unknown; value?: unknown; default?: unknown } | null;
      if (row?.key === key) return row.value ?? row.default;
    }
  }
  return undefined;
}

/** The reads, put together into what the room computes from. PURE: the clock comes in. */
export function roomReadOf(
  read: CampaignRead,
  board: EngineBoard,
  extra: { deliveries: DeliveryRow[] | null; youId: string | null; variables: unknown; cashTokens: CashTokens | null; now: Date; roles?: RoleMarkRow[] | null; held?: ReadonlySet<string> | null },
): BoardRead {
  const rec = read.campaign;
  const zone = read.timeZone && read.timeZone.trim() ? read.timeZone : null;
  const cashOn = dialFrom(extra.variables, CASH_TOKENS_DIAL);
  const voice = dialFrom(extra.variables, CASH_VOICE_DIAL);
  return {
    campaign: {
      id: rec.id,
      slug: rec.slug,
      title: rec.title,
      summary: rec.summary,
      status: rec.status,
      shared: rec.shared,
      timeZone: zone ?? "UTC",
      zoneKnown: zone !== null,
      disclaimer: rec.disclaimer,
      ackText: rec.ackText,
      investorUrl: rec.investorUrl,
      answerWithinDays: rec.answerWithinDays,
      firstSharedAt: rec.firstSharedAt,
      agreement: read.agreement,
      ackVersion: read.ackVersion ?? null,
      cashRefusal: read.cashRefusal ?? null,
      approvalsLog: read.approvalsLog ?? null,
    },
    settings: rec.settings,
    table: rec.table,
    needs: read.needs,
    offers: board.offers.map((s) => s.offer),
    facts: board.offers.map((s) => {
      const who = stewardPeopleOf(s);
      const names = who.people.map((p) => p.name).filter((n): n is string => n !== null);
      return {
      offerId: s.offer.id,
      names: names.length ? names : who.maker ? [who.maker] : [],
      userIds: s.holders.map((h) => h.userId).filter((u): u is string => !!u),
      people: who.people,
      maker: who.maker,
      makerEmail: who.email,
      unverified: unverifiedHolders(s.offer),
      pending: Object.fromEntries(
        Object.entries(s.partLinks ?? {})
          .filter(([, l]) => typeof l?.pendingValueMinor === "number")
          .map(([partId, l]) => [partId, { valueMinor: l.pendingValueMinor as number, by: l.pendingBy ?? null }]),
      ),
      committedAt: s.committedAt,
      completedAt: s.completedAt,
      stateReason: s.reason,
      alternative: s.alternative,
      waitlistPosition: s.waitlistPosition,
      acceptedAt: s.acceptedAt,
      confirmedAt: s.confirmedAt,
      acknowledgements: s.acknowledgements ?? null,
      notice: s.notice ?? null,
      mark: s.mark ?? null,
      left: s.left ?? null,
      };
    }),
    deliveries: extra.deliveries,
    updates: read.updates,
    today: read.today ?? dayIn(zone ?? "UTC", extra.now),
    commentWindowOpen: false,
    // K42: whether the viewer holds `cash.pay`, the second key's power, from their own keys; null when they could not be read.
    you: { id: extra.youId, cashPay: extra.held ? extra.held.has("cash.pay") : null, admin: extra.held ? extra.held.has("operator.recover") : null },
    dials: {
      cashTokensOn: extra.cashTokens ? extra.cashTokens.on : cashOn === undefined ? null : cashOn === true || String(cashOn) === "true",
      cashVoicePct: voice === undefined || voice === null || !Number.isFinite(Number(voice)) ? null : Number(voice),
      heldRecords: extra.cashTokens ? extra.cashTokens.heldRecords : null,
      heldUnits: typeof extra.cashTokens?.heldUnits === "number" ? extra.cashTokens.heldUnits : null,
      campaignHeld: extra.cashTokens?.byCampaign?.[rec.id] ?? null,
    },
    roleNames: extra.roles ? Object.fromEntries(extra.roles.filter((r) => typeof r.name === "string" && r.name.trim() !== "").map((r) => [r.roleId, r.name.trim()])) : null,
  };
}

// ── Reading ─────────────────────────────────────────────────────────────────

/** A read, kept with its status, so a refusal, a module that is off, a route not served yet and a failure each say what they are. */
export type Got<T> =
  | { phase: "loading" }
  | { phase: "ready"; body: T }
  | { phase: "off"; module: string }
  | { phase: "absent" }
  | { phase: "refused"; status: number; message: string | null }
  | { phase: "failed"; status: number; message: string | null };

/** What a press came back with. A refusal keeps the server's code and words. */
export type Pressed<T> = { ok: true; body: T } | { ok: false; status: number; code: string | null; message: string | null; extra: Record<string, unknown> };

/** The server's answer read into a `Got`. A 404 that is no module answer is a route not served yet. PURE. */
export function gotOf<T>(status: number, ok: boolean, body: unknown, isShape: (b: unknown) => b is T): Got<T> {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const off = moduleOffOf(typeof b?.error === "string" ? b.error : null, typeof b?.module === "string" ? b.module : null, "crowdpool");
  if (off !== null) return { phase: "off", module: off };
  if (ok && isShape(body)) return { phase: "ready", body };
  if (status === 404 && (!b || typeof b.error !== "string" || !/^NO_/.test(b.error))) return { phase: "absent" };
  const message = b ? refusal(b, "") || null : null;
  if (status === 401 || status === 403) return { phase: "refused", status, message };
  return { phase: "failed", status, message };
}

export async function getJson<T>(path: string, token: string, isShape: (b: unknown) => b is T): Promise<Got<T>> {
  try {
    const r = await fetch(`${API_BASE}${path}`, { headers: authHeaders(token) });
    const body = await r.json().catch(() => null);
    return gotOf(r.status, r.ok, body, isShape);
  } catch {
    return { phase: "failed", status: 0, message: null };
  }
}

export async function send<T>(path: string, token: string, method: "POST" | "PUT", payload: unknown): Promise<Pressed<T>> {
  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method,
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify(payload ?? {}),
    });
    const body = await r.json().catch(() => null);
    if (r.ok) return { ok: true, body: body as T };
    const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    return { ok: false, status: r.status, code: typeof b.error === "string" ? b.error : null, message: body ? refusal(body, "") || null : null, extra: b };
  } catch {
    return { ok: false, status: 0, code: null, message: null, extra: {} };
  }
}

const isObj = (b: unknown): b is Record<string, unknown> => !!b && typeof b === "object" && !Array.isArray(b);

/** K49: what the member notice's panel reads (ENGINE's `GET /admin/crowdpool/offers/:id/notice`). */
export interface NoticePanelRead {
  needed: boolean;
  notice?: CrowdpoolNoticeView | null;
  lots?: Array<{ id: string; label: string }>;
  lotId?: string | null;
  words?: { title: string; doc: string };
  wordsHash?: string;
  rule?: { rollSize: number | null; turnoutPct: number | null };
  canOpen?: boolean;
  /** K51 point 5: why no notice can open now, said in place of a dead button. */
  blocked?: "STOPPED" | "VOTE_STILL_COUNTS" | "NO_LOT_IN_REACH" | "NOBODY_CAN_VOTE" | null;
}
export const isNoticePanel = (b: unknown): b is NoticePanelRead => isObj(b) && typeof b.needed === "boolean";

export const isCampaignList = (b: unknown): b is { campaigns: CampaignSummary[] } => isObj(b) && Array.isArray(b.campaigns);
export const isCampaignRead = (b: unknown): b is CampaignRead => isObj(b) && isObj(b.campaign) && isObj((b.campaign as Record<string, unknown>).settings) && Array.isArray(b.needs) && Array.isArray(b.updates);
export const isEngineBoard = (b: unknown): b is EngineBoard => isObj(b) && Array.isArray(b.offers);
export const isOfferWithLog = (b: unknown): b is StewardOffer & { log: OfferEvent[] } => isObj(b) && isObj(b.offer) && Array.isArray(b.log);
export const isDeliveries = (b: unknown): b is { deliveries: DeliveryRow[] } => isObj(b) && Array.isArray(b.deliveries);

/**
 * K43 a: one money record waiting for a second key, as FLOW's `cash.pay`-gated read serves it (FLOW, 14 Dec 2026): only
 * what the signer needs, and only records whose person has said yes (money in's `awaiting_signoff`). FLOW leaves out the
 * caller's own (recorded by them, paying them, or naming them). No fingerprint: that is the person's own confirmation,
 * which money in keeps from every steward read and neither press takes.
 */
export interface SecondKeyWait {
  deliveryId: string;
  moneyInId: string;
  campaignId: string;
  campaignTitle: string;
  /** The person it pays, by the name a steward reads; null when none is on record. */
  person: string | null;
  /** The part's kind (the contract's `PartKind`), and the person's own word for goods ("tractor"). */
  kind: string;
  unit?: string | null;
  amountMinor: number;
  currency: string;
  /** The day it arrived, YYYY-MM-DD. */
  receivedOn: string | null;
  /** Who gave the first key. */
  recordedByName: string | null;
  /** K46: true on a record of a campaign marked TEST, whose second key is never given; absent on every other. */
  test?: boolean;
}
export const isSecondKeyWaits = (b: unknown): b is { waiting: SecondKeyWait[] } => isObj(b) && Array.isArray(b.waiting);
export const isProfile = (b: unknown): b is { id: string | number; role?: string | null; adminAccess?: unknown } => isObj(b) && (typeof b.id === "string" || typeof b.id === "number");
export const isVariables = (b: unknown): b is { categories: unknown[] } => isObj(b) && Array.isArray(b.categories);
export const isCashTokens = (b: unknown): b is CashTokens => isObj(b) && typeof b.on === "boolean" && typeof b.heldRecords === "number";
export const isRoleMarks = (b: unknown): b is { roles: RoleMarkRow[] } => isObj(b) && Array.isArray(b.roles);
export const isRoleSeats = (b: unknown): b is { seats: RoleSeatRow[] } => isObj(b) && Array.isArray(b.seats);
export const isMoneyInDebts = (b: unknown): b is { debts: MoneyInDebt[] } => isObj(b) && Array.isArray(b.debts);
export const isMoneyInRecord = (b: unknown): b is { record: MoneyInRecordSeen } => isObj(b) && isObj(b.record);
export const isMasterplan = (b: unknown): b is { masterplan: MasterplanSeen | null } => isObj(b) && "masterplan" in b;

/** The map's masterplan record, as far as the room reads it (`MasterplanRecord`, shared/mapFromMasterplan.ts). */
export interface MasterplanSeen {
  url: string;
  originalName: string;
  filename: string;
  uploadedAt: string;
}

// ── The presses ─────────────────────────────────────────────────────────────

/** The flat campaign body ENGINE reads whole (`readCampaignBody`): every setting, the rate and the village's words. */
export interface CampaignBody {
  slug: string;
  title: string;
  summary: string | null;
  mode: CampaignSettings["mode"];
  currency: string;
  valuePerSeatMinor: number;
  minCashPerPlaceMinor: number;
  maxYears: number;
  minRoleYears: number;
  targets: CampaignSettings["targets"];
  acceptFloors: CampaignSettings["acceptFloors"];
  confirmWindowDays: number | null;
  answerWithinDays: number | null;
  publicFloor: number;
  behindAfterDays: number | null;
  commentWindowDays: number | null;
  closesOn: string | null;
  extendedTo: string | null;
  /** v1.2.4: the contract's `TokenRate`, a number read as the decimal typed or `{ numerator, denominator }`. */
  tokensPerUnit: TokenRate | null;
  publicBasis: CampaignSettings["publicBasis"];
  publicTallies: CampaignSettings["publicTallies"];
  lotAssignment: CampaignSettings["lotAssignment"];
  assignmentCriteria: string | null;
  disclaimer: string | null;
  ackText: string | null;
  investorUrl: string | null;
  /** K46: the test mark, in the stored settings; it changes only while the campaign holds no offer. */
  test: boolean;
  /** K63: what an unfinished role period counts for when somebody leaves; it changes only while the campaign is a draft. */
  partWorked: PartWorkedRule;
}

/** A steward's answer: shortlist (with a lot, by lots), waitlist or decline, each with a reason (`canMove`). */
export interface MoveBody {
  to: OfferState;
  reason: string | null;
  /** K55: the offer's mark as the page showed it. */
  basedOn?: string;
  /** For a decline: the one real alternative (REC-27). */
  alternative: string | null;
  /** By lots: the lot the steward holds it for when shortlisting; absent leaves it to first come. */
  lotId?: string;
}

/** K46: whether a campaign is marked TEST, the contract's own reading (v1.2.14): true only for `test === true`. */
export { isTestCampaign } from "@shared/crowdpool/checks";

/** K46 (e): remove a test campaign and everything in it, its slug typed to confirm (ENGINE, admin only). */
export const removeTestCampaign = (token: string, id: string, confirm: string) =>
  send<{ removed?: Record<string, number> }>(CROWDPOOL_ROUTES.removeTest(id), token, "POST", { confirm });

export const saveCampaign = (token: string, id: string, body: CampaignBody) => send<{ campaign: CampaignRecord; problems: string[] }>(CROWDPOOL_ROUTES.campaign(id), token, "PUT", body);
export const startCampaign = (token: string, body: { slug: string; title: string; mode: CampaignSettings["mode"] }) => send<{ campaign: CampaignRecord }>(CROWDPOOL_ROUTES.campaigns, token, "POST", body);
export const moveCampaign = (token: string, id: string, to: "open" | "closed") => send<unknown>(CROWDPOOL_ROUTES.status(id), token, "POST", { to });
export const recordApprovals = (token: string, id: string, note: string) => send<unknown>(CROWDPOOL_ROUTES.approvals(id), token, "POST", { note });
export const writeAgreement = (token: string, id: string, title: string, body: string) => send<{ agreement: AgreementVersion }>(CROWDPOOL_ROUTES.agreement(id), token, "POST", { title, body });
export const moveOffer = (token: string, offerId: string, body: MoveBody) => send<unknown>(CROWDPOOL_ROUTES.move(offerId), token, "POST", body);
export const holdLot = (token: string, offerId: string, lotId: string | null, basedOn?: string) => send<unknown>(CROWDPOOL_ROUTES.lot(offerId), token, "POST", { lotId, basedOn });
/** K63: what recording a leaving will do (nothing is written), its mark, and everybody who gets a letter (K65). */
export interface LeavingShown {
  plan: LeavingPlan;
  shown: string;
  told: Array<{ name: string | null; email: string | null }>;
}
export const showLeaving = (token: string, offerId: string, lastDay: string, basedOn: string) => send<LeavingShown>(CROWDPOOL_ROUTES.leaving(offerId), token, "POST", { dryRun: true, lastDay, basedOn });
export const recordLeaving = (token: string, offerId: string, body: { lastDay: string; reason: string; notDone: string[]; shown: string; basedOn?: string }) => send<unknown>(CROWDPOOL_ROUTES.leaving(offerId), token, "POST", body);
export const offerPlace = (token: string, offerId: string, lotId: string | null, basedOn?: string) => send<unknown>(CROWDPOOL_ROUTES.offerPlace(offerId), token, "POST", lotId ? { lotId, basedOn } : { basedOn });
/** K55: an offer's mark as the board read it, for a press on that offer; undefined from an older server (the press works as before). */
export const markOf = (board: Pick<BoardRead, "facts">, offerId: string): string | undefined => board.facts.find((f) => f.offerId === offerId)?.mark ?? undefined;
/**
 * A part's value (K18): never above `agreedValueCeiling`. Where the person stated none, the first steward's figure is
 * proposed (ENGINE answers 202 with `secondKeyNeeded`) and another steward's `secondKey` agrees that same figure.
 */
export const agreePart = (token: string, offerId: string, partId: string, body: { valueMinor?: number | null; secondKey?: true; addOn?: "accepted" | "declined"; basedOn?: string }) => send<unknown>(CROWDPOOL_ROUTES.agree(offerId, partId), token, "POST", body);
/**
 * Accept all shortlisted offers (R4). The press carries the list its preview showed (`expect`), and ENGINE refuses
 * `PREVIEW_STALE` when its own list differs, so nobody is emailed whom the steward never saw.
 */
export const acceptAllNow = (token: string, campaignId: string, offerIds: readonly string[], marks?: Record<string, string | undefined>) => send<{ accepted: string[] }>(CROWDPOOL_ROUTES.acceptAll(campaignId), token, "POST", { expect: offerIds, marks });
/**
 * FLOW's delivery presses (`server/routes/crowdpoolDeliveries.ts`, K15). The first key on cash carries the day it
 * arrived (`receivedOn`, never later than today) and how (`channel`, K58 point 5: money_in records cash only on the
 * channel it arrived by); pause carries `paused`; the second key carries nothing.
 */
export type DeliveryPress = { act: "confirm"; receivedOn: string | null; channel?: string | null } | { act: "second-key" } | { act: "pause"; paused: boolean };
/** The body the room sends with a delivery press: exported so the server's test sends exactly this (K58 point 5). */
export const deliveryBody = (press: DeliveryPress): Record<string, unknown> =>
  press.act === "confirm" ? { ...(press.receivedOn ? { receivedOn: press.receivedOn } : {}), ...(press.channel ? { channel: press.channel } : {}) } : press.act === "pause" ? { paused: press.paused } : {};
export const pressDelivery = (token: string, id: string, press: DeliveryPress) => send<unknown>(CROWDPOOL_ROUTES.delivery(id, press.act), token, "POST", deliveryBody(press));
/** Mark or unmark a role for the crowdpool (ROLES, R3): `{ listed }`, answered `{ roleId, listed, inLibrary }`. */
export const markRole = (token: string, roleId: string, listed: boolean) =>
  send<{ roleId: string; listed: boolean; inLibrary: boolean }>(CROWDPOOL_ROUTES.roleMark(roleId), token, "PUT", { listed });
/**
 * ECON's money_in acts on one record: reverse and decline carry a reason; the write-off a note (the second steward's
 * may be blank, the first note stands); the restatement a basis in the village model's currency, minor units.
 */
export type MoneyInPress = { act: "reverse" | "decline"; reason: string } | { act: "write-off"; note: string } | { act: "restate-voice"; basisMinor: number };
export const pressMoneyIn = (token: string, recordId: string, press: MoneyInPress) =>
  send<{ ok: true; duplicate: boolean; stage?: "first" | "done"; record: MoneyInRecordSeen }>(
    CROWDPOOL_ROUTES.moneyIn(recordId, press.act),
    token,
    "POST",
    press.act === "write-off" ? (press.note.trim() ? { note: press.note.trim() } : {}) : press.act === "restate-voice" ? { basisMinor: press.basisMinor } : { reason: press.reason.trim() },
  );
/** Ask FLOW to record the offer's lot lease again, for its maker (R19). Answers `LeaseResult`'s code when refused. */
export const recordLease = (token: string, offerId: string) =>
  send<{ ok: true; leaseId: string; units: number; duplicate: boolean; ledgerLocked: boolean }>(CROWDPOOL_ROUTES.lease(offerId), token, "POST", {});
export const setShared = (token: string, campaignId: string, shared: boolean) => send<unknown>(CROWDPOOL_ROUTES.share(campaignId), token, "PUT", { shared });
export const postUpdate = (token: string, campaignId: string, body: { title: string; body: string }) => send<unknown>(CROWDPOOL_ROUTES.updates(campaignId), token, "POST", body);
/**
 * The CSV text through ENGINE's lot route (ENGINE-15): a dry run answers the contract's `LotImport` and keeps nothing;
 * kept, it answers the lots it added and skipped, every one a draft to confirm. A file with a problem keeps nothing
 * (`LOTS_REFUSED`, with the problems).
 */
export type LotsKept = { dryRun: false; added: string[]; skipped: string[]; categoriesAdded?: string[] };
export const importLots = (token: string, campaignId: string, csv: string, dryRun: boolean) => send<LotImport | LotsKept>(CROWDPOOL_ROUTES.importLots(campaignId, dryRun), token, "POST", { csv });
export const confirmLots = (token: string, campaignId: string, lotIds: readonly string[]) => send<unknown>(CROWDPOOL_ROUTES.confirmLots, token, "POST", { campaignId, lotIds });
/** K34: what `descriptionVerdict` returned, or null to clear it. Only that one category's description moves. */
export const saveCategoryDescription = (token: string, campaignId: string, categoryId: string, description: string | null) =>
  send<{ campaign: CampaignRecord; problems: string[] }>(CROWDPOOL_ROUTES.categoryDescription(campaignId, categoryId), token, "PUT", { description });

