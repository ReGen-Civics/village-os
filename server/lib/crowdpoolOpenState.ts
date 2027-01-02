/**
 * WHAT HOLDS THE CROWDPOOL'S SWITCH (the crowdpool coordinator's rules, 28 Dec 2026).
 *
 * The module refuses to be switched off while somebody is in the middle of something the village owes them an end to.
 * `setModuleLifecycle` (server/lib/modules.ts) asks this file's count and puts its sentence on the admin's screen.
 *
 *   AN OFFER holds the switch while it is accepted, confirmed or delivering: a place was offered to a person, or they
 *                 signed, or their parts are arriving. A draft, a sent offer still waiting, a shortlisted or waitlisted
 *                 one and every ended one (declined, complete, withdrawn, lapsed) hold nothing.
 *   A PAYMENT     holds it while money in recorded for the campaign is neither issued nor ended: every status the
 *                 money-in contract names except `issued` and its endings (declined, disowned, reversed).
 *   A TEST CAMPAIGN never holds it, whatever it carries (K46): its offers and payments are rehearsal.
 *
 * The states are the contracts' own names (`OFFER_STATES`, `MONEY_IN_STATUSES`, `ENDED_STATUSES`), so a status added to
 * money in holds the switch until somebody says here that it does not.
 *
 * The sentence is English wherever it is read, as every module's is: the screen translates the frame around it
 * (`module.openStateSettleFirstThen`) and shows the description as the server wrote it.
 */
import type { Pool } from "mysql2/promise";
import type { OfferState } from "../../shared/crowdpool";
import { ENDED_STATUSES, MONEY_IN_STATUSES, normalizeEarmark, type MoneyInStatus } from "../../shared/moneyIn";
import { listCampaigns } from "../repos/crowdpool";
import { offersOfCampaign } from "../repos/crowdpoolOffers";
import { moneyInIdsByEarmark, moneyInIdsInStatus } from "../repos/moneyIn";
import { campaignIsTest } from "./crowdpoolTestMark";

/** The offer states that hold the switch. */
export const SWITCH_HOLDING_OFFER_STATES: readonly OfferState[] = ["accepted", "confirmed", "delivering"];

/** The money-in statuses that hold it: all but issued and the endings. */
export const SWITCH_HOLDING_PAYMENT_STATUSES: readonly MoneyInStatus[] = MONEY_IN_STATUSES.filter((s) => s !== "issued" && !ENDED_STATUSES.includes(s));

/** What one campaign still has open. */
export interface CampaignOpenState {
  title: string;
  offers: number;
  payments: number;
}

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** How many campaign titles the sentence names before it counts the rest. */
const TITLES_NAMED = 3;

/**
 * The sentence the admin reads inside "... has open state: {description}. Settle it first, then disable.": what is
 * open, in which campaigns, and the parts of the room where each is settled. PURE. No full stop at its end: the frame
 * supplies it.
 */
export function openStateWords(open: readonly CampaignOpenState[]): string {
  const offers = open.reduce((n, c) => n + c.offers, 0);
  const payments = open.reduce((n, c) => n + c.payments, 0);
  const what = [
    ...(offers > 0 ? [`${counted(offers, "offer", "offers")} accepted, confirmed or delivering`] : []),
    ...(payments > 0 ? [`${counted(payments, "recorded payment", "recorded payments")} still waiting to be issued or ended`] : []),
  ];
  if (what.length === 0) return "nothing open";
  const titles = open.map((c) => c.title);
  const named = titles.slice(0, TITLES_NAMED).join(", ");
  const more = titles.length - TITLES_NAMED;
  const where = more > 0 ? `${named} and ${counted(more, "more campaign", "more campaigns")}` : named;
  const doors = [
    ...(offers > 0 ? ["offers under Confirmations and Deliveries"] : []),
    ...(payments > 0 ? ["payments under Deliveries"] : []),
  ];
  return `${what.join(" and ")}, in ${where}. Look in the Store, in the Crowdpool room: ${doors.join(", ")}`;
}

/**
 * The module's open-state check: one count and one sentence over every campaign that is not marked TEST. Reads through
 * the crowdpool's and money in's own repos, the TEST mark merged in as every campaign read merges it.
 */
export async function crowdpoolOpenState(pool: Pool): Promise<{ count: number; description: string }> {
  const waiting = new Set(await moneyInIdsInStatus(pool, SWITCH_HOLDING_PAYMENT_STATUSES));
  const open: CampaignOpenState[] = [];
  for (const c of await listCampaigns(pool)) {
    if (campaignIsTest(c)) continue;
    const offers = (await offersOfCampaign(pool, c.id, { withDrafts: false })).filter((o) => SWITCH_HOLDING_OFFER_STATES.includes(o.offer.state)).length;
    const earmark = normalizeEarmark(`campaign:${c.id}`);
    const payments = earmark.ok && waiting.size > 0 ? (await moneyInIdsByEarmark(pool, earmark.earmark)).filter((id) => waiting.has(id)).length : 0;
    if (offers + payments > 0) open.push({ title: c.title, offers, payments });
  }
  return { count: open.reduce((n, c) => n + c.offers + c.payments, 0), description: openStateWords(open) };
}
