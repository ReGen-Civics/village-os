/**
 * THE CROWDPOOL'S FOUR JOBS (tasks.md ENGINE-8, lane FLOW; plan.md section 7).
 *
 *   crowdpool-lapse      hourly  An accepted offer whose confirmation window has passed lapses. THE ONLY TIMER
 *                                (states.ts: nothing moves on a timer but a lapse the village set a window for). It
 *                                moves only `accepted` to `lapsed`, only past `confirmBy`, and only when the village
 *                                set a window. The freed place is NOT refilled here: a steward offers it to the next
 *                                on the waitlist by a press (R12), and this job tells the stewards a place is free.
 *   crowdpool-reminders  hourly  Reminders on day 7, day 12 and the last morning of the window, in the village's
 *                                zone (spec US1.9). The latest one due is sent once; an earlier one the job missed is
 *                                never sent late on top of it.
 *   crowdpool-behind     daily   A delivery past its due date by the village's behind point makes one steward task
 *                                and one kind note to the person, once per delivery, and CHANGES NOTHING ELSE: no
 *                                seat, token, lot or state moves because a delivery is behind (REC-35).
 *                                The same run first writes any confirmed offer's missing delivery schedule
 *                                (`runScheduleSweep`, server/lib/crowdpoolSchedule.ts), heals any delivery money_in
 *                                issued while ECON's issued listener call was lost (`runIssuedSweep`), and last sweeps the leases due
 *                                (R19): every confirmed or delivering offer
 *                                holding a lot with no holding lease is asked for it again (`runLeaseSweep`), so
 *                                units that arrived outside any FLOW press (money_in's own issue after a notice
 *                                window or a hold, Earned Equity from roles or quests) still get their lot's lease.
 *   crowdpool-digest     weekly  One notice per steward per week with the chase lists' counts (REC-44).
 *
 * NO JOB RELEASES VALUE (server/lib/scheduler.ts). Nothing here posts to the ledger, confirms a delivery, or calls
 * money_in; the delivery's tokens move only on a steward's press (server/lib/crowdpoolDelivery.ts). The sweep's one
 * ledger act is a lease's LOCK on units the person already holds, through ECON's door: it moves no units anywhere.
 *
 * EVERY MESSAGE SENDS ONCE. Letters go through the post office under `crowdpoolMailKey`; steward notices through
 * the notification spine under one key per (event, steward). A re-run job lands on the same keys.
 *
 * NOBODY IS TOLD SOMETHING HAPPENED THAT DID NOT. The lapse letter goes only after the store's move committed, and
 * only for an offer the store says it moved (a person who confirmed a moment before is never told they lapsed). A
 * process that dies between the move and the letter is covered by the next run, which re-posts the letter for
 * offers lapsed in the last two days: the key makes that a duplicate, never a second letter.
 *
 * MODULE OFF, NOTHING RUNS. Every job asks `moduleOn` first and answers with a sentence when it is off.
 *
 * THE STORE IS INJECTED (ENGINE owns the tables); `CrowdpoolJobStore` names what the jobs read and the one write
 * they make, and the server wires ENGINE's repos to it.
 */
import { canMove, confirmBy, deliveryState, lapseDue } from "../../shared/crowdpool";
import type { NoticeWordsRef } from "../../shared/noticeKeys";
import { civilDate, civilDateKey, zonedTimeToUtc } from "../../shared/lunar";
import { lostConcurrencyRace } from "../db/concurrency";
import { CampaignBusyError } from "../repos/crowdpool";
import { sendCrowdpoolLetter, type CrowdpoolMailDeps, type ReminderMark } from "./crowdpoolMail";
import { crowdpoolOfferSentListener, type OfferSentStore } from "./crowdpoolOfferSent";
import { onCrowdpoolEvent } from "../routes/crowdpoolEvents";

export const CROWDPOOL_JOBS = {
  lapse: "crowdpool-lapse",
  reminders: "crowdpool-reminders",
  behind: "crowdpool-behind",
  digest: "crowdpool-digest",
} as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** The hour, in the village's zone, a "morning" reminder is sent at. */
export const MORNING_HOUR = 8;
/** How far back the lapse job re-posts a letter a crashed run may not have sent. */
export const LAPSE_RESEND_MS = 2 * DAY_MS;

// ── When the reminders fall (pure) ──────────────────────────────────────────

/** The latest 08:00 in the village's zone strictly before `deadline`. */
export function lastMorning(deadline: Date, timeZone: string): Date {
  const c = civilDate(deadline, timeZone);
  let at = zonedTimeToUtc(c.year, c.month, c.day, MORNING_HOUR, 0, timeZone);
  if (at.getTime() >= deadline.getTime()) {
    const prev = civilDate(new Date(at.getTime() - 12 * HOUR_MS), timeZone);
    at = zonedTimeToUtc(prev.year, prev.month, prev.day, MORNING_HOUR, 0, timeZone);
  }
  return at;
}

/** The reminders a window holds, in order, each strictly inside it. Empty when the village set no window. */
export function reminderMoments(acceptedAt: Date, windowDays: number | null, timeZone: string): Array<{ mark: ReminderMark; at: Date }> {
  const deadline = confirmBy(acceptedAt, windowDays);
  if (!deadline) return [];
  const all: Array<{ mark: ReminderMark; at: Date }> = [
    { mark: "7", at: new Date(acceptedAt.getTime() + 7 * DAY_MS) },
    { mark: "12", at: new Date(acceptedAt.getTime() + 12 * DAY_MS) },
    { mark: "last", at: lastMorning(deadline, timeZone) },
  ];
  return all
    .filter((m) => m.at.getTime() > acceptedAt.getTime() && m.at.getTime() < deadline.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The one reminder to send now: the latest whose moment has come, while the window is still open. */
export function dueReminder(acceptedAt: Date, windowDays: number | null, now: Date, timeZone: string): ReminderMark | null {
  const deadline = confirmBy(acceptedAt, windowDays);
  if (!deadline || now.getTime() >= deadline.getTime()) return null;
  const due = reminderMoments(acceptedAt, windowDays, timeZone).filter((m) => m.at.getTime() <= now.getTime());
  return due.length ? due[due.length - 1].mark : null;
}

/** The ISO week a digest belongs to, `YYYY-Www`, in the village's zone. */
export function isoWeekKey(now: Date, timeZone: string): string {
  const c = civilDate(now, timeZone);
  const d = new Date(Date.UTC(c.year, c.month - 1, c.day));
  // The Thursday of this week decides the year (ISO 8601).
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

// ── What the jobs read (ENGINE's repos, injected) ───────────────────────────

export interface Addressee {
  email: string;
  name: string | null;
  userId: string | null;
}

export interface JobCampaign {
  id: string;
  slug: string;
  title: string;
  confirmWindowDays: number | null;
  behindAfterDays: number | null;
  disclaimer: string | null;
  investorUrl: string | null;
  /** K46: the campaign is marked TEST, so its letters say so (`campaignIsTest`). */
  test: boolean;
}

export interface AcceptedOffer {
  id: string;
  acceptedAt: Date;
  /** Null when the offer holds no address the letter can go to. */
  to: Addressee | null;
}

export interface LapsedOffer {
  id: string;
  acceptedAt: Date;
  lapsedAt: Date;
  to: Addressee | null;
}

export interface OpenDelivery {
  id: string;
  offerId: string;
  /** The part's kind and the person's unit word, so the person's letter names it in their own language. */
  part: { kind: string; unit: string | null };
  dueOn: string;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
  to: Addressee | null;
}

export interface ChaseCounts {
  /** Submitted offers waiting for a steward's answer. */
  waitingForAnswer: number;
  /** Accepted places waiting for the person to confirm. */
  waitingOnPerson: number;
  /** Deliveries falling due in the next 30 days. */
  dueSoon: number;
  behind: number;
}

export interface CrowdpoolJobStore {
  campaigns(): Promise<JobCampaign[]>;
  acceptedOffers(campaignId: string): Promise<AcceptedOffer[]>;
  /**
   * Move one offer from `accepted` to `lapsed` and write its event, in one transaction, only if it is STILL accepted
   * (compare and set). True when this call moved it.
   */
  lapse(offerId: string, at: Date): Promise<boolean>;
  lapsedSince(campaignId: string, since: Date): Promise<LapsedOffer[]>;
  /** Deliveries not yet confirmed. */
  openDeliveries(campaignId: string): Promise<OpenDelivery[]>;
  /**
   * Offers a lease may be due on (R19): confirmed or delivering, holding an assigned lot, with no lease holding for
   * them. Never `complete` (ENGINE ends a completed offer's lease), never one that lapsed or was withdrawn.
   */
  offersAwaitingLease(): Promise<string[]>;
  /**
   * K65: withdrawn or lapsed offers a lease still holds for: its ending failed after the offer's own was written. K66 point 3:
   * never a complete one, whose lease is a steward's to record and to end. Absent: the sweep ends nothing.
   */
  offersOutlivedByLease?(): Promise<string[]>;
  /**
   * Confirmed or delivering offers with a counted part (core, or an add-on accepted) that has no delivery row yet: the
   * schedule's backfill, for an offer whose `offer-confirmed` was missed or whose part was priced later.
   */
  offersAwaitingSchedule(): Promise<string[]>;
  /**
   * money_in records a delivery points at while it still says it has not issued: the issued heal's candidates, one page
   * at a time in record-id order, after `after` (null: from the start). The heal reads every page, so a record that never
   * issues (declined, or waiting on a yes nobody gives) never keeps another out (ADV round 3, finding 5). A delivery the
   * heal set aside as reversed (K36 c), declined or disowned (K39 e) is none of them.
   */
  moneyInAwaitingIssueStamp(after?: string | null): Promise<string[]>;
  /**
   * K58 (D1): deliveries confirmed by their first key, through money_in, whose row holds no record id, that issued
   * nothing and are not set aside, one page at a time in id order after `after`. Absent: the record heal asks nothing.
   */
  deliveriesAwaitingRecord?(after?: string | null): Promise<string[]>;
  /**
   * K38: money_in records a delivery points at that issued and is not set aside as reversed, one page at a time in
   * record-id order after `after`. The heal asks money_in's reversed reader about each page: a record reversed after it
   * issued sets its delivery aside, so it leaves every delivered figure.
   */
  moneyInIssuedStillCounted(after?: string | null): Promise<string[]>;
  /**
   * The two reads the notice of a sent offer makes (server/lib/crowdpoolOfferSent.ts): the offer with its campaign, and a
   * steward's own address. Absent: no steward is told when an offer is sent.
   */
  sentOffer?: OfferSentStore["sentOffer"];
  accountAddress?: OfferSentStore["accountAddress"];
}

export interface StewardNotice {
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  dedupeKey: string;
  /** The notice's key and values (shared/noticeAreas/crowdpool.ts), so the bell, the email and the digest say it in the reader's language. */
  words?: NoticeWordsRef;
}

export interface CrowdpoolJobDeps {
  store: CrowdpoolJobStore;
  /**
   * End every lease an offer holds when it lapses (R19; ENGINE ends them on withdrawal, completion and reassignment).
   * A lapsed offer never reached confirmation, so it normally holds none; the call is the guarantee. Absent: nothing to end.
   * K65: the daily sweep asks it again for an offer that ended while its lease did not. It answers each lease's ending.
   */
  endLeasesOf?(offerId: string): Promise<ReadonlyArray<{ ok: boolean }> | void>;
  /**
   * Ask for an offer's lot lease and write what it came to for the stewards, once per change (`askLeaseForOffer`
   * with ECON's doors). Absent: the sweep has no door and asks nothing.
   */
  leaseDue?(offerId: string): Promise<{ ok: boolean; code?: string }>;
  /** Write an offer's delivery schedule for its parts with none (`scheduleOffer`). Absent: the backfill asks nothing. */
  scheduleDue?(offerId: string): Promise<{ ok: boolean; written?: number }>;
  /**
   * Heal one delivery money_in issued while ECON's issued listener call was lost (`healMoneyInIssued`): stamp it and
   * run the lease step when money_in says issued; set it aside when money_in says reversed (K36 c). Absent: the heal
   * asks nothing.
   */
  issuedDue?(moneyInId: string): Promise<{ stamped: boolean; reversed?: boolean; declined?: boolean; disowned?: boolean }>;
  /**
   * K58 points 1 and 4 (D1): give one such delivery its money_in record (`healDeliveryRecord`): the record money_in holds
   * for it, set aside when that one ended; or, when there never was one, a record asked for. Absent: the record heal asks nothing.
   */
  recordDue?(deliveryId: string): Promise<{ recorded: boolean; setAside?: string }>;
  /**
   * K60 G2: how many confirmed deliveries wait for nothing but a steward's press (cash to record with how it arrived, work
   * to pay), as the room counts them (`pressWaits`). Absent: not counted.
   */
  pressWaiting?(): Promise<number>;
  /**
   * money_in's filtered reader (ECON's `issuedMoneyInAmong(pool, ids)`): of the ids given, the records that issued, with
   * when. The heal asks it once per page and keeps only those, oldest issue first. Absent: every candidate is asked, in
   * id order, so nothing starves either way.
   */
  issuedAmong?(ids: string[]): Promise<Array<{ id: string; issuedAt?: string | null }>>;
  /**
   * K36 (c): money_in's filtered reader for reversed records (ECON's `reversedMoneyInAmong(pool, ids)`): of the ids
   * given, the records money_in reversed. With `issuedAmong`, the heal asks it once per page about the candidates that
   * did not issue, and hands each reversed one to `issuedDue`, which sets its delivery aside for good. Absent, with
   * `issuedAmong` wired: a reversed record stays a candidate (nothing is stamped for it either way). Without
   * `issuedAmong`, `issuedDue` reads every candidate and sets a reversed one aside itself.
   */
  reversedAmong?(ids: string[]): Promise<Array<{ id: string }>>;
  /**
   * K39 (e): money_in's filtered reader for declined records (ECON's `declinedMoneyInAmong(pool, ids)`, asked for), the
   * twin of `reversedAmong`. Asked beside it, once per page, about the candidates that did not issue; each declined one
   * goes to `issuedDue`, which sets its delivery aside. A declined record never issued, so the issued pass never asks.
   */
  declinedAmong?(ids: string[]): Promise<Array<{ id: string }>>;
  /**
   * K39 (e), widened by the coordinator: money_in's filtered reader for disowned records (ECON's
   * `disownedMoneyInAmong(pool, ids)`, being built), the person's own "it never left my bank". Asked as `declinedAmong`
   * is; a disowned record never issued either.
   */
  disownedAmong?(ids: string[]): Promise<Array<{ id: string }>>;
  mail: CrowdpoolMailDeps;
  /** The notification spine (`insertNotification`), bound to its deps. Never throws by contract. */
  notify(n: StewardNotice): Promise<{ fresh: boolean }>;
  /** Who holds `crowdpool.manage` now (ENGINE's power): the stewards a task or digest goes to. */
  stewards(): Promise<string[]>;
  moduleOn(): boolean;
  villageName(): string;
  timeZone(): string;
  /** The village's public origin, no trailing slash. */
  origin(): string;
  now(): Date;
}

const OFF = "the crowdpool module is off, so nothing ran";

const offerLink = (deps: CrowdpoolJobDeps, offerId: string) => `${deps.origin().replace(/\/+$/, "")}/crowdpool/offer/${encodeURIComponent(offerId)}`;
const roomLink = "/admin?place=store&view=crowdpool";

const letterBase = (deps: CrowdpoolJobDeps, c: JobCampaign) => ({
  villageName: deps.villageName(),
  campaignTitle: c.title,
  timeZone: deps.timeZone(),
  disclaimer: { text: c.disclaimer, investorUrl: c.investorUrl },
  test: c.test === true,
});

// ── crowdpool-lapse ─────────────────────────────────────────────────────────

export async function runLapse(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  const now = deps.now();
  let lapsed = 0;
  let letters = 0;
  for (const c of await deps.store.campaigns()) {
    if (c.confirmWindowDays === null) continue;
    for (const o of await deps.store.acceptedOffers(c.id)) {
      if (!lapseDue(o.acceptedAt, c.confirmWindowDays, now)) continue;
      if (!canMove("accepted", "lapsed", "system").ok) continue;
      if (!(await deps.store.lapse(o.id, now))) continue;
      lapsed += 1;
      if (deps.endLeasesOf) await deps.endLeasesOf(o.id);
      for (const s of await deps.stewards()) {
        await deps.notify({
          userId: s,
          type: "crowdpool.place_free",
          // K46: a TEST campaign's notices say so first, in the reader's language, so no steward mistakes one for real.
          title: c.test ? `TEST: A place came free in ${c.title}` : `A place came free in ${c.title}`,
          body: "The person did not confirm in time. The next offer on the waitlist can be offered the place from the Crowdpool room.",
          link: roomLink,
          dedupeKey: `cp:${o.id}:lapsed:${s}`,
          words: c.test ? { key: "crowdpool.placeCameFreeTest", params: { title: c.title } } : { key: "crowdpool.placeCameFree", params: { title: c.title } },
        });
      }
    }
    // The letter, for every offer the store says lapsed recently: this run's, and any a crashed run left unsent.
    for (const o of await deps.store.lapsedSince(c.id, new Date(now.getTime() - LAPSE_RESEND_MS))) {
      if (!o.to) continue;
      const closedAt = confirmBy(o.acceptedAt, c.confirmWindowDays) ?? o.lapsedAt;
      const r = await sendCrowdpoolLetter(deps.mail, { ...letterBase(deps, c), scope: o.id, details: { event: "lapsed", closedAt }, to: o.to, link: offerLink(deps, o.id) });
      if (r.status !== "duplicate") letters += 1;
    }
  }
  return `${lapsed} offer(s) lapsed, ${letters} letter(s) posted`;
}

// ── crowdpool-reminders ─────────────────────────────────────────────────────

export async function runReminders(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  const now = deps.now();
  const tz = deps.timeZone();
  let posted = 0;
  for (const c of await deps.store.campaigns()) {
    if (c.confirmWindowDays === null) continue;
    for (const o of await deps.store.acceptedOffers(c.id)) {
      const mark = dueReminder(o.acceptedAt, c.confirmWindowDays, now, tz);
      const deadline = confirmBy(o.acceptedAt, c.confirmWindowDays);
      if (!mark || !deadline || !o.to) continue;
      const r = await sendCrowdpoolLetter(deps.mail, { ...letterBase(deps, c), scope: o.id, details: { event: "reminder", mark, confirmBy: deadline }, to: o.to, link: offerLink(deps, o.id) });
      if (r.status !== "duplicate") posted += 1;
    }
  }
  return `${posted} reminder(s) posted`;
}

// ── crowdpool-behind ────────────────────────────────────────────────────────

export async function runBehind(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  const today = civilDateKey(deps.now(), deps.timeZone());
  let behind = 0;
  for (const c of await deps.store.campaigns()) {
    if (c.behindAfterDays === null) continue;
    for (const d of await deps.store.openDeliveries(c.id)) {
      const state = deliveryState({ dueOn: d.dueOn, saidDelivered: d.saidDelivered, confirmed: d.confirmed, paused: d.paused }, today, c.behindAfterDays);
      if (state !== "behind") continue;
      behind += 1;
      // The person's own word for the part, when they gave one: it travels as they wrote it, in either language.
      const unit = d.part.unit === null ? "" : d.part.unit.trim();
      for (const s of await deps.stewards()) {
        await deps.notify({
          userId: s,
          type: "crowdpool.behind",
          // K46: a TEST campaign's notice says so first. The gate pairs each branch of the words with the same branch of
          // the title and body, so the body names its two sentences under each side of the mark.
          title: c.test ? `TEST: A delivery in ${c.title} is behind` : `A delivery in ${c.title} is behind`,
          body: c.test
            ? unit
              ? `The ${unit} was due on ${d.dueOn}. Talk it through with the person; nothing about their offer changes on its own.`
              : `A delivery was due on ${d.dueOn}. Talk it through with the person; nothing about their offer changes on its own.`
            : unit
              ? `The ${unit} was due on ${d.dueOn}. Talk it through with the person; nothing about their offer changes on its own.`
              : `A delivery was due on ${d.dueOn}. Talk it through with the person; nothing about their offer changes on its own.`,
          link: roomLink,
          dedupeKey: `cp:${d.offerId}:behind:${d.id}:${s}`,
          words: c.test
            ? unit
              ? { key: "crowdpool.deliveryBehindTest", params: { title: c.title, unit, dueOn: d.dueOn } }
              : { key: "crowdpool.deliveryBehindDeliveryDueTest", params: { title: c.title, dueOn: d.dueOn } }
            : unit
              ? { key: "crowdpool.deliveryBehind", params: { title: c.title, unit, dueOn: d.dueOn } }
              : { key: "crowdpool.deliveryBehindDeliveryDue", params: { title: c.title, dueOn: d.dueOn } },
        });
      }
      if (d.to) {
        await sendCrowdpoolLetter(deps.mail, { ...letterBase(deps, c), scope: d.offerId, details: { event: "behind", deliveryId: d.id, part: d.part, dueOn: d.dueOn }, to: d.to, link: offerLink(deps, d.offerId) });
      }
    }
  }
  return `${behind} delivery(ies) behind`;
}

// ── The daily lease sweep (R19) ─────────────────────────────────────────────

/**
 * Ask again for every lease that may be due. Each offer on its own: one that fails (a busy place, a read that broke)
 * is skipped until tomorrow, never stopping the rest. A refusal is a state, and the door writes it to the offer's
 * history only when it changed, so a person still short of their lot's units is not written up every day.
 *
 * K65: first, every lease that outlived a withdrawn or lapsed offer ends (`endLeasesOfOffer`, once each: an ended one is left alone), so its
 * units are free and the next person on that lot can have theirs in the same run. It releases a lock on units the person
 * already holds, and moves none.
 */
export async function runLeaseSweep(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  let ended = 0;
  let stuck = 0;
  for (const offerId of deps.endLeasesOf && deps.store.offersOutlivedByLease ? await deps.store.offersOutlivedByLease() : []) {
    try {
      const answers = (await deps.endLeasesOf!(offerId)) ?? [];
      if (answers.some((a) => !a.ok)) stuck += 1;
      else ended += 1;
    } catch (err) {
      stuck += 1;
      console.warn(`[crowdpool] the lease of ended offer ${offerId} did not end, and is asked again tomorrow`, err);
    }
  }
  const outlived = ended + stuck > 0 ? `; ${ended} ended offer(s) freed of their lease, ${stuck} still holding` : "";
  if (!deps.leaseDue) return `no lease door is wired, so no lease was asked for${outlived}`;
  let leased = 0;
  let waiting = 0;
  let failed = 0;
  for (const offerId of await deps.store.offersAwaitingLease()) {
    try {
      const r = await deps.leaseDue(offerId);
      if (r.ok) leased += 1;
      else waiting += 1;
    } catch (err) {
      failed += 1;
      console.warn(`[crowdpool] the lease sweep skipped offer ${offerId} until tomorrow`, err);
    }
  }
  return `${leased} lease(s) recorded, ${waiting} still waiting, ${failed} skipped${outlived}`;
}

/**
 * The schedule's daily backfill: every confirmed offer with a counted part that has no delivery row is scheduled
 * (ADV at the integration head, finding 1). Each offer on its own; one that fails waits until tomorrow.
 */
export async function runScheduleSweep(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  if (!deps.scheduleDue) return "no schedule door is wired, so no schedule was written";
  let rows = 0;
  let failed = 0;
  for (const offerId of await deps.store.offersAwaitingSchedule()) {
    try {
      const r = await deps.scheduleDue(offerId);
      if (r.ok) rows += r.written ?? 0;
    } catch (err) {
      failed += 1;
      console.warn(`[crowdpool] the schedule sweep skipped offer ${offerId} until tomorrow`, err);
    }
  }
  return `${rows} delivery row(s) scheduled, ${failed} skipped`;
}

/** How many times the heal asks about one record when it loses a race (a deadlock, MariaDB's ER_CHECKREAD) before tomorrow. */
export const ISSUED_HEAL_TRIES = 3;

/**
 * What the heal asks about: every candidate the store holds, page by page (a page that brings nothing new ends the read).
 * With money_in's filtered reader, each page is asked once and only the records that issued are kept, oldest issue first;
 * then, with the reversed reader (K36 c) and the declined and disowned ones (K39 e), the page's candidates that did not issue are asked
 * once more each, and those ones are kept to be set aside. Without the issued reader, every candidate, in id order.
 */
async function issuedHealDue(deps: CrowdpoolJobDeps): Promise<{ issued: string[]; setAside: string[] }> {
  const seen = new Set<string>();
  const issued = new Map<string, string>();
  const reversed = new Set<string>();
  /** One filtered question to one of money_in's ending readers; only the ids it was asked about are kept. */
  const askEnded = async (read: ((ids: string[]) => Promise<Array<{ id: string }>>) | undefined, ids: string[]): Promise<void> => {
    if (!read || ids.length === 0) return;
    const asked = new Set(ids);
    for (const r of await read(ids)) if (asked.has(r.id)) reversed.add(r.id);
  };
  let after: string | null = null;
  for (;;) {
    const page = await deps.store.moneyInAwaitingIssueStamp(after);
    const fresh = page.filter((id) => !seen.has(id));
    if (fresh.length === 0) break;
    for (const id of fresh) seen.add(id);
    if (deps.issuedAmong) {
      for (const r of await deps.issuedAmong(fresh)) if (seen.has(r.id) && !issued.has(r.id)) issued.set(r.id, r.issuedAt ?? "");
      const waiting = fresh.filter((id) => !issued.has(id));
      // Records that ended before they issued: reversed (K36 c), declined and disowned (K39 e).
      await askEnded(deps.reversedAmong, waiting);
      await askEnded(deps.declinedAmong, waiting);
      await askEnded(deps.disownedAmong, waiting);
    }
    after = page[page.length - 1] as string;
  }
  // K38: deliveries that issued and still count, whose record money_in may have reversed since. Only with the reversed
  // reader: one filtered question per page, never a read of each issued record.
  if (deps.reversedAmong) {
    const counted = new Set<string>();
    let next: string | null = null;
    for (;;) {
      const page = await deps.store.moneyInIssuedStillCounted(next);
      const fresh = page.filter((id) => !counted.has(id));
      if (fresh.length === 0) break;
      for (const id of fresh) counted.add(id);
      const asked = new Set(fresh);
      for (const r of await deps.reversedAmong(fresh)) if (asked.has(r.id)) reversed.add(r.id);
      next = page[page.length - 1] as string;
    }
  }
  if (!deps.issuedAmong) return { issued: Array.from(seen), setAside: Array.from(reversed).sort() };
  const oldestFirst = Array.from(issued.keys()).sort((a, b) => (issued.get(a) as string).localeCompare(issued.get(b) as string) || a.localeCompare(b));
  return { issued: oldestFirst, setAside: Array.from(reversed).sort() };
}

/**
 * The issued heal (ADV round 2, L3): one lost call of ECON's issued listener heals by the next morning. The candidates
 * are every delivery money_in recorded that still says it has not issued, all of them (ADV round 3, finding 5: a cap of
 * 500 by record id let records that never issue starve a real lost stamp). With money_in's reader it keeps only the
 * records money_in says issued, oldest issue first. Each is stamped with money_in's own issue time and gets its lease
 * step, on its own: a lost race (MariaDB's ER_CHECKREAD under three heals at once, a deadlock) is asked again at once, a
 * few times; anything else, or a race lost every time, waits until tomorrow. A record money_in reversed (K36 c, K38),
 * declined or disowned (K39 e) is handed over once and set aside: it reads as its record ended and is never a candidate
 * again.
 */
export async function runIssuedSweep(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  if (!deps.issuedDue) return "no money_in reader is wired, so nothing issued was checked";
  const due = await issuedHealDue(deps);
  let stamped = 0;
  let setAside = 0;
  let declined = 0;
  let disowned = 0;
  let failed = 0;
  // The records that issued first, oldest issue first; then the reversed ones, each set aside once (K36 c).
  for (const moneyInId of [...due.issued, ...due.setAside]) {
    for (let attempt = 1; ; attempt++) {
      try {
        const healed = await deps.issuedDue(moneyInId);
        if (healed.stamped) stamped += 1;
        if (healed.reversed === true) setAside += 1;
        if (healed.declined === true) declined += 1;
        if (healed.disowned === true) disowned += 1;
        break;
      } catch (err) {
        if (lostConcurrencyRace(err) && attempt < ISSUED_HEAL_TRIES) {
          await new Promise((r) => setTimeout(r, 10 * attempt));
          continue;
        }
        failed += 1;
        console.warn(`[crowdpool] the issued heal skipped money_in record ${moneyInId} until tomorrow`, err);
        break;
      }
    }
  }
  return `${stamped} issued delivery(ies) stamped, ${failed} skipped${setAside > 0 ? `, ${setAside} reversed set aside` : ""}${declined > 0 ? `, ${declined} declined set aside` : ""}${disowned > 0 ? `, ${disowned} disowned set aside` : ""}`;
}

/**
 * K58 point 1 (D1): the record heal. A delivery its first key confirmed, through money_in, whose row never got its record
 * id: money_in made the record and the row was not granted within 5 s, or money_in could not be reached. Nothing else
 * finishes it (the second key needs the id, and the issued heal asks only about records a row names), so each morning
 * every such delivery is handed to `recordDue`, which asks money_in with the same receipt key. It runs before the issued
 * heal, so a record written here that money_in has issued, reversed, declined or disowned is stamped or set aside the
 * same morning. A lost race is asked again at once, a few times; a row not granted within 5 s waits until tomorrow.
 */
export async function runRecordSweep(deps: CrowdpoolJobDeps): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  if (!deps.recordDue || !deps.store.deliveriesAwaitingRecord) return "no money_in record heal is wired, so no delivery was given its record";
  const due: string[] = [];
  const seen = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const page = await deps.store.deliveriesAwaitingRecord(after);
    const fresh = page.filter((id) => !seen.has(id));
    if (fresh.length === 0) break;
    for (const id of fresh) seen.add(id);
    due.push(...fresh);
    after = page[page.length - 1] as string;
  }
  let recorded = 0;
  let setAside = 0;
  let failed = 0;
  for (const deliveryId of due) {
    for (let attempt = 1; ; attempt++) {
      try {
        const healed = await deps.recordDue(deliveryId);
        if (healed.recorded) recorded += 1;
        if (healed.setAside) setAside += 1;
        break;
      } catch (err) {
        if (!(err instanceof CampaignBusyError) && lostConcurrencyRace(err) && attempt < ISSUED_HEAL_TRIES) {
          await new Promise((r) => setTimeout(r, 10 * attempt));
          continue;
        }
        failed += 1;
        console.warn(`[crowdpool] the record heal skipped delivery ${deliveryId} until tomorrow`, err);
        break;
      }
    }
  }
  // K60 G2: and what waits for a steward's press, which no job does: cash to record with how it arrived, work to pay.
  // A count that fails is not said, and never undoes the heals already done (H5).
  const waiting = deps.pressWaiting ? await deps.pressWaiting().catch((err) => (console.warn("[crowdpool] the deliveries waiting for a press could not be counted", err), null)) : null;
  return `${recorded} delivery(ies) given their money_in record${setAside > 0 ? ` (${setAside} of them set aside, its record ended)` : ""}${waiting !== null ? `, ${waiting} wait for a steward's press` : ""}, ${failed} skipped`;
}

/**
 * The daily run: the schedule's backfill, the behind chase, the record heal (K58), the issued heal, then the lease sweep.
 * Each runs whatever the others did; a failure is reported after all five.
 */
export async function runDaily(deps: CrowdpoolJobDeps): Promise<string> {
  const said: string[] = [];
  let failure: unknown = null;
  for (const run of [runScheduleSweep, runBehind, runRecordSweep, runIssuedSweep, runLeaseSweep]) {
    try {
      said.push(await run(deps));
    } catch (err) {
      failure ??= err;
    }
  }
  if (failure !== null) throw failure;
  return said.join("; ");
}

// ── crowdpool-digest ────────────────────────────────────────────────────────

/** Pure: the chase lists' counts for one campaign from what the store read. */
export function chaseCounts(input: { submitted: number; accepted: number; deliveries: readonly OpenDelivery[] }, today: string, behindAfterDays: number | null): ChaseCounts {
  let dueSoon = 0;
  let behind = 0;
  for (const d of input.deliveries) {
    const state = deliveryState({ dueOn: d.dueOn, saidDelivered: d.saidDelivered, confirmed: d.confirmed, paused: d.paused }, today, behindAfterDays);
    if (state === "behind") behind += 1;
    else if (state === "upcoming" || state === "due") {
      const days = Math.round((Date.parse(`${d.dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
      if (days <= 30) dueSoon += 1;
    }
  }
  return { waitingForAnswer: input.submitted, waitingOnPerson: input.accepted, dueSoon, behind };
}

export async function runDigest(deps: CrowdpoolJobDeps & { submittedCount(campaignId: string): Promise<number> }): Promise<string> {
  if (!deps.moduleOn()) return OFF;
  const now = deps.now();
  const tz = deps.timeZone();
  const week = isoWeekKey(now, tz);
  const today = civilDateKey(now, tz);
  let sent = 0;
  for (const c of await deps.store.campaigns()) {
    const counts = chaseCounts(
      { submitted: await deps.submittedCount(c.id), accepted: (await deps.store.acceptedOffers(c.id)).length, deliveries: await deps.store.openDeliveries(c.id) },
      today,
      c.behindAfterDays,
    );
    // An empty week is not news: nothing waits on anybody, so no notice.
    if (counts.waitingForAnswer + counts.waitingOnPerson + counts.dueSoon + counts.behind === 0) continue;
    const body = [
      `${counts.waitingForAnswer} offer(s) waiting for an answer`,
      `${counts.waitingOnPerson} place(s) waiting for the person to confirm`,
      `${counts.dueSoon} delivery(ies) due in the next 30 days`,
      `${counts.behind} delivery(ies) behind`,
    ].join("\n");
    for (const s of await deps.stewards()) {
      const r = await deps.notify({
        userId: s,
        type: "crowdpool.digest",
        title: c.test ? `TEST: This week in ${c.title}` : `This week in ${c.title}`,
        body,
        link: roomLink,
        dedupeKey: `cp:digest:${c.id}:${week}:${s}`,
        words: c.test ? { key: "crowdpool.weekTest", params: { title: c.title } } : { key: "crowdpool.week", params: { title: c.title } },
      });
      if (r.fresh) sent += 1;
    }
  }
  return `${sent} digest notice(s)`;
}

// ── Registration ────────────────────────────────────────────────────────────

export type RegisterJob = (name: string, everyMs: number, fn: () => Promise<string | void>) => void;

/** The four jobs, on the scheduler's one claim rule (server/lib/scheduler.ts). One call in server/index.ts. */
export function registerCrowdpoolJobs(registerJob: RegisterJob, deps: CrowdpoolJobDeps & { submittedCount(campaignId: string): Promise<number> }): void {
  registerJob(CROWDPOOL_JOBS.lapse, HOUR_MS, () => runLapse(deps));
  registerJob(CROWDPOOL_JOBS.reminders, HOUR_MS, () => runReminders(deps));
  registerJob(CROWDPOOL_JOBS.behind, DAY_MS, () => runDaily(deps));
  registerJob(CROWDPOOL_JOBS.digest, 7 * DAY_MS, () => runDigest(deps));
  listenForSentOffers(deps);
}

/**
 * The stewards' notice when an offer is sent (server/lib/crowdpoolOfferSent.ts) listens from here because this is where
 * the server already hands the crowdpool its notification spine and its list of stewards: the same `notify` and the
 * same `stewards` the three notices above go through. No job: it runs when a person sends, on ENGINE's act. A store
 * without the two reads tells nobody. Returns the way to stop listening (tests use it), or null when it never began.
 */
export function listenForSentOffers(deps: Pick<CrowdpoolJobDeps, "store" | "notify" | "stewards">): (() => void) | null {
  const { sentOffer, accountAddress } = deps.store;
  if (!sentOffer || !accountAddress) return null;
  return onCrowdpoolEvent(
    crowdpoolOfferSentListener({
      store: { sentOffer: (id) => sentOffer.call(deps.store, id), accountAddress: (id) => accountAddress.call(deps.store, id) },
      notify: deps.notify,
      stewards: deps.stewards,
    }),
  );
}
