/**
 * THE CROWDPOOL CONTRACT: the shapes every crowdpool lane builds against.
 *
 * One village campaign gathers offers from co-founders. A campaign runs by LOTS or by SEATS (R10). By lots, the
 * village sets lot categories each with a minimum, and may price any single lot on its own (R9); by seats, one
 * minimum per seat. An offer comes from a person, a household or an organisation (R1), takes one lot or seat or
 * none (clarify Q15), is made of parts, holds at least one role whenever it takes a place (R5, R8), and moves
 * through the states in `states.ts`. A part has a value read off the village's value table (`value.ts`).
 *
 * WHO OWNS THIS FILE. The crowdpool SPEC lane. Wave-1 lanes (ENGINE, MEMBER, ROOM, ROLES) vendor the whole
 * `shared/crowdpool/` folder byte-identical until it lands, so two lanes never compute one figure two ways. A
 * lane that needs a change asks the coordinator; it never edits its vendored copy.
 *
 * RULINGS cited below are numbered in the crowdpool program file (section 2): R1 who offers, R2 minimum cash
 * default 0 with the average shown, R3 one role system with a crowdpooling tag, R4 accept all then email to
 * confirm, R5 a role is mandatory and cash tokens are held, R7 roles default to 3 years, R8 the role's size, R9
 * lots and households, R10 lots or seats, R11 two floors, R12 14 days to confirm, R13 tokens per unit blank until
 * set, R14 more than the minimum is still one place, R15 names only with a tick, R16 the co-founder disclaimer,
 * R18 one village equity token with its source behind the scenes, R19 a lease locks its units, R31 a co-founder's cash and
 * goods are a contribution and never an investment, R32 a co-founder acknowledgement gate, R33 approvals open a
 * campaign and cash earns from the day it arrives (superseding R5's cash hold), R20 roles default to 7 years
 * (supersedes R7), R23 lots from the masterplan, R24 cash tokens from the day it arrives, R25 tokens held count
 * toward a minimum, R27 and R29 first come first served and four tallies, two public.
 * Clarify questions carry the default this file builds to (spec.md, Clarify).
 *
 * MONEY IS WHOLE MINOR UNITS of the campaign's currency (cents for a two-decimal currency), as integers. A role
 * band is whole units of its own currency (`PayCeiling`, the role card's shape, declared below) and is converted
 * once, in `value.ts`.
 *
 * WHITE-LABEL. No village's name, figure or currency appears in this folder. "Lot" is the platform's word for a
 * place a co-founder takes; the categories, their names and their prices are the village's own settings. Every
 * village figure starts blank, and a blank figure fails closed (`settingsProblems`, checks.ts).
 *
 * Pure: no Node builtins, no clock, no database.
 */
/**
 * A role's pay ceiling, as its card lists it: the most the role pays in all, in whole units of its own currency, with
 * a currency code and a period. Never a range. The role card owns this shape (shared/roleCardSections.ts). The
 * contract declares its own copy rather than importing it, because the card's imports reach the seat settings model
 * and no value-moving module may reach that, even through a type (shared/seatSettings.boundary.test.ts); the ledger
 * and the economy read this file. `payCeiling.test.ts` pins the two equal, field for field (v1.2.10).
 */
export interface PayCeiling {
  amount: number;
  currency: string;
  per: "month" | "moon" | "year";
}

/** The least commitment a role is offered at (K12, R8): one step of ten, even when its card sets no minimum. */
export const MIN_ROLE_COMMITMENT_PCT = 10;
/** The least years a role is held for (K12, R8), whatever a village writes. */
export const MIN_ROLE_YEARS = 1;
/** The public floor no village can lower (K11, S7): a tier with fewer offers shows no totals. */
export const PLATFORM_PUBLIC_FLOOR = 3;
/** K20: no one part is worth more than this many times the campaign's largest live place minimum (K10's cap). */
export const PART_CAP_MULTIPLE = 10;

/** R36's platform default: II.18's 1/10 for money in (`INVESTMENT_RATE_PCT_DEFAULT`, shared/voiceFromMoney.ts). */
export const CASH_VOICE_PCT_DEFAULT = 10;

/** The contract's own version. Raised when a field a lane already reads changes meaning; an added field is not a bump. */
export const CROWDPOOL_CONTRACT_VERSION = 1 as const;

/** The tag a role, a seat application and an open role proposal carry when they belong to the crowdpool (R3). */
export const CROWDPOOL_TAG = "crowdpooling" as const;

// ── Who offers (R1) ─────────────────────────────────────────────────────────

export const SEAT_KINDS = ["person", "household", "organisation"] as const;
export type SeatKind = (typeof SEAT_KINDS)[number];

/**
 * Someone on the offer who may hold a role. `ref` is opaque to this file: a user id for a member, or the offer's
 * own local ref for a person with no account yet (an open role proposal). Never a name.
 *
 * K16: every person named on an offer is a verified person, an account or an address they confirmed through an
 * emailed link, so K6 can match each of them. The server sets both fields; the builder never does.
 */
export interface OfferHolder {
  ref: string;
  /** The holder's account, when they have one. */
  accountRef?: string | null;
  /** True once the holder confirmed their address through the emailed link (ENGINE sends and records it). */
  verifiedEmail?: boolean;
  /**
   * K33 (v1.2.12): whether an address is on file for the holder, confirmed or not, so the link can reach them. The
   * server sets it from the address it keeps; the builder from the one the person typed. Never the address itself.
   * `false` with no account and no confirmed address is refused at Send (`HOLDER_UNREACHABLE`): a person nobody can
   * write to can never confirm. Absent means the caller did not say, and refuses nothing.
   */
  hasAddress?: boolean;
}

// ── Lots or seats (R9, R10) ─────────────────────────────────────────────────

export const CAMPAIGN_MODES = ["lots", "seats"] as const;
export type CampaignMode = (typeof CAMPAIGN_MODES)[number];

export interface LotCategory {
  id: string;
  /** The village's own name for it. */
  label: string;
  /** The least value an offer for a lot in this category brings, minor units. */
  minimumMinor: number;
  /**
   * K34 (v1.2.13): what a place in this category buys, in a line of the village's own plain text ("Each comes with
   * its condo built. The sooner you reserve, the more say you have in its design."), shown under the category on the
   * campaign page and in the builder. Absent (or null): the category shows its label alone. Present, it passes
   * `descriptionVerdict` (plainText.ts): something a person can see, at most `CATEGORY_DESCRIPTION_MAX` characters, no
   * hidden character, no address or long number. A campaign holding one that fails names "categories" among its
   * settings problems, so it takes no offers until a steward mends it. Store what the verdict returns; show it as
   * text, never as markup.
   */
  description?: string;
}

export interface Lot {
  id: string;
  /** The village's own name or number for it. */
  label: string;
  categoryId: string;
  /** This lot's own minimum, minor units, when the village priced it apart (R9). Null: its category's. */
  minimumMinor: number | null;
  /**
   * The place this lot is, in the places registry (`structure_key`, shared/places.ts; drizzle 0354), when it is
   * one (clarify Q19). The same key the investor path's invitations carry as `place_ref` (drizzle 0349), so one
   * lot inventory serves both doors and a lot is never held on both at once.
   */
  placeRef: string | null;
  /** Where the lot came from (R23): typed by hand, imported from CSV, or drafted by the founder's own agent. */
  source: LotSource;
  /**
   * Whether a steward confirmed it (R23). An unconfirmed lot is a draft: it takes no offer, counts toward no
   * target and never appears in public.
   */
  confirmed: boolean;
}

export const LOT_SOURCES = ["hand", "csv", "agent-draft"] as const;
export type LotSource = (typeof LOT_SOURCES)[number];

/**
 * The place an offer takes. One lot or one seat at most (R14: more than the minimum is still one place), or none
 * at all for a partner bringing things and taking no place (clarify Q15). A lot offer names its category and may
 * name lots it would like; a steward assigns the lot when shortlisting, and no one is first by arriving first
 * (clarify Q13).
 */
export type OfferPlace =
  | { kind: "lot"; categoryId: string; /** Ranked, first choice first, at most `PREFERRED_LOTS_MAX`. */ preferredLotIds: string[]; assignedLotId: string | null }
  | { kind: "seat" }
  | { kind: "none" };

/** The most lots an offer may rank (research REC-16: three ranked choices, as choice-based lettings use). */
export const PREFERRED_LOTS_MAX = 3;

// ── What is offered ─────────────────────────────────────────────────────────

/**
 * The part kinds. A role is required whenever an offer takes a place (R5). The rest follow Rye's list of what a
 * village pools ("money, time, equipment, resources, networks, connections, partnerships and more"): money is
 * `cash`, resources are `materials`, networks and partnerships are `connections`. TIME IS A ROLE: a Village OS
 * role is a commitment in percent of a person, in tens, never hours (client/src/components/roleProposal/
 * StepTerms.tsx), so no part here counts hours (research section 0, correction 3).
 */
export const PART_KINDS = ["role", "cash", "equipment", "land", "materials", "connections", "knowledge", "other"] as const;
export type PartKind = (typeof PART_KINDS)[number];

/** The kinds a steward values by hand, with an optional per-unit guide from the value table. */
export const APPRAISED_KINDS = ["equipment", "land", "materials", "connections", "knowledge", "other"] as const;
export type AppraisedKind = (typeof APPRAISED_KINDS)[number];

/**
 * v1.2.15: the kinds a person brings as themselves, what they know and who they know. They are shared, never handed
 * over or lent, and "how many" means nothing for them, so no page asks either and no surface prints "1 given" beside
 * one. The parts keep their `quantity` (1) and `mode` ("give"): the stored shape does not change.
 */
export const SHARED_KINDS = ["connections", "knowledge"] as const;
/** Whether a part of this kind is a thing with a count and a mode (`SHARED_KINDS` are not). */
export function isCountedKind(kind: PartKind): boolean {
  return kind !== "role" && kind !== "cash" && !(SHARED_KINDS as readonly string[]).includes(kind);
}

/**
 * How each kind is valued: the platform half of the value table (R0, "one value table per village"). The
 * village half is `ValueTable`.
 *   face        cash counts at its amount
 *   role-band   the role card's own pay band at the offered commitment, over the offered years (R3); where the card
 *               lists no pay the campaign can read, the person's own figure, which a steward agrees (R55)
 *   appraised   the offerer states a value and a steward agrees it
 */
export type ValueBasis = "face" | "role-band" | "appraised";
export const VALUE_BASIS: Record<PartKind, ValueBasis> = {
  role: "role-band",
  cash: "face",
  equipment: "appraised",
  land: "appraised",
  materials: "appraised",
  connections: "appraised",
  knowledge: "appraised",
  other: "appraised",
};

/**
 * The hub's resource word for each part kind, for the share document (share.ts). The hub owns its list
 * (`RESOURCE_KINDS` in its shared/crowdpoolModel.ts, measured 2026-12-12); `other` has no hub word.
 */
export const HUB_RESOURCE: Record<PartKind, string | null> = {
  role: "role",
  cash: "money",
  equipment: "equipment",
  land: "land",
  materials: "materials",
  connections: "network",
  knowledge: "knowledge",
  other: null,
};

/** A thing may be given to the village or lent for a time (the hub's `acceptsGift` / `acceptsLoan`). */
export const GOODS_MODES = ["give", "lend"] as const;
export type GoodsMode = (typeof GOODS_MODES)[number];

interface PartBase {
  id: string;
  /** The campaign need this part answers, if any. */
  needId?: string | null;
  /**
   * Years over which this part is delivered, counted from confirmation. At most the campaign's `maxYears`
   * ("a maximum of years to bring all the value"; default 3, R7). A whole or fractional number.
   */
  years: number;
  /**
   * A steward's agreed value in minor units, cash aside. Null or absent until a steward agrees one. It counts only
   * within `agreedValueCeiling` (K18): never above what the person stated for the part; where they stated none (a role
   * nothing prices, R55), at most the campaign's largest place minimum and only with a second key from another holder
   * (`agreedSecondKeyBy`).
   */
  agreedValueMinor?: number | null;
  /** Who agreed the value. */
  agreedBy?: string | null;
  /** A second holder who confirmed an agreed value where the person stated none (K10, K18). Never the one who agreed it. */
  agreedSecondKeyBy?: string | null;
  /** Value delivered so far, in minor units, written by the server from its delivery records. Absent is 0. */
  deliveredMinor?: number;
  /**
   * A part added after the offer was accepted gets its own answer (research REC-18): `pending` until a steward
   * answers it. Pending and declined add-ons count toward nothing. Absent: a core part, answered with the offer.
   */
  addOn?: "pending" | "accepted" | "declined";
}

/**
 * A role, held by one of the offer's holders. The band and the role's own minimum commitment are copied off the
 * role card when the offer is made, so a later edit to the card never changes an offer already on the table.
 */
export interface RolePart extends PartBase {
  kind: "role";
  roleId: string;
  holderRef: string;
  /** 10 to 100 in steps of 10 (`COMMITMENT_STEPS`, shared/seatSettings.ts). */
  commitmentPct: number;
  /** The role card's listed band, at 100%. Null when the card lists no price. */
  band: PayCeiling | null;
  /** The role card's `commitment_min` (drizzle 0385), or null when it sets none (R8). */
  commitmentMin: number | null;
  /**
   * R55 (v1.2.15): what the person proposes the role is worth, at the commitment and over the years they offer, in the
   * campaign's minor units. Read only where the card's band cannot price the role (none, or one in another currency,
   * `roleTakesFigure`): a band that prices it always wins. It is stated like a thing's value: it counts for the
   * person's own Send, and for the village once a steward agrees it (K19). Null, absent or 0: none proposed.
   */
  statedValueMinor?: number | null;
  /**
   * The season the role starts, a season id (`term_season_id`, drizzle 0257), shown beside its commitment and years
   * (research REC-06). Null or absent: not chosen yet, and the role shows its commitment and years alone.
   */
  startSeasonId?: string | null;
}

export interface CashPart extends PartBase {
  kind: "cash";
  /** In a household, the member bringing it (research REC-17). Absent: the household's as a whole. */
  holderRef?: string | null;
  amountMinor: number;
  /**
   * The dates the person proposes to pay on, with the amount each time (clarify Q21). Nothing falls due before
   * "accept all". Absent: one payment, on a date agreed after confirmation. When present, the amounts add up to
   * `amountMinor` and every date is a calendar day (YYYY-MM-DD).
   */
  instalments?: Array<{ dueOn: string; amountMinor: number }>;
}

export interface GoodsPart extends PartBase {
  kind: AppraisedKind;
  /** In a household, the member bringing it (research REC-17). Absent: the household's as a whole. */
  holderRef?: string | null;
  mode: GoodsMode;
  quantity: number;
  /** Free words: "hectares", "tractor", "introductions". */
  unit: string;
  /** What the offerer says it is worth, in minor units. */
  statedValueMinor: number;
}

export type OfferPart = RolePart | CashPart | GoodsPart;

// ── The offer and its states ────────────────────────────────────────────────

/** Every state an offer can be in. The allowed moves are in states.ts. */
export const OFFER_STATES = [
  "draft",
  "submitted",
  "shortlisted",
  "waitlisted",
  "declined",
  "accepted",
  "confirmed",
  "delivering",
  "complete",
  "withdrawn",
  "lapsed",
] as const;
export type OfferState = (typeof OFFER_STATES)[number];

/**
 * village equity a holder already has, counted toward the offer's minimum (R25): a snapshot taken when the offer is sent,
 * in the token's MINOR units, already less what backs another lease or another live offer
 * (`availableHeldUnits`, tokens.ts). It counts toward the person's own minimum only, never toward the campaign's
 * value totals, and earns nothing new: it is standing, not a new contribution.
 */
export interface HeldTokens {
  holderRef: string;
  /** In the token's own minor units, at `decimals`. */
  units: number;
  /**
   * The token's scale, read from the token registry (`decimalsFor`, server/lib/economy.ts) when the snapshot is
   * taken. Never assumed: Earned Equity is whole units (decimals 0: drizzle 0006's column default, 0266 sets none).
   */
  decimals: number;
}

export interface Offer {
  id: string;
  campaignId: string;
  seatKind: SeatKind;
  holders: OfferHolder[];
  place: OfferPlace;
  parts: OfferPart[];
  state: OfferState;
  /**
   * When the offer was first sent while passing `checkOffer`: its place in line for lots (R27, R29 item 2: first
   * come, first served). Set once by the server and never moved. Null or absent until then.
   */
  committedAt?: string | null;
  /**
   * village equity already held, counted toward the minimum (R25), one entry per holder: a household's members hold apart,
   * and a lease locks one person's units (R19), so the units are never pooled into one number.
   */
  heldUnits?: HeldTokens[];
}

// ── The campaign ────────────────────────────────────────────────────────────

/** Which tier the public figures ("cash per open place", "still lacks") are read against. */
export type PublicBasis = "shortlisted" | "confirmed";

/**
 * The four tallies (R29 item 7, superseding C6's three public numbers): offered, shortlisted, confirmed and
 * delivered. Offered and confirmed are public by default; shortlisted and delivered show in admin only unless the
 * village makes each public.
 */
export const TALLY_TIERS = ["offered", "shortlisted", "confirmed", "delivered"] as const;
export type TallyTier = (typeof TALLY_TIERS)[number];

/** How lots are given out: first come, first served (the default, R27 and R29 item 2), or by a steward's criteria. */
export const LOT_ASSIGNMENTS = ["first-come", "steward"] as const;
export type LotAssignment = (typeof LOT_ASSIGNMENTS)[number];

export interface CampaignTargets {
  /**
   * The whole value the village needs, minor units. Null: derived, the sum of the lots' minimums by lots
   * (clarify Q12), the seats times the value per seat by seats.
   */
  valueMinor: number | null;
  /** The cash within it, minor units. Its own setting in both modes (clarify Q12). */
  cashMinor: number;
  /** By seats, how many. By lots, ignored: the lots are counted. */
  seats: number;
}

export interface CampaignSettings {
  mode: CampaignMode;
  /** ISO 4217. Blank until the village writes it, and a blank currency takes no offers. */
  currency: string;
  /** By seats: the least value one seat brings, minor units. */
  valuePerSeatMinor: number;
  /** By lots: the categories and every lot (clarify Q11: the steward enters them). */
  categories: LotCategory[];
  lots: Lot[];
  /** The least cash one lot or seat brings, minor units. Default 0 (R2). */
  minCashPerPlaceMinor: number;
  /** The most years any part may take to deliver. Default 7 (R20, superseding R7's 3), a village setting. */
  maxYears: number;
  targets: CampaignTargets;
  /**
   * The totals "accept all" needs on the shortlist: one floor for value, one for cash (R11). Null means the
   * target itself; the village may set either lower.
   */
  acceptFloors: { valueMinor: number | null; cashMinor: number | null };
  /** The fewest years a role is offered for (R8: at least one). */
  minRoleYears: number;
  /** Days a person has to confirm after "accept all" (R12, default 14). Null: no window, nothing lapses. */
  confirmWindowDays: number | null;
  /**
   * The tier the public cash figures read. Default confirmed (shortlisted is admin only by default, R29 item 7).
   * A basis tier that is not public reads as the target alone in public.
   */
  publicBasis: PublicBasis;
  /** Which tallies anyone may see (R29 item 7). */
  publicTallies: Record<TallyTier, boolean>;
  /**
   * Days past a part's due date before it reads as behind (research REC-35). Behind starts a conversation: a
   * steward task and one note to the person, and changes nothing else. Null: nothing is ever behind.
   */
  behindAfterDays: number | null;
  /** First come, first served by default (R27, R29 item 2). */
  lotAssignment: LotAssignment;
  /** The steward's published criteria, in the village's words, when lots are assigned by a steward. */
  assignmentCriteria: string | null;
  /** Days members may comment on the shortlist before "accept all" opens (research REC-45). Null: no window. */
  commentWindowDays: number | null;
  /** Approvals recorded (R33). Null: the campaign takes no offers. */
  approvals: CampaignApprovals | null;
  /** The day offers close, YYYY-MM-DD in the village's zone, or null for no date yet (clarify Q22). */
  closesOn: string | null;
  /** The one announced extension, YYYY-MM-DD, or null (clarify Q22). Later than `closesOn`. */
  extendedTo: string | null;
  /**
   * The fewest offers a tier must hold before its totals are shown in public; below it the count shows and the
   * totals do not, so one co-founder's figures can never be read off a total (S7, K11: never below 3).
   */
  publicFloor: number;
  /**
   * The cap on one part, in whole units: ten times the largest live place minimum unless this raises it (K20,
   * `partValueCapMinor`). Null or anything below the formula: the formula.
   */
  partValueCapWhole: number | null;
  /**
   * K46 (v1.2.14): a TEST campaign, for testing on a live village until a staging site exists (R53). Optional, so a
   * campaign written before v1.2.14 reads as real, and only an explicit `true` makes a test (`isTestCampaign`). Set or
   * cleared only while the campaign holds no offer (`testMarkChange`). What a test does (the banner, the letters'
   * subject, no ledger, no hub, removal whole) is the lanes' work, K46 (a) to (e).
   */
  test?: boolean;
  /**
   * K63: whether the part of a role period somebody worked before leaving counts, on a place that is no lot
   * (`partWorkedRule`, value.ts). Settled when the campaign opens, as its currency is. Absent reads `kept`.
   */
  partWorked?: PartWorkedRule;
}

/** K63: what the part worked of an unfinished role period counts for when its person leaves: itself, or nothing. */
export type PartWorkedRule = "kept" | "lost";

/**
 * The record that a campaign's approvals are in place (R33: "Each village will run council before doing a
 * crowdpooling campaign"). A steward records who, when and a note (counsel's advice, a village council decision).
 * Until it exists the campaign takes no offers.
 */
export interface CampaignApprovals {
  /** The account that recorded them. */
  recordedBy: string;
  /** ISO time. */
  recordedAt: string;
  /** Explicitly true (K12): a record that says anything else opens nothing. */
  approved: true;
  /** Visible words: counsel's advice, a village council decision. */
  note: string;
}

/**
 * A person's acknowledgement at the crowdpool gate (R32): that this is a co-founder opportunity, never an
 * investment with passive upside. Recorded once per person per version of the text; a new version asks again.
 */
export interface CofounderAcknowledgement {
  /** A user id, or a Portal session's ref for someone with no account yet. */
  personRef: string;
  /** ISO time. */
  at: string;
  /** The version of the words they acknowledged. */
  textVersion: string;
}

/** A need the campaign lists: a role to fill, equipment, land, hours. */
export interface CampaignNeed {
  id: string;
  kind: PartKind;
  /** The village's own words for it. */
  label: string;
  /** How many: places for a role, minor units for cash, the unit's count for goods. */
  wanted: number;
  /** For a role need, the org role it fills. */
  roleId?: string | null;
}

/**
 * The village half of the value table (R0). Each figure is blank until the village writes it, and a blank
 * figure values nothing: a part it would price waits for a steward's agreed value.
 */
/**
 * Tokens per ONE WHOLE unit of the campaign's currency (R13), held exactly (v1.2.4): a number is read as the decimal it
 * was typed as (16.06 is 1606/100, never 16.059999999), and a rate no decimal can hold is an exact fraction the room
 * sets (5 tokens per 7 units is `{ numerator: 5, denominator: 7 }`). Every conversion runs on the exact fraction, so a
 * person's cumulative units always equal the floor of their cumulative value times the rate.
 */
export type TokenRate = number | { numerator: number; denominator: number };

export interface ValueTable {
  /** Optional per-unit guides for appraised kinds, shown beside the offerer's stated value. */
  guides: Partial<Record<AppraisedKind, { unit: string; valuePerUnitMinor: number }>>;
  /**
   * Tokens issued per ONE WHOLE unit of the campaign's currency (R13). Null until the village writes it, and
   * nothing issues until then, as with Earned Equity's own blank rule (server/lib/earnedEquityRules.ts).
   */
  tokensPerUnit: TokenRate | null;
  /**
   * The percent of the village's work-Voice scale (`voicePerUnit`) one unit of CASH earns (R36: "a switch to set at
   * what % voice is issued for cash"). Default 10, constitution II.18's own "investment and dues 1/10". Goods and
   * other help earn none. A village dial; ECON registers and reads it.
   */
  cashVoicePct: number;
}

/** The neutral defaults a fresh campaign starts from: every village figure blank, every ruled default as ruled. */
export function defaultCampaignSettings(): CampaignSettings {
  return {
    mode: "seats",
    currency: "",
    valuePerSeatMinor: 0,
    categories: [],
    lots: [],
    minCashPerPlaceMinor: 0,
    maxYears: 7,
    targets: { valueMinor: null, cashMinor: 0, seats: 0 },
    acceptFloors: { valueMinor: null, cashMinor: null },
    minRoleYears: 1,
    confirmWindowDays: 14,
    publicBasis: "confirmed",
    publicTallies: { offered: true, shortlisted: false, confirmed: true, delivered: false },
    publicFloor: 3,
    partValueCapWhole: null,
    behindAfterDays: 30,
    lotAssignment: "first-come",
    assignmentCriteria: null,
    commentWindowDays: null,
    approvals: null,
    closesOn: null,
    extendedTo: null,
  };
}

export function emptyValueTable(): ValueTable {
  return { guides: {}, tokensPerUnit: null, cashVoicePct: CASH_VOICE_PCT_DEFAULT };
}
