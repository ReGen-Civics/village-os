/**
 * THE ONE DOOR between the co-founder's pages and the server (lane MEMBER, crowdpool program).
 *
 * Every crowdpool page reads and writes through this file and nowhere else. It speaks lane ENGINE's routes
 * (server/routes/crowdpoolVillage.ts on `wt/crowdpool-engine` 697efbc0) and turns their answers into the shapes the
 * pages read (`CampaignRead`, `OfferRead`), so a change on the server's side is a change here alone.
 *
 * THE FIGURES. Every amount a page shows is a contract function's output: the server sends the share projection
 * (`buildShareDoc`: `publicTally`, `publicCashPerOpenPlace` per lot, the need counts) and its own `checkOffer` on each
 * saved offer; the pages run `checkOffer`, `partValue`, `rolePeriodValueMinor`, `confirmBy` and `deliveryState`
 * themselves. Nothing here adds or splits a figure.
 *
 * WHAT THE SERVER DOES NOT SEND YET (asked of ENGINE through the coordinator, 12 Dec 2026), and what stands in:
 *   - `settings` and `table` beside the campaign read, so the builder's live `checkOffer` runs on the village's own
 *     settings. Until then `settingsFromRead` rebuilds them from the read's terms, categories, lots and targets,
 *     and the server's own `check` on each save is what Send waits on.
 *   - `timezone`: until it is sent, the village's zone comes from /api/season, the same zone ENGINE's "today" uses.
 *   - the list of campaigns (`GET /api/crowdpool/village`) and the role library (`GET .../roles`, ROLES-3).
 *   - deliveries on the maker's view (lane FLOW).
 *
 * Money is whole minor units of the campaign's currency, as the contract says.
 */
import {
  defaultCampaignSettings,
  emptyValueTable,
  isTestCampaign,
  type CampaignMode,
  type CampaignNeed,
  type CampaignSettings,
  type CampaignStatus,
  type CofounderAcknowledgement,
  type Offer,
  type OfferCheck,
  type OfferPart,
  type OfferPlace,
  type OfferState,
  type PartKind,
  type PublicBasis,
  type PublicTally,
  type RefusalCode,
  type SeatKind,
  type ShareCategory,
  type ShareDocShared,
  type ShareLot,
  type ShareNeed,
  type ShortlistVerdict,
  type ValueTable,
} from "@shared/crowdpool";
import type { PayCeiling } from "@shared/roleCardSections";
import { authToken } from "@/lib/gameApi";
import { readerLanguage } from "@/lib/readerLanguage";

// ── What ENGINE sends (server/routes/crowdpoolVillage.ts) ────────────────────

/** `GET /api/crowdpool/village/:slug`: the share projection with the village's own words beside it. */
export interface EngineCampaign {
  campaign: { id: string; slug: string; title: string; summary: string; currency: string; status: CampaignStatus; mode: CampaignMode; closesOn: string | null };
  takesOffers: boolean;
  terms: {
    valuePerSeatMinor: number | null;
    minCashPerPlaceMinor: number;
    maxYears: number;
    roleRequired: true;
    minRoleYears: number;
    confirmWindowDays: number | null;
    answerWithinDays: number | null;
    extendedTo: string | null;
  };
  targets: { valueMinor: number; cashMinor: number; places: number };
  tally: PublicTally;
  cashPerOpenPlace: ShareDocShared["cashPerOpenPlace"];
  /**
   * K34 (v1.2.13): the contract's projection leaves a category's description out, so ENGINE may send it beside each
   * category; the pages read it from the whole settings when those come, and from here when they do not.
   */
  categories: Array<ShareCategory & { description?: string | null }>;
  lots: ShareLot[];
  needs: ShareNeed[];
  cofounders: ShareDocShared["cofounders"];
  disclaimer: { text: string; investorUrl: string | null };
  lotAssignment: { rule: string; criteria: string | null };
  generatedAt: string;
  /** Asked of ENGINE; used when present. */
  settings?: CampaignSettings;
  /** K46: the TEST mark beside the settings; ENGINE serves it always, equal to `settings.test` (93e3faff). */
  test?: boolean;
  table?: ValueTable;
  timezone?: string;
  lastUpdateAt?: string | null;
  /** The village's own today, YYYY-MM-DD (ENGINE 49f5b6f9): what every `checkOffer` here is given as `asOf`. */
  today?: string | null;
}

/** An offer as its maker reads it (ENGINE's `makerView`). */
export interface EngineOffer {
  offer: Offer;
  /** K16: each person named beside the maker gives an address and confirms it; `verified` once they have. */
  holders: Array<{ ref: string; name: string | null; self: boolean; email?: string | null; verified?: boolean }>;
  campaign: { id: string; slug: string; title: string };
  check: OfferCheck;
  state: {
    reason: string | null;
    alternative: string | null;
    waitlistPosition: number | null;
    submittedAt: string | null;
    acceptedAt: string | null;
    confirmedAt: string | null;
    confirmWindowDays: number | null;
    editable: boolean;
  };
  showName: boolean;
  displayName: string | null;
  agreement: { id: string; hash: string } | null;
  /**
   * K35 a: the offer's value version, a digest of its parts and their counted and stated values, served with the offer.
   * The confirm sends back the one the page showed; a steward's value change since makes the confirm answer 409
   * `OFFER_CHANGED`. ENGINE's name and shape at wt/crowdpool-engine f04d6221: top-level, "val-" and 32 hex; a confirm
   * without it answers 400 `BAD_BODY` on the field `valueVersion`.
   */
  valueVersion?: string | null;
  /** A mark of what the person wrote. A save sends back the one it started from; an older one answers 409 `OFFER_CHANGED`. */
  bodyMark?: string | null;
  /**
   * K36 a (ENGINE 9546d8fe): the contract's `shortlistCheck` on the offer as it stands, while it is accepted (null in
   * every other state): the same verdict the yes answers. Its lists are named `holders` and `parts`, as the admin
   * routes answer them. Read through `confirmCheckFromEngine`.
   */
  confirmCheck?: unknown;
  /** Only on the submit answer: the private status link's token, handed back once. */
  statusToken?: string;
  /** Asked of FLOW; used when present. */
  deliveries?: DeliveryRecord[];
  /** The offer's history (ENGINE's `offerEvents`); FLOW writes each lot-lease attempt to it as kind `lease`. */
  log?: OfferEvent[];
}

/**
 * REC-17: an offer somebody else made that names the reader (ENGINE's holder view, `holderViewOf`, 87698c7e): only the
 * reader's own holder entries, their own parts and those parts' deliveries. Never the maker's other parts, the other
 * holders, an address, the status link, the check or the log.
 */
export interface HolderView {
  offer: { id: string; state: OfferState; seatKind: SeatKind };
  campaign: { id: string; slug: string; title: string };
  /** The name the maker typed for themselves, or null. Never an address. */
  namedBy: string | null;
  holders: Array<{ ref: string; name: string | null; verified: boolean }>;
  parts: OfferPart[];
  deliveries: DeliveryRecord[];
}

/** One entry in an offer's history, as ENGINE's maker view serves it. */
export interface OfferEvent {
  partId: string | null;
  kind: string;
  fromState: string | null;
  toState: string | null;
  actorRole: string | null;
  note: string | null;
  at: string;
}

/**
 * The refusal codes FLOW writes for a lot-lease attempt (`noteLeaseAttempt`, wt/crowdpool-flow `56a9207a`): the five
 * of `recordLotLease` and the three of `leaseForOffer` it does not skip. FLOW's union lives in server code, so this
 * is a mirror; a code it does not hold reads as no line, never a wrong one.
 */
export const LEASE_NOTE_CODES = ["LEASE_UNITS_SHORT", "LEASE_RATE_UNSET", "LOT_NOT_HELD_FOR_PERSON", "LOT_ALREADY_LEASED", "LEDGER_LOCK_REFUSED", "LOT_MINIMUM_UNSET", "NO_ACCOUNT", "TOKEN_UNREGISTERED"] as const;
export type LeaseNoteCode = (typeof LEASE_NOTE_CODES)[number];

/** Where the person's lot lease stands: recorded for N units (locked in the ledger or not), or the code it waits on. */
export type LeaseState = { kind: "recorded"; units: number; locked: boolean } | { kind: "waiting"; code: LeaseNoteCode };

/**
 * The latest lot-lease attempt in an offer's history, read from FLOW's note: `<leaseId>: N units` with ", locked"
 * when the ledger holds them, or a code. A note in neither shape is no state.
 */
export function leaseStateOf(log: readonly OfferEvent[] | undefined): LeaseState | null {
  const last = (log ?? []).filter((e) => e.kind === "lease").pop();
  const note = last?.note?.trim() ?? "";
  if (note === "") return null;
  const done = /^.+: (\d+) units(, locked)?$/.exec(note);
  if (done) return { kind: "recorded", units: Number(done[1]), locked: done[2] !== undefined };
  return (LEASE_NOTE_CODES as readonly string[]).includes(note) ? { kind: "waiting", code: note as LeaseNoteCode } : null;
}

/** ENGINE's gate read (R32): whether this person must acknowledge, the words in force and their version. */
export interface EngineGate {
  needed: boolean;
  text: string | null;
  version: string;
  acknowledgedAt: string | null;
}

/**
 * The crowdpool's own gate as the page reads it: the words with their version, and an acknowledgement shaped as the
 * contract's, so `needsAcknowledgement` decides. `text` null means the platform's words (words.ts `gateWords`).
 */
export interface GateRead {
  text: string | null;
  textVersion: string;
  personRef: string;
  acknowledgement: CofounderAcknowledgement | null;
}

export interface EngineAgreement {
  agreement: { id: string; version: string; title: string; body: string; hash: string };
}

import { type RouteCode } from "./routeCodes";
export { ROUTE_CODES, type RouteCode } from "./routeCodes";

// ── What the pages read ──────────────────────────────────────────────────────

export interface CampaignListItem {
  slug: string;
  title: string;
  status: CampaignStatus;
  /** K46: a TEST campaign (ENGINE 7f052314), marked in the list. */
  test?: boolean;
}

/** The cash line's figures: the server's per-lot shares and per-place figure. The cash still needed is not public (S7). */
export interface CashView {
  /** The public tally the figures were read against, or null when worked from the cash target alone. */
  basis: PublicBasis | null;
  openPlaces: number;
  perSeatMinor: number | null;
  /** Each open lot's share of the cash still needed, in proportion to its minimum (C6), as the server worked it. */
  perLot: Array<{ lotId: string; categoryId: string; minimumMinor: number; shareMinor: number }>;
  /** Null while the server does not publish it. */
  cashStillNeededMinor: number | null;
}

/** A need and its counts per tally; null for a tally the village keeps in admin (R29 item 7). */
export interface NeedView {
  id: string;
  kind: PartKind;
  label: string;
  wanted: number;
  offered: number | null;
  shortlisted: number | null;
  confirmed: number | null;
  delivered: number | null;
}

/** The campaign as a person past the Portal reads it. The village keeps its visitor gate (R29 item 6). */
export interface CampaignRead {
  campaign: {
    id: string;
    slug: string;
    title: string;
    /** The village's own words about the campaign, or null. */
    story: string | null;
    status: CampaignStatus;
    /** Whether Send can go through today: open, and before the close date or its extension. */
    takesOffers: boolean;
    /** The last day offers are taken, YYYY-MM-DD in the village's zone: the one extension when there is one (Q22). */
    closesOn: string | null;
    /** The one announced extension, when there is one: the same day as `closesOn`. */
    extendedTo: string | null;
    /** The village's IANA zone: every date on these pages is read and labelled in it (research REC-41). */
    timezone: string;
    /** The village's own today from the read, YYYY-MM-DD, or null when the server sent none. */
    today: string | null;
    answerWithinDays: number | null;
    lastUpdateAt: string | null;
    disclaimer: { text: string | null; investorUrl: string | null };
    /**
     * K46 (under R53): the campaign is marked TEST, so every crowdpool page for it shows the TEST banner. The contract's
     * own `isTestCampaign` on the settings the page runs on (v1.2.14): ENGINE merges `settings.test` on every read
     * (93e3faff), and a read rebuilt without settings carries the read's own `test`. Only `true` marks it.
     */
    test: boolean;
  };
  settings: CampaignSettings;
  table: ValueTable;
  /** Whether `settings` came from the server whole, or was rebuilt from the read (see the header). */
  settingsWhole: boolean;
  needs: NeedView[];
  tally: PublicTally;
  cash: CashView;
  /** By lots: how far each lot is taken, from the share projection (research REC-09). */
  lotStates: Record<string, "shortlisted" | "confirmed" | null>;
  /** How lots are given out (R27): `first-come` by default, or a steward's published criteria. */
  lotRule: { rule: string; criteria: string | null };
  updatedAt: string;
}

/**
 * A role a co-founder may take: lane ROLES' `CrowdpoolLibraryRole` (server/lib/crowdpoolRoles.ts on wt/crowdpool-roles
 * 0c121f98), field for field, as ENGINE serves it at `GET /api/crowdpool/village/:slug/roles`.
 */
export interface CrowdpoolRole {
  roleId: string;
  name: string;
  circleId: string | null;
  /** The role's aim, the village's words, or null. */
  aim: string | null;
  /** The card's band at 100%. Null when the card lists none, or when this reader may not read it. */
  band: PayCeiling | null;
  /** True when the card has a band this reader may not read: the server values the role, and the page shows no figure. */
  bandHidden: boolean;
  /** The card's least commitment, in tens, or null when it sets none (R8). */
  commitmentMin: number | null;
  /** A coming-soon role: it keeps a waitlist before it opens. */
  comingSoon: boolean;
}

/** The offer as its maker edits it. Names live beside the contract's `Offer`, private to the maker and stewards. */
export interface OfferDraft {
  seatKind: SeatKind;
  holders: Offer["holders"];
  place: OfferPlace;
  parts: OfferPart[];
  /** The holder ref to the name the maker gave that person. Never public. */
  holderLabels: Record<string, string>;
  /** K16: the holder ref to the address that person confirms from. Never public. */
  holderEmails: Record<string, string>;
  /** K16: who has confirmed their address, as the server last said. Read only. */
  holderVerified?: Record<string, boolean>;
  /** Show my name on the public list of co-founders once I confirm (R15). Starts false. */
  showName: boolean;
  /** The name to show when `showName` is ticked. */
  displayName: string;
  /**
   * The village's token the people on this offer already hold, counted toward its minimum (R25). The server's to
   * write (`availableHeldUnits`, a snapshot): the builder takes it from the maker's view after each save and never
   * sends it.
   */
  heldUnits?: Offer["heldUnits"];
}

/**
 * One scheduled delivery of a part, as lane FLOW reads it for its maker (`MakerDelivery`, server/repos/flowStore.ts on
 * wt/crowdpool-flow f55f7645), field for field, with three more asked of FLOW for K8 and E1 (optional until they come).
 */
export interface DeliveryRecord {
  id: string;
  partId: string;
  kind: PartKind;
  /** YYYY-MM-DD in the village's zone. */
  dueOn: string;
  valueMinor: number;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
  /** Owed or issued, in the token's units; null while a blank rate holds it. Never a balance. */
  tokenUnits: number | null;
  /** What keeps it from issuing now; empty once issued. */
  holds: string[];
  issued: boolean;
  /** Delivered and signed off, waiting on the village's legal switch for cash (R35). False whenever the switch is on. */
  held: boolean;
  /** K8: the day it arrived (YYYY-MM-DD, a civil date) and the moment its units issued (an instant, read in the village's zone). */
  receivedOn?: string | null;
  issuedAt?: string | null;
  /** E1: the money-in record waiting for the person's own yes, by the fingerprint they are shown. */
  moneyIn?: { fingerprint: string; awaitingYes: boolean } | null;
}

/** Whether the person has signed the village's membership agreement (II.18), from ECON's route when it lands (X4). */
export interface MembershipRead {
  signed: boolean;
  agreement: { version: string; url: string | null } | null;
}

/** An offer as its maker reads it, with what the page needs from its campaign beside it. */
export interface OfferRead {
  offer: Offer;
  draft: Pick<OfferDraft, "holderLabels" | "holderEmails" | "holderVerified" | "showName" | "displayName">;
  campaign: CampaignRead["campaign"];
  settings: CampaignSettings;
  table: ValueTable;
  /** The server's own `checkOffer` on the stored offer. */
  check: OfferCheck | null;
  acceptedAt: string | null;
  /** The co-founder agreement a confirmation accepts (Q20), by version, id and hash. */
  agreement: { id: string; version: string; hash: string; url: string | null; title: string; body: string } | null;
  /** K35 a: the value version of the offer this read shows, sent back with the confirm; null when ENGINE serves none. */
  valueVersion: string | null;
  /** A mark of what the person wrote, sent back with their next save. */
  bodyMark: string | null;
  /** K36 a: ENGINE's verdict on the yes, in the contract's own shape; null when it serves none (or not accepted). */
  confirmCheck: ShortlistVerdict | null;
  waitlistPosition: number | null;
  reason: string | null;
  /** The stewards' one real alternative, with a decline (research REC-27). */
  alternative: string | null;
  /** For an offer holding a lot it ranked, which of its choices (1 to 3), or null. */
  preferenceRank: number | null;
  deliveries: DeliveryRecord[];
  statusToken: string | null;
  /** The person's lot lease, from the latest `lease` entry in the offer's history (FLOW, R19). */
  lease: LeaseState | null;
}

/**
 * ENGINE's answer to a named person's confirmation (K16): `{ ok, campaign: { slug, title, test } }` since 93e3faff. It
 * names no person (the route's rule since K16), so the page never waits for `name`, which stays optional here.
 */
export interface HolderConfirmed {
  ok: true;
  name?: string | null;
  /** K46: `test` marks the campaign TEST, so the page shows the banner once the answer says so. */
  campaign?: { slug: string; title: string; test?: boolean } | null;
}

export interface ServerRefusal {
  error: RouteCode | string;
  codes?: RefusalCode[];
  field?: string;
  /** ECON's `letter_changed` (409) carries the membership letter as it stands now, or null when there is none. */
  agreement?: MembershipRead["agreement"];
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; refusal: ServerRefusal | null };

// ── Turning ENGINE's answers into the pages' shapes ──────────────────────────

/**
 * CampaignSettings rebuilt from the campaign read, for the builder's live `checkOffer` while the server does not send
 * its settings. Every figure here is one the server sent; the defaults fill only what `checkOffer` does not read.
 * The close dates come along: since v1.2.2 `checkOffer` measures a part's dates from the last offer day.
 */
export function settingsFromRead(r: EngineCampaign): CampaignSettings {
  const base = defaultCampaignSettings();
  return {
    ...base,
    mode: r.campaign.mode,
    currency: r.campaign.currency,
    valuePerSeatMinor: r.terms.valuePerSeatMinor ?? 0,
    // K34: the category's description rides along as sent; the pages show it only through `publishableDescription`.
    categories: r.categories.map((c) => ({ id: c.id, label: c.label, minimumMinor: c.minimumMinor, ...(typeof c.description === "string" ? { description: c.description } : {}) })),
    lots: r.lots.map((l) => {
      const cat = r.categories.find((c) => c.id === l.categoryId);
      // The read lists live lots only: a draft lot never appears in public (R23).
      return { id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: cat && cat.minimumMinor === l.minimumMinor ? null : l.minimumMinor, placeRef: null, source: "hand" as const, confirmed: true };
    }),
    minCashPerPlaceMinor: r.terms.minCashPerPlaceMinor,
    maxYears: r.terms.maxYears,
    minRoleYears: r.terms.minRoleYears,
    confirmWindowDays: r.terms.confirmWindowDays,
    targets: { valueMinor: r.targets.valueMinor, cashMinor: r.targets.cashMinor, seats: r.campaign.mode === "seats" ? r.targets.places : 0 },
    publicBasis: r.cashPerOpenPlace.basis ?? base.publicBasis,
    publicTallies: { offered: r.tally.offered !== null, shortlisted: r.tally.shortlisted !== null, confirmed: r.tally.confirmed !== null, delivered: r.tally.delivered !== null },
    lotAssignment: r.lotAssignment.rule === "steward" ? "steward" : "first-come",
    assignmentCriteria: r.lotAssignment.criteria,
    // A campaign takes offers only once its approvals are recorded (R33, K12), so a read that takes offers stands for
    // that record here; `checkOffer` refuses APPROVALS_MISSING on a campaign that does not take them. The record's own
    // words stay with the stewards: these stand-ins only satisfy `approvalsValid` and are never shown.
    approvals: r.takesOffers ? { recordedBy: "server", recordedAt: r.generatedAt, approved: true, note: "takesOffers" } : null,
    // v1.2.2 reads the last offer day: a part's dates fall within the most years of it (S14).
    closesOn: r.campaign.closesOn,
    extendedTo: r.terms.extendedTo,
    // K46 (v1.2.14): the read's own TEST mark, which ENGINE serves equal to `settings.test` (93e3faff).
    test: r.test === true,
  };
}

export function toCampaignRead(r: EngineCampaign, zone: string): CampaignRead {
  const settings = r.settings ?? settingsFromRead(r);
  return {
    campaign: {
      id: r.campaign.id,
      slug: r.campaign.slug,
      title: r.campaign.title,
      story: r.campaign.summary && r.campaign.summary.trim() ? r.campaign.summary : null,
      status: r.campaign.status,
      takesOffers: r.takesOffers,
      closesOn: r.campaign.closesOn,
      extendedTo: r.terms.extendedTo,
      timezone: r.timezone ?? zone,
      today: typeof r.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.today) ? r.today : null,
      answerWithinDays: r.terms.answerWithinDays,
      lastUpdateAt: r.lastUpdateAt ?? null,
      disclaimer: { text: r.disclaimer.text && r.disclaimer.text.trim() ? r.disclaimer.text : null, investorUrl: r.disclaimer.investorUrl },
      test: isTestCampaign(settings),
    },
    settings,
    table: r.table ?? emptyValueTable(),
    settingsWhole: r.settings !== undefined,
    needs: r.needs.map((n) => ({ id: n.id, kind: n.kind, label: n.label, wanted: n.wanted, offered: n.offered, shortlisted: n.shortlisted, confirmed: n.confirmed, delivered: n.delivered })),
    tally: r.tally,
    cash: {
      basis: r.cashPerOpenPlace.basis,
      openPlaces: r.cashPerOpenPlace.openPlaces,
      perSeatMinor: r.cashPerOpenPlace.perSeatMinor,
      perLot: r.lots.filter((l) => l.cashShareMinor !== null).map((l) => ({ lotId: l.id, categoryId: l.categoryId, minimumMinor: l.minimumMinor, shareMinor: l.cashShareMinor as number })),
      cashStillNeededMinor: null,
    },
    lotStates: Object.fromEntries(r.lots.map((l) => [l.id, l.taken])),
    lotRule: r.lotAssignment,
    updatedAt: r.generatedAt,
  };
}

/** The body ENGINE's `readOfferBody` takes: holders carry their names, the maker is `self`. */
/** An address worth sending: ENGINE refuses a malformed one, which would fail the whole save. */
export function sendableEmail(raw: string | undefined): string | null {
  const t = (raw ?? "").trim();
  return t.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) ? t : null;
}

export function offerBody(d: OfferDraft) {
  return {
    seatKind: d.seatKind,
    holders: d.holders.map((h) => (h.ref === "self" ? { ref: h.ref, name: d.holderLabels[h.ref]?.trim() || null } : { ref: h.ref, name: d.holderLabels[h.ref]?.trim() || null, email: sendableEmail(d.holderEmails[h.ref]) })),
    place: d.place,
    // Walk 3 W12: a role part waiting for its role is kept on the page and saved once a role is chosen.
    parts: d.parts.filter((p) => !(p.kind === "role" && p.roleId === "")).map(finishedDates),
  };
}

/**
 * A payment date not finished yet (no day, or no amount) stays on the page and is saved once it is: sent as it stood, the
 * server could not read it and refused the whole draft, so nothing typed after "Add a payment date" was saved (walk of the
 * live QA fixes, 24 Dec 2026). The contract's own check still holds Send while a row is unfinished.
 */
function finishedDates(p: OfferPart): OfferPart {
  if (p.kind !== "cash" || p.instalments === undefined) return p;
  const { instalments, ...cash } = p;
  const whole = instalments.filter((i) => i.dueOn !== "" && i.amountMinor > 0);
  return whole.length > 0 ? { ...cash, instalments: whole } : cash;
}

export function draftFromEngine(v: EngineOffer): OfferDraft {
  const { seatKind, holders, place, parts } = v.offer;
  const labels: Record<string, string> = {};
  const emails: Record<string, string> = {};
  const verified: Record<string, boolean> = {};
  for (const h of v.holders) {
    if (!h.self && h.name) labels[h.ref] = h.name;
    if (!h.self && h.email) emails[h.ref] = h.email;
    if (!h.self) verified[h.ref] = h.verified === true;
  }
  return { seatKind, holders, place, parts, holderLabels: labels, holderEmails: emails, holderVerified: verified, showName: v.showName, displayName: v.displayName ?? "", ...(v.offer.heldUnits ? { heldUnits: v.offer.heldUnits } : {}) };
}

/**
 * ENGINE's gate answer in the contract's terms. The server already ran `needsAcknowledgement` for this person; an
 * answer of "not needed" stands as their acknowledgement of the version in force, so the page's own check agrees.
 */
export function gateFromEngine(g: EngineGate): GateRead {
  const ref = "server";
  return {
    text: g.text && g.text.trim() ? g.text : null,
    textVersion: g.version,
    personRef: ref,
    acknowledgement: g.needed ? null : { personRef: ref, at: g.acknowledgedAt ?? "", textVersion: g.version },
  };
}

/** Which of the person's ranked lots they hold, 1 to 3, read off the offer itself; null when none of them. */
export function preferenceRankOf(place: OfferPlace): number | null {
  if (place.kind !== "lot" || !place.assignedLotId) return null;
  const i = place.preferredLotIds.indexOf(place.assignedLotId);
  return i >= 0 ? i + 1 : null;
}

// ── The routes ───────────────────────────────────────────────────────────────

const BASE = "/api/crowdpool";

/** The investor route when the village names none: the investor path's own page. */
export const INVESTOR_ROUTE = "/investor";

function headers(json: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = authToken();
  if (t) h.Authorization = `Bearer ${t}`; // i18n-ok: an HTTP header, not words
  return h;
}

/** How long one request may take before the page stops waiting: long enough for a weak signal. Tests set it lower. */
export const PATIENCE = { ms: 20_000 };

/**
 * One request. No connection is an answer too, status 0 with no reason, and never a throw: a press that threw left its page
 * silent, with the button simply back (Confirm, Withdraw, Send and the gate's tick, found 24 Dec 2026). So is a request
 * that takes longer than `PATIENCE`, which a browser holds open for minutes, and a yes whose words were cut off on the way:
 * the page cannot know what was kept, so it never reads either as done.
 */
async function call<T>(path: string, init: { method?: string; body?: unknown; ask?: HeadersInit } = {}): Promise<ApiResult<T>> {
  const stop = new AbortController();
  const clock = setTimeout(() => stop.abort(), PATIENCE.ms);
  try {
    const res = await fetch(path.startsWith("/api/") ? path : `${BASE}${path}`, {
      method: init.method ?? "GET",
      headers: { ...headers(init.body !== undefined), ...(init.ask as Record<string, string> | undefined) },
      credentials: "same-origin",
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: stop.signal,
    });
    if (res.ok) return { ok: true, data: (await res.json()) as T };
    const refusal = (await res.json().catch(() => null)) as ServerRefusal | null;
    return { ok: false, status: res.status, refusal };
  } catch {
    return { ok: false, status: 0, refusal: null };
  } finally {
    clearTimeout(clock);
  }
}

/** The village answered: it went through, or it was refused. No connection (0) and a broken answer (500 and up) say neither. */
export const answered = (r: { ok: true } | { ok: false; status: number }): boolean => r.ok || (r.status >= 400 && r.status < 500);

const enc = encodeURIComponent;

/** The village's zone, from the season config, while the campaign read does not carry one. */
async function villageZone(): Promise<string> {
  const r = await call<{ timezone?: string }>("/api/season");
  return r.ok && typeof r.data?.timezone === "string" && r.data.timezone ? r.data.timezone : "UTC";
}

async function campaignRead(slug: string): Promise<ApiResult<CampaignRead>> {
  const r = await call<EngineCampaign>(`/village/${enc(slug)}`);
  if (!r.ok) return r;
  const zone = r.data.timezone ?? (await villageZone());
  return { ok: true, data: toCampaignRead(r.data, zone) };
}

/** The maker's offer with its campaign and, once accepted, the agreement it confirms. */
async function offerRead(v: EngineOffer): Promise<ApiResult<OfferRead>> {
  const c = await campaignRead(v.campaign.slug);
  if (!c.ok) return c;
  let agreement: OfferRead["agreement"] = null;
  if (v.offer.state === "accepted") {
    const a = await call<EngineAgreement>(`/village/${enc(v.campaign.slug)}/agreement`);
    // Walk 3 W24: its title and words too, shown above the tick that opens Confirm.
    if (a.ok) agreement = { id: a.data.agreement.id, version: a.data.agreement.version, hash: a.data.agreement.hash, url: null, title: typeof a.data.agreement.title === "string" ? a.data.agreement.title : "", body: typeof a.data.agreement.body === "string" ? a.data.agreement.body : "" };
  }
  const d = draftFromEngine(v);
  return {
    ok: true,
    data: {
      offer: v.offer,
      draft: { holderLabels: d.holderLabels, holderEmails: d.holderEmails, holderVerified: d.holderVerified, showName: d.showName, displayName: d.displayName },
      campaign: c.data.campaign,
      settings: c.data.settings,
      table: c.data.table,
      check: v.check ?? null,
      acceptedAt: v.state.acceptedAt,
      agreement,
      valueVersion: typeof v.valueVersion === "string" ? v.valueVersion : null,
      bodyMark: v.bodyMark ?? null,
      confirmCheck: confirmCheckFromEngine(v.confirmCheck),
      waitlistPosition: v.state.waitlistPosition,
      reason: v.state.reason,
      alternative: v.state.alternative,
      preferenceRank: preferenceRankOf(v.offer.place),
      deliveries: v.deliveries ?? [],
      statusToken: v.statusToken ?? null,
      lease: leaseStateOf(v.log),
    },
  };
}

export interface SavedOffer {
  id: string;
  /** The mark of the offer as this save left it, sent with the next one. */
  bodyMark: string | null;
  state: OfferState;
  check: OfferCheck | null;
  statusToken: string | null;
  heldUnits: NonNullable<Offer["heldUnits"]>;
  /** K16: who has confirmed their address, as the server says after this save. */
  holderVerified: Record<string, boolean>;
}
/**
 * K36 a: ENGINE's `confirmCheck` (9546d8fe) in the contract's `ShortlistVerdict` shape (`holders` become `refs`,
 * `parts` become `partIds`). Anything else, a code the contract does not have or a list that is not one, is no verdict.
 */
export function confirmCheckFromEngine(c: unknown): ShortlistVerdict | null {
  if (typeof c !== "object" || c === null) return null;
  const x = c as { ok?: unknown; code?: unknown; holders?: unknown; parts?: unknown };
  const list = (l: unknown): string[] | null => (Array.isArray(l) && l.every((i) => typeof i === "string") ? (l as string[]) : null);
  if (x.ok === true) return { ok: true };
  if (x.ok !== false) return null;
  switch (x.code) {
    case "HOLDER_UNVERIFIED": {
      const refs = list(x.holders);
      return refs === null ? null : { ok: false, code: x.code, refs };
    }
    case "VALUE_ABOVE_CAP":
    case "BAD_PART":
    case "VALUE_NOT_AGREED": {
      const partIds = list(x.parts);
      return partIds === null ? null : { ok: false, code: x.code, partIds };
    }
    case "VALUE_BELOW_MINIMUM":
      return { ok: false, code: x.code };
    default:
      return null;
  }
}

/** Who of the people named beside the maker has confirmed, from the maker view's holders (K16). */
export function holderVerifiedOf(v: Pick<EngineOffer, "holders">): Record<string, boolean> {
  return Object.fromEntries(v.holders.filter((h) => !h.self).map((h) => [h.ref, h.verified === true]));
}
const offerIdOf = (r: ApiResult<EngineOffer>): ApiResult<SavedOffer> =>
  r.ok ? { ok: true, data: { id: r.data.offer.id, state: r.data.offer.state, check: r.data.check ?? null, statusToken: r.data.statusToken ?? null, bodyMark: r.data.bodyMark ?? null, heldUnits: r.data.offer.heldUnits ?? [], holderVerified: holderVerifiedOf(r.data) } } : r;

export const crowdpoolApi = {
  /** `GET /api/crowdpool/village`: the village's own campaigns (asked of ENGINE). */
  campaigns: () => call<{ campaigns: CampaignListItem[] }>(`/village`),
  campaign: campaignRead,
  /** The crowdpool role library (lane ROLES, ROLES-3). */
  roles: (slug: string, locale = "en") => call<{ roles: CrowdpoolRole[] }>(`/village/${enc(slug)}/roles`, { ask: readerLanguage(locale).headers }),
  /** The reader's own offers in this campaign. */
  /** The reader's own offers here. No answer throws: "you have none" would let a page start a second offer beside the first. */
  mine: async (slug: string): Promise<ApiResult<OfferDraft & { id: string; state: OfferState; bodyMark: string | null }>[]> => {
    const r = await call<{ offers: EngineOffer[] }>(`/village/${enc(slug)}/mine`);
    if (!answered(r)) throw new Error("no answer");
    return r.ok ? r.data.offers.map((v) => ({ ok: true as const, data: { ...draftFromEngine(v), id: v.offer.id, state: v.offer.state, bodyMark: v.bodyMark ?? null } })) : [];
  },
  /** REC-17: the offers others made that name the reader (signed in, or by the address they proved). */
  named: (slug: string) => call<{ offers: HolderView[] }>(`/village/${enc(slug)}/named`),
  /** The first save makes the offer as a draft; `checkOffer` may still fail on a draft. */
  createOffer: async (slug: string, draft: OfferDraft) => offerIdOf(await call<EngineOffer>(`/village/${enc(slug)}/offers`, { method: "POST", body: offerBody(draft) })),
  /** `basedOn` is the mark this page's copy started from, so a copy left open elsewhere never writes over a newer one. */
  saveOffer: async (id: string, draft: OfferDraft, basedOn: string | null) =>
    offerIdOf(await call<EngineOffer>(`/offers/${enc(id)}`, { method: "PUT", body: { ...offerBody(draft), ...(basedOn === null ? {} : { basedOn }) } })),
  submitOffer: async (id: string) => offerIdOf(await call<EngineOffer>(`/offers/${enc(id)}/submit`, { method: "POST", body: {} })),
  withdrawOffer: async (id: string) => offerIdOf(await call<EngineOffer>(`/offers/${enc(id)}/withdraw`, { method: "POST", body: {} })),
  /**
   * The person's yes, to the agreement by its id and hash and to the values by the version the page showed (K35 a).
   * A page that was served no version sends none, and ENGINE decides.
   */
  confirmOffer: async (id: string, agreement: { id: string; hash: string }, valueVersion: string | null) =>
    offerIdOf(
      await call<EngineOffer>(`/offers/${enc(id)}/confirm`, {
        method: "POST",
        body: { agreementId: agreement.id, agreementHash: agreement.hash, ...(valueVersion === null ? {} : { valueVersion }) },
      }),
    ),
  showName: async (id: string, show: boolean, displayName: string) => offerIdOf(await call<EngineOffer>(`/offers/${enc(id)}/show-name`, { method: "PUT", body: { show, displayName } })),
  /** The crowdpool's gate (R32): the words, their version and this person's acknowledgement (asked of ENGINE). */
  gate: async (slug: string): Promise<ApiResult<GateRead>> => {
    const r = await call<EngineGate>(`/village/${enc(slug)}/acknowledgement`);
    return r.ok ? { ok: true, data: gateFromEngine(r.data) } : r;
  },
  acknowledge: (slug: string, textVersion: string) => call<{ needed: boolean; version: string }>(`/village/${enc(slug)}/acknowledgement`, { method: "POST", body: { version: textVersion } }),
  /** E1: the person's own yes to a money-in record, by the fingerprint they were shown (ENGINE over FLOW's `personSaysYes`). */
  deliveryYes: (deliveryId: string, fingerprint: string) => call<{ id: string }>(`/deliveries/${enc(deliveryId)}/yes`, { method: "POST", body: { fingerprint } }),
  /**
   * K41 d: the person's own "this is not my payment", by the same fingerprint (ECON's door, #2500 `1731e0bb`). A blank
   * reason is left out, and ECON writes "not mine".
   */
  notMine: (fingerprint: string, reason: string) =>
    call<{ ok: true; duplicate: boolean; status: string }>("/money-in/not-mine", { method: "POST", body: reason ? { fingerprint, reason } : { fingerprint } }),
  /**
   * II.18 and X4: the membership signature (ECON, #2500, wt/crowdpool-econ-voice 9bea694d). GET answers
   * `{ signed, agreement: { version, url } | null }`; POST `/sign` with `{ version }` answers the same plus `duplicate`,
   * or 409 `letter_changed` with the letter as it stands now. Signed out: 401 `auth_required`.
   */
  membership: () => call<MembershipRead>(`/membership`),
  signMembership: (version: string) => call<MembershipRead>(`/membership/sign`, { method: "POST", body: { version } }),
  /** Lane FLOW's route for "I've delivered this". */
  /**
   * K16: a person named on an offer confirms their address with the token their letter carried (FLOW's link,
   * `/crowdpool/holders/confirm?token=`). ENGINE answers `{ ok: true }`; a name and the campaign show when it adds them.
   */
  confirmHolder: (token: string) => call<HolderConfirmed>("/holders/confirm", { method: "POST", body: { token } }),
  saidDelivered: (deliveryId: string) => call<{ id: string }>(`/deliveries/${enc(deliveryId)}/said`, { method: "POST", body: {} }),
  offer: async (id: string): Promise<ApiResult<OfferRead>> => {
    const r = await call<EngineOffer>(`/offers/${enc(id)}`);
    return r.ok ? offerRead(r.data) : r;
  },
  offerByToken: async (token: string): Promise<ApiResult<OfferRead>> => {
    const r = await call<EngineOffer>(`/status/${enc(token)}`);
    return r.ok ? offerRead({ ...r.data, statusToken: token }) : r;
  },
};

export type CrowdpoolApi = typeof crowdpoolApi;
