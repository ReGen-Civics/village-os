/**
 * THE STEWARDS HEAR THAT AN OFFER WAS SENT (the crowdpool coordinator's rules, 28 Dec 2026).
 *
 * When a person sends an offer, each steward gets one notice on the bell: the campaign's title, and a door to the room's
 * Offers part. It says nothing of the person and nothing of the offer: no name, no address, no amount.
 *
 *   ONCE PER OFFER AND STEWARD.  It listens to `offer-submitted` alone, the act ENGINE's Send announces when a draft
 *                                becomes a sent offer, which an offer does once. A save of a sent offer, a second press
 *                                on Send (refused, `NOT_A_MOVE`) and a steward moving it back to waiting announce other
 *                                acts or none. Under that, the notification spine holds one key per offer and steward
 *                                (`cp:<offer>:sent:<steward>`), so an act told twice lands once.
 *   NEVER TO A STEWARD IT NAMES. A steward who made the offer, or holds a part of it, is left out by the rule the
 *                                steward's routes refuse them with (`offerNamesPerson`, K6): the room would not let
 *                                them answer it.
 *   A TEST CAMPAIGN SAYS SO.     Its notice starts TEST: and carries the TEST key, as the other crowdpool notices do (K46).
 *   THE SEND NEVER WAITS ON IT.  The listener returns at once and the notices follow in the background, as the letters
 *                                do (server/lib/crowdpoolMail.ts); a failure is logged and never thrown, so no trouble
 *                                here reaches the person's Send.
 *
 * WHO THE STEWARDS ARE is the caller's list, the one every crowdpool steward notice goes to (server/lib/crowdpoolJobs.ts,
 * `stewards`): whoever the one capability gate passes for `crowdpool.manage`. This file asks no gate of its own.
 *
 * THE STORE IS INJECTED, as the jobs' is: `OfferSentStore` names the two reads, and the server wires ENGINE's repos.
 */
import type { NoticeWordsRef } from "../../shared/noticeKeys";
import { emailKeyOf } from "../../shared/comms/address";
import { offerNamesPerson, type OfferNames } from "./crowdpoolOwnOffer";

/** What the notice needs of an offer just sent: its campaign's title and TEST mark, and who the offer names. */
export interface SentOffer {
  campaignId: string;
  title: string;
  test: boolean;
  names: OfferNames;
}

export interface OfferSentStore {
  /** The offer as it stands, with its campaign. Null when either is gone. */
  sentOffer(offerId: string): Promise<SentOffer | null>;
  /** An account's own address, to match a steward against the people an offer names. Null when it has none. */
  accountAddress(userId: string): Promise<string | null>;
}

export interface OfferSentNotice {
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  dedupeKey: string;
  /** The notice's key and values (shared/noticeAreas/crowdpool.ts), so the bell says it in the reader's language. */
  words?: NoticeWordsRef;
}

export interface OfferSentDeps {
  store: OfferSentStore;
  /** The notification spine (`insertNotification`), bound to its deps. */
  notify(n: OfferSentNotice): Promise<{ fresh: boolean }>;
  /** Who holds `crowdpool.manage` now, by the one gate: the list every crowdpool steward notice goes to. */
  stewards(): Promise<string[]>;
}

/** The acts this file reads, by shape (ENGINE's `CrowdpoolEvent`, server/routes/crowdpoolEvents.ts). */
export type OfferSentEvent = { kind: string; campaignId: string; offerId?: unknown };

/** The room's Offers part, on the campaign the offer was sent to. */
export const offersDoor = (campaignId: string): string => `/admin?place=store&view=crowdpool&id=${encodeURIComponent(campaignId)}&part=offers`;

/** One key per offer and steward, the same on every telling. */
export const offerSentKey = (offerId: string, stewardId: string): string => `cp:${offerId}:sent:${stewardId}`;

/** The notices one sent offer raises, awaited: the work the listener runs in the background. */
export function crowdpoolOfferSentHandler(deps: OfferSentDeps): (e: OfferSentEvent) => Promise<void> {
  return async (e) => {
    if (e.kind !== "offer-submitted" || typeof e.offerId !== "string") return;
    const c = await deps.store.sentOffer(e.offerId);
    if (!c || c.campaignId !== e.campaignId) return;
    for (const s of await deps.stewards()) {
      const address = await deps.store.accountAddress(s);
      if (offerNamesPerson(c.names, { id: s, emailKey: address ? emailKeyOf(address) : null })) continue;
      await deps.notify({
        userId: s,
        type: "crowdpool.offer_sent",
        // K46: a TEST campaign's notice says so first, in the reader's language, so no steward mistakes one for real.
        title: c.test ? `TEST: An offer was sent in ${c.title}` : `An offer was sent in ${c.title}`,
        body: "It waits for a steward's answer. Read it in the Crowdpool room, under Offers.",
        link: offersDoor(c.campaignId),
        dedupeKey: offerSentKey(e.offerId, s),
        words: c.test ? { key: "crowdpool.offerSentTest", params: { title: c.title } } : { key: "crowdpool.offerSent", params: { title: c.title } },
      });
    }
  };
}

/**
 * The listener ENGINE's acts call: it returns at once and the notices follow in the background, so no Send waits on
 * them. `inBackground` sees each piece of background work (tests await it); a failure is logged, never thrown.
 */
export function crowdpoolOfferSentListener(deps: OfferSentDeps & { inBackground?(work: Promise<void>): void }): (e: OfferSentEvent) => Promise<void> {
  const handle = crowdpoolOfferSentHandler(deps);
  return (e) => {
    const work = Promise.resolve()
      .then(() => handle(e))
      .catch((err) => console.error(`[crowdpool] the stewards could not be told of ${e.kind}`, err));
    deps.inBackground?.(work);
    return Promise.resolve();
  };
}
