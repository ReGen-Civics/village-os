/**
 * THE MINIMUM CHECKS ON AN OFFER, and whether a campaign's settings are whole enough to take offers.
 *
 * Every refusal is a CODE from `REFUSALS`, and every code names the vote that can change the rule behind it
 * (constitution 0.4: "a refusal that names no vote breaks 0.4"). The client words each code in the reader's
 * language; nothing here is copy.
 *
 * `checkOffer` returns EVERY refusal at once, so the person fixes their offer in one pass. The same function
 * runs at submission (on stated values and the category's minimum), at shortlisting (once a steward assigned a
 * lot and agreed values) and at "accept all", so the member page's red line, the server's refusal and the room's
 * shortlist warning are one rule.
 *
 * WHAT AN OFFER MUST BRING.
 *   It takes a place (a lot or a seat): at least one role (R5), each role at least its card's minimum commitment
 *   for at least a year (R8), and at least the place's minimum in value (village equity already held counts, R25) and the
 *   minimum cash (R2, R9). A
 *   household meets one place's minimum as a whole and needs one role in total (R9, clarify Q14).
 *   It takes no place (clarify Q15): no minimum and no role required, and still never cash alone.
 *   Every part delivers within the most years (default 7, R20).
 *   Every person it names can be reached: an account, or an address the confirmation link can go to (K33).
 *
 * Pure: no clock, no database.
 */
import { CAMPAIGN_MODES, MIN_ROLE_COMMITMENT_PCT, MIN_ROLE_YEARS, PART_KINDS, PREFERRED_LOTS_MAX, SEAT_KINDS, type CampaignSettings, type CofounderAcknowledgement, type Offer, type OfferHolder, type RolePart, type ValueTable } from "./model";
import { approvalsValid, daysBetween, isCalendarDay, visibleText } from "./states";
import { liveLots, lotMinimumMinor, needsValuation, offerValue, partCounts, placeMinimumMinor, type UnpricedReason } from "./value";
import { descriptionVerdict } from "./plainText";

export interface VotePath {
  /** `highest`: the village's highest-tier vote. `village`: an ordinary village vote. */
  tier: "highest" | "village";
  /** The setting or rule the vote changes. */
  subject: string;
  /** Where the change is made once the vote passes. */
  where: string;
}

const ROOM = "Admin, Store, Crowdpool room, Settings";
const LOTS = "Admin, Store, Crowdpool room, Lots";

export const REFUSALS = {
  /** A person named on the offer is neither an account nor a confirmed address yet (K16): no steward move until they are. */
  HOLDER_UNVERIFIED: { tier: "highest", subject: "every person named on an offer is verified (K16)", where: "the offer" },
  /** A person named on the offer with no account and no address at all (K33): nobody can send them the link, so they can never confirm. */
  HOLDER_UNREACHABLE: { tier: "highest", subject: "every person named on an offer can be reached, by an account or an address (K33)", where: "the offer" },
  /** A part still at the person's own stated figure, or a role the contract cannot price, before shortlisting (K19). */
  VALUE_NOT_AGREED: { tier: "village", subject: "a steward's valuation of the part (K19)", where: "Admin, Store, Crowdpool room, the offer" },
  /** A campaign with no approvals recorded takes no offers (R33). A steward records them. */
  APPROVALS_MISSING: { tier: "village", subject: "crowdpool.approvals", where: ROOM },
  /** A campaign whose currency, places, minimums or targets are blank takes no offers (fails closed). */
  SETTINGS_INCOMPLETE: { tier: "village", subject: "crowdpool.campaign_settings", where: ROOM },
  /** A lot offer in a campaign run by seats, or a seat offer in one run by lots (R10). */
  PLACE_WRONG_MODE: { tier: "village", subject: "crowdpool.mode", where: ROOM },
  /** A lot offer naming a category the campaign does not have. */
  UNKNOWN_CATEGORY: { tier: "village", subject: "crowdpool.lot_categories", where: LOTS },
  /** A preferred or assigned lot the campaign does not have, or one outside the offer's category. */
  UNKNOWN_LOT: { tier: "village", subject: "crowdpool.lots", where: LOTS },
  /** More than three ranked lots, or one lot ranked twice (research REC-16). */
  TOO_MANY_PREFERENCES: { tier: "village", subject: "crowdpool.preferred_lots_max", where: ROOM },
  /** Cash and nothing else (R5; clarify Q15 for an offer taking no place). The client opens the investor door. */
  CASH_ONLY: { tier: "highest", subject: "crowdpool.role_required", where: ROOM },
  /**
   * Cash in an offer with no role, beside other parts (K7, confirmed R40; R5, R31). Money with no work of the
   * giver's own is an investment, and crowdpooling takes none: cash comes with a role, and the investor route is
   * the door for the rest. A no-role supporter's goods, knowledge and connections stay welcome.
   */
  CASH_NEEDS_ROLE: { tier: "highest", subject: "crowdpool.role_required", where: ROOM },
  /** An offer taking a place with no role (R5). */
  NO_ROLE: { tier: "highest", subject: "crowdpool.role_required", where: ROOM },
  /** An offer with no parts at all. */
  EMPTY_OFFER: { tier: "village", subject: "the offer itself", where: "the offer" },
  /** An offer taking a place that names nobody to hold its role. */
  NO_HOLDERS: { tier: "highest", subject: "crowdpool.role_required", where: ROOM },
  /** A role part names a holder who is not on the offer. */
  ROLE_HOLDER_UNKNOWN: { tier: "village", subject: "the offer itself", where: "the offer" },
  /** A role below one step of commitment (10%), whatever its card says (K12, R8). */
  ROLE_TOO_SMALL: { tier: "highest", subject: "crowdpool.role_required", where: ROOM },
  /** A part valued above the cap: ten times the largest live place minimum, or what the village raised it to (K10, K20). */
  VALUE_ABOVE_CAP: { tier: "village", subject: "crowdpool.part_value_cap", where: ROOM },
  /** A role held for fewer years than the village's least (R8). */
  ROLE_TOO_SHORT: { tier: "village", subject: "crowdpool.min_role_years", where: ROOM },
  /** A role below its card's own minimum commitment (R8; drizzle 0385 `commitment_min`). */
  ROLE_BELOW_CARD_MINIMUM: { tier: "village", subject: "the role card's minimum commitment", where: "Admin, Roles, the role's card" },
  /** A part that takes longer than the most years (default 7, R20). */
  PART_TOO_LONG: { tier: "village", subject: "crowdpool.max_years", where: ROOM },
  /** The offer's value is under its place's minimum (R9, R10). */
  VALUE_BELOW_MINIMUM: { tier: "village", subject: "the place's minimum", where: LOTS },
  /** The offer's cash is under the minimum cash per lot or seat (default 0, R2). */
  CASH_BELOW_MINIMUM: { tier: "village", subject: "crowdpool.min_cash_per_place", where: ROOM },
  /** A number that is not a whole, non-negative amount, or a kind this contract does not know. */
  BAD_PART: { tier: "village", subject: "the offer itself", where: "the offer" },
} as const satisfies Record<string, VotePath>;

export type RefusalCode = keyof typeof REFUSALS;

export interface Refusal {
  code: RefusalCode;
  votePath: VotePath;
  /** The part the refusal is about, when it is about one. */
  partId?: string;
  /** The holder or lot the refusal is about, when it is about one. */
  ref?: string;
}

export interface OfferCheck {
  ok: boolean;
  refusals: Refusal[];
  /** Parts nobody can price yet. Not a refusal: a steward agrees their value. */
  unpriced: Array<{ partId: string; reason: UnpricedReason }>;
  /** Preferred lots whose own minimum this offer does not reach. Not a refusal: the steward assigns the lot. */
  preferredLotsOutOfReach: string[];
  /** Whether the client should open the door to the investor path (R5, R16: people investing go there). */
  investorDoor: boolean;
  valueMinor: number;
  cashMinor: number;
  /** village equity already held, valued at the village's rate, counted toward the minimum alone (R25). */
  heldMinor: number;
  /** The least value and cash this offer had to bring. */
  needValueMinor: number;
  needCashMinor: number;
  /** How much value is still missing to reach the place's minimum: what the offer builder shows (clarify Q17). */
  gapMinor: number;
  cashGapMinor: number;
}

export type SettingsProblem = "mode" | "currency" | "maxYears" | "valuePerSeat" | "seats" | "categories" | "lots" | "cashTarget" | "valueTarget" | "closeDate";

const refusal = (code: RefusalCode, extra: Partial<Refusal> = {}): Refusal => ({ code, votePath: { ...REFUSALS[code] }, ...extra });
const wholePositive = (n: unknown): boolean => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const wholeOrZero = (n: unknown): boolean => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/** What is blank or broken in a campaign's settings. Empty means the campaign may take offers. */
export function settingsProblems(s: CampaignSettings): SettingsProblem[] {
  const out: SettingsProblem[] = [];
  if (!(CAMPAIGN_MODES as readonly string[]).includes(s.mode)) out.push("mode");
  if (!/^[A-Z]{3}$/.test(s.currency.trim())) out.push("currency");
  if (!(Number.isFinite(s.maxYears) && s.maxYears > 0)) out.push("maxYears");
  if (s.mode === "seats") {
    if (!wholePositive(s.valuePerSeatMinor)) out.push("valuePerSeat");
    if (!wholePositive(s.targets.seats)) out.push("seats");
  }
  if (s.mode === "lots") {
    const ids = new Set(s.categories.map((c) => c.id));
    // K34: a description is optional; one that is there passes the plain-text rule, or the campaign is not whole.
    const describedBadly = (c: CampaignSettings["categories"][number]) => c.description != null && !descriptionVerdict(c.description).ok;
    if (s.categories.length === 0 || ids.size !== s.categories.length || s.categories.some((c) => !wholePositive(c.minimumMinor) || describedBadly(c))) out.push("categories");
    const lotIds = new Set(s.lots.map((l) => l.id));
    const lotBroken = (l: CampaignSettings["lots"][number]) =>
      !ids.has(l.categoryId) || (l.minimumMinor !== null && !wholePositive(l.minimumMinor)) || !wholePositive(lotMinimumMinor(l, s.categories));
    if (liveLots(s).length === 0 || lotIds.size !== s.lots.length || s.lots.some(lotBroken)) out.push("lots");
  }
  if (!wholeOrZero(s.targets.cashMinor)) out.push("cashTarget");
  if (s.targets.valueMinor !== null && !wholePositive(s.targets.valueMinor)) out.push("valueTarget");
  if ((s.closesOn !== null && !isCalendarDay(s.closesOn)) || (s.extendedTo !== null && (s.closesOn === null || !isCalendarDay(s.extendedTo) || s.extendedTo <= s.closesOn))) out.push("closeDate");
  return out;
}

/**
 * K46 (v1.2.14): whether a campaign is a TEST. Only an explicit `true` makes one, as only an explicit `approved: true`
 * opens a campaign (K12): a campaign written before v1.2.14, or one whose mark says anything else, is real.
 */
export function isTestCampaign(settings: Pick<CampaignSettings, "test">): boolean {
  return settings.test === true;
}

/** The vote `TEST_MARK_LOCKED` names (constitution 0.4): K46 itself, at the highest tier. */
export const TEST_MARK_VOTE_PATH = { tier: "highest", subject: "a campaign's test mark holds once it holds an offer (K46)", where: "Admin, Store, Crowdpool room, a fresh campaign" } as const satisfies VotePath;

export type TestMarkVerdict = { ok: true } | { ok: false; code: "TEST_MARK_LOCKED"; votePath: VotePath };

/**
 * K46 (v1.2.14): whether a settings write may make a campaign a test, or a test a real campaign. Only while the
 * campaign holds no offer at all. Once it holds one, the mark holds both ways: a test never turns real (its offers
 * were made under the TEST banner, and none of them reached a ledger), and a real campaign never turns into a test
 * (a test can be removed whole, K46 (e)). A real campaign after a test is a fresh campaign. A write that leaves the
 * mark as it was always passes.
 *
 * `offersHeld`: every offer record the campaign holds, in any state, drafts included, so a draft written under the
 * TEST banner never wakes up in a real campaign. Anything but a whole 0 counts as holding one (fail closed, K12).
 */
export function testMarkChange(before: Pick<CampaignSettings, "test">, after: Pick<CampaignSettings, "test">, offersHeld: number): TestMarkVerdict {
  if (isTestCampaign(before) === isTestCampaign(after)) return { ok: true };
  if (offersHeld === 0) return { ok: true };
  return { ok: false, code: "TEST_MARK_LOCKED", votePath: { ...TEST_MARK_VOTE_PATH } };
}

/**
 * `asOf`: today in the village's zone (YYYY-MM-DD). Every due date must fall within the most years of the later of
 * `asOf` and the campaign's last offer day (S14, K12), and never before `asOf`; with neither day known, a due date
 * is refused (fail closed). The server and the member page always pass it.
 */
export function checkOffer(offer: Pick<Offer, "seatKind" | "holders" | "place" | "parts" | "heldUnits">, settings: CampaignSettings, table: ValueTable, asOf?: string): OfferCheck {
  const refusals: Refusal[] = [];
  const value = offerValue(offer, settings, table);
  const place = offer.place;
  const takesPlace = place.kind !== "none";

  if (settingsProblems(settings).length > 0) refusals.push(refusal("SETTINGS_INCOMPLETE"));
  if (!approvalsValid(settings.approvals)) refusals.push(refusal("APPROVALS_MISSING"));
  if (!(SEAT_KINDS as readonly string[]).includes(offer.seatKind)) refusals.push(refusal("BAD_PART"));

  // The place (R9, R10, clarify Q13).
  if (place.kind === "lot" && settings.mode !== "lots") refusals.push(refusal("PLACE_WRONG_MODE"));
  if (place.kind === "seat" && settings.mode !== "seats") refusals.push(refusal("PLACE_WRONG_MODE"));
  const preferredLotsOutOfReach: string[] = [];
  if (place.kind === "lot" && settings.mode === "lots") {
    if (!settings.categories.some((c) => c.id === place.categoryId)) refusals.push(refusal("UNKNOWN_CATEGORY", { ref: place.categoryId }));
    if (place.preferredLotIds.length > PREFERRED_LOTS_MAX || new Set(place.preferredLotIds).size !== place.preferredLotIds.length) {
      refusals.push(refusal("TOO_MANY_PREFERENCES"));
    }
    const named = [...place.preferredLotIds, ...(place.assignedLotId ? [place.assignedLotId] : [])];
    const lots = liveLots(settings);
    for (const id of named) {
      const lot = lots.find((l) => l.id === id);
      if (!lot || lot.categoryId !== place.categoryId) refusals.push(refusal("UNKNOWN_LOT", { ref: id }));
    }
    for (const id of place.preferredLotIds) {
      const lot = lots.find((l) => l.id === id);
      const min = lot ? lotMinimumMinor(lot, settings.categories) : null;
      if (min !== null && value.valueMinor + value.heldMinor < min) preferredLotsOutOfReach.push(id);
    }
  }

  // The parts.
  if (offer.parts.length === 0) refusals.push(refusal("EMPTY_OFFER"));
  for (const part of offer.parts) {
    if (!(PART_KINDS as readonly string[]).includes(part.kind)) {
      refusals.push(refusal("BAD_PART", { partId: part.id }));
      continue;
    }
    if (!(Number.isFinite(part.years) && part.years > 0)) refusals.push(refusal("BAD_PART", { partId: part.id }));
    else if (settings.maxYears > 0 && part.years > settings.maxYears) refusals.push(refusal("PART_TOO_LONG", { partId: part.id }));
  }
  for (const u of value.unpriced) {
    if (u.reason === "BAD_AMOUNT") refusals.push(refusal("BAD_PART", { partId: u.partId }));
    if (u.reason === "ABOVE_CAP") refusals.push(refusal("VALUE_ABOVE_CAP", { partId: u.partId }));
  }
  // Every day is a real calendar day (ADV on v1.2.2): 2045-13-45 is refused, never NaN days that are never late.
  const lastOfferDay = settings.extendedTo ?? settings.closesOn;
  const anchor = [asOf, lastOfferDay].filter(isCalendarDay).sort().pop() ?? null;
  for (const part of offer.parts) {
    if (part.kind !== "cash" || part.instalments === undefined) continue;
    const ok = part.instalments.length > 0
      && part.instalments.every((i) => isCalendarDay(i.dueOn) && wholePositive(i.amountMinor))
      && part.instalments.reduce((a, i) => a + i.amountMinor, 0) === part.amountMinor;
    if (!ok) {
      refusals.push(refusal("BAD_PART", { partId: part.id }));
      continue;
    }
    // Every due date within the most years (S14, K12): never in the past, never past the campaign's horizon.
    const horizonDays = Math.floor(settings.maxYears * 365.25);
    const outOfRange = part.instalments.some((i) => anchor === null || (isCalendarDay(asOf) && i.dueOn < asOf) || daysBetween(anchor, i.dueOn) > horizonDays);
    if (outOfRange) refusals.push(refusal("PART_TOO_LONG", { partId: part.id }));
  }

  // Roles (R5, R8, clarify Q14 and Q15).
  // Only parts that count: a pending or declined add-on is no role and no cash yet (research REC-18).
  const counted = offer.parts.filter(partCounts);
  const roles = counted.filter((p): p is RolePart => p.kind === "role");
  const cashOnly = counted.length > 0 && counted.every((p) => p.kind === "cash");
  const cashWithoutRole = !cashOnly && roles.length === 0 && counted.some((p) => p.kind === "cash");
  if (cashOnly) refusals.push(refusal("CASH_ONLY"));
  else if (takesPlace && roles.length === 0 && counted.length > 0) refusals.push(refusal("NO_ROLE"));
  if (cashWithoutRole && !takesPlace) refusals.push(refusal("CASH_NEEDS_ROLE"));
  const holderRefs = new Set(offer.holders.map((h) => h.ref).filter((r) => typeof r === "string" && r.trim() !== ""));
  if (takesPlace && holderRefs.size === 0) refusals.push(refusal("NO_HOLDERS"));
  // K16 timing: an unverified holder never stops Send, since the confirmation link is mailed at Send. Every steward
  // move refuses it instead (`shortlistCheck`, `canPlace`, `unverifiedHolders`).
  // K33: a holder the link cannot reach (no account, no confirmed address, and no address on file) does stop Send.
  for (const h of offer.holders) {
    if (!holderReachable(h)) refusals.push(refusal("HOLDER_UNREACHABLE", { ref: typeof h?.ref === "string" ? h.ref : "" }));
  }
  // A non-role part named under a member must name one on the offer (research REC-17).
  for (const part of offer.parts) {
    if (part.kind === "role") continue;
    const ref = part.holderRef;
    if (ref !== undefined && ref !== null && !holderRefs.has(ref)) refusals.push(refusal("BAD_PART", { partId: part.id, ref }));
  }
  const heldSeen = new Set<string>();
  for (const h of offer.heldUnits ?? []) {
    // One entry per holder (K12): a holder listed twice is refused, and counts once in any case.
    if (!holderRefs.has(h.holderRef) || !Number.isSafeInteger(h.units) || h.units < 0 || heldSeen.has(h.holderRef)) refusals.push(refusal("BAD_PART", { ref: h.holderRef }));
    heldSeen.add(h.holderRef);
  }
  for (const role of roles) {
    if (!holderRefs.has(role.holderRef)) refusals.push(refusal("ROLE_HOLDER_UNKNOWN", { partId: role.id, ref: role.holderRef }));
    // At least a year, whatever a village writes, and at least one step of commitment, whatever a card says (K12).
    if (Number.isFinite(role.years) && role.years > 0 && role.years < Math.max(MIN_ROLE_YEARS, settings.minRoleYears)) refusals.push(refusal("ROLE_TOO_SHORT", { partId: role.id }));
    if (!(Number.isFinite(role.commitmentPct) && role.commitmentPct >= MIN_ROLE_COMMITMENT_PCT && role.commitmentPct <= 100)) refusals.push(refusal("ROLE_TOO_SMALL", { partId: role.id }));
    else if (role.commitmentMin !== null && Number.isFinite(role.commitmentMin) && role.commitmentPct < role.commitmentMin) {
      refusals.push(refusal("ROLE_BELOW_CARD_MINIMUM", { partId: role.id }));
    }
  }

  // The minimums: one place's, whoever offers (R9, R14), and none without a place (clarify Q15). Village equity
  // already held counts toward the value minimum (R25), never toward the cash minimum.
  const needValueMinor = placeMinimumMinor(place, settings) ?? 0;
  const needCashMinor = takesPlace ? Math.max(0, settings.minCashPerPlaceMinor) : 0;
  const towardMinimum = value.valueMinor + value.heldMinor;
  if (towardMinimum < needValueMinor) refusals.push(refusal("VALUE_BELOW_MINIMUM"));
  if (value.cashMinor < needCashMinor) refusals.push(refusal("CASH_BELOW_MINIMUM"));

  return {
    ok: refusals.length === 0,
    refusals,
    unpriced: value.unpriced,
    preferredLotsOutOfReach,
    investorDoor: cashOnly || cashWithoutRole,
    valueMinor: value.valueMinor,
    cashMinor: value.cashMinor,
    heldMinor: value.heldMinor,
    needValueMinor,
    needCashMinor,
    gapMinor: Math.max(0, needValueMinor - towardMinimum),
    cashGapMinor: Math.max(0, needCashMinor - value.cashMinor),
  };
}

// ── The co-founder gate (R32) ───────────────────────────────────────────────

/**
 * Whether a person must pass the crowdpool's own gate before its page opens (R32): when they have never
 * acknowledged, acknowledged another version of the words, or the acknowledgement is someone else's. A blank
 * current version (no words written) always asks: the gate fails closed. The same words repeat at Send.
 */
export function needsAcknowledgement(person: { ref: string; acknowledgement: CofounderAcknowledgement | null }, currentTextVersion: string): boolean {
  const ack = person.acknowledgement;
  if (!currentTextVersion || currentTextVersion.trim() === "") return true;
  if (!ack) return true;
  return ack.personRef !== person.ref || ack.textVersion !== currentTextVersion;
}

/** The plain words for the cash refusals, which the client also says in the reader's language, beside the investor door. */
export const CASH_REFUSAL_WORDS: Record<"CASH_ONLY" | "CASH_NEEDS_ROLE", string> = {
  CASH_ONLY: "Every co-founder brings a role. Add one to send this offer. To put in cash alone, use the investor route.",
  CASH_NEEDS_ROLE: "Cash comes with a role here. Add a role to bring cash, or use the investor route for cash alone.",
};

/** Whether a holder is a verified person (K16): an account, or an address they confirmed through the emailed link. */
export function holderVerified(h: OfferHolder): boolean {
  return (typeof h?.accountRef === "string" && visibleText(h.accountRef) !== "") || h?.verifiedEmail === true;
}

/**
 * Whether the confirmation link can reach a holder (K33): verified already, or an address on file to send it to.
 * Only an explicit `hasAddress: false` says there is none; a caller that does not say refuses nobody.
 */
export function holderReachable(h: OfferHolder): boolean {
  return holderVerified(h) || h?.hasAddress !== false;
}

/**
 * The refs of an offer's holders who are not yet verified persons (K16). Every steward move on the offer (valuing a
 * part, shortlisting, assigning a lot, accepting) asks this first and refuses `HOLDER_UNVERIFIED` while one remains.
 */
export function unverifiedHolders(offer: Pick<Offer, "holders">): string[] {
  return (offer.holders ?? []).filter((h) => !holderVerified(h)).map((h) => (typeof h?.ref === "string" ? h.ref : ""));
}

/**
 * A domain in its ASCII form, so its punycode and Unicode spellings are one. It uses the WHATWG URL parser, which every
 * runtime this ships to has (Node and the browser alike), in place of node:url's domainToASCII; anything that is not a
 * plain domain, or that the parser refuses, is kept as typed.
 */
function domainAscii(domain: string): string {
  if (domain === "" || /[\s/?#\\:@%]/.test(domain)) return domain;
  try {
    return new URL(`http://${domain}/`).hostname || domain;
  } catch {
    return domain;
  }
}

/**
 * K26: the person an address names, for K6's "is this offer the steward's own" alone, the one key every door uses
 * (ENGINE's routes and FLOW's delivery keys alike; ADV on v1.2.8 found FLOW folding its own). NFKC first, so a
 * full-width at sign or plus is the same sign; then trimmed and lowercased; everything from the first + comes off the
 * local part (steward+cp@ and steward+a+b@ are steward@); the domain loses a trailing dot and is read in its ASCII
 * form. Not covered, by the ruling: Gmail dots, -tags, quoted local parts and look-alike letters. Null for no address.
 * Never used to send mail or to key a store: only to compare.
 */
export function personKeyOf(address: string | null | undefined): string | null {
  if (typeof address !== "string") return null;
  const a = address.normalize("NFKC").trim().toLowerCase();
  if (a === "") return null;
  const at = a.lastIndexOf("@");
  if (at <= 0) return a;
  const local = a.slice(0, at);
  const plus = local.indexOf("+");
  const domain = a.slice(at + 1).replace(/\.+$/, "");
  return `${plus > 0 ? local.slice(0, plus) : local}@${domainAscii(domain)}`;
}

export type PlaceVerdict = { ok: true } | { ok: false; code: "PLACE_WRONG_MODE" | "UNKNOWN_LOT" | "VALUE_BELOW_MINIMUM" | "HOLDER_UNVERIFIED" };

/**
 * Whether an offer may be given a lot (K10): the lot exists, a steward confirmed it, it sits in the offer's own
 * category, and what the offer brings (its value plus village equity already held, R25) reaches the lot's own
 * minimum. Shortlisting and assignment ask this before they give a lot; a lot out of reach is refused.
 */
export function canPlace(offer: Pick<Offer, "place" | "parts" | "heldUnits" | "holders">, lotId: string, settings: CampaignSettings, table: ValueTable): PlaceVerdict {
  if (offer.place.kind !== "lot" || settings.mode !== "lots") return { ok: false, code: "PLACE_WRONG_MODE" };
  if (unverifiedHolders(offer).length > 0) return { ok: false, code: "HOLDER_UNVERIFIED" };
  const lot = liveLots(settings).find((l) => l.id === lotId);
  if (!lot || lot.categoryId !== offer.place.categoryId) return { ok: false, code: "UNKNOWN_LOT" };
  const min = lotMinimumMinor(lot, settings.categories);
  const v = offerValue(offer, settings, table);
  // K19: a lot is reached on agreed values, never on a stated figure no steward has valued.
  if (min === null || v.countedMinor + v.heldMinor < min) return { ok: false, code: "VALUE_BELOW_MINIMUM" };
  return { ok: true };
}

export type ShortlistVerdict =
  | { ok: true }
  | { ok: false; code: "HOLDER_UNVERIFIED"; refs: string[] }
  | { ok: false; code: "VALUE_ABOVE_CAP" | "BAD_PART"; partIds: string[] }
  | { ok: false; code: "VALUE_NOT_AGREED"; partIds: string[] }
  | { ok: false; code: "VALUE_BELOW_MINIMUM" };

/**
 * K19: whether a steward may shortlist an offer, and `acceptAll`'s check on every one it would accept. Every part
 * awaiting valuation is valued first (`needsValuation`), and the place's minimum is then re-checked on agreed values:
 * the counted value plus village equity already held (R25). `checkOffer` still reads the stated value, so the person
 * can send before any steward has looked.
 */
export function shortlistCheck(offer: Pick<Offer, "place" | "parts" | "heldUnits" | "holders">, settings: CampaignSettings, table: ValueTable): ShortlistVerdict {
  // K16: every person named on the offer is verified before any steward move.
  const unverified = unverifiedHolders(offer);
  if (unverified.length > 0) return { ok: false, code: "HOLDER_UNVERIFIED", refs: unverified };
  // A part over the cap or with a bad amount can never be accepted, so it is never shortlisted either: the cap may
  // have come back down to the formula since Send (ADV on v1.2.3), and the offer would hold its lot for nothing.
  const unpriced = offerValue(offer, settings, table).unpriced;
  const overCap = unpriced.filter((u) => u.reason === "ABOVE_CAP").map((u) => u.partId);
  if (overCap.length > 0) return { ok: false, code: "VALUE_ABOVE_CAP", partIds: overCap };
  const badParts = unpriced.filter((u) => u.reason === "BAD_AMOUNT").map((u) => u.partId);
  if (badParts.length > 0) return { ok: false, code: "BAD_PART", partIds: badParts };
  const waiting = needsValuation(offer, settings, table);
  if (waiting.length > 0) return { ok: false, code: "VALUE_NOT_AGREED", partIds: waiting };
  const counted = offerValue(offer, settings, table);
  const placeMin = placeMinimumMinor(offer.place, settings) ?? 0;
  if (counted.countedMinor + counted.heldMinor < placeMin) return { ok: false, code: "VALUE_BELOW_MINIMUM" };
  return { ok: true };
}
