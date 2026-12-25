/**
 * THE CROWDPOOL'S MEMBER NOTICE, AT WORK (K49; crowdpool lane ENGINE). The rules are shared/crowdpoolNotice.ts and the
 * table is server/repos/crowdpoolNotices.ts. This file holds:
 *
 *   `noticeWords`      what members read, word for word: the room's panel shows it before the steward opens anything.
 *   `openOfferNotice`  the steward's own button: one notice on the offer, and its stop vote on the ballot engine
 *                      (subject `crowdpool_notice`), with everyone the offer names left off the roll, and one bell.
 *   `noticeAllows`     what each act on the offer asks, under the campaign lock in the transaction that writes.
 *   `endNoticeAndTell` a notice that ends on its own: its permission is taken back, its vote runs on, and the roll is
 *                      told once that nothing goes ahead on it now and the vote still counts (K51 point 1).
 *   `crowdpoolNoticeCloser`  what the vote's close does: carried stops the person, whatever state the notice is in;
 *                      failed or too few votes let a running notice pass.
 *
 * Nobody shortens or calls off the vote, the system included (server/lib/ballots.ts refuses both for this subject), and
 * it is in `NO_WINDOW_SUBJECTS`, so the steward it is about holds no window in which to veto the stop.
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
import { openBallot, openBallotFor, quorumBaseWeightOf } from "./ballots";
import { registerDelegationChainBlock } from "./delegation";
import type { CampaignRecord, Db } from "../repos/crowdpool";
import { offerById, underCampaignLock, type GoneRow, type OfferRecord } from "../repos/crowdpoolOffers";
import { campaignById } from "../repos/crowdpool";
import {
  adoptNoticeBallot,
  endNotice,
  expireNoticeIfDue,
  liveNoticeOfOffer,
  noticeById,
  noticeDue,
  noticeFingerprint,
  openNotice,
  passNoticeIfDue,
  recordNoticeVote,
  noticesWhoseVoteMayCount,
  runningNotices,
  setNoticeBallot,
  stopNotice,
  stopsInCampaign,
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

/**
 * The vote's title and words: plain text, as the decision page prints it. K51 point 7: the steward's first name, the
 * campaign's title and a lot's label come in cleaned (`oneLineTitle`: no quotation, control or direction marks), and no
 * sentence quotes a button's name, which changes with the language.
 */
export function noticeWords(w: NoticeWordsInput): { title: string; doc: string } {
  const first = w.stewardFirst ? oneLineTitle(w.stewardFirst, 40) || null : null;
  const who = first ?? "A steward";
  const them = first ?? "the steward";
  const campaign = oneLineTitle(w.campaignTitle);
  const lotLine = w.lot ? `It asks for lot ${oneLineTitle(w.lot.id, 80)}, "${oneLineTitle(w.lot.label, 60)}"${w.lot.minimumWords ? `, whose minimum is ${w.lot.minimumWords}` : ""}.` : null;
  const lotTail = w.lot ? ` on lot ${oneLineTitle(w.lot.id, 80)}` : "";
  return {
    title: `Stop ${first ?? "a steward"} from answering their own offer?`,
    doc: [
      `"${campaign}": ${who} holds the power to answer this campaign's offers and is named on this offer. Before ${them} answers it, the village may stop it.`,
      "",
      `The offer names ${w.people === 1 ? "1 person" : `${w.people} people`}. Its total value, at the most ${them} may agree, is ${w.totalWords}${w.kindWords.length > 0 ? `: ${w.kindWords.join(", ")}` : ""}.${lotLine ? ` ${lotLine}` : ""}`,
      "",
      `If the village does not stop it, for ${NOTICE_RULES.coverDays} days ${them} may agree its values at or under what the person stated, shortlist it, and accept it${lotTail}. Any other answer waits for somebody else who holds the power.`,
      "",
      `How it is decided: ${w.ruleSentence} If more say yes, the stop is final in this campaign: ${them} answers no offer that names them, nobody named on this offer answers it, and nobody answers their own offer that names ${them}. Somebody named on none of them still does. A tie, or too few votes, let it go ahead once the vote closes. The vote runs its full ${NOTICE_RULES.voteDays} days, even if the notice ends sooner.`,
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
  | { ok: false; code: "NOTICE_RUNNING"; notice: NoticeRow }
  | { ok: false; code: "NOTICE_UNAVAILABLE"; why: string }
  | { ok: false; code: "NOTICE_WORDS_CHANGED" }
  /** K52 point 5: the notice ended while members were being told; its vote, if one opened, runs and counts (K51 point 1). */
  | { ok: false; code: "NOTICE_ENDED"; notice: NoticeRow }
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
  // K51 point 5: a notice past its 30 days expires as it is read, so the button works at once.
  const live = await currentNotice(pool, input.rec.offer.id, now);
  if (live) return { ok: true, notice: live, opened: false };
  // K51 point 2: a stop on this person, on this offer, or on anybody this offer names.
  const stopped = await stopCovering(pool, input.campaign.id, input.rec, input.by);
  if (stopped) return { ok: false, code: "NOTICE_STOPPED", notice: stopped };
  // K51 point 1: no fresh notice while a vote on this offer, or about this steward in this campaign, still counts.
  const counting = await voteStillCounting(pool, input.campaign.id, input.rec.offer.id, input.by);
  if (counting) return { ok: false, code: "NOTICE_RUNNING", notice: counting };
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
  const d = deps.stopVote!;
  const vote = await openStopVote(pool, d, made.notice, input.rec, input.words);
  if (!vote.ok) {
    // K52 point 5: a notice that ended before its vote could open is said to have ended; it never had a vote to count.
    if (vote.ended) return { ok: false, code: "NOTICE_ENDED", notice: vote.ended };
    await endNotice(pool, made.notice.id, "no-vote", now);
    return { ok: false, code: "NOTICE_UNAVAILABLE", why: vote.why };
  }
  // K52 point 5: the vote's id is stored before any bell, and its answer read. A notice that ended meanwhile (a decline,
  // the campaign closing, governance closing to members) keeps the vote too: it runs its days and counts (K51 point 1).
  const stored = await setNoticeBallot(pool, made.notice.id, vote.ballot.id, vote.closesAt);
  if (!stored) await adoptNoticeBallot(pool, made.notice.id, vote.ballot.id);
  const after = (await noticeById(pool, made.notice.id))!;
  await tellVoteOpened(d, vote.ballot, vote.bell);
  if (after.state === "open" && after.ballotId === vote.ballot.id) return { ok: true, notice: after, opened: true };
  if (after.state === "ended") await tellNoticeEnded(d, vote.ballot);
  return { ok: false, code: "NOTICE_ENDED", notice: after };
}

/** The ballot's reference: the steward, then the notice, so erasure finds the vote by the person it is about (point 13). */
export const noticeBallotRef = (n: Pick<NoticeRow, "personKey" | "id">): string => `${n.personKey}@${n.id}`;
const noticeIdOf = (subjectRef: string): string => subjectRef.slice(subjectRef.indexOf("@") + 1);

/**
 * The notice running or passed on the offer, as it stands now: one half opened heals (K49 point 11), one due passes, and
 * one past its cover expires (K51 point 5), so a read never shows a dead notice as live.
 */
export async function currentNotice(db: Db, offerId: string, now: Date): Promise<NoticeRow | null> {
  let live = await liveNoticeOfOffer(db, offerId);
  if (live) live = await healed(db, live, now);
  if (live && live.state === "open" && noticeDue(live, now) && (await passNoticeIfDue(db, live, now))) live = await noticeById(db, live.id);
  if (live && live.state === "passed" && live.coversUntil && now.getTime() >= live.coversUntil.getTime()) {
    await expireNoticeIfDue(db, live.id, now);
    live = null;
  }
  return live;
}

/**
 * K51 point 2: the stop that refuses an own-offer act on `rec` by `by`, if any. A stop covers the offer as well as the
 * person: any act by the person stopped on an offer that names them; any own-offer act on the offer that was stopped,
 * by whoever is named on it; any own-offer act on an offer that names the person stopped (by account, or by the address
 * their account holds). Somebody named on none of them still answers: their press is no own-offer act, and never asks.
 */
export async function stopCovering(db: Db, campaignId: string, rec: OfferRecord, by: string): Promise<NoticeRow | null> {
  const stops = await stopsInCampaign(db, campaignId);
  if (stops.length === 0) return null;
  const named = namedOn(rec);
  const direct = stops.find((s) => s.personKey === by || s.offerId === rec.offer.id || named.userIds.has(s.personKey));
  if (direct) return direct;
  const addresses = await userEmailKeys(db, Array.from(new Set(stops.map((s) => s.personKey))));
  return stops.find((s) => named.emailKeys.has(addresses.get(s.personKey) ?? "\u0000")) ?? null;
}

/**
 * K51 point 1: a notice on this offer, or about this steward in this campaign, whose vote still counts (running, or closed
 * and not yet read), its own notice still running or ended. One that never stored its vote is asked of the ballot engine
 * by its reference.
 */
export async function voteStillCounting(db: Db, campaignId: string, offerId: string, by: string): Promise<NoticeRow | null> {
  for (const n of await noticesWhoseVoteMayCount(db, campaignId, offerId, by)) {
    if (n.ballotId !== null) return n;
    if (await openBallotFor(db as Pool, CROWDPOOL_NOTICE, noticeBallotRef(n))) return n;
  }
  return null;
}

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
export async function noticeRoll(pool: Pool, d: StopVoteDeps, rec: OfferRecord): Promise<{ roll: string[]; countedSize: number; turnoutPct: number; problem: string | null }> {
  const setup = await d.ballotSetup();
  const named = namedOn(rec);
  const addresses = await userEmailKeys(pool, setup.electorate.map((e) => e.userId));
  const roll = setup.electorate.filter((e) => !named.userIds.has(e.userId) && !named.emailKeys.has(addresses.get(e.userId) ?? "\u0000")).map((e) => e.userId);
  // K51 point 7: the people the count uses, one weight each (a seat that speaks for a being kept outside the quorum, or
  // one that cannot vote, is outside it), read as the close reads it.
  const countedSize = roll.length === 0 ? 0 : Math.round(await quorumBaseWeightOf(pool, roll.map((userId) => ({ userId, weight: 1 }))));
  return { roll, countedSize, turnoutPct: noticeTurnoutPct(setup.dials.quorumPct), problem: setup.tokenProblem };
}

/**
 * The vote on the ballot engine: one person one vote, the offer's people off the roll, `voteDays`. Its bell is handed
 * back, so the opener stores the vote's id on the notice before anybody is told (K52 point 5).
 */
async function openStopVote(
  pool: Pool,
  d: StopVoteDeps,
  n: NoticeRow,
  rec: OfferRecord,
  w: NoticeWordsInput,
): Promise<{ ok: true; ballot: { id: string }; closesAt: Date; bell: OpenBell } | { ok: false; why: string; ended?: NoticeRow }> {
  const { roll: rollIds, countedSize, turnoutPct, problem } = await noticeRoll(pool, d, rec);
  if (problem) return { ok: false, why: problem };
  const roll = rollIds.map((userId) => ({ userId }));
  if (roll.length === 0 || countedSize === 0) return { ok: false, why: "nobody who is not named on the offer can vote" };
  // The rule as the roll stands at this moment, in the people the count uses, so the words say what the vote then counts.
  const { title, doc } = noticeWords({ ...w, ruleSentence: noticeRuleSentence(countedSize, turnoutPct) });
  // K52 point 5: governance read again right before the vote opens (it may have closed to members while the roll was
  // read), and the notice: one that ended meanwhile opens no vote.
  if (!membersCanVote(d.governanceLifecycle())) return { ok: false, why: "voting is not open to members in this village" };
  const still = await noticeById(pool, n.id);
  if (!still || still.state !== "open") return { ok: false, why: "the notice ended", ended: still ?? n };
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
  const bell: OpenBell = { stewardFirst: w.stewardFirst ?? "a steward", campaignTitle: oneLineTitle(w.campaignTitle), voteDays: NOTICE_RULES.voteDays, roll: roll.map((e) => e.userId) };
  if (!opened.ok) {
    if (opened.alreadyOpen) return { ok: true, ballot: { id: opened.alreadyOpen.id }, closesAt: new Date(opened.alreadyOpen.closesAt), bell };
    return { ok: false, why: opened.error };
  }
  return { ok: true, ballot: opened.ballot, closesAt: new Date(opened.ballot.closesAt), bell };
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
  const live = await currentNotice(conn, input.rec.offer.id, now);
  // K51 point 2: a stop on this person, on this offer, or on anybody this offer names.
  const stopped = await stopCovering(conn, input.campaign.id, input.rec, input.by);
  if (stopped) return { ok: false, code: "NOTICE_STOPPED", notice: stopped };
  // A press no notice could cover (declining, a clear, a value above the person's figure or one needing a second key,
  // waitlisting, an add-on's value or answer) is somebody else's, with or without a notice: it never points to the panel.
  if (!noticeCovers(live?.lotId ?? lotOf(input.act), input.act)) return { ok: false, code: "NOTICE_NOT_COVERED", notice: live };
  if (!live) {
    // K51 point 1: an ended notice whose vote still counts holds the press, as a running one does: no fresh notice opens.
    const counting = await voteStillCounting(conn, input.campaign.id, input.rec.offer.id, input.by);
    return counting ? { ok: false, code: "NOTICE_RUNNING", notice: counting } : { ok: false, code: "NOTICE_NEEDED", notice: null };
  }
  if (live.state === "open") return { ok: false, code: "NOTICE_RUNNING", notice: live };
  if (noticeFingerprint(input.campaign, input.rec, live.lotId) !== live.fingerprint) {
    // A passed notice: its vote is over, so ending it here tells nobody anything new.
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
 * A notice that ends on its own (its offer changed or ended, a decline, the campaign closing, governance closed to
 * members). K51 point 1: ending it takes back the permission only. Its vote runs its full days and still counts, and a
 * carried one stops the person; while it runs the roll is told once that nothing goes ahead on the notice now.
 */
export async function endNoticeAndTell(pool: Pool, d: StopVoteDeps | undefined, n: NoticeRow, reason: NoticeEndReason, now: Date): Promise<boolean> {
  const voteRuns = n.state === "open" && !n.test;
  if (!(await endNotice(pool, n.id, reason, now))) return false;
  if (voteRuns && d) {
    const ballotId = n.ballotId ?? (await openBallotFor(pool, CROWDPOOL_NOTICE, noticeBallotRef(n)))?.id ?? null;
    if (ballotId) await tellNoticeEnded(d, { id: ballotId });
  }
  return true;
}

/** What the roll's bell says when a stop vote opens (K49 point 13), handed back so it rings after the vote's id is stored. */
type OpenBell = { stewardFirst: string; campaignTitle: string; voteDays: number; roll: string[] };

/** The roll's one bell when a stop vote opens, rung once the vote's id is on the notice (K52 point 5). */
async function tellVoteOpened(d: StopVoteDeps, vote: { id: string }, bell: OpenBell): Promise<void> {
  const { stewardFirst, campaignTitle, voteDays } = bell;
  await d.notifyRoll(vote, {
    type: "ballot_opened",
    title: `Stop ${stewardFirst} from answering their own offer?`,
    body: `"${campaignTitle}": the vote runs ${voteDays} days, and more yes than no stops it.`,
    keySuffix: "open",
    words: { key: "roll.crowdpoolNotice", params: { stewardFirst, campaignTitle, voteDays } },
    roll: bell.roll,
  });
}

/** The roll's one bell when a notice ends while its vote runs; keyed by the vote, so whoever rings it first rings it. */
async function tellNoticeEnded(d: StopVoteDeps, vote: { id: string }): Promise<void> {
  await d.notifyRoll(vote, {
    type: "governance",
    title: "A crowdpool notice ended before its vote closed",
    body: "Nothing goes ahead on it now, and the vote still counts.",
    keySuffix: "ended",
    words: { key: "roll.crowdpoolNoticeEnded", params: {} },
  });
}

/** K49 point 8, on the switch itself: governance closed to members ends every notice whose vote still runs. */
export async function endNoticesIfVotingClosed(pool: Pool, d: StopVoteDeps, now: Date = new Date()): Promise<number> {
  if (membersCanVote(d.governanceLifecycle())) return 0;
  let ended = 0;
  for (const n of await runningNotices(pool)) if (!n.test && (await endNoticeAndTell(pool, d, n, "vote-unlanded", now))) ended++;
  return ended;
}

/**
 * What the stop vote's close does (server/index.ts's closer table). Every move is one guarded update on the notice, so
 * a close run twice does nothing the second time (`AT_CLOSE_RETRY_SAFE_SUBJECTS`). The notice is found by the vote's own
 * reference, whether or not it stored the ballot (K51 point 1: a crash between the two loses nothing).
 *   carried            the person is stopped, for good in that campaign, whatever state the notice is in and whatever
 *                      governance is set to (K51 point 1);
 *   failed, no quorum  the outcome is kept, and a running notice passes (`noticeDue`); one already ended stays ended;
 *   governance closed to members at a close that did not carry: a running notice ends (`vote-unlanded`);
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
    // The vote's own reference names the notice; one that stored another vote is not this vote's.
    return n && noticeBallotRef(n) === b.subjectRef && (n.ballotId === null || n.ballotId === b.id) ? n : null;
  };
  return {
    settle: async (b, outcome) => {
      const n = await own(b);
      if (!n) return { applied: [], held: "no notice names this vote", proposerTold: null };
      await recordNoticeVote(deps().pool, n.id, b.id, outcome);
      if (outcome === "passed") return { applied: [], held: null, proposerTold: null };
      if (!votingOpen() && n.state === "open") {
        await endNotice(deps().pool, n.id, "vote-unlanded", now());
        return { applied: [`${CROWDPOOL_NOTICE}:${n.id}:unlanded`], held: null, proposerTold: null };
      }
      return { applied: [`${CROWDPOOL_NOTICE}:${n.id}:not-stopped`], held: null, proposerTold: null };
    },
    execute: async (b) => {
      const n = await own(b);
      const stopped = n !== null && (await stopNotice(deps().pool, n.id, b.id, now()));
      return { applied: stopped ? [`${CROWDPOOL_NOTICE}:${n!.id}:stopped`] : [], held: stopped ? null : "no notice names this vote, or it was stopped already", proposerTold: null };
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
