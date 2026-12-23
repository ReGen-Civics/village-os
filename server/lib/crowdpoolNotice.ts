/**
 * THE CROWDPOOL'S MEMBER NOTICE, AT WORK (K49; crowdpool lane ENGINE). The rules are shared/crowdpoolNotice.ts and the
 * table is server/repos/crowdpoolNotices.ts. This file holds:
 *
 *   `noticeWords`      what members read, word for word: the room's panel shows it before the steward opens anything.
 *   `openOfferNotice`  the steward's own button: one notice on the offer, and its stop vote on the ballot engine
 *                      (subject `crowdpool_notice`), with everyone the offer names left off the roll, and one bell.
 *   `noticeAllows`     what each act on the offer asks, under the campaign lock in the transaction that writes.
 *   `endNoticeAndVote` a notice that ends on its own: the system closes its vote and tells the roll.
 *   `crowdpoolNoticeCloser`  what the vote's close does: carried stops it for good; failed or too few votes let it pass.
 *
 * Nobody shortens or calls off the vote (server/lib/ballots.ts refuses both for this subject), and it is in
 * `NO_WINDOW_SUBJECTS`, so the steward it is about holds no window in which to veto the stop.
 */
import type { Pool } from "mysql2/promise";
import {
  CROWDPOOL_NOTICE,
  NOTICE_RULES,
  NOTICE_SYSTEM,
  noticeCovers,
  noticeRuleSentence,
  noticeTurnoutPct,
  oneLineTitle,
  type NoticeAct,
  type NoticeEndReason,
} from "../../shared/crowdpoolNotice";
import type { ModuleLifecycle } from "../../shared/modules";
import { personKeyOf } from "../../shared/crowdpool";
import type { SubjectCloser } from "./applyDue";
import type { RollNotice } from "./ballotNotices";
import type { BallotSetup } from "./ballotSetup";
import { closeBallot, openBallot, openBallotFor } from "./ballots";
import { registerDelegationChainBlock } from "./delegation";
import type { CampaignRecord, Db } from "../repos/crowdpool";
import { offerById, underCampaignLock, type GoneRow, type OfferRecord } from "../repos/crowdpoolOffers";
import { campaignById } from "../repos/crowdpool";
import {
  endNotice,
  expireNoticeIfDue,
  liveNoticeOfOffer,
  noticeById,
  noticeDue,
  noticeFingerprint,
  openNotice,
  passNoticeIfDue,
  recordNoticeVote,
  runningNotices,
  setNoticeBallot,
  stopFor,
  stopNotice,
  userEmailKeys,
  type NoticeRow,
} from "../repos/crowdpoolNotices";

/** The village vote, wired in server/index.ts over the ballot engine. */
export interface StopVoteDeps {
  /** Governance's lifecycle now: the vote opens only when members can reach it (K49 point 8). */
  governanceLifecycle(): ModuleLifecycle;
  ballotSetup(): Promise<BallotSetup>;
  notifyRoll(b: { id: string }, input: RollNotice): Promise<number>;
}

export interface NoticeDeps {
  pool: Pool;
  now(): Date;
  /** Absent: no notice opens outside a TEST campaign (fail closed). */
  stopVote?: StopVoteDeps;
}

/** Whether members can reach a vote: governance at members or wider. */
export function membersCanVote(lifecycle: ModuleLifecycle): boolean {
  return lifecycle === "members" || lifecycle === "public";
}

/** What the vote says (K49 point 13). Figures come in as the campaign's currency writes them. */
export interface NoticeWordsInput {
  campaignTitle: string;
  /** The steward's first name, or null when the account has none. */
  stewardFirst: string | null;
  /** How many people the offer names. Never their names. */
  people: number;
  totalWords: string;
  /** The value per kind of part ("role 90,000.00 USD"). */
  kindWords: readonly string[];
  /** The lot the notice names, with its label and its minimum, for an offer of a lot. */
  lot: { id: string; label: string; minimumWords: string | null } | null;
  /** The rule in people (`noticeRuleSentence`). */
  ruleSentence: string;
}

/** The vote's title and words: plain text, as the decision page prints it. */
export function noticeWords(w: NoticeWordsInput): { title: string; doc: string } {
  const who = w.stewardFirst ?? "A steward";
  const them = w.stewardFirst ?? "the steward";
  const campaign = oneLineTitle(w.campaignTitle);
  const lotLine = w.lot ? `It asks for lot ${w.lot.id}, "${oneLineTitle(w.lot.label, 60)}"${w.lot.minimumWords ? `, whose minimum is ${w.lot.minimumWords}` : ""}.` : null;
  const lotTail = w.lot ? ` on lot ${w.lot.id}` : "";
  return {
    title: `Stop ${w.stewardFirst ?? "a steward"} from answering their own offer?`,
    doc: [
      `"${campaign}": ${who} holds the power to answer this campaign's offers and is named on this offer. Before ${them} answers it, the village may stop it.`,
      "",
      `The offer names ${w.people === 1 ? "1 person" : `${w.people} people`}. Its total value is ${w.totalWords}${w.kindWords.length > 0 ? `: ${w.kindWords.join(", ")}` : ""}.${lotLine ? ` ${lotLine}` : ""}`,
      "",
      `If the village does not stop it, for ${NOTICE_RULES.coverDays} days ${them} may agree its values at or under what the person stated, shortlist it, and accept it${lotTail}. Any other answer waits for somebody else who holds the power.`,
      "",
      `How it is decided: ${w.ruleSentence} "Stop it" stops it for good in this campaign. "Let it go ahead", a tie, or too few votes let it go ahead once the vote closes.`,
    ].join("\n"),
  };
}

/** Everyone an offer names, by account and by address (K49 points 6 and 12). */
export interface NamedPeople {
  userIds: ReadonlySet<string>;
  emailKeys: ReadonlySet<string>;
}

export function namedOn(rec: OfferRecord): NamedPeople {
  const userIds = new Set<string>();
  const emailKeys = new Set<string>();
  if (rec.userId) userIds.add(rec.userId);
  const key = personKeyOf(rec.emailKey);
  if (key) emailKeys.add(key);
  for (const h of rec.holders) {
    if (h.userId) userIds.add(h.userId);
    const k = personKeyOf(h.emailKey ?? null);
    if (k) emailKeys.add(k);
  }
  return { userIds, emailKeys };
}

/** What opening a notice answers. */
export type OpenAnswer =
  | { ok: true; notice: NoticeRow; opened: boolean }
  | { ok: false; code: "NOTICE_STOPPED"; notice: NoticeRow }
  | { ok: false; code: "NOTICE_UNAVAILABLE"; why: string }
  | { ok: false; code: "NOTICE_WORDS_CHANGED" }
  | { ok: false; code: "GONE"; gone: GoneRow };

/**
 * The steward's own button (K49 point 1): one notice on the offer, and with it its stop vote and one bell. Refused when
 * the village already stopped this person in this campaign (point 4), and when members cannot reach a vote (point 8).
 * The roll leaves out everyone the offer names (point 6); more yes than no stops it, at the turnout point 7 names.
 */
export async function openOfferNotice(
  deps: NoticeDeps,
  input: { campaign: CampaignRecord; rec: OfferRecord; by: string; lotId: string | null; words: NoticeWordsInput },
): Promise<OpenAnswer> {
  const { pool } = deps;
  const now = deps.now();
  const live = await liveNoticeOfOffer(pool, input.rec.offer.id);
  if (live) return { ok: true, notice: live, opened: false };
  const stopped = await stopFor(pool, input.campaign.id, input.by);
  if (stopped) return { ok: false, code: "NOTICE_STOPPED", notice: stopped };
  const test = input.campaign.test === true;
  if (!test) {
    if (!deps.stopVote) return { ok: false, code: "NOTICE_UNAVAILABLE", why: "the village vote is not wired here" };
    if (!membersCanVote(deps.stopVote.governanceLifecycle())) return { ok: false, code: "NOTICE_UNAVAILABLE", why: "voting is not open to members in this village" };
  }
  const fingerprint = noticeFingerprint(input.campaign, input.rec, input.lotId);
  // K50 finding 4: the notice is written under the campaign's lock and the offer's, on both as they stand there: a
  // removal meanwhile writes nothing, and an offer or a campaign that changed since the words were read opens nothing.
  const locked = await underCampaignLock(pool, input.campaign.id, input.rec.offer.id, async (conn) => {
    const [campaign, rec] = [await campaignById(conn, input.campaign.id), await offerById(conn, input.rec.offer.id)];
    if (!campaign || !rec || noticeFingerprint(campaign, rec, input.lotId) !== fingerprint) return null;
    return openNotice(conn, { campaignId: input.campaign.id, offerId: input.rec.offer.id, personKey: input.by, lotId: input.lotId, fingerprint, test }, now);
  });
  if (!locked.ok) return { ok: false, code: "GONE", gone: locked.gone };
  if (locked.value === null) return { ok: false, code: "NOTICE_WORDS_CHANGED" };
  const made = locked.value;
  if (!made.opened || test) return { ok: true, notice: made.notice, opened: made.opened };
  const vote = await openStopVote(pool, deps.stopVote!, made.notice, input.rec, input.words);
  if (!vote.ok) {
    await endNotice(pool, made.notice.id, "no-vote", now);
    return { ok: false, code: "NOTICE_UNAVAILABLE", why: vote.why };
  }
  await setNoticeBallot(pool, made.notice.id, vote.ballotId, vote.closesAt);
  return { ok: true, notice: (await noticeById(pool, made.notice.id))!, opened: true };
}

/** The ballot's reference: the steward, then the notice, so erasure finds the vote by the person it is about (point 13). */
export const noticeBallotRef = (n: Pick<NoticeRow, "personKey" | "id">): string => `${n.personKey}@${n.id}`;
const noticeIdOf = (subjectRef: string): string => subjectRef.slice(subjectRef.indexOf("@") + 1);

/**
 * K49 point 6: no delegated vote passes through anybody the offer names. Of the people a delegation chain could pass
 * through, the ones the notice's offer names by account, or by the address their account holds. An offer gone (a TEST
 * campaign removed) names nobody.
 */
export async function noticeChainBlock(pool: Pool, subjectRef: string, userIds: readonly string[]): Promise<ReadonlySet<string>> {
  const notice = await noticeById(pool, noticeIdOf(subjectRef));
  const rec = notice ? await offerById(pool, notice.offerId) : null;
  if (!rec || userIds.length === 0) return new Set();
  const named = namedOn(rec);
  const addresses = await userEmailKeys(pool, userIds);
  return new Set(userIds.filter((id) => named.userIds.has(id) || named.emailKeys.has(addresses.get(id) ?? "\u0000")));
}
registerDelegationChainBlock(CROWDPOOL_NOTICE, noticeChainBlock);

/**
 * K49 points 6 and 7: the stop vote's roll, the village's own with everyone the offer names left out (by account and by
 * address), and the turnout it needs. The room's panel reads the same, so the rule it shows is the rule that runs.
 */
export async function noticeRoll(pool: Pool, d: StopVoteDeps, rec: OfferRecord): Promise<{ roll: string[]; turnoutPct: number; problem: string | null }> {
  const setup = await d.ballotSetup();
  const named = namedOn(rec);
  const addresses = await userEmailKeys(pool, setup.electorate.map((e) => e.userId));
  const roll = setup.electorate.filter((e) => !named.userIds.has(e.userId) && !named.emailKeys.has(addresses.get(e.userId) ?? "\u0000")).map((e) => e.userId);
  return { roll, turnoutPct: noticeTurnoutPct(setup.dials.quorumPct), problem: setup.tokenProblem };
}

/** The vote on the ballot engine: one person one vote, the offer's people off the roll, `voteDays`, and one bell. */
async function openStopVote(pool: Pool, d: StopVoteDeps, n: NoticeRow, rec: OfferRecord, w: NoticeWordsInput): Promise<{ ok: true; ballotId: string; closesAt: Date } | { ok: false; why: string }> {
  const { roll: rollIds, turnoutPct, problem } = await noticeRoll(pool, d, rec);
  if (problem) return { ok: false, why: problem };
  const roll = rollIds.map((userId) => ({ userId }));
  if (roll.length === 0) return { ok: false, why: "nobody who is not named on the offer can vote" };
  // The rule as the roll stands at this moment, so the words say exactly what the vote then counts.
  const { title, doc } = noticeWords({ ...w, ruleSentence: noticeRuleSentence(roll.length, turnoutPct) });
  const opened = await openBallot(pool, {
    subjectType: CROWDPOOL_NOTICE,
    subjectRef: noticeBallotRef(n),
    title,
    docMarkdown: doc,
    method: "majority",
    weightMode: "equal",
    weightToken: null,
    unityPct: 51,
    quorumPct: turnoutPct,
    durationDays: NOTICE_RULES.voteDays,
    openedBy: NOTICE_SYSTEM,
    electorate: roll.map((e) => ({ userId: e.userId, weight: 1 })),
    timing: "at_acceptance",
    quorumFallback: false,
  });
  if (!opened.ok) {
    if (opened.alreadyOpen) return { ok: true, ballotId: opened.alreadyOpen.id, closesAt: new Date(opened.alreadyOpen.closesAt) };
    return { ok: false, why: opened.error };
  }
  const stewardFirst = w.stewardFirst ?? "a steward";
  const campaignTitle = oneLineTitle(w.campaignTitle);
  const voteDays = NOTICE_RULES.voteDays;
  await d.notifyRoll(opened.ballot, {
    type: "ballot_opened",
    title: `Stop ${stewardFirst} from answering their own offer?`,
    body: `"${campaignTitle}": the vote runs ${voteDays} days, and more yes than no stops it.`,
    keySuffix: "open",
    words: { key: "roll.crowdpoolNotice", params: { stewardFirst, campaignTitle, voteDays } },
    roll: roll.map((e) => e.userId),
  });
  return { ok: true, ballotId: opened.ballot.id, closesAt: new Date(opened.ballot.closesAt) };
}

/** What an act on an offer that names the steward meets (K49 points 2 and 3). */
export type NoticeVerdict =
  | { ok: true }
  | { ok: false; code: "NOTICE_NEEDED" | "NOTICE_RUNNING" | "NOTICE_STOPPED" | "NOTICE_NOT_COVERED"; notice: NoticeRow | null };

/**
 * Under the campaign lock, in the transaction that writes, on the offer and campaign as read under that lock: whether a
 * passed notice covers this act. A notice half opened (no vote after `healMinutes`) adopts the vote that names it, or
 * ends; one due passes; one past its cover expires; one whose offer, lot or rate changed ends (`offer-changed`).
 */
export async function noticeAllows(conn: Db, input: { campaign: CampaignRecord; rec: OfferRecord; by: string; act: NoticeAct; now: Date }): Promise<NoticeVerdict> {
  const { now } = input;
  let live = await liveNoticeOfOffer(conn, input.rec.offer.id);
  if (live) live = await healed(conn, live, now);
  if (live && live.state === "open" && noticeDue(live, now) && (await passNoticeIfDue(conn, live, now))) live = await noticeById(conn, live.id);
  if (live && live.state === "passed" && live.coversUntil && now.getTime() >= live.coversUntil.getTime()) {
    await expireNoticeIfDue(conn, live.id, now);
    live = null;
  }
  const stopped = await stopFor(conn, input.campaign.id, input.by);
  if (stopped) return { ok: false, code: "NOTICE_STOPPED", notice: stopped };
  // A press no notice could cover (declining, a clear, a value above the person's figure or one needing a second key, a
  // waitlist position, an add-on's answer) is somebody else's, with or without a notice: it never points to the panel.
  if (!noticeCovers(live?.lotId ?? lotOf(input.act), input.act)) return { ok: false, code: "NOTICE_NOT_COVERED", notice: live };
  if (!live) return { ok: false, code: "NOTICE_NEEDED", notice: null };
  if (live.state === "open") return { ok: false, code: "NOTICE_RUNNING", notice: live };
  if (noticeFingerprint(input.campaign, input.rec, live.lotId) !== live.fingerprint) {
    await endNotice(conn, live.id, "offer-changed", now);
    return { ok: false, code: "NOTICE_NEEDED", notice: null };
  }
  return { ok: true };
}

/** The lot a press names, for asking whether any notice could cover it before one exists. */
const lotOf = (a: NoticeAct): string | null => (a.act === "shortlist" || a.act === "accept" || a.act === "lot" ? a.lotId : null);

/** K49 point 11: a notice left with no vote heals, adopting the open vote that names it, or ending. */
async function healed(conn: Db, n: NoticeRow, now: Date): Promise<NoticeRow | null> {
  if (n.state !== "open" || n.ballotId !== null || n.test) return n;
  if (now.getTime() - n.openedAt.getTime() < NOTICE_RULES.healMinutes * 60 * 1000) return n;
  const ballot = await openBallotFor(conn, CROWDPOOL_NOTICE, noticeBallotRef(n));
  if (ballot && (await setNoticeBallot(conn, n.id, ballot.id, new Date(ballot.closesAt)))) return noticeById(conn, n.id);
  await endNotice(conn, n.id, "no-vote", now);
  return null;
}

/**
 * A notice that ends on its own (its offer changed or ended, governance closed to members): it ends, and while its vote
 * still runs the system closes that vote and tells the roll, so members are not left voting on nothing (point 5).
 */
export async function endNoticeAndVote(pool: Pool, d: StopVoteDeps | undefined, n: NoticeRow, reason: NoticeEndReason, now: Date): Promise<boolean> {
  if (!(await endNotice(pool, n.id, reason, now))) return false;
  if (n.ballotId && n.state === "open") {
    const closed = await closeBallot(pool, { ballotId: n.ballotId, closedBy: NOTICE_SYSTEM, outcomeNote: "The notice ended before its vote closed, so nothing goes ahead on it.", closerMayCloseEarly: true });
    if (closed.ok && d) {
      await d.notifyRoll(closed.ballot, {
        type: "governance",
        title: "A crowdpool notice ended before its vote closed",
        body: "Nothing goes ahead on it, and nothing more needs your vote.",
        keySuffix: "ended",
        words: { key: "roll.crowdpoolNoticeEnded", params: {} },
      });
    }
  }
  return true;
}

/** K49 point 8, on the switch itself: governance closed to members ends every notice whose vote still runs. */
export async function endNoticesIfVotingClosed(pool: Pool, d: StopVoteDeps, now: Date = new Date()): Promise<number> {
  if (membersCanVote(d.governanceLifecycle())) return 0;
  let ended = 0;
  for (const n of await runningNotices(pool)) if (!n.test && (await endNoticeAndVote(pool, d, n, "vote-unlanded", now))) ended++;
  return ended;
}

/**
 * What the stop vote's close does (server/index.ts's closer table). Every move is one guarded update on the notice, so
 * a close run twice does nothing the second time (`AT_CLOSE_RETRY_SAFE_SUBJECTS`).
 *   carried            the notice is stopped, for good for that person in that campaign;
 *   failed, no quorum  the outcome is kept, and the notice passes (`noticeDue`);
 *   governance closed to members at the close: the notice ends (`vote-unlanded`), whatever the vote said;
 *   never landed       the notice ends (`vote-unlanded`).
 */
export function crowdpoolNoticeCloser(deps: () => { pool: Pool; now?: () => Date; governanceLifecycle?: () => ModuleLifecycle }): SubjectCloser {
  const now = () => (deps().now ?? (() => new Date()))();
  const votingOpen = () => {
    const lc = deps().governanceLifecycle;
    return lc ? membersCanVote(lc()) : true;
  };
  const own = async (b: { id: string; subjectRef: string }) => {
    const n = await noticeById(deps().pool, noticeIdOf(b.subjectRef));
    return n && n.ballotId === b.id ? n : null;
  };
  return {
    settle: async (b, outcome) => {
      const n = await own(b);
      if (!n) return { applied: [], held: "no notice names this vote", proposerTold: null };
      await recordNoticeVote(deps().pool, n.id, b.id, outcome);
      if (!votingOpen()) {
        await endNotice(deps().pool, n.id, "vote-unlanded", now());
        return { applied: [`${CROWDPOOL_NOTICE}:${n.id}:unlanded`], held: null, proposerTold: null };
      }
      return { applied: outcome === "passed" ? [] : [`${CROWDPOOL_NOTICE}:${n.id}:not-stopped`], held: null, proposerTold: null };
    },
    execute: async (b) => {
      const n = await own(b);
      const stopped = n !== null && votingOpen() && (await stopNotice(deps().pool, n.id, b.id, now()));
      return { applied: stopped ? [`${CROWDPOOL_NOTICE}:${n!.id}:stopped`] : [], held: stopped ? null : "the notice had already ended", proposerTold: null };
    },
    onWithdraw: async (b) => {
      const n = await own(b);
      if (n) await endNotice(deps().pool, n.id, "vote-unlanded", now());
    },
    onUnlanded: async (b) => {
      const n = await own(b);
      if (n) await endNotice(deps().pool, n.id, "vote-unlanded", now());
    },
  };
}
