/**
 * THE READS ONE APPLICANT'S TIMELINE IS MADE OF (shared/applicantTimeline.ts). Every statement here only reads what
 * the review already records; nothing is written. Raw SQL only. Each read returns times and who, never a score, a level,
 * a reference's contact or notes, a note's words or a reason: the timeline says that something happened, not its content.
 */
import { formIdOf } from "../../shared/gateInbound";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

const at = (v: unknown): Date | null => (v == null ? null : new Date(v as string));

export interface InterviewRow {
  position: number;
  roleId: string;
  final: boolean;
  state: string;
  scorerUserId: string | null;
  openedAt: Date | null;
  bookedAt: Date | null;
  scoredAt: Date | null;
}

export async function interviewsFor(db: Db, ref: string): Promise<InterviewRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT position, interviewer_role_id, is_final, state, scorer_user_id, opened_at, booked_at, scored_at FROM application_interviews WHERE application_ref = ? ORDER BY position",
    [ref],
  );
  return rows.map((r) => ({ position: Number(r.position), roleId: String(r.interviewer_role_id), final: Number(r.is_final) === 1, state: String(r.state), scorerUserId: r.scorer_user_id ?? null, openedAt: at(r.opened_at), bookedAt: at(r.booked_at), scoredAt: at(r.scored_at) }));
}

/** When each reference was followed up and by whom. Never its name, contact or notes. */
export async function referenceFollowUpsFor(db: Db, ref: string): Promise<Array<{ by: string | null; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT notes_by, notes_at FROM application_references WHERE application_ref = ? AND notes_at IS NOT NULL ORDER BY notes_at", [ref]);
  return rows.map((r) => ({ by: r.notes_by ?? null, at: new Date(r.notes_at) }));
}

/** Who added a conversation note, to which conversation, and when. Never its words or file. */
export async function conversationNotesFor(db: Db, ref: string): Promise<Array<{ by: string; at: Date; position: number | null }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT n.author_user_id, n.created_at, i.position FROM application_conversation_notes n LEFT JOIN application_interviews i ON i.id = n.interview_id WHERE n.application_ref = ? ORDER BY n.created_at, n.id",
    [ref],
  );
  return rows.map((r) => ({ by: String(r.author_user_id), at: new Date(r.created_at), position: r.position == null ? null : Number(r.position) }));
}

/** Who stepped out of the review, and when. Never the reason. */
export async function recusalsFor(db: Db, ref: string): Promise<Array<{ by: string; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT user_id, stepped_out_at FROM application_recusals WHERE application_ref = ? ORDER BY stepped_out_at", [ref]);
  return rows.map((r) => ({ by: String(r.user_id), at: new Date(r.stepped_out_at) }));
}

/** The circle's answers to a proposal's consent ask: who and which way, when. Never the reason. */
export async function consentAnswersFor(db: Db, proposalId: string): Promise<Array<{ by: string; answer: string; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT user_id, answer, answered_at FROM role_proposal_asks WHERE proposal_id = ? AND answered_at IS NOT NULL ORDER BY answered_at", [proposalId]);
  return rows.map((r) => ({ by: String(r.user_id), answer: String(r.answer ?? ""), at: new Date(r.answered_at) }));
}

export async function invitationFor(db: Db, inviteId: string): Promise<{ by: string; madeAt: Date; usedAt: Date | null; usedBy: string | null } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT inviter_user_id, created_at, used_at, used_by_user_id FROM member_invites WHERE id = ? LIMIT 1", [inviteId]);
  const r = rows[0];
  return r ? { by: String(r.inviter_user_id), madeAt: new Date(r.created_at), usedAt: at(r.used_at), usedBy: r.used_by_user_id ?? null } : null;
}

/**
 * ONE PERSON'S STORY ACROSS BOTH DOORS (U9). An open proposal's invitation records the account that used it, and a
 * member's application names its candidate, so the two join on that account with no new column. These read only ids
 * and times.
 */
export async function memberApplicationsOf(db: Db, userId: string): Promise<Array<{ id: string; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, created_at FROM seat_applications WHERE candidate_user_id = ? ORDER BY created_at, id LIMIT 20", [userId]);
  return rows.map((r) => ({ id: String(r.id), at: new Date(r.created_at) }));
}

/** The open-door invitation an account arrived by: its id and when it was used, or null. */
export async function openInvitationUsedBy(db: Db, userId: string, prefix: string): Promise<{ inviteId: string; usedAt: Date } | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, used_at FROM member_invites WHERE used_by_user_id = ? AND used_at IS NOT NULL AND LEFT(id, ?) = ? ORDER BY used_at LIMIT 1",
    [userId, prefix.length, prefix],
  );
  const r = rows[0];
  return r ? { inviteId: String(r.id), usedAt: new Date(r.used_at) } : null;
}

/**
 * Every letter the post office recorded for this application, by its key (`open-proposal:<id>:...`; an
 * `op-` id is hex characters; a form's may hold `_`, so every character LIKE reads is escaped). Its key, status and time. Never its address or words.
 */
export async function lettersFor(db: Db, ref: string): Promise<Array<{ key: string; status: string; reason: string | null; at: Date }>> {
  // A form's card (`sub-`) has the letters people wrote to whoever sent it, under a prefix of its own (shared/formLetter.ts).
  if (!/^op-[0-9a-f]{20}$/.test(ref) && !formIdOf(ref)) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT idempotency_key, status, skip_reason, created_at FROM comms_messages WHERE idempotency_key LIKE ? ORDER BY created_at, id",
    [`${formIdOf(ref) ? "form" : "open-proposal"}:${ref.replace(/[\\%_]/g, "\\$&")}:%`],
  );
  return rows.map((r) => ({ key: String(r.idempotency_key), status: String(r.status), reason: r.skip_reason ?? null, at: new Date(r.created_at) }));
}

export async function votesFor(db: Db, ref: string): Promise<Array<{ by: string; vote: number; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT user_id, vote, updated_at FROM gate_card_votes WHERE application_ref = ? ORDER BY updated_at", [ref]);
  return rows.map((r) => ({ by: String(r.user_id), vote: Number(r.vote), at: new Date(r.updated_at) }));
}

export async function commentTimesFor(db: Db, ref: string): Promise<Array<{ by: string; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT author_user_id, created_at FROM gate_card_comments WHERE application_ref = ? ORDER BY created_at, id", [ref]);
  return rows.map((r) => ({ by: String(r.author_user_id), at: new Date(r.created_at) }));
}

/**
 * The acts a person approved from the guide's card on this application (server/lib/guideActs.ts, `markGuideHelp`): which
 * act, by whom and when, and the guide's name that day. The event's text is `<act kind>|<guide's name>` and nothing else.
 */
export async function guideHelpsFor(db: Db, ref: string): Promise<Array<{ by: string | null; act: string; guide: string | null; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT actor_user_id, text, at FROM health_events WHERE entity_type = 'application_guide_help' AND entity_ref = ? AND kind = 'applicant_guide_help' ORDER BY at, id",
    [ref],
  );
  return rows.map((r) => {
    const [act, guide] = String(r.text ?? "").split("|");
    return { by: r.actor_user_id == null ? null : String(r.actor_user_id), act: act ?? "", guide: guide ? guide : null, at: new Date(r.at) };
  });
}

/** A member's application's own times. */
export async function memberApplicationFor(db: Db, id: string): Promise<{ id: string; proposedBy: string; candidate: string; createdAt: Date; status: string; decidedAt: Date | null; adoptedRef: string | null; counterOffer: unknown } | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT proposed_by, candidate_user_id, created_at, status, decided_at, adopted_ref, JSON_EXTRACT(answers, '$.counterOffer') AS counter_offer FROM seat_applications WHERE id = ? LIMIT 1",
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  const co = typeof r.counter_offer === "string" ? (() => { try { return JSON.parse(r.counter_offer); } catch { return null; } })() : (r.counter_offer ?? null);
  return { id, proposedBy: String(r.proposed_by), candidate: String(r.candidate_user_id), createdAt: new Date(r.created_at), status: String(r.status), decidedAt: at(r.decided_at), adoptedRef: r.adopted_ref ?? null, counterOffer: co };
}

/**
 * The seats a member's application put its candidate in, and when each began (U8): adopted with a later start, a seat
 * is taken up on its first day, after the decision. The role's name and the time only.
 */
export async function seatsBegunFor(db: Db, applicationId: string): Promise<Array<{ role: string; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT r.name, a.started_at FROM org_role_assignments a JOIN org_roles r ON r.id = a.org_role_id WHERE a.application_id = ? ORDER BY a.started_at, a.id LIMIT 10",
    [applicationId],
  );
  return rows.map((r) => ({ role: String(r.name ?? ""), at: new Date(r.started_at) }));
}
