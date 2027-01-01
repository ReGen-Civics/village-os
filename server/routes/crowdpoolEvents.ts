/**
 * WHAT THE CROWDPOOL'S ROUTES TELL THE REST OF THE SERVER (crowdpool lane ENGINE).
 *
 * Every act a person or a steward makes through server/routes/crowdpoolVillage.ts and
 * server/routes/crowdpoolAdmin.ts is told here AFTER it is written, once. Lane FLOW's mail and jobs
 * (server/lib/crowdpoolMail.ts, server/lib/crowdpoolJobs.ts) listen with `onCrowdpoolEvent` at boot,
 * so the routes never import the mail and the mail never edits a route's mount line.
 *
 * A listener that throws is logged and ignored: the act already happened, and the record is the
 * offer's own log (`crowdpool_offer_events`). Mail sent from here keys its `notify` dedupe on the
 * offer and the event (`cp:<offerId>:<event>`, plan.md section 7), so a retried send is a no-op.
 *
 * The private status link's token travels only in `offer-submitted`, and a holder's confirmation token
 * only in `holder-confirm-requested`, each the one moment it exists: the store keeps hashes and nothing else.
 */
import type { OfferState, PartKind } from "../../shared/crowdpool";

export type CrowdpoolEvent =
  | { kind: "campaign-opened"; campaignId: string }
  | { kind: "offer-submitted"; campaignId: string; offerId: string; statusToken: string }
  | { kind: "offer-withdrawn"; campaignId: string; offerId: string }
  | { kind: "offer-moved"; campaignId: string; offerId: string; from: OfferState; to: OfferState }
  /** K63: a steward recorded that a confirmed co-founder is leaving; what it came to is kept with the campaign (`leftOf`). */
  | { kind: "offer-left"; campaignId: string; offerId: string }
  | { kind: "offers-accepted"; campaignId: string; offerIds: string[] }
  | { kind: "place-offered"; campaignId: string; offerId: string }
  | { kind: "offer-confirmed"; campaignId: string; offerId: string }
  | { kind: "add-on-sent"; campaignId: string; offerId: string; partId: string }
  | { kind: "add-on-answered"; campaignId: string; offerId: string; partId: string; answer: "accepted" | "declined" }
  /**
   * K35 and W21: a steward's write (an agreement, a clear or a second key) moved the figure the person reads for one part,
   * on an offer not yet confirmed, so the person hears of it before their yes. Only a real move is told: agreeing the
   * person's own stated figure moves nothing they see. `valueVersion` is the offer's new one (the maker's view serves
   * the same), so each move is its own event. `part` names the part as FLOW's letters do (kind, the person's own unit
   * word, the role), and `fromMinor` / `toMinor` are the figures the contract counts for it, in `currency`'s minor
   * units, null where it counts none. The letter goes to the maker alone, who reads these figures on their offer anyway.
   * K39 a: `fromMinor` and `toMinor` are read under the offer's lock either side of this one write, and `actId` is the
   * write's own, so two stewards writing at once are each told by their own move, and a return to an earlier figure is
   * a new letter.
   */
  | {
      kind: "offer-value-changed";
      campaignId: string;
      offerId: string;
      partId: string;
      state: OfferState;
      valueVersion: string;
      /** K39 a and b: this one write's own id, unique per committed move; FLOW keys the letter by it, never by the version. */
      actId: string;
      part: { kind: PartKind; unit: string | null; roleId: string | null };
      fromMinor: number | null;
      toMinor: number | null;
      currency: string;
    }
  /** K46 (e): an admin removed a TEST campaign whole; what was removed, by name. Nothing of it is left to answer for. */
  | { kind: "test-campaign-removed"; campaignId: string; slug: string; by: string | null; removed: Record<string, number> }
  /**
   * K16: a person named on an offer is asked to confirm their address. The link's token travels only here,
   * once; the store keeps its sha256. Lane FLOW's mail sends it through the one mail door.
   */
  | { kind: "holder-confirm-requested"; campaignId: string; offerId: string; holderRef: string; email: string; name: string | null; token: string };

export type CrowdpoolListener = (event: CrowdpoolEvent) => Promise<void> | void;

const listeners: CrowdpoolListener[] = [];

/** Listen to every crowdpool act. Returns the way to stop listening (tests use it). */
export function onCrowdpoolEvent(listener: CrowdpoolListener): () => void {
  listeners.push(listener);
  return () => {
    const i = listeners.indexOf(listener);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** Tells every listener, one after another, and never throws. */
export async function emitCrowdpoolEvent(event: CrowdpoolEvent): Promise<void> {
  for (const l of [...listeners]) {
    try {
      await l(event);
    } catch (e) {
      console.error(`[crowdpool] a listener failed on ${event.kind}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
