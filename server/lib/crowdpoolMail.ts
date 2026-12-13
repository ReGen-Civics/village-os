/**
 * THE CROWDPOOL'S LETTERS (tasks.md ENGINE-7, lane FLOW; plan.md section 7).
 *
 * Every letter the crowdpool sends goes through the ONE mail door, the comms post office (`post`, server/lib/comms/
 * postOffice.ts), which writes the letter to `comms_messages` before it is sent and refuses a second row under the
 * same idempotency key. So a letter sends once per key, and the key is the whole of the dedupe: this file never keeps
 * a "sent" flag of its own that could disagree with the post office.
 *
 * THE KEYS (plan.md section 7): `cp:<offerId>:<event>`, with a number or word after when one offer can have more than
 * one of a kind (`cp:<offerId>:reminder:7`, `cp:<offerId>:behind:<deliveryId>`). A key is built ONLY from the
 * server's own ids, never from a time, a name or an address, so a retried job, a double press and a restarted
 * process all land on the same key. Built by `crowdpoolMailKey`, which refuses an id that could forge another key.
 *
 * EVERY LETTER CARRIES THE DISCLAIMER (R16, R28) at its foot, in the village's own words when it wrote them and the
 * platform's neutral default when it did not, with the village's investor route beside it when it has one.
 * `crowdpoolLetter` cannot build a letter without it: there is no option to leave it out.
 *
 * NOBODY IS TOLD SOMETHING HAPPENED THAT DID NOT. Each letter is built from facts its caller already committed (a
 * state the offer is in, a date the window closes) and says only those. A letter is posted AFTER the change it
 * reports has committed, never inside its transaction, so a rolled-back move tells nobody anything (the comms rule,
 * shared/comms/contracts.ts `CommsTrigger`).
 *
 * KIND. These are letters about the person's own offer, which they started, so they are `essential` (the applicant
 * letters' rule, server/lib/applicantStageLetters.ts): they reach someone with no account and are never held for a
 * permission they were never asked for. Steward-facing notices (the digest, a behind task) go through the
 * notification spine instead (server/lib/notify.ts), and are built in server/lib/crowdpoolJobs.ts.
 *
 * WHITE-LABEL. No village's name, figure or currency is written here; every word a village says comes in through the
 * input. The copy follows the house voice (scripts/check-voice.mjs) and says "place", never "seat" (constitution III.1).
 *
 * English only for now: the Spanish letters wait for the words lane (reported, not guessed).
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { confirmBy, type OfferState } from "../../shared/crowdpool";
import { campaignById, interestToTell, markInterestTold, type CampaignRecord } from "../repos/crowdpool";
import { offerById, type OfferRecord } from "../repos/crowdpoolOffers";
import { crowdpoolMakerAccount } from "../repos/flowStore";
import { plainLetterHtml } from "./letterHtml";

/** The platform's neutral disclaimer (spec.md section 10, research section 13 neutralised). A village writes its own. */
export const DEFAULT_CROWDPOOL_DISCLAIMER =
  "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route.";

/** The events a co-founder hears about, by letter. */
export const CROWDPOOL_LETTERS = [
  "receipt",
  "shortlisted",
  "waitlisted",
  "declined",
  "accepted",
  "reminder",
  "lapsed",
  "place-offered",
  "reconfirm",
  "behind",
  "offers-open",
  "holder-confirm",
] as const;
export type CrowdpoolLetterEvent = (typeof CROWDPOOL_LETTERS)[number];

/** The three reminders inside a confirmation window (spec US1.9): day 7, day 12 and the last morning. */
export type ReminderMark = "7" | "12" | "last";

const ID = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * The one dedupe key for a crowdpool letter. `scope` is an offer id (or `open-<campaignId>` for the interest list),
 * `mark` the reminder, delivery or address key that tells two letters of one kind apart.
 */
export function crowdpoolMailKey(scope: string, event: CrowdpoolLetterEvent, mark?: string | null): string {
  if (!ID.test(scope)) throw new Error("a crowdpool letter key needs an id of letters, digits, dots, dashes or underscores");
  if (!(CROWDPOOL_LETTERS as readonly string[]).includes(event)) throw new Error(`unknown crowdpool letter "${event}"`);
  if (mark !== undefined && mark !== null && !ID.test(mark)) throw new Error("a crowdpool letter mark must be a plain id");
  return mark === undefined || mark === null ? `cp:${scope}:${event}` : `cp:${scope}:${event}:${mark}`;
}

/** A moment in the village's own zone, with the zone named, so a deadline means one day to everyone (spec US6.3). */
export function villageMoment(at: Date, timeZone: string): string {
  const zone = timeZone && timeZone.trim() ? timeZone.trim() : "UTC";
  let words: string;
  try {
    words = new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
  } catch {
    return `${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at)} (UTC)`;
  }
  return `${words} (${zone})`;
}

/** A calendar day (YYYY-MM-DD) in words. The day is already the village's, so it is read as written. */
export function villageDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(d);
}

/** What each event needs to say what happened. Every field is a fact the caller has already committed. */
export type LetterDetails =
  | { event: "receipt"; editableUntil: string | null }
  | { event: "shortlisted"; lotLabel: string | null; preferenceRank: number | null }
  | { event: "waitlisted"; position: number | null; reason: string }
  | { event: "declined"; reason: string; alternative: string }
  | { event: "accepted"; confirmBy: Date | null }
  | { event: "reminder"; mark: ReminderMark; confirmBy: Date }
  | { event: "lapsed"; closedAt: Date }
  | { event: "place-offered"; confirmBy: Date | null }
  | { event: "reconfirm"; changes: string[] }
  | { event: "behind"; deliveryId: string; partLabel: string; dueOn: string }
  | { event: "offers-open"; emailKey: string }
  /** K16: somebody named on an offer (a household member, a partner) is asked to confirm by the link only they hold. */
  | { event: "holder-confirm"; mark: string };

export interface CrowdpoolLetterInput {
  /** The offer the letter is about. For `offers-open`, the campaign id (the interest list holds no offer). */
  scope: string;
  details: LetterDetails;
  to: { email: string; name?: string | null; userId?: string | null };
  /** The village's own name, as its brand overlay says it. */
  villageName: string;
  campaignTitle: string;
  /** Where the person reads their offer: the status page, or the campaign page for the interest list. */
  link: string;
  /** The village's IANA zone, for every moment the letter names. */
  timeZone: string;
  /** The village's disclaimer words (R16) and investor route. Blank words fall back to the platform default. */
  disclaimer: { text: string | null; investorUrl: string | null };
}

const ORDINAL = ["", "first", "second", "third"];

function greeting(name: string | null | undefined): string {
  const one = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!one || one.includes("@") || one.length > 60) return "Hello,";
  return `Hello ${one.split(" ")[0]},`;
}

/** The disclaimer paragraph every letter ends with. Never empty. */
export function disclaimerFoot(d: { text: string | null; investorUrl: string | null }): string {
  const words = String(d.text ?? "").trim() || DEFAULT_CROWDPOOL_DISCLAIMER;
  const url = String(d.investorUrl ?? "").trim();
  return /^https:\/\//.test(url) ? `${words}\nThe investor route: ${url}` : words;
}

/** The subject and the body paragraphs for one event: the words the person reads. */
function wordsFor(i: CrowdpoolLetterInput): { subject: string; body: string[]; action: string } {
  const t = i.campaignTitle.trim() || "the crowdpool";
  const d = i.details;
  switch (d.event) {
    case "receipt":
      return {
        subject: `We have your offer: ${t}`,
        body: [
          `Thank you. Your offer to ${t} has reached ${i.villageName}.`,
          d.editableUntil
            ? `You can change it until ${villageDay(d.editableUntil)} or until it is shortlisted, whichever comes first. Your status page shows where it stands:`
            : "You can change it until it is shortlisted. Your status page shows where it stands:",
        ],
        action: "See my offer",
      };
    case "shortlisted": {
      const which = d.preferenceRank && d.preferenceRank >= 1 && d.preferenceRank <= 3 ? ` It holds ${d.lotLabel ?? "a lot"}, your ${ORDINAL[d.preferenceRank]} choice.` : d.lotLabel ? ` It holds ${d.lotLabel}.` : "";
      return {
        subject: `Your offer is on the shortlist: ${t}`,
        body: [`Your offer to ${t} is on the shortlist.${which}`, "Once the shortlist reaches what the village needs, we will write again and ask you to confirm."],
        action: "See my offer",
      };
    }
    case "waitlisted":
      return {
        subject: `Your offer is on the waitlist: ${t}`,
        body: [
          `Your offer to ${t} is on the waitlist${d.position && d.position > 0 ? `, number ${d.position} in line` : ""}.`,
          `The steward's reason: ${d.reason.trim()}`,
          "When a place frees up, it goes to the next offer on the waitlist, and we will write to you if it is yours.",
        ],
        action: "See my offer",
      };
    case "declined":
      return {
        subject: `About your offer: ${t}`,
        body: [`We are not able to take your offer to ${t} this time.`, `The steward's reason: ${d.reason.trim()}`, `Something you could do instead: ${d.alternative.trim()}`],
        action: "See my offer",
      };
    case "accepted":
      return {
        subject: `Please confirm your place: ${t}`,
        body: [
          `Your offer to ${t} has been accepted.`,
          `${d.confirmBy ? `Please confirm by ${villageMoment(d.confirmBy, i.timeZone)}.` : "Please confirm on your status page."} Confirming means accepting the co-founder agreement shown there.`,
        ],
        action: "Confirm my place",
      };
    case "reminder": {
      const lead = d.mark === "last" ? "Today is the last day to confirm your place" : "A reminder to confirm your place";
      return {
        subject: `${lead}: ${t}`,
        body: [`${lead} in ${t}.`, `Please confirm by ${villageMoment(d.confirmBy, i.timeZone)}.`],
        action: "Confirm my place",
      };
    }
    case "lapsed":
      return {
        subject: `The time to confirm has passed: ${t}`,
        body: [`The window to confirm your place in ${t} closed on ${villageMoment(d.closedAt, i.timeZone)}, and the place goes to the next offer on the waitlist.`, "You can make a new offer from your status page whenever you like."],
        action: "See my offer",
      };
    case "place-offered":
      return {
        subject: `A place is free for you: ${t}`,
        body: [`A place in ${t} has come free, and it is yours if you want it.`, d.confirmBy ? `Please confirm by ${villageMoment(d.confirmBy, i.timeZone)}.` : "Please confirm on your status page."],
        action: "Confirm my place",
      };
    case "reconfirm":
      return {
        subject: `Please look at a change to your offer: ${t}`,
        body: [
          `A steward changed something in your accepted offer to ${t}:`,
          d.changes.map((c) => `- ${c.trim()}`).join("\n"),
          "Your status page shows the old and the new side by side. You can keep your offer with the change, or withdraw it.",
        ],
        action: "See the change",
      };
    case "behind":
      return {
        subject: `About ${d.partLabel.trim() || "a delivery"}: ${t}`,
        body: [
          `${d.partLabel.trim() || "A delivery"} in your offer to ${t} was due on ${villageDay(d.dueOn)}.`,
          "If it has already happened, you can say so on your status page. If something changed, a steward will be in touch to talk it through. Your offer stays as it is.",
        ],
        action: "See my offer",
      };
    case "offers-open":
      return {
        subject: `Offers are open: ${t}`,
        body: [`You asked to hear when ${t} opens. It is open now, and you can make your offer:`],
        action: "Make my offer",
      };
    case "holder-confirm":
      return {
        subject: `Please confirm you are part of an offer: ${t}`,
        body: [
          `Someone named you on their offer to ${t} at ${i.villageName}, as part of their household or group.`,
          "If that is right, please confirm with this link. It is yours alone, so keep it to yourself. If you know nothing of this offer, leave this letter be: nothing is recorded in your name without your yes.",
        ],
        action: "Confirm I am part of it",
      };
  }
}

/** The mark that tells two letters of one kind apart, from the details themselves. */
function markOf(d: LetterDetails): string | null {
  if (d.event === "reminder") return d.mark;
  if (d.event === "behind") return d.deliveryId;
  if (d.event === "offers-open") return d.emailKey;
  if (d.event === "holder-confirm") return d.mark;
  return null;
}

/** One letter, ready for the post office. Pure: the same input always builds the same key and the same words. */
export function crowdpoolLetter(i: CrowdpoolLetterInput): OutgoingEmail {
  const d = i.details;
  const key = crowdpoolMailKey(i.scope, d.event, markOf(d));
  const w = wordsFor(i);
  const foot = disclaimerFoot(i.disclaimer);
  const paras = [greeting(i.to.name), ...w.body, i.link, foot];
  const text = paras.join("\n\n");
  return {
    idempotencyKey: key,
    kind: "essential",
    origin: `crowdpool.${d.event}`,
    to: { email: i.to.email, ...(i.to.name ? { name: i.to.name } : {}), ...(i.to.userId ? { userId: i.to.userId } : {}) },
    subject: w.subject,
    html: plainLetterHtml(text, { action: /^https?:\/\//.test(i.link) ? { href: i.link, label: w.action } : null }),
    text,
  };
}

export interface CrowdpoolMailDeps {
  /** The one door: `(e) => post(commsPostOffice, e)` in the server, a fake in tests. Never throws by contract. */
  postEmail(email: OutgoingEmail): Promise<PostResult>;
}

/**
 * Post one letter. The post office answers `duplicate` for a key it already holds, which is the letter having been
 * sent once already: a caller reads it as done, never as a failure to retry.
 */
export async function sendCrowdpoolLetter(deps: CrowdpoolMailDeps, input: CrowdpoolLetterInput): Promise<PostResult> {
  const address = String(input.to.email ?? "").trim();
  if (!address) return { status: "skipped", messageId: null, reason: "no_address" };
  return deps.postEmail(crowdpoolLetter({ ...input, to: { ...input.to, email: address } }));
}

// ── Listening to the campaign's acts (ENGINE's `onCrowdpoolEvent`) ─────────

/**
 * The acts ENGINE's routes announce after they are written (server/routes/crowdpoolEvents.ts on wt/crowdpool-engine,
 * `CrowdpoolEvent`), by shape, so this file imports nothing of a lane not yet on main. The server subscribes with one
 * line: `onCrowdpoolEvent(crowdpoolLetterListener(deps))`.
 */
export type CrowdpoolActEvent =
  | { kind: "campaign-opened"; campaignId: string }
  | { kind: "offer-submitted"; campaignId: string; offerId: string; statusToken: string }
  | { kind: "offer-moved"; campaignId: string; offerId: string; from: OfferState; to: OfferState }
  | { kind: "offers-accepted"; campaignId: string; offerIds: string[] }
  | { kind: "place-offered"; campaignId: string; offerId: string }
  | { kind: "holder-confirm-requested"; campaignId: string; offerId: string; holderRef: string; email: string; name: string | null; token: string }
  | { kind: string; campaignId: string; [k: string]: unknown };

export interface LetterListenerDeps extends CrowdpoolMailDeps {
  pool: Pool;
  villageName(): string;
  timeZone(): string;
  /** The village's public origin, for the links. */
  origin(): string;
}

/** Who a letter about this offer goes to: the maker's account address, else the address the offer was made with. */
async function makerOf(pool: Pool, rec: OfferRecord): Promise<{ email: string; name: string | null; userId: string | null } | null> {
  if (rec.userId) {
    const u = await crowdpoolMakerAccount(pool, rec.userId);
    if (u?.email) return { email: u.email, name: u.name, userId: rec.userId };
  }
  return rec.emailKey ? { email: rec.emailKey, name: null, userId: rec.userId } : null;
}

/**
 * One listener for every act that has a letter (plan.md section 7). It re-reads the offer and writes only when the
 * state the act reported still holds: an offer withdrawn a moment after it was shortlisted gets no shortlist letter.
 */
export function crowdpoolLetterListener(deps: LetterListenerDeps): (e: CrowdpoolActEvent) => Promise<void> {
  const base = (c: CampaignRecord) => ({ villageName: deps.villageName(), campaignTitle: c.title, timeZone: deps.timeZone(), disclaimer: { text: c.disclaimer, investorUrl: c.investorUrl } });
  const root = () => deps.origin().replace(/\/+$/, "");
  const offerLink = (id: string) => `${root()}/crowdpool/offer/${encodeURIComponent(id)}`;

  async function about(offerId: string, campaignId: string): Promise<{ rec: OfferRecord; c: CampaignRecord; to: NonNullable<Awaited<ReturnType<typeof makerOf>>> } | null> {
    const rec = await offerById(deps.pool, offerId);
    if (!rec || rec.offer.campaignId !== campaignId) return null;
    const c = await campaignById(deps.pool, campaignId);
    if (!c) return null;
    const to = await makerOf(deps.pool, rec);
    return to ? { rec, c, to } : null;
  }

  const windowEnd = (rec: OfferRecord, c: CampaignRecord): Date | null => (rec.acceptedAt ? confirmBy(new Date(rec.acceptedAt), c.settings.confirmWindowDays) : null);

  return async (e) => {
    if (e.kind === "offer-submitted" && typeof e.offerId === "string" && typeof e.statusToken === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== "submitted") return;
      const editableUntil = a.c.settings.extendedTo ?? a.c.settings.closesOn;
      await sendCrowdpoolLetter(deps, { ...base(a.c), scope: e.offerId, details: { event: "receipt", editableUntil }, to: a.to, link: `${root()}/crowdpool/status/${encodeURIComponent(e.statusToken)}` });
      return;
    }
    if (e.kind === "offer-moved" && typeof e.offerId === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== e.to) return;
      const { rec, c, to } = a;
      if (e.to === "shortlisted") {
        const place = rec.offer.place;
        const lotId = place.kind === "lot" ? place.assignedLotId : null;
        const rank = place.kind === "lot" && lotId ? place.preferredLotIds.indexOf(lotId) + 1 : 0;
        const lotLabel = lotId ? (c.settings.lots.find((l) => l.id === lotId)?.label ?? null) : null;
        await sendCrowdpoolLetter(deps, { ...base(c), scope: rec.offer.id, details: { event: "shortlisted", lotLabel, preferenceRank: rank > 0 ? rank : null }, to, link: offerLink(rec.offer.id) });
      } else if (e.to === "waitlisted" && rec.stateReason) {
        await sendCrowdpoolLetter(deps, { ...base(c), scope: rec.offer.id, details: { event: "waitlisted", position: rec.waitlistPosition, reason: rec.stateReason }, to, link: offerLink(rec.offer.id) });
      } else if (e.to === "declined" && rec.stateReason) {
        await sendCrowdpoolLetter(deps, { ...base(c), scope: rec.offer.id, details: { event: "declined", reason: rec.stateReason, alternative: rec.stateAlternative ?? "" }, to, link: offerLink(rec.offer.id) });
      }
      return;
    }
    if (e.kind === "offers-accepted" && Array.isArray(e.offerIds)) {
      for (const id of e.offerIds as string[]) {
        const a = await about(id, e.campaignId);
        if (!a || a.rec.offer.state !== "accepted") continue;
        await sendCrowdpoolLetter(deps, { ...base(a.c), scope: id, details: { event: "accepted", confirmBy: windowEnd(a.rec, a.c) }, to: a.to, link: offerLink(id) });
      }
      return;
    }
    if (e.kind === "place-offered" && typeof e.offerId === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== "accepted") return;
      await sendCrowdpoolLetter(deps, { ...base(a.c), scope: e.offerId, details: { event: "place-offered", confirmBy: windowEnd(a.rec, a.c) }, to: a.to, link: offerLink(e.offerId) });
      return;
    }
    // K16: a holder named on an offer is asked to confirm, by a link carrying the one token that proves it (MEMBER's page
    // posts it to POST /api/crowdpool/holders/confirm). The token travels in essential mail, whose body the post office
    // never stores, and the dedupe mark is a hash of the holder and the token, so a new token is a new letter.
    if (e.kind === "holder-confirm-requested" && typeof e.offerId === "string" && typeof e.token === "string" && typeof e.email === "string") {
      const c = await campaignById(deps.pool, e.campaignId);
      if (!c) return;
      const mark = crypto.createHash("sha256").update(`${String(e.holderRef ?? "")}\u0000${e.token}`).digest("hex").slice(0, 32);
      await sendCrowdpoolLetter(deps, {
        ...base(c), scope: e.offerId, details: { event: "holder-confirm", mark }, to: { email: e.email, name: typeof e.name === "string" ? e.name : null, userId: null },
        link: `${root()}/crowdpool/holders/confirm?token=${encodeURIComponent(e.token)}`,
      });
      return;
    }
    if (e.kind === "campaign-opened") {
      const c = await campaignById(deps.pool, e.campaignId);
      if (!c || c.status !== "open") return;
      for (const who of await interestToTell(deps.pool, c.id)) {
        const r = await sendCrowdpoolLetter(deps, { ...base(c), scope: `open-${c.id}`, details: { event: "offers-open", emailKey: crypto.createHash("sha256").update(who.emailKey).digest("hex").slice(0, 40) }, to: { email: who.emailKey, name: null, userId: who.userId }, link: `${root()}/crowdpool/${encodeURIComponent(c.slug)}` });
        if (r.status !== "failed" && r.status !== "skipped") await markInterestTold(deps.pool, who.id);
      }
    }
  };
}
