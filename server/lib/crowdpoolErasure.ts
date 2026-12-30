/**
 * CLOSING AN ACCOUNT, IN THE CROWDPOOL (K59).
 *
 * An offer its person never confirmed is theirs to take back (REC-26), and nobody is left to confirm it: it is
 * withdrawn as their own press withdraws it (its log says their account closed), under the campaign's lock and then the offer's, so its lot is free
 * and it stands in nobody's way. An offer they did confirm stays, with its figures and what was delivered: the village
 * planned with it, and only a steward ends one. Then everything that says who they were goes
 * (`forgetCrowdpoolPerson`).
 *
 * WHOSE ADDRESS: the caller hands in the address only when the account owns it (1.6.7's rule). Without one the
 * account's own rows are found, and an offer somebody else made from that address without an account is left alone.
 *
 * AN ACCOUNT CLOSED EARLIER, at the first start with this step (`closedAt`, null while a closing runs): its person may have
 * come back since and gone on with an offer. That one is theirs still, and is let go of first, before anything ends.
 *
 * SAFE TO RUN TWICE: a withdrawn offer moves no more, and a cleared row is found by neither key.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { canMove } from "../../shared/crowdpool";
import { emailKeyOf } from "../../shared/comms/address";
import { agreementById } from "../repos/crowdpool";
import { appendOfferEvent, endCrowdpoolLinksOf, forgetCrowdpoolPerson, releaseOffersGoneOnWith, moveOffer, offerById, offersByMaker, underCampaignLock } from "../repos/crowdpoolOffers";
import { ownsItsAddress } from "./applicantAccount";
import { crowdpoolLeaseLedger } from "./crowdpoolLeaseLedger";
import { endLeasesOfOffer } from "./crowdpoolLots";
import { moneyInFor } from "./moneyIn";

export async function closeCrowdpoolOf(pool: Pool, who: { userId: string; emailKeys: readonly string[]; closedAt?: string | null }, now: () => Date = () => new Date()): Promise<void> {
  const [key = null] = who.emailKeys;
  if (who.closedAt) {
    // The record keeps whole seconds, so an act within the closing's own last one is not taken for a return.
    const kept = await releaseOffersGoneOnWith(pool, who.userId, new Date(Date.parse(who.closedAt) + 1000));
    if (kept.length > 0) console.log(`[erasure] ${kept.length} crowdpool offer(s) their person went on with after closing this account stay with them: ${kept.join(", ")}`);
  }
  // First, and waiting for no campaign: a busy one stops the rest until the sweep's next run, and their private links and
  // the names they show must not stand open meanwhile.
  await endCrowdpoolLinksOf(pool, { userId: who.userId, emailKey: key });
  for (const rec of await offersByMaker(pool, { userId: who.userId, emailKey: key })) {
    if (!canMove(rec.offer.state, "withdrawn", "person").ok) continue;
    const done = await underCampaignLock(pool, rec.offer.campaignId, rec.offer.id, async (conn) => {
      const fresh = await offerById(conn, rec.offer.id);
      if (!fresh || !canMove(fresh.offer.state, "withdrawn", "person").ok) return false;
      if (!(await moveOffer(conn, fresh.offer.id, fresh.offer.state, "withdrawn", {}, now()))) return false;
      await appendOfferEvent(conn, { offerId: fresh.offer.id, kind: "moved", fromState: fresh.offer.state, toState: "withdrawn", actorRole: "their account closed" }, now());
      return true;
    });
    // A campaign or an offer removed meanwhile took its rows with it. A busy one stops this step: a closing's
    // is run again by the hourly job, a finished one's at the next start.
    if (!done.ok && done.gone !== "campaign" && done.gone !== "offer") throw new Error("crowdpool: an offer of a closing account was busy and is not withdrawn yet");
    if (done.ok && done.value) await endLeasesOfOffer(pool, { offerId: rec.offer.id, endedBy: "the person" }, { releaseUnits: crowdpoolLeaseLedger(pool)?.releaseUnits ?? null, now });
  }
  await forgetCrowdpoolPerson(pool, who);
}

/**
 * What the crowdpool holds on a member, for the download of their own data: the offers they made, by account and by
 * the address when it is theirs, each with the agreement they accepted, the payments recorded for them, and where they
 * asked to be told or said yes to the page's words. Who agreed a value, recorded a payment or signed it off is a
 * steward's own record, so no account of anybody else's is in it: the two accounts on a part are taken out, and a payment
 * is written field by field.
 */
export async function crowdpoolForMember(pool: Pool, user: { id: string; email?: string | null }) {
  const key = user.email && (await ownsItsAddress(user, pool)) ? emailKeyOf(user.email) : null;
  const offers = [];
  for (const { offer, holders, showName, displayName, confirmedAt, agreementTextId } of await offersByMaker(pool, { userId: user.id, emailKey: key })) {
    const text = agreementTextId ? await agreementById(pool, agreementTextId) : null;
    offers.push({
      ...offer,
      parts: offer.parts.map(({ agreedBy: _a, agreedSecondKeyBy: _b, ...part }) => part),
      holders: holders.map((h) => ({ ref: h.ref, name: h.name, verifiedAt: h.verifiedAt })),
      showName,
      displayName,
      agreement: text ? { version: text.version, title: text.title, body: text.body, acceptedAt: confirmedAt } : null,
    });
  }
  const payments = (await moneyInFor(pool, user.id)).map((r) => ({
    form: r.form, amountMinor: r.amountMinor, currency: r.currency, channel: r.channel, receivedOn: r.receivedOn, status: r.status, code: r.fingerprint,
    units: r.units, issuedUnits: r.issuedUnits, debtUnits: r.debtUnits, voiceStatus: r.voiceStatus, voiceMinor: r.voiceMinor,
    recordedAt: r.recordedAt, confirmedAt: r.confirmedAt, signedAt: r.signedAt, issuedAt: r.issuedAt, endedAt: r.endedAt, endReason: r.endReason,
  }));
  const mine = async (sql: string) => (await pool.query<RowDataPacket[]>(sql, [user.id, key]))[0]; // module-review-ok: a member's own rows by account or proved address, read once per download
  return {
    offers,
    payments,
    askedToBeTold: await mine("SELECT `campaign_id`, `category_id`, `created_at` FROM `crowdpool_interest` WHERE `user_id` = ? OR (`user_id` IS NULL AND `email_key` = ?) ORDER BY `created_at`, `id`"),
    acknowledged: await mine("SELECT `text_version`, `campaign_id`, `at` FROM `crowdpool_acknowledgements` WHERE `user_id` = ? OR (`user_id` IS NULL AND `email_key` = ?) ORDER BY `at`, `id`"),
  };
}
