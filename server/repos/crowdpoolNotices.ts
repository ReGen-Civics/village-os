/**
 * THE CROWDPOOL'S MEMBER NOTICES (K49; crowdpool lane ENGINE): the table `crowdpool_notices` (0474).
 *
 * The rules are shared/crowdpoolNotice.ts. One live notice an offer (`live_key` is the offer's id while it runs or has
 * passed), and every change of state is ONE compare-and-set update, so two presses, a closer run twice and a read
 * that passes or expires a notice all agree. There is no claim: a passed notice covers its acts until it expires, and
 * each act checks it again in the transaction that writes (server/lib/crowdpoolNotice.ts, `noticeAllows`).
 */
import crypto from "node:crypto";
import type { RowDataPacket, ResultSetHeader } from "mysql2/promise";
import {
  NOTICE_RULES,
  noticeFactsText,
  type CrowdpoolNoticeView,
  type NoticeEndReason,
  type NoticeState,
} from "../../shared/crowdpoolNotice";
import { personKeyOf } from "../../shared/crowdpool";
import { newCrowdpoolId, type CampaignRecord, type Db } from "./crowdpool";
import type { OfferRecord } from "./crowdpoolOffers";

export type NoticeVoteOutcome = "passed" | "failed" | "no_quorum";

export interface NoticeRow {
  id: string;
  campaignId: string;
  offerId: string;
  /** The steward the notice is about: a stop is final for them in this campaign. */
  personKey: string;
  lotId: string | null;
  fingerprint: string;
  openedAt: Date;
  endsAt: Date;
  coversUntil: Date | null;
  ballotId: string | null;
  voteOutcome: NoticeVoteOutcome | null;
  state: NoticeState;
  stateAt: Date | null;
  endReason: NoticeEndReason | null;
  test: boolean;
}

const DAY = 24 * 60 * 60 * 1000;
const dateOf = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v).replace(" ", "T") + (String(v).includes("Z") ? "" : "Z")));
const dateOrNull = (v: unknown): Date | null => (v === null || v === undefined ? null : dateOf(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const SELECT =
  "SELECT `id`, `campaign_id`, `offer_id`, `person_key`, `lot_id`, `fingerprint`, `opened_at`, `ends_at`, `covers_until`, `ballot_id`, `vote_outcome`, `state`, `state_at`, `end_reason`, `test` FROM `crowdpool_notices`";

function rowOf(r: RowDataPacket): NoticeRow {
  return {
    id: String(r.id),
    campaignId: String(r.campaign_id),
    offerId: String(r.offer_id),
    personKey: String(r.person_key),
    lotId: strOrNull(r.lot_id),
    fingerprint: String(r.fingerprint),
    openedAt: dateOf(r.opened_at),
    endsAt: dateOf(r.ends_at),
    coversUntil: dateOrNull(r.covers_until),
    ballotId: strOrNull(r.ballot_id),
    voteOutcome: strOrNull(r.vote_outcome) as NoticeVoteOutcome | null,
    state: String(r.state) as NoticeState,
    stateAt: dateOrNull(r.state_at),
    endReason: strOrNull(r.end_reason) as NoticeEndReason | null,
    test: Number(r.test) === 1,
  };
}

/** Whether a running notice has passed at `now`: its days are over, and its vote closed without stopping it (a TEST campaign's has none). */
export function noticeDue(n: Pick<NoticeRow, "state" | "endsAt" | "ballotId" | "voteOutcome" | "test">, now: Date): boolean {
  if (n.state !== "open" || now.getTime() < n.endsAt.getTime()) return false;
  if (n.ballotId === null) return n.test;
  return n.voteOutcome === "failed" || n.voteOutcome === "no_quorum";
}

/** The notice as a read shows it, writing nothing: one due reads as passed, one past its cover as expired. */
export function noticeView(n: NoticeRow, now: Date): CrowdpoolNoticeView {
  let state: NoticeState = n.state;
  let coversUntil = n.coversUntil;
  if (noticeDue(n, now)) {
    state = "passed";
    coversUntil = new Date(n.endsAt.getTime() + NOTICE_RULES.coverDays * DAY);
  }
  if (state === "passed" && coversUntil && now.getTime() >= coversUntil.getTime()) state = "expired";
  return {
    id: n.id,
    state,
    lotId: n.lotId,
    opensAt: n.openedAt.toISOString(),
    endsAt: n.endsAt.toISOString(),
    coversUntil: coversUntil ? coversUntil.toISOString() : null,
    stoppedAt: n.state === "stopped" && n.stateAt ? n.stateAt.toISOString() : null,
    endedAt: n.state === "ended" && n.stateAt ? n.stateAt.toISOString() : null,
    endReason: n.endReason,
    ballotId: n.ballotId,
    voteStillCounts: voteStillCounts(n),
    test: n.test,
  };
}

/**
 * K51 point 1: a notice ended for its own reasons (the permission taken back) whose vote still runs, or has closed and is
 * not yet read: that vote still counts, and a carried one stops the person.
 */
export function voteStillCounts(n: Pick<NoticeRow, "state" | "ballotId" | "voteOutcome" | "test">): boolean {
  return n.state === "ended" && !n.test && n.ballotId !== null && n.voteOutcome === null;
}

/**
 * What the village was told about (K49 point 3): the offer as its person sent it, the campaign's token rate, the lot the
 * notice names (its label, place and price) and its category's minimum.
 */
export function noticeFingerprint(campaign: Pick<CampaignRecord, "settings" | "table">, rec: OfferRecord, lotId: string | null): string {
  const lot = lotId ? campaign.settings.lots.find((l) => l.id === lotId) ?? null : null;
  const place = rec.offer.place as unknown as Record<string, unknown>;
  const categoryId = lot?.categoryId ?? (typeof place?.categoryId === "string" ? place.categoryId : null);
  const category = categoryId ? campaign.settings.categories.find((c) => c.id === categoryId) ?? null : null;
  const text = noticeFactsText({
    seatKind: String(rec.offer.seatKind),
    place,
    holders: rec.holders.map((h) => ({ ref: h.ref, userId: h.userId ?? null, emailKey: h.emailKey ?? null })),
    parts: rec.offer.parts as unknown as ReadonlyArray<Record<string, unknown>>,
    rate: campaign.table.tokensPerUnit ?? null,
    lot: lot ? { id: lot.id, label: lot.label, place: lot.placeRef, minimumMinor: lot.minimumMinor } : lotId ? { id: lotId, label: null, place: null, minimumMinor: null } : null,
    categoryMinimumMinor: category?.minimumMinor ?? null,
  });
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

/** The notice running or passed on this offer, if any. */
export async function liveNoticeOfOffer(db: Db, offerId: string): Promise<NoticeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`live_key\` = ? LIMIT 1`, [offerId]);
  return rows[0] ? rowOf(rows[0]) : null;
}

export async function noticeById(db: Db, id: string): Promise<NoticeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`id\` = ? LIMIT 1`, [id]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/** Every notice on an offer, newest first. */
export async function noticesOfOffer(db: Db, offerId: string, limit = 10): Promise<NoticeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`offer_id\` = ? ORDER BY \`opened_at\` DESC, \`id\` DESC LIMIT ?`, [offerId, limit]);
  return rows.map(rowOf);
}

/** Every stop the village made in this campaign (K49 point 4 and K51 point 2: each one final, for its person and its offer). */
export async function stopsInCampaign(db: Db, campaignId: string): Promise<NoticeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`campaign_id\` = ? AND \`state\` = 'stopped' ORDER BY \`opened_at\` DESC`, [campaignId]);
  return rows.map(rowOf);
}

/**
 * K51 point 1: the notices on this offer, or about this steward in this campaign, whose vote may still count: running, or
 * ended while it ran, with no vote read yet; not a TEST campaign's (which has none), and not one whose vote never opened
 * (`no-vote`). The library asks the ballot engine about those that never stored their vote.
 */
export async function noticesWhoseVoteMayCount(db: Db, campaignId: string, offerId: string, personKey: string): Promise<NoticeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `${SELECT} WHERE \`campaign_id\` = ? AND (\`offer_id\` = ? OR \`person_key\` = ?) AND \`state\` IN ('open', 'ended') AND \`test\` = 0 AND \`vote_outcome\` IS NULL AND (\`end_reason\` IS NULL OR \`end_reason\` <> 'no-vote') ORDER BY \`opened_at\` DESC`,
    [campaignId, offerId, personKey.slice(0, 64)],
  );
  return rows.map(rowOf);
}

/** Every notice running or passed in a campaign (a campaign that closes ends them: the review's L2). */
export async function liveNoticesOfCampaign(db: Db, campaignId: string): Promise<NoticeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`campaign_id\` = ? AND \`state\` IN ('open', 'passed') ORDER BY \`opened_at\``, [campaignId]);
  return rows.map(rowOf);
}

/** Every notice whose vote still runs (the governance switch ends them, K49 point 8). */
export async function runningNotices(db: Db): Promise<NoticeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`state\` = 'open' ORDER BY \`opened_at\``, []);
  return rows.map(rowOf);
}

/**
 * Opens a notice on an offer, its vote running `voteDays` from `now` (the stop vote's close replaces it when the vote
 * opens). Two presses at once open ONE: the second finds the offer's slot taken and answers the notice that holds it.
 */
export async function openNotice(
  db: Db,
  n: { campaignId: string; offerId: string; personKey: string; lotId: string | null; fingerprint: string; test: boolean },
  now: Date,
): Promise<{ notice: NoticeRow; opened: boolean }> {
  const id = newCrowdpoolId("cn");
  const endsAt = new Date(now.getTime() + NOTICE_RULES.voteDays * DAY);
  try {
    await db.query(
      "INSERT INTO `crowdpool_notices` (`id`, `campaign_id`, `offer_id`, `person_key`, `lot_id`, `live_key`, `fingerprint`, `opened_at`, `ends_at`, `covers_until`, `ballot_id`, `vote_outcome`, `state`, `state_at`, `end_reason`, `test`) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 'open', ?, NULL, ?)",
      [id, n.campaignId, n.offerId, n.personKey.slice(0, 64), n.lotId, n.offerId, n.fingerprint, now, endsAt, now, n.test ? 1 : 0],
    );
  } catch (e: any) {
    if (e?.code !== "ER_DUP_ENTRY") throw e;
    const held = await liveNoticeOfOffer(db, n.offerId);
    if (held) return { notice: held, opened: false };
    throw e;
  }
  return { notice: (await noticeById(db, id))!, opened: true };
}

/** The stop vote that opened for a notice; the notice's vote then ends when the ballot closes. */
export async function setNoticeBallot(db: Db, id: string, ballotId: string, endsAt: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_notices` SET `ballot_id` = ?, `ends_at` = ? WHERE `id` = ? AND `ballot_id` IS NULL AND `state` = 'open'", [ballotId, endsAt, id]);
  return r.affectedRows > 0;
}

/**
 * K52 point 5: a notice that ended while its vote was opening keeps that vote's id, so the vote is found and counted from
 * the notice as from its own reference (K51 point 1). Never over another vote's id, never on a notice that failed.
 */
export async function adoptNoticeBallot(db: Db, id: string, ballotId: string): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_notices` SET `ballot_id` = ? WHERE `id` = ? AND `ballot_id` IS NULL AND `state` IN ('ended', 'stopped')", [ballotId, id]);
  return r.affectedRows > 0;
}

/**
 * The stop vote closed: what it decided, kept once, from its own ballot only. K51 point 1: a notice that never stored its
 * vote (a crash between the vote's opening and the notice's write) takes the ballot its own reference names.
 */
export async function recordNoticeVote(db: Db, id: string, ballotId: string, outcome: NoticeVoteOutcome): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `vote_outcome` = ?, `ballot_id` = COALESCE(`ballot_id`, ?) WHERE `id` = ? AND (`ballot_id` = ? OR `ballot_id` IS NULL) AND `vote_outcome` IS NULL",
    [outcome, ballotId, id, ballotId],
  );
  return r.affectedRows > 0;
}

/**
 * The village voted to stop it, by its own vote only. K51 point 1: whatever state the notice is in (running, or ended by a
 * save, a resend, a decline, a campaign closing or a governance switch), unless its vote was already read as not carried.
 */
export async function stopNotice(db: Db, id: string, ballotId: string, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'stopped', `state_at` = ?, `vote_outcome` = 'passed', `ballot_id` = COALESCE(`ballot_id`, ?), `live_key` = `id` " +
      "WHERE `id` = ? AND (`ballot_id` = ? OR `ballot_id` IS NULL) AND `state` <> 'stopped' AND (`vote_outcome` IS NULL OR `vote_outcome` = 'passed')",
    [now, ballotId, id, ballotId],
  );
  return r.affectedRows > 0;
}

/** Ends a running or passed notice without a stop, and frees the offer's slot. */
export async function endNotice(db: Db, id: string, reason: NoticeEndReason, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'ended', `state_at` = ?, `end_reason` = ?, `live_key` = `id` WHERE `id` = ? AND `state` IN ('open', 'passed')",
    [now, reason, id],
  );
  return r.affectedRows > 0;
}

/** Passes a running notice that is due (`noticeDue`), as one guarded update; it then covers its acts for `coverDays` from its vote's close. */
export async function passNoticeIfDue(db: Db, n: Pick<NoticeRow, "id" | "endsAt">, now: Date): Promise<boolean> {
  const coversUntil = new Date(n.endsAt.getTime() + NOTICE_RULES.coverDays * DAY);
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'passed', `state_at` = ?, `covers_until` = ? WHERE `id` = ? AND `state` = 'open' AND `ends_at` <= ? " +
      "AND ((`ballot_id` IS NULL AND `test` = 1) OR (`ballot_id` IS NOT NULL AND `vote_outcome` IN ('failed', 'no_quorum')))",
    [now, coversUntil, n.id, now],
  );
  return r.affectedRows > 0;
}

/** A passed notice past its cover expires, and frees the offer's slot. */
export async function expireNoticeIfDue(db: Db, id: string, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'expired', `state_at` = ?, `live_key` = `id` WHERE `id` = ? AND `state` = 'passed' AND `covers_until` <= ?",
    [now, id, now],
  );
  return r.affectedRows > 0;
}

/**
 * K49 point 6: each voter's address as the person it names (K26, `personKeyOf`), so the roll leaves out everyone the
 * offer names by address as well as by account.
 */
export async function userEmailKeys(db: Db, userIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (userIds.length === 0) return out;
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id`, `email` FROM `users` WHERE `id` IN (?)", [Array.from(userIds)]);
  for (const r of rows) {
    const key = personKeyOf(r.email === null || r.email === undefined ? null : String(r.email));
    if (key) out.set(String(r.id), key);
  }
  return out;
}
