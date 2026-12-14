/**
 * Payloads in exactly the shapes lane ENGINE's routes send (api.ts `EngineCampaign`, `EngineOffer`), for the tests
 * and the local preview. NEVER imported by a page.
 *
 * Built from the contract's own fixture (`shared/crowdpool/__fixtures__/campaign.ts`: neutral categories, made-up
 * counts) and run through the contract's own functions, as ENGINE does: `tallyOf`, `needFill`, `buildShareDoc` for the
 * campaign read and `checkOffer` for an offer. So a figure in a test or a screenshot is the one the server computes for
 * the same offers. No village's name, figure or currency: TEST DATA (clarify Q11).
 */
import {
  buildShareDoc,
  checkOffer,
  needFill,
  tallyOf,
  toTallyRow,
  type CampaignNeed,
  type CampaignSettings,
  type Offer,
  type OfferPart,
  type ValueTable,
} from "@shared/crowdpool";
import { EUR, cash, goods, lotOffer, lotSettings, role, settings as seatSettings, table as valueTable } from "@shared/crowdpool/__fixtures__/campaign";
import { toCampaignRead, type CampaignRead, type CrowdpoolRole, type EngineAgreement, type EngineCampaign, type EngineOffer } from "./api";

export const FIXTURE_SLUG = "test-campaign";
export const FIXTURE_ZONE = "Europe/Lisbon";

/** The contract fixture's first category and first role, read off it so no id is typed twice. */
export const CAT_A = lotSettings().categories[0].id;
export const ROLE_A = role().roleId;

/** ENGINE's words when a village wrote none (server/routes/crowdpoolVillage.ts PLATFORM_DISCLAIMER). */
export const ENGINE_DISCLAIMER = "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route."; // i18n-ok: test data mirroring the server's default

export const FIXTURE_ROLES: CrowdpoolRole[] = [
  { roleId: ROLE_A, name: "Garden lead", circleId: null, aim: "Plans and tends the food gardens with the team.", band: { amount: 3000, currency: "EUR", per: "month" }, bandHidden: false, commitmentMin: 30, comingSoon: false }, // i18n-ok: test data for the tests and the preview, never shipped to a page
  { roleId: "role-b", name: "Builder", circleId: null, aim: "Builds and keeps up the shared buildings.", band: { amount: 2500, currency: "EUR", per: "month" }, bandHidden: false, commitmentMin: null, comingSoon: false }, // i18n-ok: test data for the tests and the preview, never shipped to a page
  { roleId: "role-c", name: "Steward of welcome", circleId: null, aim: null, band: { amount: 1800, currency: "EUR", per: "month" }, bandHidden: false, commitmentMin: 100, comingSoon: false },
  { roleId: "role-d", name: "Treasurer", circleId: null, aim: null, band: null, bandHidden: true, commitmentMin: 50, comingSoon: false }, // i18n-ok: test data for the tests and the preview, never shipped to a page
];

export const FIXTURE_NEEDS: CampaignNeed[] = [
  { id: "need-tractor", kind: "equipment", label: "A small tractor", wanted: 1 }, // i18n-ok: test data for the tests and the preview, never shipped to a page
  { id: "need-builders", kind: "role", label: "Builders", wanted: 4, roleId: "role-b" }, // i18n-ok: test data for the tests and the preview, never shipped to a page
];

/** Offers in every tier, enough of them that the public floor (3) is met in the confirmed tier. */
export function fixtureOffers(): Offer[] {
  const s = (id: string, state: Offer["state"], cat: string, lot: string | null, parts: OfferPart[] = [role({ years: 5, commitmentPct: 100 }), cash(80_000)]) =>
    lotOffer(parts.map((p, i) => ({ ...p, id: `${id}-p${i}` })), cat, lot, { id, state });
  return [
    s("o1", "confirmed", CAT_A, "a1"),
    s("o2", "confirmed", "cat-b", "b1", [role({ years: 5, commitmentPct: 100 }), cash(60_000), goods(30_000, { needId: "need-tractor" })]),
    s("o3", "delivering", "cat-d", "d1", [role({ years: 5, commitmentPct: 100, deliveredMinor: EUR(36_000) }), cash(40_000, { deliveredMinor: EUR(40_000) })]),
    s("o4", "shortlisted", "cat-c", "c1", [role({ years: 5, commitmentPct: 100 }), cash(90_000), goods(40_000)]),
    s("o5", "submitted", CAT_A, null),
    s("o6", "waitlisted", "cat-b", null),
  ];
}

export interface FixtureOver {
  settings?: Partial<CampaignSettings>;
  offers?: Offer[];
  table?: Partial<ValueTable>;
  seats?: boolean;
  /** Leave the zone out, as ENGINE does today, so the page reads it from /api/season. */
  noZone?: boolean;
  answerWithinDays?: number | null;
  /** Send the whole settings and table beside the projection, as asked of ENGINE. */
  withSettings?: boolean;
}

/** The village settings and table a fixture campaign runs on, for tests that need the whole settings. */
export function fixtureSettings(over: FixtureOver = {}): { settings: CampaignSettings; table: ValueTable } {
  const base = over.seats ? seatSettings({ closesOn: "2027-03-20" }) : lotSettings({ closesOn: "2027-03-20" });
  return { settings: { ...base, ...over.settings }, table: valueTable(over.table) };
}

/** `GET /api/crowdpool/village/:slug` as ENGINE answers it. */
export function fixtureEngineCampaign(over: FixtureOver = {}): EngineCampaign {
  const { settings, table } = fixtureSettings(over);
  const offers = over.offers ?? (over.seats ? fixtureOffers().map((o) => ({ ...o, place: { kind: "seat" as const } })) : fixtureOffers());
  const tally = tallyOf(offers.map((o) => toTallyRow(o, settings, table)));
  const share = buildShareDoc({
    instanceId: "test-instance",
    village: { name: "Test village", origin: "https://village.test" }, // i18n-ok: test data
    campaign: { id: "camp", slug: FIXTURE_SLUG, title: "Co-found the village", summary: "We are pooling what the village needs to begin: roles, cash, tools, land and know-how.", status: "open" }, // i18n-ok: test data for the tests and the preview, never shipped to a page
    settings,
    tally,
    needs: FIXTURE_NEEDS,
    fills: needFill(FIXTURE_NEEDS, offers, settings.publicBasis),
    cofounders: [],
    disclaimer: { text: ENGINE_DISCLAIMER, investorUrl: null },
    generatedAt: "2026-12-12T18:00:00Z",
  });
  return {
    campaign: share.campaign,
    takesOffers: true,
    terms: { ...share.terms, minRoleYears: settings.minRoleYears, confirmWindowDays: settings.confirmWindowDays, answerWithinDays: over.answerWithinDays === undefined ? 10 : over.answerWithinDays, extendedTo: settings.extendedTo },
    targets: share.targets,
    tally: share.tally,
    cashPerOpenPlace: share.cashPerOpenPlace,
    categories: share.categories,
    lots: share.lots,
    needs: share.needs,
    cofounders: share.cofounders,
    disclaimer: share.disclaimer,
    lotAssignment: { rule: "first-come", criteria: null },
    generatedAt: share.generatedAt,
    ...(over.noZone ? {} : { timezone: FIXTURE_ZONE }),
    ...(over.withSettings ? { settings, table } : {}),
  };
}

/** The same campaign as the pages read it, through api.ts's own adapter. */
export function fixtureCampaign(over: FixtureOver = {}): CampaignRead {
  return toCampaignRead(fixtureEngineCampaign(over), FIXTURE_ZONE);
}

export const FIXTURE_AGREEMENT: EngineAgreement = { agreement: { id: "agr-3", version: "3", title: "Co-founder agreement", body: "Test text.", hash: "h-agr-3" } }; // i18n-ok: test data

/** An offer as ENGINE's `makerView` answers it. */
export function fixtureEngineOffer(state: Offer["state"], over: Partial<EngineOffer> = {}): EngineOffer {
  const { settings, table } = fixtureSettings();
  const o = lotOffer([role({ id: "r1", years: 5, commitmentPct: 60 }), cash(20_000, { id: "c1" })], CAT_A, state === "submitted" ? null : "a2", { id: "offer-1", state, holders: [{ ref: "self", accountRef: "self" }] }); // ENGINE knows the maker by their account (K16)
  if (o.place.kind === "lot") o.place.preferredLotIds = ["a1", "a2"];
  return {
    offer: o,
    holders: [{ ref: "self", name: null, self: true }],
    campaign: { id: "camp", slug: FIXTURE_SLUG, title: "Co-found the village" }, // i18n-ok: test data
    check: checkOffer(o, settings, table),
    state: {
      reason: null,
      alternative: null,
      waitlistPosition: state === "waitlisted" ? 4 : null,
      submittedAt: "2026-12-01T10:00:00Z",
      acceptedAt: state === "accepted" ? "2026-12-10T15:00:00Z" : null,
      confirmedAt: null,
      confirmWindowDays: settings.confirmWindowDays,
      editable: state === "draft" || state === "submitted",
    },
    showName: false,
    displayName: null,
    agreement: null,
    // K35 a: ENGINE serves the version of the values this view shows (f04d6221: "val-" and 32 hex).
    valueVersion: "val-0123456789abcdef0123456789abcdef",
    ...over,
  };
}
