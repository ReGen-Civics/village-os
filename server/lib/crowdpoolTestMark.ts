/**
 * A TEST CAMPAIGN IS SAFE ON A LIVE VILLAGE (K46, the coordinator, 15 Dec 2026, under Rye's R53: until a staging site
 * exists, the crowdpool is tested on the live village inside a campaign marked TEST). FLOW's part:
 *
 *   (b) every letter for a TEST campaign starts its subject with "TEST: " ("PRUEBA: ") and opens with one line saying
 *       it is a test (server/lib/crowdpoolMail.ts, `crowdpoolLetter`);
 *   (c) its deliveries never issue units, equity or Voice, never take a lease and never post to any ledger, whatever
 *       the valuation model or the cash switch say: a press settles nothing (`settleOn`), the second key is refused
 *       before money_in's sign-off or issue is ever asked (`signOffDelivery`), and a lease is refused before anything
 *       is recorded or locked (`leaseForOffer`). money_in may still hold a record and the person's yes, which issue
 *       nothing;
 *   (d) its share document is never served to the hub (`shareSource`, `shareDocFor`);
 *   (e) everything of FLOW's for it can be removed by ENGINE's admin removal (`removeFlowOfTestCampaign`).
 *
 * THE ONE READ. Every gate above asks `campaignIsTest` of a campaign as ENGINE reads it (`campaignById`,
 * `campaignBySlug`, `listCampaigns`): ENGINE keeps the mark in its own app_config document (`testMarkKey`, ENGINE
 * `7f052314`) and merges it into the contract's `CampaignSettings.test` (SPEC v1.2.14) on every read, with no cache, so
 * the mark is read where every gate stands, every time. The rule is the contract's own `isTestCampaign` (v1.2.14):
 * only `test === true` is a test; absent, false, "true", 1 or null is an ordinary campaign, which is how every
 * campaign made before K46 reads.
 */
import { isTestCampaign, type CampaignSettings } from "../../shared/crowdpool";

/** Whether a campaign, as ENGINE reads it, is marked TEST: its settings hold `test: true`. Null (no such campaign) is not. */
export function campaignIsTest(c: unknown): boolean {
  if (c === null || typeof c !== "object") return false;
  const settings = (c as { settings?: unknown }).settings;
  return settings !== null && typeof settings === "object" && isTestCampaign(settings as Pick<CampaignSettings, "test">);
}

/** The refusal a press, a sign-off or a lease meets on a TEST campaign. */
export const TEST_CAMPAIGN = "TEST_CAMPAIGN";

/** What a TEST campaign's delivery says in place of an issue: the stewards read it in the room as the refusal. */
export const TEST_REFUSAL = "This is a test campaign, so nothing is issued, leased or posted to any ledger.";

/** The start of every TEST letter's subject, per language (K46 b). */
export const TEST_SUBJECT = { en: "TEST: ", es: "PRUEBA: " } as const;

/** The one line every TEST letter opens with, per language (K46 b). Spanish listed for native review. */
export const TEST_LINE = {
  en: "This is a test. Nothing in this letter is real, and nothing is issued.",
  es: "Esto es una prueba. Nada en esta carta es real y no se emite nada.",
} as const;
