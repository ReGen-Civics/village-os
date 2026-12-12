/**
 * One invented campaign for the Crowdpool room's tests and its screenshots, built in the contract's exact shapes from
 * the contract's own fixture builders (`shared/crowdpool/__fixtures__/campaign.ts`). Every person, lot, figure and
 * date is made up, and the currency is the contract fixture's own (any ISO code does). Imported by tests only; the
 * room never imports it.
 *
 * By lots: the contract's four categories and eight lots (A at 50,000, B at 120,000, C at 250,000, D at 100,000; lot
 * A3 priced on its own at 60,000), so the value target is the lots' sum, 850,000, and the cash target is 300,000.
 * Ten offers across every state the room answers.
 */
import { cash, goods, lotOffer, lotSettings, role, table, EUR } from "@shared/crowdpool/__fixtures__/campaign";
import type { Offer, OfferPart, RolePart } from "@shared/crowdpool/model";
import type { BoardRead, DeliveryRow, OfferEvent, OfferFacts } from "./CrowdpoolApi";

/** The contract fixture's own ids, read from it so this file never retypes them. */
const [CAT_A, CAT_B, CAT_C, CAT_D] = lotSettings().categories.map((c) => c.id) as [string, string, string, string];
const ROLE_ID = role().roleId;

const at = (day: string, hour = "15:00") => `${day}T${hour}:00.000Z`;

/** A role part with an id of its own, so part ids never repeat across offers. */
const roleOf = (offerId: string, pct: number, over: Partial<RolePart> = {}) => role({ id: `${offerId}-role`, commitmentPct: pct, ...over });
const cashOf = (offerId: string, whole: number) => cash(whole, { id: `${offerId}-cash` });

function offerOf(id: string, state: Offer["state"], categoryId: string, preferred: string[], assigned: string | null, parts: OfferPart[], over: Partial<Offer> = {}): Offer {
  const o = lotOffer(parts, categoryId, assigned, { id, state, ...over });
  if (o.place.kind === "lot") o.place.preferredLotIds = preferred;
  return o;
}

export function fixtureOffers(): Offer[] {
  return [
    offerOf("o1", "shortlisted", CAT_A, ["a1"], "a1", [roleOf("o1", 50), cashOf("o1", 20_000)]),
    offerOf("o2", "shortlisted", CAT_B, ["b1", "b2"], "b1", [roleOf("o2", 100), cashOf("o2", 60_000)]),
    offerOf("o3", "submitted", CAT_A, ["a1", "a2"], null, [roleOf("o3", 50), goods(15_000, { id: "o3-goods", unit: "tractor" })]),
    offerOf("o4", "submitted", CAT_A, ["a2"], null, [cashOf("o4", 70_000)]),
    offerOf("o5", "waitlisted", CAT_C, ["c1"], null, [roleOf("o5", 100), goods(100_000, { id: "o5-land", kind: "land", unit: "hectares", quantity: 2 })]),
    offerOf("o6", "accepted", CAT_D, ["d1"], "d1", [roleOf("o6", 50), cashOf("o6", 30_000)]),
    offerOf("o7", "confirmed", CAT_B, ["b2"], "b2", [roleOf("o7", 100, { deliveredMinor: EUR(3_000) }), cashOf("o7", 40_000)]),
    offerOf("o8", "declined", CAT_A, ["a3"], null, [roleOf("o8", 20)]),
    offerOf("o9", "delivering", CAT_D, ["d2"], "d2", [roleOf("o9", 50, { deliveredMinor: EUR(1_500), needId: "n-role" }), goods(20_000, { id: "o9-materials", kind: "materials", unit: "cubic metres of timber", quantity: 12 })]),
    offerOf("o10", "submitted", CAT_C, ["c1"], null, [roleOf("o10", 100), roleOf("o10", 60, { id: "o10-role-2", holderRef: "h2" }), cashOf("o10", 50_000)], {
      seatKind: "household",
      holders: [{ ref: "h1" }, { ref: "h2" }],
    }),
  ];
}

const fact = (offerId: string, names: string[], over: Partial<OfferFacts> = {}): OfferFacts => ({
  offerId,
  names,
  sentAt: null,
  completedAt: null,
  stateReason: null,
  alternative: null,
  waitlistPosition: null,
  waitlistedAt: null,
  acceptedAt: null,
  confirmedAt: null,
  ...over,
});

export function fixtureFacts(): OfferFacts[] {
  return [
    fact("o1", ["Mira Okafor"], { sentAt: at("2026-10-02"), completedAt: at("2026-10-02") }), // i18n-ok: test fixture data, only imported by tests
    fact("o2", ["Tomas Lind"], { sentAt: at("2026-10-04"), completedAt: at("2026-10-04"), heldValueMinor: EUR(12_000) }), // i18n-ok: test fixture data, only imported by tests
    fact("o3", ["Ines Varga"], { sentAt: at("2026-10-05"), completedAt: at("2026-10-05") }), // i18n-ok: test fixture data, only imported by tests
    fact("o4", ["Pavel Ruiz"], { sentAt: at("2026-10-07") }), // i18n-ok: test fixture data, only imported by tests
    fact("o5", ["Noor Haddad"], { sentAt: at("2026-10-08"), completedAt: at("2026-10-08"), stateReason: "two offers want the one category C lot", waitlistPosition: 1, waitlistedAt: at("2026-10-20") }), // i18n-ok: test fixture data, only imported by tests
    fact("o6", ["Leon Achterberg"], { sentAt: at("2026-10-09"), completedAt: at("2026-10-09"), acceptedAt: at("2026-12-05") }), // i18n-ok: test fixture data, only imported by tests
    fact("o7", ["Sade Mensah"], { sentAt: at("2026-09-28"), completedAt: at("2026-09-28"), acceptedAt: at("2026-10-15"), confirmedAt: at("2026-10-18") }), // i18n-ok: test fixture data, only imported by tests
    fact("o8", ["Ravi Patel"], { sentAt: at("2026-10-10"), stateReason: "the role is below the lot's minimum", alternative: "a partner place with no lot is open to you" }), // i18n-ok: test fixture data, only imported by tests
    fact("o9", ["Elena Costa"], { sentAt: at("2026-09-25"), completedAt: at("2026-09-25"), acceptedAt: at("2026-10-15"), confirmedAt: at("2026-10-16") }), // i18n-ok: test fixture data, only imported by tests
    fact("o10", ["Kai Moana", "Ana Moana"], { sentAt: at("2026-11-30"), completedAt: at("2026-11-30") }), // i18n-ok: test fixture data, only imported by tests
  ];
}

const ev = (id: string, offerId: string, day: string, fromState: OfferEvent["fromState"], toState: OfferEvent["toState"], actorRole: string, note: string | null = null): OfferEvent => ({
  id,
  offerId,
  partId: null,
  kind: "move",
  fromState,
  toState,
  actorRole,
  note,
  at: at(day),
});

export function fixtureEvents(): OfferEvent[] {
  return [
    ev("e1", "o1", "2026-10-02", "draft", "submitted", "co-founder"),
    ev("e2", "o1", "2026-10-21", "submitted", "shortlisted", "steward", "lot A1"),
    ev("e3", "o5", "2026-10-08", "draft", "submitted", "co-founder"),
    ev("e4", "o5", "2026-10-20", "submitted", "waitlisted", "steward", "two offers want the one category C lot"),
    ev("e5", "o3", "2026-10-05", "draft", "submitted", "co-founder"),
    ev("e6", "o10", "2026-11-30", "draft", "submitted", "co-founder"),
  ];
}

const delivery = (id: string, offerId: string, partId: string, dueOn: string, valueWhole: number, over: Partial<DeliveryRow> = {}): DeliveryRow => ({
  id,
  offerId,
  partId,
  dueOn,
  valueMinor: EUR(valueWhole),
  saidAt: null,
  confirmedAt: null,
  confirmedBy: null,
  secondKeyBy: null,
  pausedAt: null,
  holds: [],
  tokenUnits: null,
  issuedAt: null,
  ...over,
});

const STEWARD = { id: "u-steward", name: "Lia Brandt" }; // i18n-ok: test fixture data, only imported by tests
const YOU = { id: "u-you", name: "You Reading" }; // i18n-ok: test fixture data, only imported by tests

export function fixtureDeliveries(): DeliveryRow[] {
  return [
    delivery("d1", "o7", "o7-role", "2026-11-01", 3_000, { saidAt: at("2026-11-02"), confirmedAt: at("2026-11-03"), confirmedBy: STEWARD, tokenUnits: 300_000, issuedAt: at("2026-11-03") }),
    delivery("d2", "o7", "o7-role", "2026-12-01", 3_000, { saidAt: at("2026-12-02") }),
    delivery("d3", "o7", "o7-cash", "2026-11-15", 40_000, { confirmedAt: at("2026-11-16"), confirmedBy: YOU, holds: ["legal-ruling", "money-in-unbuilt"], tokenUnits: 4_000_000 }),
    delivery("d4", "o9", "o9-role", "2026-11-01", 1_500, { saidAt: at("2026-11-01"), confirmedAt: at("2026-11-02"), confirmedBy: STEWARD, tokenUnits: 150_000, issuedAt: at("2026-11-02") }),
    delivery("d5", "o9", "o9-role", "2026-12-01", 1_500),
    delivery("d6", "o9", "o9-materials", "2026-10-01", 20_000, { holds: ["money-in-unbuilt"] }),
    delivery("d7", "o9", "o9-role", "2027-01-01", 1_500),
  ];
}

/** The whole board read: accept all shut, both floors short (the targets are the floors). */
export function fixtureBoard(over: Partial<BoardRead> = {}): BoardRead {
  return {
    campaign: { id: "camp", slug: "cofound", title: "Co-found the village", status: "open", shared: false, timeZone: "Europe/Lisbon", disclaimer: null }, // i18n-ok: test fixture data, only imported by tests
    settings: lotSettings({ publicFloor: 3, behindAfterDays: 30, confirmWindowDays: 14 }),
    table: table({ tokensPerUnit: 1 }),
    needs: [
      { id: "n-role", kind: "role", label: "Kitchen lead", wanted: 2, roleId: ROLE_ID }, // i18n-ok: test fixture data, only imported by tests
      { id: "n-tractor", kind: "equipment", label: "A tractor", wanted: 1 }, // i18n-ok: test fixture data, only imported by tests
    ],
    offers: fixtureOffers(),
    facts: fixtureFacts(),
    events: fixtureEvents(),
    deliveries: fixtureDeliveries(),
    updates: [{ id: "u1", title: "The first ten offers are in", body: "thank you, every one of you", postedAt: at("2026-10-01"), postedBy: "steward" }], // i18n-ok: test fixture data, only imported by tests
    today: "2026-12-12",
    commentWindowOpen: false,
    you: { id: YOU.id },
    ...over,
  };
}

/** The same campaign with both floors set lower, so accept all opens for the two shortlisted offers (R11). */
export function fixtureBoardOpen(): BoardRead {
  const b = fixtureBoard();
  return { ...b, settings: { ...b.settings, acceptFloors: { valueMinor: EUR(700_000), cashMinor: EUR(120_000) } } };
}
