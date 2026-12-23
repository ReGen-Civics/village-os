/**
 * THE CROWDPOOL'S MEMBER NOTICE, AT WORK (K14; crowdpool lane ENGINE). The rules are shared/crowdpoolNotice.ts and the
 * table is server/repos/crowdpoolNotices.ts. This file holds the three moving parts:
 *
 *   `noticeGate`   what a press by a steward named on the offer gets when nobody else holds the power: it goes ahead on
 *                  a passed notice (once), or it waits on a running one, or it opens one with its stop vote.
 *   `openStopVote` the village vote on the existing ballot engine (subject `crowdpool_notice`), and the roll's notice.
 *   `crowdpoolNoticeCloser`  what the vote's close does to the notice: carried stops it; failed or too few votes stop
 *                  nothing, and the notice passes once its days are over; withdrawn or never landed ends it.
 *
 * The vote is in `NO_WINDOW_SUBJECTS` (shared/governanceKinds.ts): a carried stop lands at the close, and the steward
 * the notice is about never holds a window in which to veto the village's stop.
 */
import type { Pool } from "mysql2/promise";
import { CROWDPOOL_NOTICE, NOTICE_DAYS, type CrowdpoolNoticeView, type NoticeAsk } from "../../shared/crowdpoolNotice";
import { dialsForSubject, thresholdSettingsFrom } from "../../shared/ballotSubjects";
import type { SubjectCloser } from "./applyDue";
import type { RollNotice } from "./ballotNotices";
import type { BallotSetup } from "./ballotSetup";
import { openBallot } from "./ballots";
import { numberVar, stringVar } from "./variables";
import type { CampaignRecord } from "../repos/crowdpool";
import type { OfferRecord } from "../repos/crowdpoolOffers";
import {
  claimNotice,
  endNotice,
  latestNotice,
  liveNotice,
  noticeById,
  noticeFingerprint,
  noticeView,
  openNotice,
  passNoticeIfDue,
  recordNoticeVote,
  setNoticeBallot,
  stopNotice,
  unclaimNotice,
  type NoticeRow,
} from "../repos/crowdpoolNotices";

/** Who opens the stop vote: the system, so no person (the steward least of all) can call it off as its opener. */
export const NOTICE_OPENER = "sys:crowdpool-notice";

/** The village vote, wired in server/index.ts over the ballot engine. */
export interface StopVoteDeps {
  governanceOn(): boolean;
  ballotSetup(): Promise<BallotSetup>;
  notifyRoll(b: { id: string }, input: RollNotice): Promise<number>;
}

export interface NoticeDeps {
  pool: Pool;
  now(): Date;
  /** Absent: no notice opens outside a TEST campaign, and the act stays refused (fail closed). */
  stopVote?: StopVoteDeps;
}

/** What the stop vote says: whose act, which act, and what a vote does. */
export interface StopVoteWords {
  campaignTitle: string;
  /** The steward pressing, by name, or null when no name is known. */
  stewardName: string | null;
  /** The act in a sentence ("Agree the value of part g1 at 8,000.00 EUR."). */
  actWords: string;
}

/** The vote's title and the decision page's words. Members read these; a fact, then what each answer does. */
export function stopVoteDoc(w: StopVoteWords): { title: string; doc: string } {
  const who = w.stewardName ? w.stewardName : "A steward";
  return {
    title: `${w.campaignTitle}: stop a steward's act on their own offer`,
    doc: [
      `**What waits.** ${who} holds the power to answer offers in ${w.campaignTitle} and is named on this offer. Nobody else holds that power now, so the act below waits ${NOTICE_DAYS} days for the village.`,
      "",
      `**The act.** ${w.actWords}`,
      "",
      "**Your vote.** Yes stops the act: it does not go ahead while the offer stays as it is. No, or too few votes, lets it go ahead once the days are over.",
      "",
      "**What ends it sooner.** If the person changes the offer, the offer or the campaign ends, or somebody else takes up the power, the notice ends and the act does not go ahead.",
    ].join("\n"),
  };
}

/** The act in one sentence, for the vote. `detail` says what the offer's own words name (a part, a delivery). */
export function actSentence(ask: NoticeAsk, detail: { partLabel?: string | null; figure?: string | null; delivery?: string | null } = {}): string {
  switch (ask.act) {
    case "move":
      return ask.params.to === "shortlisted" && ask.params.lotId ? `Move the offer to shortlisted, on lot ${ask.params.lotId}.` : `Move the offer to ${ask.params.to}.`;
    case "lot":
      return ask.params.lotId ? `Assign lot ${ask.params.lotId} to the offer.` : "Clear the offer's lot.";
    case "agree": {
      const part = detail.partLabel ?? ask.params.partId;
      if (ask.params.addOn === "accepted") return `Accept the add-on ${part}.`;
      if (ask.params.addOn === "declined") return `Decline the add-on ${part}.`;
      if (ask.params.valueMinor === null) return `Clear the agreed value of ${part}.`;
      return `${ask.params.secondKey ? "Give the second key to" : "Agree"} the value of ${part} at ${detail.figure ?? String(ask.params.valueMinor)}.`;
    }
    case "offer-place":
      return "Offer the freed place to this offer, from the waitlist.";
    case "accept-all":
      return "Accept this offer, with every other shortlisted offer, through accept all.";
    case "delivery-confirm":
      return `Give the first key on the delivery ${detail.delivery ?? ask.params.deliveryId}.`;
  }
}

/** What a gated press gets. */
export type GateAnswer =
  | { go: true; noticeId: string | null; release(): Promise<void> }
  | { go: false; status: number; code: "NOTICE_RUNNING" | "NOTICE_STOPPED" | "NOTICE_ACTED" | "OWN_OFFER_NO_OTHER_HOLDER"; body: Record<string, unknown> };

/**
 * The view a read shows, without writing anything: a running notice whose days are over and whose vote did not stop it
 * reads as passed, and one for an offer that has changed since (`currentFingerprint`) reads as ended, as the next
 * press will end it.
 */
export function shownNotice(n: NoticeRow, now: Date, currentFingerprint?: string): CrowdpoolNoticeView {
  const v = noticeView(n);
  if ((n.state === "open" || n.state === "passed") && currentFingerprint !== undefined && n.fingerprint !== currentFingerprint) {
    return { ...v, state: "ended", endedAt: null, endReason: "offer-changed" };
  }
  const passes = n.state === "open" && now.getTime() >= n.endsAt.getTime() && (n.ballotId === null ? n.test : n.voteOutcome === "failed" || n.voteOutcome === "no_quorum");
  return passes ? { ...v, state: "passed" } : v;
}

/**
 * K6 and K14: a press by a steward named on the offer, when nobody else holds the power. The caller has checked every
 * other rule for this press; this decides whether it goes ahead now.
 *
 *   - A notice for exactly this act that has PASSED, on the offer as the village was told about it: claimed (once) and
 *     the press goes ahead. `release` puts it back if another rule then refuses the act.
 *   - One still RUNNING: the press waits (`NOTICE_RUNNING`).
 *   - The village STOPPED it, and the offer is as it was: refused (`NOTICE_STOPPED`). A changed offer may ask again.
 *   - Otherwise a fresh notice opens, with its stop vote (none for a TEST campaign): `NOTICE_RUNNING`, `opened: true`.
 *     No vote can open (voting off, no roll): nothing opens, `OWN_OFFER_NO_OTHER_HOLDER` with the reason.
 * A notice running for an offer that has changed since ends (`offer-changed`) before any of this.
 */
export async function noticeGate(
  deps: NoticeDeps,
  input: { campaign: CampaignRecord; rec: OfferRecord; ask: NoticeAsk; by: string; words: StopVoteWords },
): Promise<GateAnswer> {
  const { pool } = deps;
  const now = deps.now();
  const fingerprint = noticeFingerprint(input.campaign, input.rec);
  const offerId = input.rec.offer.id;
  let live = await liveNotice(pool, offerId, input.ask);
  if (live && live.fingerprint !== fingerprint) {
    await endNotice(pool, live.id, "offer-changed", now);
    live = null;
  }
  if (live) {
    if (live.state === "open" && (await passNoticeIfDue(pool, live.id, now))) live = (await noticeById(pool, live.id))!;
    if (live.state === "passed") {
      if (await claimNotice(pool, live.id, now)) {
        const claimed = live;
        return { go: true, noticeId: claimed.id, release: async () => void (await unclaimNotice(pool, claimed)) };
      }
      // Another press claimed it first: that press is the one that goes ahead.
      const after = await noticeById(pool, live.id);
      return { go: false, status: 409, code: "NOTICE_ACTED", body: { notice: after ? shownNotice(after, now) : null } };
    }
    return { go: false, status: 409, code: "NOTICE_RUNNING", body: { notice: shownNotice(live, now), opened: false } };
  }
  const latest = await latestNotice(pool, offerId, input.ask);
  if (latest && latest.state === "stopped" && latest.fingerprint === fingerprint) {
    return { go: false, status: 409, code: "NOTICE_STOPPED", body: { notice: shownNotice(latest, now) } };
  }
  const test = input.campaign.test === true;
  if (!test && !deps.stopVote) return refusedNotice("the village vote is not wired here");
  if (!test && deps.stopVote && !deps.stopVote.governanceOn()) return refusedNotice("voting is off in this village");
  const made = await openNotice(pool, { campaignId: input.campaign.id, offerId, ask: input.ask, fingerprint, by: input.by, test }, now);
  if (!made.opened) return { go: false, status: 409, code: "NOTICE_RUNNING", body: { notice: shownNotice(made.notice, now), opened: false } };
  if (test) return { go: false, status: 409, code: "NOTICE_RUNNING", body: { notice: shownNotice(made.notice, now), opened: true } };
  const vote = await openStopVote(pool, deps.stopVote!, made.notice.id, input.words);
  if (!vote.ok) {
    await endNotice(pool, made.notice.id, "no-vote", now);
    return refusedNotice(vote.why);
  }
  await setNoticeBallot(pool, made.notice.id, vote.ballotId, vote.closesAt);
  return { go: false, status: 409, code: "NOTICE_RUNNING", body: { notice: shownNotice((await noticeById(pool, made.notice.id))!, now), opened: true } };
}

function refusedNotice(why: string): GateAnswer {
  return {
    go: false,
    status: 409,
    code: "OWN_OFFER_NO_OTHER_HOLDER",
    body: { noticeRefused: why, votePath: { tier: "village", subject: "crowdpool.manage", where: "Admin, Store, Crowdpool room" } },
  };
}

/**
 * Opens the stop vote for one notice on the ballot engine, runs `NOTICE_DAYS`, and tells the roll. A missed quorum is
 * never asked again: too few votes is the village not stopping it.
 */
export async function openStopVote(pool: Pool, d: StopVoteDeps, noticeId: string, w: StopVoteWords): Promise<{ ok: true; ballotId: string; closesAt: Date } | { ok: false; why: string }> {
  const setup = await d.ballotSetup();
  if (setup.tokenProblem) return { ok: false, why: setup.tokenProblem };
  const dials = dialsForSubject(CROWDPOOL_NOTICE, setup.method, setup.dials, thresholdSettingsFrom((key) => Number(numberVar(key)), (key) => stringVar(key)));
  const { title, doc } = stopVoteDoc(w);
  const opened = await openBallot(pool, {
    subjectType: CROWDPOOL_NOTICE,
    subjectRef: noticeId,
    title,
    docMarkdown: doc,
    method: setup.method,
    weightMode: setup.snapshot.mode,
    weightToken: setup.snapshot.token ?? null,
    unityPct: dials.unityPct,
    quorumPct: dials.quorumPct,
    durationDays: NOTICE_DAYS,
    openedBy: NOTICE_OPENER,
    electorate: setup.electorate,
    timing: "at_acceptance",
    quorumFallback: false,
  });
  if (!opened.ok) {
    if (opened.alreadyOpen) return { ok: true, ballotId: opened.alreadyOpen.id, closesAt: new Date(opened.alreadyOpen.closesAt) };
    return { ok: false, why: opened.error };
  }
  const campaignTitle = w.campaignTitle;
  await d.notifyRoll(opened.ballot, {
    type: "ballot_opened",
    title: `${campaignTitle}: a steward's act on their own offer waits for the village`,
    body: "Nobody else holds the power to answer this offer, so the act waits seven days. A vote that carries stops it.",
    keySuffix: "open",
    words: { key: "roll.crowdpoolNotice", params: { campaignTitle } },
    roll: setup.electorate.map((e) => e.userId),
  });
  return { ok: true, ballotId: opened.ballot.id, closesAt: new Date(opened.ballot.closesAt) };
}

/**
 * What the stop vote's close does (server/index.ts's closer table). Every move is one guarded update on the notice,
 * so a close run twice does nothing the second time (`AT_CLOSE_RETRY_SAFE_SUBJECTS`).
 *   carried            the notice is stopped (`execute`, at the close: the subject has no window);
 *   failed, no quorum  the outcome is kept, and the notice passes once its days are over (`noticePasses`);
 *   withdrawn          the notice ends (`vote-withdrawn`);
 *   never landed       the notice ends (`vote-unlanded`). Fail closed: the act does not go ahead.
 */
export function crowdpoolNoticeCloser(deps: () => { pool: Pool; now?: () => Date }): SubjectCloser {
  const now = () => (deps().now ?? (() => new Date()))();
  return {
    settle: async (b, outcome) => {
      await recordNoticeVote(deps().pool, b.subjectRef, b.id, outcome);
      return { applied: outcome === "passed" ? [] : [`${CROWDPOOL_NOTICE}:${b.subjectRef}:not-stopped`], held: null, proposerTold: null };
    },
    execute: async (b) => {
      const stopped = await stopNotice(deps().pool, b.subjectRef, b.id, now());
      return { applied: stopped ? [`${CROWDPOOL_NOTICE}:${b.subjectRef}:stopped`] : [], held: stopped ? null : "the notice had already ended", proposerTold: null };
    },
    onWithdraw: async (b) => {
      const n = await noticeById(deps().pool, b.subjectRef);
      if (n && n.ballotId === b.id) await endNotice(deps().pool, n.id, "vote-withdrawn", now());
    },
    onUnlanded: async (b) => {
      const n = await noticeById(deps().pool, b.subjectRef);
      if (n && n.ballotId === b.id) await endNotice(deps().pool, n.id, "vote-unlanded", now());
    },
  };
}
