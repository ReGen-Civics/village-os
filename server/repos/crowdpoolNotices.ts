/**
 * THE CROWDPOOL'S MEMBER NOTICES (K14; crowdpool lane ENGINE): the table `crowdpool_notices` (0474).
 *
 * The rules are shared/crowdpoolNotice.ts. Every change of state here is ONE compare-and-set update, so a press that
 * retries, two presses at once, a ballot's closer run twice and the read that passes a notice all agree on one answer:
 * a notice passes once, is stopped once, and goes ahead once (`claimNotice`).
 */
import crypto from "node:crypto";
import type { RowDataPacket, ResultSetHeader } from "mysql2/promise";
import {
  NOTICE_DAYS,
  noticeActKey,
  noticeFactsText,
  type CrowdpoolNoticeView,
  type NoticeAct,
  type NoticeAsk,
  type NoticeEndReason,
  type NoticeState,
  type NoticeVoteOutcome,
} from "../../shared/crowdpoolNotice";
import { newCrowdpoolId, type CampaignRecord, type Db } from "./crowdpool";
import type { OfferRecord } from "./crowdpoolOffers";

export interface NoticeRow {
  id: string;
  campaignId: string;
  offerId: string;
  act: NoticeAct;
  actKey: string;
  fingerprint: string;
  openedBy: string;
  openedAt: Date;
  endsAt: Date;
  ballotId: string | null;
  voteOutcome: NoticeVoteOutcome | null;
  state: NoticeState;
  stateAt: Date | null;
  endReason: NoticeEndReason | null;
  test: boolean;
}

const dateOf = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v).replace(" ", "T") + (String(v).includes("Z") ? "" : "Z")));
const SELECT =
  "SELECT `id`, `campaign_id`, `offer_id`, `act`, `act_key`, `fingerprint`, `opened_by`, `opened_at`, `ends_at`, `ballot_id`, `vote_outcome`, `state`, `state_at`, `end_reason`, `test` FROM `crowdpool_notices`";

function rowOf(r: RowDataPacket): NoticeRow {
  return {
    id: String(r.id),
    campaignId: String(r.campaign_id),
    offerId: String(r.offer_id),
    act: String(r.act) as NoticeAct,
    actKey: String(r.act_key),
    fingerprint: String(r.fingerprint),
    openedBy: String(r.opened_by),
    openedAt: dateOf(r.opened_at),
    endsAt: dateOf(r.ends_at),
    ballotId: r.ballot_id === null || r.ballot_id === undefined ? null : String(r.ballot_id),
    voteOutcome: r.vote_outcome === null || r.vote_outcome === undefined ? null : (String(r.vote_outcome) as NoticeVoteOutcome),
    state: String(r.state) as NoticeState,
    stateAt: r.state_at === null || r.state_at === undefined ? null : dateOf(r.state_at),
    endReason: r.end_reason === null || r.end_reason === undefined ? null : (String(r.end_reason) as NoticeEndReason),
    test: Number(r.test) === 1,
  };
}

/** The notice as the steward's read and the room carry it. */
export function noticeView(n: NoticeRow): CrowdpoolNoticeView {
  const colon = n.actKey.indexOf(":");
  let params: Record<string, unknown> = {};
  try {
    params = JSON.parse(n.actKey.slice(colon + 1)) as Record<string, unknown>;
  } catch {
    params = {};
  }
  return {
    id: n.id,
    act: n.act,
    params,
    state: n.state,
    opensAt: n.openedAt.toISOString(),
    endsAt: n.endsAt.toISOString(),
    stoppedAt: n.state === "stopped" && n.stateAt ? n.stateAt.toISOString() : null,
    endedAt: n.state === "ended" && n.stateAt ? n.stateAt.toISOString() : null,
    endReason: n.endReason,
    actedAt: n.state === "acted" && n.stateAt ? n.stateAt.toISOString() : null,
    ballotId: n.ballotId,
    test: n.test,
  };
}

/** The offer as the village was told about it: its campaign's status, its state and what its person stated. */
export function noticeFingerprint(campaign: Pick<CampaignRecord, "status">, rec: OfferRecord): string {
  const place = rec.offer.place as unknown as Record<string, unknown>;
  // A lot a steward assigns is the steward's, never the person's: it is not in what the village was told.
  const personPlace = place && typeof place === "object" ? Object.fromEntries(Object.entries(place).filter(([k]) => k !== "assignedLotId")) : place;
  const text = noticeFactsText({
    campaignStatus: String(campaign.status),
    state: rec.offer.state,
    seatKind: String(rec.offer.seatKind),
    place: personPlace,
    holders: rec.holders.map((h) => ({ ref: h.ref, userId: h.userId ?? null, emailKey: h.emailKey ?? null })),
    parts: rec.offer.parts as unknown as ReadonlyArray<Record<string, unknown>>,
  });
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

/** The slot one act on one offer holds while its notice runs or has passed. */
export function liveKeyOf(offerId: string, actKey: string): string {
  return `${offerId}|${crypto.createHash("sha256").update(actKey, "utf8").digest("hex").slice(0, 48)}`;
}

/** The notice running or passed for this act on this offer, if any. */
export async function liveNotice(db: Db, offerId: string, ask: NoticeAsk): Promise<NoticeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`live_key\` = ? LIMIT 1`, [liveKeyOf(offerId, noticeActKey(ask))]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/** The newest notice ever opened for this act on this offer. */
export async function latestNotice(db: Db, offerId: string, ask: NoticeAsk): Promise<NoticeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`offer_id\` = ? AND \`act_key\` = ? ORDER BY \`opened_at\` DESC, \`id\` DESC LIMIT 1`, [offerId, noticeActKey(ask)]);
  return rows[0] ? rowOf(rows[0]) : null;
}

export async function noticeById(db: Db, id: string): Promise<NoticeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`id\` = ? LIMIT 1`, [id]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/** Every notice on an offer, newest first. */
export async function noticesOfOffer(db: Db, offerId: string, limit = 20): Promise<NoticeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE \`offer_id\` = ? ORDER BY \`opened_at\` DESC, \`id\` DESC LIMIT ?`, [offerId, limit]);
  return rows.map(rowOf);
}

/**
 * Opens a notice for one act on one offer, running `NOTICE_DAYS` from `now` (the stop vote's close replaces it when a
 * vote opens). Two presses at once open ONE: the second finds the slot taken and answers the notice that holds it.
 */
export async function openNotice(
  db: Db,
  n: { campaignId: string; offerId: string; ask: NoticeAsk; fingerprint: string; by: string; test: boolean },
  now: Date,
): Promise<{ notice: NoticeRow; opened: boolean }> {
  const id = newCrowdpoolId("cn");
  const actKey = noticeActKey(n.ask);
  const endsAt = new Date(now.getTime() + NOTICE_DAYS * 24 * 60 * 60 * 1000);
  try {
    await db.query(
      "INSERT INTO `crowdpool_notices` (`id`, `campaign_id`, `offer_id`, `act`, `act_key`, `live_key`, `fingerprint`, `opened_by`, `opened_at`, `ends_at`, `ballot_id`, `vote_outcome`, `state`, `state_at`, `end_reason`, `test`) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'open', ?, NULL, ?)",
      [id, n.campaignId, n.offerId, n.ask.act, actKey, liveKeyOf(n.offerId, actKey), n.fingerprint, n.by.slice(0, 64), now, endsAt, now, n.test ? 1 : 0],
    );
  } catch (e: any) {
    if (e?.code !== "ER_DUP_ENTRY") throw e;
    const held = await liveNotice(db, n.offerId, n.ask);
    if (held) return { notice: held, opened: false };
    throw e;
  }
  return { notice: (await noticeById(db, id))!, opened: true };
}

/** The stop vote that opened for a notice, and the notice then ends when the vote closes. */
export async function setNoticeBallot(db: Db, id: string, ballotId: string, endsAt: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_notices` SET `ballot_id` = ?, `ends_at` = ? WHERE `id` = ? AND `ballot_id` IS NULL AND `state` = 'open'", [ballotId, endsAt, id]);
  return r.affectedRows > 0;
}

/** The stop vote closed: what it decided, kept once, from its own ballot only. */
export async function recordNoticeVote(db: Db, id: string, ballotId: string, outcome: NoticeVoteOutcome): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_notices` SET `vote_outcome` = ? WHERE `id` = ? AND `ballot_id` = ? AND `vote_outcome` IS NULL", [outcome, id, ballotId]);
  return r.affectedRows > 0;
}

/** The village voted to stop it: only a running notice, only by its own vote. */
export async function stopNotice(db: Db, id: string, ballotId: string, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'stopped', `state_at` = ?, `vote_outcome` = 'passed', `live_key` = `id` WHERE `id` = ? AND `ballot_id` = ? AND `state` = 'open'",
    [now, id, ballotId],
  );
  return r.affectedRows > 0;
}

/** Ends a running or passed notice without its act. */
export async function endNotice(db: Db, id: string, reason: NoticeEndReason, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'ended', `state_at` = ?, `end_reason` = ?, `live_key` = `id` WHERE `id` = ? AND `state` IN ('open', 'passed')",
    [now, reason, id],
  );
  return r.affectedRows > 0;
}

/** Ends every running or passed notice on an offer (it changed, ended, or another holder can act). Answers how many. */
export async function endNoticesOfOffer(db: Db, offerId: string, reason: NoticeEndReason, now: Date): Promise<number> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'ended', `state_at` = ?, `end_reason` = ?, `live_key` = `id` WHERE `offer_id` = ? AND `state` IN ('open', 'passed')",
    [now, reason, offerId],
  );
  return r.affectedRows;
}

/** The same for every offer of a campaign. */
export async function endNoticesOfCampaign(db: Db, campaignId: string, reason: NoticeEndReason, now: Date): Promise<number> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'ended', `state_at` = ?, `end_reason` = ?, `live_key` = `id` WHERE `campaign_id` = ? AND `state` IN ('open', 'passed')",
    [now, reason, campaignId],
  );
  return r.affectedRows;
}

/**
 * Passes a running notice whose days are over and whose vote closed without stopping it (a TEST campaign's has none):
 * `noticePasses`, as one guarded update. A notice with no vote outside a TEST campaign never passes.
 */
export async function passNoticeIfDue(db: Db, id: string, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_notices` SET `state` = 'passed', `state_at` = ? WHERE `id` = ? AND `state` = 'open' AND `ends_at` <= ? " +
      "AND ((`ballot_id` IS NULL AND `test` = 1) OR (`ballot_id` IS NOT NULL AND `vote_outcome` IN ('failed', 'no_quorum')))",
    [now, id, now],
  );
  return r.affectedRows > 0;
}

/** A press goes ahead on a passed notice: once. The slot is freed as it is claimed. */
export async function claimNotice(db: Db, id: string, now: Date): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_notices` SET `state` = 'acted', `state_at` = ?, `live_key` = `id` WHERE `id` = ? AND `state` = 'passed'", [now, id]);
  return r.affectedRows > 0;
}

/**
 * The act the claim was for was refused by another rule (a lot taken, a value above the ceiling): the notice stands
 * passed again, for the same press once the reason has gone. False when a fresh notice took its slot meanwhile.
 */
export async function unclaimNotice(db: Db, n: Pick<NoticeRow, "id" | "offerId" | "actKey">): Promise<boolean> {
  try {
    const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_notices` SET `state` = 'passed', `live_key` = ? WHERE `id` = ? AND `state` = 'acted'", [liveKeyOf(n.offerId, n.actKey), n.id]);
    return r.affectedRows > 0;
  } catch (e: any) {
    if (e?.code === "ER_DUP_ENTRY") return false;
    throw e;
  }
}

/** K14: what a delivery's first-key notice names: its offer, and the part and day the vote's words read. */
export async function deliveryNoticeFacts(db: Db, deliveryId: string): Promise<{ offerId: string; kind: string; unit: string | null; dueOn: string } | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT d.`offer_id`, d.`due_on`, p.`kind`, p.`unit` FROM `crowdpool_deliveries` d JOIN `crowdpool_offer_parts` p ON p.`offer_id` = d.`offer_id` AND p.`id` = d.`part_id` WHERE d.`id` = ? LIMIT 1",
    [deliveryId],
  );
  const r = rows[0];
  if (!r) return null;
  const due = r.due_on instanceof Date ? r.due_on.toISOString().slice(0, 10) : String(r.due_on).slice(0, 10);
  return { offerId: String(r.offer_id), kind: String(r.kind), unit: r.unit === null || r.unit === undefined ? null : String(r.unit), dueOn: due };
}
