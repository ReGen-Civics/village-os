/**
 * One invented campaign for the Crowdpool room's tests and its screenshots, built in the contract's exact shapes from
 * the contract's own fixture builders (`shared/crowdpool/__fixtures__/campaign.ts`, v1.2.1), and answered the way lane
 * ENGINE's routes answer (`GET /admin/crowdpool/campaigns/:id`, `/board`) and FLOW's deliveries would. Every person,
 * lot, figure and date is made up, and the currency is the contract fixture's own (any ISO code does). Imported by
 * tests and the screenshot harness only; the room never imports it.
 *
 * By lots: the contract's four categories and eight confirmed lots, plus one lot the founder's agent drafted and no
 * steward has confirmed. Ten offers across every state the room answers. The legal switch for cash is off (R35).
 */
import { cash, goods, lotOffer, lotSettings, role, table, EUR } from "@shared/crowdpool/__fixtures__/campaign";
import type { CashPart, Offer, OfferPart, RolePart } from "@shared/crowdpool/model";
import { checkOffer } from "@shared/crowdpool/checks";
import { CASH_TOKENS_DIAL, CASH_VOICE_DIAL, roomReadOf, type BoardRead, type CampaignRead, type DeliveryRow, type EngineBoard, type MoneyInDebt, type OfferEvent, type RoleMarkRow, type RoleSeatRow, type StewardOffer } from "./CrowdpoolApi";

/** The contract fixture's own ids, read from it so this file never retypes them. */
const [CAT_A, CAT_B, CAT_C, CAT_D] = lotSettings().categories.map((c) => c.id) as [string, string, string, string];
const ROLE_ID = role().roleId;

const at = (day: string, hour = "15:00") => `${day}T${hour}:00.000Z`;

/** A role part with an id of its own, so part ids never repeat across offers. */
const roleOf = (offerId: string, pct: number, over: Partial<RolePart> = {}) => role({ id: `${offerId}-role`, commitmentPct: pct, ...over });
const cashOf = (offerId: string, whole: number, over: Partial<CashPart> = {}) => cash(whole, { id: `${offerId}-cash`, ...over });

function offerOf(id: string, state: Offer["state"], categoryId: string, preferred: string[], assigned: string | null, parts: OfferPart[], committedDay: string | null, over: Partial<Offer> = {}): Offer {
  const o = lotOffer(parts, categoryId, assigned, { id, state, committedAt: committedDay ? at(committedDay) : null, ...over });
  if (o.place.kind === "lot") o.place.preferredLotIds = preferred;
  return o;
}

export function fixtureOffers(): Offer[] {
  return [
    offerOf("o1", "shortlisted", CAT_A, ["a1"], "a1", [roleOf("o1", 50), cashOf("o1", 20_000)], "2026-10-02"),
    offerOf("o2", "shortlisted", CAT_B, ["b1", "b2"], "b1", [roleOf("o2", 100), cashOf("o2", 60_000)], "2026-10-04", { heldUnits: [{ holderRef: "h1", units: 12_000, decimals: 0 }] }),
    offerOf("o3", "submitted", CAT_A, ["a1", "a2"], null, [roleOf("o3", 50), goods(15_000, { id: "o3-goods", unit: "tractor", agreedValueMinor: EUR(15_000), agreedBy: "u-steward" })], "2026-10-05"),
    offerOf("o4", "submitted", CAT_A, ["a2"], null, [cashOf("o4", 70_000)], null),
    offerOf("o5", "waitlisted", CAT_C, ["c1"], null, [roleOf("o5", 100), goods(100_000, { id: "o5-land", kind: "land", unit: "parcels", quantity: 2 })], "2026-10-08"),
    offerOf("o6", "accepted", CAT_D, ["d1"], "d1", [roleOf("o6", 50), cashOf("o6", 30_000)], "2026-10-09"),
    offerOf("o7", "confirmed", CAT_B, ["b2"], "b2", [roleOf("o7", 100, { deliveredMinor: EUR(3_000) }), cashOf("o7", 40_000, { deliveredMinor: EUR(10_000) })], "2026-09-28"),
    offerOf("o8", "declined", CAT_A, ["a3"], null, [roleOf("o8", 20)], null),
    offerOf("o9", "delivering", CAT_D, ["d2"], "d2", [roleOf("o9", 50, { deliveredMinor: EUR(1_500), needId: "n-role" }), goods(20_000, { id: "o9-materials", kind: "materials", unit: "cubic metres of timber", quantity: 12 })], "2026-09-25"),
    offerOf("o10", "submitted", CAT_C, ["c1"], null, [roleOf("o10", 100), roleOf("o10", 60, { id: "o10-role-2", holderRef: "h2" }), cashOf("o10", 50_000)], "2026-11-30", {
      seatKind: "household",
      // K16: Kai has an account; Ana has not confirmed her address yet.
      holders: [{ ref: "h1", accountRef: "acct-o10-h1" }, { ref: "h2" }],
    }),
  ];
}

/** Who is on each offer, with an account each. Invented names. */
const PEOPLE: Record<string, Array<{ name: string; userId: string }>> = {
  o1: [{ name: "Mira Okafor", userId: "u-mira" }], // i18n-ok: test fixture data, only imported by tests
  o2: [{ name: "Tomas Lind", userId: "u-tomas" }], // i18n-ok: test fixture data, only imported by tests
  o3: [{ name: "Ines Varga", userId: "u-ines" }], // i18n-ok: test fixture data, only imported by tests
  o4: [{ name: "Pavel Ruiz", userId: "u-pavel" }], // i18n-ok: test fixture data, only imported by tests
  o5: [{ name: "Noor Haddad", userId: "u-noor" }], // i18n-ok: test fixture data, only imported by tests
  o6: [{ name: "Leon Achterberg", userId: "u-leon" }], // i18n-ok: test fixture data, only imported by tests
  o7: [{ name: "Sade Mensah", userId: "u-sade" }], // i18n-ok: test fixture data, only imported by tests
  o8: [{ name: "Ravi Patel", userId: "u-ravi" }], // i18n-ok: test fixture data, only imported by tests
  o9: [{ name: "Elena Costa", userId: "u-elena" }], // i18n-ok: test fixture data, only imported by tests
  o10: [{ name: "Kai Moana", userId: "u-kai" }, { name: "Ana Moana", userId: "u-ana" }], // i18n-ok: test fixture data, only imported by tests
};

const ACK_NOW = "ack-0000000000000002";

export const FIXTURE_TODAY = "2026-12-12";

export function fixtureSettings() {
  const s = lotSettings({ publicFloor: 3, behindAfterDays: 30, confirmWindowDays: 14 });
  return { ...s, lots: [...s.lots, { id: "a4", label: "A4", categoryId: CAT_A, minimumMinor: null, placeRef: null, source: "agent-draft" as const, confirmed: false }] };
}

/** `GET /admin/crowdpool/campaigns/:id`, as ENGINE answers it, with the room's asks (zone, day, ack version, log). */
export function fixtureCampaignRead(): CampaignRead {
  const settings = fixtureSettings();
  return {
    campaign: {
      id: "camp",
      slug: "cofound",
      title: "Co-found the village", // i18n-ok: test fixture data, only imported by tests
      summary: null,
      status: "open",
      shared: false,
      firstSharedAt: null,
      disclaimer: null,
      ackText: null,
      investorUrl: null,
      answerWithinDays: 14,
      settings,
      table: table({ tokensPerUnit: 1 }),
      createdAt: at("2026-09-01"),
      updatedAt: at("2026-12-01"),
    },
    problems: [],
    needs: [
      { id: "n-role", kind: "role", label: "Kitchen lead", wanted: 2, roleId: ROLE_ID, unit: null, dueOn: null }, // i18n-ok: test fixture data, only imported by tests
      { id: "n-tractor", kind: "equipment", label: "A tractor", wanted: 1, unit: "tractor", dueOn: "2027-03-01" }, // i18n-ok: test fixture data, only imported by tests
    ],
    agreement: { id: "ag1", version: 2, title: "The co-founder agreement", body: "made-up words for the test village", contentHash: "h", createdAt: at("2026-09-10") }, // i18n-ok: test fixture data, only imported by tests
    updates: [{ id: "u1", title: "The first ten offers are in", body: "thank you, every one of you", postedAt: at("2026-10-01") }], // i18n-ok: test fixture data, only imported by tests
    interest: 4,
    timeZone: "Europe/Lisbon",
    today: FIXTURE_TODAY,
    ackVersion: ACK_NOW,
    approvalsLog: settings.approvals ? [settings.approvals] : [],
  };
}

const steward = (o: Offer, read: CampaignRead, over: Partial<StewardOffer> = {}): StewardOffer => {
  const people = PEOPLE[o.id] ?? [];
  return {
    offer: o,
    holders: o.holders.map((h, i) => ({ ref: h.ref, userId: people[i]?.userId ?? null, name: people[i]?.name ?? null })),
    madeBy: { member: true, address: null },
    check: checkOffer(o, read.campaign.settings, read.campaign.table),
    reason: null,
    alternative: null,
    waitlistPosition: null,
    committedAt: o.committedAt ?? null,
    completedAt: o.committedAt ?? null,
    acceptedAt: null,
    confirmedAt: null,
    agreement: null,
    showName: false,
    displayName: null,
    // ENGINE's shape: the maker, then each other holder with an account, with when they acknowledged the words in force.
    acknowledgements: people.map((_, i) => ({ who: i === 0 ? "maker" : o.holders[i]!.ref, acknowledgedAt: at("2026-09-20") })),
    notice: null,
    // ENGINE's `stewardNamesOf` (walk 3, W17): the maker by their account's name, each holder's account name beside it.
    names: { maker: people[0]?.name ?? null, holders: o.holders.map((h, i) => ({ ref: h.ref, name: people[i]?.name ?? null, accountName: people[i]?.name ?? null })) },
    ...over,
  };
};

/** `GET /admin/crowdpool/campaigns/:id/board`, as ENGINE answers it, the room's asks included. */
export function fixtureEngineBoard(read: CampaignRead = fixtureCampaignRead()): EngineBoard {
  const offers = fixtureOffers();
  const by = (id: string) => offers.find((o) => o.id === id)!;
  return {
    offers: [
      steward(by("o1"), read),
      // Tomas acknowledged older words, so at the version in force ENGINE answers null; Ines never acknowledged.
      steward(by("o2"), read, { acknowledgements: [{ who: "maker", acknowledgedAt: null }] }),
      steward(by("o3"), read, { acknowledgements: [{ who: "maker", acknowledgedAt: null }] }),
      steward(by("o4"), read),
      steward(by("o5"), read, { reason: "two offers want the one category C lot", waitlistPosition: 1 }), // i18n-ok: test fixture data, only imported by tests
      steward(by("o6"), read, { acceptedAt: at("2026-12-05") }),
      steward(by("o7"), read, { acceptedAt: at("2026-10-15"), confirmedAt: at("2026-10-18") }),
      steward(by("o8"), read, { reason: "the role is below the lot's minimum", alternative: "a partner place with no lot is open to you" }), // i18n-ok: test fixture data, only imported by tests
      steward(by("o9"), read, { acceptedAt: at("2026-10-15"), confirmedAt: at("2026-10-16") }),
      steward(by("o10"), read, {
        acknowledgements: [{ who: "maker", acknowledgedAt: at("2026-09-20") }, { who: by("o10").holders[1]!.ref, acknowledgedAt: null }],
        notice: { id: "cn-1", state: "open", lotId: null, opensAt: at("2026-12-10"), endsAt: at("2026-12-17"), coversUntil: null, stoppedAt: null, endedAt: null, endReason: null, ballotId: "b-notice", voteStillCounts: false, test: false },
      }),
    ],
    waitlist: ["o5"],
  };
}

// FLOW serves the keys' accounts by id.
const STEWARD = "u-steward";
const SECOND = "u-second";
const YOU = "u-you";

const delivery = (id: string, offerId: string, partId: string, kind: DeliveryRow["kind"], dueOn: string, valueWhole: number, over: Partial<DeliveryRow> = {}): DeliveryRow => ({
  id,
  offerId,
  partId,
  kind,
  dueOn,
  valueMinor: EUR(valueWhole),
  saidDelivered: false,
  confirmed: false,
  paused: false,
  tokenUnits: null,
  tokenDecimals: 0,
  holds: [],
  issued: false,
  held: false,
  recordedBy: null,
  secondKeyBy: null,
  moneyInId: null,
  receivedOn: null,
  issuedAt: null,
  ...over,
});

/**
 * `GET /admin/crowdpool/campaigns/:id/deliveries`, as FLOW serves it (K15): the maker's row plus the offer, the keys'
 * accounts and the money-in record. FLOW's first key confirms; cash and goods then wait for money in's sign-off.
 */
export function fixtureDeliveries(): DeliveryRow[] {
  return [
    delivery("d1", "o7", "o7-role", "role", "2026-11-01", 3_000, { saidDelivered: true, confirmed: true, recordedBy: STEWARD, tokenUnits: 3_000, issued: true, issuedAt: at("2026-11-03") }),
    delivery("d2", "o7", "o7-role", "role", "2026-12-01", 3_000, { saidDelivered: true }),
    delivery("d3", "o7", "o7-cash", "cash", "2026-11-15", 30_000, { confirmed: true, recordedBy: YOU, moneyInId: "mi-3", holds: ["awaiting-money-in"], tokenUnits: 30_000, receivedOn: "2026-11-15" }),
    delivery("d8", "o7", "o7-cash", "cash", "2026-10-20", 10_000, { saidDelivered: true, confirmed: true, held: true, recordedBy: STEWARD, secondKeyBy: SECOND, moneyInId: "mi-8", holds: ["legal-ruling"], tokenUnits: 10_000, receivedOn: "2026-10-20" }),
    delivery("d4", "o9", "o9-role", "role", "2026-11-01", 1_500, { saidDelivered: true, confirmed: true, recordedBy: STEWARD, tokenUnits: 1_500, issued: true, issuedAt: at("2026-11-02") }),
    delivery("d5", "o9", "o9-role", "role", "2026-12-01", 1_500),
    delivery("d6", "o9", "o9-materials", "materials", "2026-10-01", 20_000),
    delivery("d7", "o9", "o9-role", "role", "2027-01-01", 1_500),
  ];
}

/**
 * An offer's history as `GET /admin/crowdpool/offers/:id` serves it, with FLOW's lot lease attempts (kind `lease`).
 * o7's newest attempt is a locked lease, LISTED FIRST, after an older refusal: the room reads the newest by time.
 * o9's only attempt is a refusal. Every other offer has no lease entry.
 */
export function fixtureOfferLog(offerId: string): OfferEvent[] {
  const e = (id: string, kind: string, note: string | null, day: string): OfferEvent => ({ id, offerId, partId: null, kind, fromState: null, toState: null, actorRole: "the village", note, at: at(day) });
  if (offerId === "o7") return [e("l2", "lease", "lease-o7: 12000 units, locked", "2026-11-10"), e("l1", "lease", "LEASE_UNITS_SHORT", "2026-11-04")];
  if (offerId === "o9") return [e("l3", "lease", "LEASE_RATE_UNSET", "2026-11-03")];
  return [];
}

/**
 * `GET /admin/crowdpool/roles` (ROLES): one role offered, one marked whose card is unlisted (so not offered), and one
 * unmarked role whose card says coming soon.
 */
export function fixtureRoleMarks(): RoleMarkRow[] {
  return [
    { roleId: ROLE_ID, name: "Kitchen lead", circleId: null, listed: true, roleListed: true, comingSoon: false, inLibrary: true }, // i18n-ok: test fixture data, only imported by tests
    { roleId: "role-b", name: "Gardener", circleId: null, listed: true, roleListed: false, comingSoon: false, inLibrary: false }, // i18n-ok: test fixture data, only imported by tests
    { roleId: "role-c", name: "Bookkeeper", circleId: null, listed: false, roleListed: true, comingSoon: true, inLibrary: false }, // i18n-ok: test fixture data, only imported by tests
  ];
}

/** `GET /admin/crowdpool/offers/:id/role-seats` (ROLES): o7's last renewal was not adopted; o9's first is adopted. */
export function fixtureRoleSeats(offerId: string): RoleSeatRow[] {
  if (offerId === "o7") {
    return [{ partId: "o7-role", roleId: ROLE_ID, candidateUserId: "u-sade", applications: [{ id: "ap1", status: "adopted", termEndsAt: at("2026-09-28") }, { id: "ap2", status: "not-adopted", termEndsAt: null }], refusedRenewal: true }];
  }
  if (offerId === "o9") return [{ partId: "o9-role", roleId: ROLE_ID, candidateUserId: "u-elena", applications: [{ id: "ap3", status: "adopted", termEndsAt: at("2027-09-25") }], refusedRenewal: false }];
  return [];
}

/** `GET /admin/crowdpool/money-in/debts` (ECON, K17): Sade's reversed cash still owes 4,000 units. */
export function fixtureDebts(): MoneyInDebt[] {
  return [{ recordId: "mi-8", userId: "u-sade", debtUnits: 4000, tokenSlug: "village-equity", receivedOn: "2026-10-20", endReason: "the bank returned the transfer" }]; // i18n-ok: test fixture data, only imported by tests
}

/** `GET /admin/crowdpool/cash-tokens` (ECON, K13): two held records in the village, one of them in this campaign. */
export function fixtureCashTokens() {
  return { on: false, heldRecords: 2, heldUnits: 14000, byCampaign: { camp: { records: 1, units: 10000 } } };
}

/** The dials as `GET /admin/variables` answers them: the legal switch off (R35), cash Voice at 10% (R36). */
export function fixtureVariables(cashOn = false) {
  return { categories: [{ variables: [{ key: CASH_TOKENS_DIAL, value: cashOn }, { key: CASH_VOICE_DIAL, value: 10 }] }] };
}

/** The room's whole read: accept all shut, both floors short (the targets are the floors). */
export function fixtureBoard(over: Partial<BoardRead> = {}): BoardRead {
  const read = fixtureCampaignRead();
  const room = roomReadOf(read, fixtureEngineBoard(read), { deliveries: fixtureDeliveries(), youId: YOU, variables: fixtureVariables(), cashTokens: null, now: new Date(at(FIXTURE_TODAY)) });
  return { ...room, ...over };
}

/** The same campaign with both floors set lower, so accept all opens for the two shortlisted offers (R11). */
export function fixtureBoardOpen(): BoardRead {
  const b = fixtureBoard();
  return { ...b, settings: { ...b.settings, acceptFloors: { valueMinor: EUR(700_000), cashMinor: EUR(120_000) } } };
}
