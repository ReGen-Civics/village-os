/**
 * Payloads in exactly the shapes `api.ts` reads, for the tests and the local preview. NEVER imported by a page.
 *
 * Built from the contract's own fixture (`shared/crowdpool/__fixtures__/campaign.ts`: neutral categories, a made-up
 * currency use, made-up counts) and run through the contract's own functions (`toTallyRow`, `tallyOf`,
 * `publicTally`, `publicCashPerOpenPlace`, `needFill`), so a figure in a test or a screenshot is the figure the
 * server will compute for the same offers. No village's name, figure or currency: TEST DATA (clarify Q11).
 */
import {
  needFill,
  publicCashPerOpenPlace,
  publicTally,
  tallyOf,
  toTallyRow,
  type CampaignNeed,
  type CampaignSettings,
  type Offer,
  type OfferPart,
  type ValueTable,
} from "@shared/crowdpool";
import { EUR, cash, goods, lotOffer, lotSettings, offer, role, settings as seatSettings, table as valueTable } from "@shared/crowdpool/__fixtures__/campaign";
import type { CampaignRead, CrowdpoolRole, OfferRead } from "./api";

export const FIXTURE_SLUG = "test-campaign";

/** The contract fixture's first category and first role, read off it so no id is typed twice. */
export const CAT_A = lotSettings().categories[0].id;
export const ROLE_A = role().roleId;

export const FIXTURE_ROLES: CrowdpoolRole[] = [
  { id: ROLE_A, title: "Garden lead", summary: "Plans and tends the food gardens with the team.", band: { amount: 3000, currency: "EUR", per: "month" }, commitmentMin: 30 }, // i18n-ok: test data for the tests and the preview, never shipped to a page
  { id: "role-b", title: "Builder", summary: "Builds and keeps up the shared buildings.", band: { amount: 2500, currency: "EUR", per: "month" }, commitmentMin: null }, // i18n-ok: test data for the tests and the preview, never shipped to a page
  { id: "role-c", title: "Steward of welcome", summary: null, band: { amount: 1800, currency: "EUR", per: "month" }, commitmentMin: 100 }, // i18n-ok: test data for the tests and the preview, never shipped to a page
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

export function fixtureCampaign(over: { settings?: Partial<CampaignSettings>; offers?: Offer[]; table?: Partial<ValueTable>; seats?: boolean } = {}): CampaignRead {
  const base = over.seats ? seatSettings({ closesOn: "2027-03-20" }) : lotSettings({ closesOn: "2027-03-20" });
  const settings: CampaignSettings = { ...base, ...over.settings };
  const table = valueTable(over.table);
  const offers = over.offers ?? (over.seats ? fixtureOffers().map((o) => ({ ...o, place: { kind: "seat" as const } })) : fixtureOffers());
  const tally = tallyOf(offers.map((o) => toTallyRow(o, settings, table)));
  return {
    campaign: {
      id: "camp",
      slug: FIXTURE_SLUG,
      title: "Co-found the village", // i18n-ok: test data for the tests and the preview, never shipped to a page
      story: "We are pooling what the village needs to begin: roles, cash, tools, land and know-how.", // i18n-ok: test data for the tests and the preview, never shipped to a page
      status: "open",
      timezone: "Europe/Lisbon",
      answerWithinDays: 10,
      lastUpdateAt: "2026-12-01T15:00:00Z",
      disclaimer: { text: null, investorUrl: null },
    },
    settings,
    table,
    needs: FIXTURE_NEEDS,
    tally: publicTally(tally, settings),
    cash: publicCashPerOpenPlace(settings, tally),
    needFill: needFill(FIXTURE_NEEDS, offers, settings.publicBasis),
    updatedAt: "2026-12-12T18:00:00Z",
  };
}

export function fixtureOfferRead(state: Offer["state"], over: Partial<OfferRead> = {}): OfferRead {
  const camp = fixtureCampaign();
  const o = lotOffer([role({ id: "r1", years: 5, commitmentPct: 60 }), cash(20_000, { id: "c1" })], CAT_A, state === "submitted" ? null : "a2", { id: "offer-1", state });
  return {
    offer: o,
    draft: { holderLabels: {}, showName: false },
    campaign: camp.campaign,
    settings: camp.settings,
    table: camp.table,
    acceptedAt: state === "accepted" ? "2026-12-10T15:00:00Z" : null,
    agreement: { version: "3", url: null },
    waitlistPosition: state === "waitlisted" ? 4 : null,
    reason: null,
    preferenceRank: state === "shortlisted" ? 2 : null,
    deliveries: [],
    statusToken: "tok-1",
    ...over,
  };
}

export { offer as fixtureSeatOffer, EUR };
