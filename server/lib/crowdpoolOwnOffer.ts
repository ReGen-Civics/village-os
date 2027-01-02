/**
 * WHOSE OFFER IT IS (K6, K10, K26): one rule, read by the steward's routes and by the notice a sent offer raises.
 *
 * A person is named on an offer when they made it or hold a part of it: matched by account, or by address. An address
 * names the person, never the spelling (the contract's `personKeyOf`): steward+cp@ is the steward, and so is a
 * full-width at sign. A household member named only by a typed name, with no account and no address, cannot be matched
 * by anything the server holds.
 *
 * The steward's routes refuse such a person every act on that offer (`OWN_OFFER`, server/routes/crowdpoolAdmin.ts), and
 * the notice that an offer was sent leaves them out (server/lib/crowdpoolOfferSent.ts), so nobody is asked to answer an
 * offer the room would refuse them.
 *
 * Pure: no database, no clock.
 */
import { personKeyOf } from "../../shared/crowdpool";

/** What the rule reads of an offer: its maker's account and address, and each holder's. */
export interface OfferNames {
  userId: string | null;
  emailKey: string | null;
  holders: ReadonlyArray<{ userId: string | null; emailKey?: string | null }>;
}

/** Whether `who` is anybody the offer names: its maker or any holder, by account or by address. */
export function offerNamesPerson(rec: OfferNames, who: { id: string; emailKey: string | null }): boolean {
  const me = personKeyOf(who.emailKey);
  return (
    rec.userId === who.id ||
    rec.holders.some((h) => h.userId === who.id || (me !== null && personKeyOf(h.emailKey) === me)) ||
    (me !== null && personKeyOf(rec.emailKey) === me)
  );
}
