/**
 * `consent_proposals`, `consent_asks` and `consent_events` (0452).
 *
 * Every statement circle consent runs lives here, so the tables' readers and
 * writers stay enumerable: the acts (server/lib/circleConsent.ts) and the
 * erasure step call these and hold no SQL of their own. The contract is
 * shared/circleConsent.ts.
 *
 * Instants are written from Node's clock and read back with UNIX_TIMESTAMP, so
 * the database's own zone never moves one. Raw SQL only, never `dbCollection`.
 */
import { randomBytes } from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import {
  CLEAR_YES_KINDS,
  CONSENT_ANSWERS,
  PROPOSAL_STATUSES,
  ROUND_OUTCOMES,
  type ClearYesKind,
  type ConsentAnswer,
  type EventKind,
  type ProposalStatus,
  type RoundOutcome,
} from "../../shared/circleConsent";

type Db = Pool | PoolConnection;

const fromSeconds = (v: unknown): Date | null => (v === null || v === undefined ? null : new Date(Number(v) * 1000));

export interface StoredConsentProposal {
  id: string;
  circleId: string;
  proposerUserId: string | null;
  proposerRoleId: string | null;
  title: string;
  what: string;
  why: string | null;
  changes: string | null;
  clearYes: ClearYesKind[];
  highPriority: boolean;
  round: number;
  status: ProposalStatus;
  windowStartedAt: Date;
  windowHours: number;
  pausedSince: Date | null;
  pausedSeconds: number;
  outcome: RoundOutcome | null;
  outcomeAt: Date | null;
  yesCount: number;
  silenceCount: number;
  decidedWords: string | null;
  trial: boolean;
  agendaLibraryId: number | null;
  createdAt: Date;
}

const PROPOSAL_COLUMNS =
  "id, circle_id, proposer_user_id, proposer_role_id, title, what_text, why_text, changes_text, clear_yes, is_high_priority, round, status, " +
  "UNIX_TIMESTAMP(window_started_at) AS started_s, window_hours, UNIX_TIMESTAMP(paused_since) AS paused_s, paused_seconds, outcome, " +
  "UNIX_TIMESTAMP(outcome_at) AS outcome_s, yes_count, silence_count, decided_words, trial, agenda_library_id, UNIX_TIMESTAMP(created_at) AS created_s";

function clearYesOf(v: unknown): ClearYesKind[] {
  let raw: unknown = v;
  if (typeof v === "string") {
    try {
      raw = JSON.parse(v);
    } catch {
      raw = [];
    }
  }
  return Array.isArray(raw) ? (raw.filter((k) => (CLEAR_YES_KINDS as readonly unknown[]).includes(k)) as ClearYesKind[]) : [];
}

function oneOf<T extends string>(list: readonly T[], v: unknown, fallback: T): T {
  return (list as readonly unknown[]).includes(v) ? (v as T) : fallback;
}

function toProposal(r: any): StoredConsentProposal {
  return {
    id: String(r.id),
    circleId: String(r.circle_id),
    proposerUserId: r.proposer_user_id == null ? null : String(r.proposer_user_id),
    proposerRoleId: r.proposer_role_id == null ? null : String(r.proposer_role_id),
    title: String(r.title ?? ""),
    what: String(r.what_text ?? ""),
    why: r.why_text ?? null,
    changes: r.changes_text ?? null,
    clearYes: clearYesOf(r.clear_yes),
    highPriority: !!Number(r.is_high_priority ?? 0),
    round: Number(r.round ?? 1),
    status: oneOf(PROPOSAL_STATUSES, r.status, "open"),
    windowStartedAt: fromSeconds(r.started_s) as Date,
    windowHours: Number(r.window_hours ?? 48),
    pausedSince: fromSeconds(r.paused_s),
    pausedSeconds: Number(r.paused_seconds ?? 0),
    outcome: r.outcome == null ? null : oneOf(ROUND_OUTCOMES, r.outcome, "lapsed"),
    outcomeAt: fromSeconds(r.outcome_s),
    yesCount: Number(r.yes_count ?? 0),
    silenceCount: Number(r.silence_count ?? 0),
    decidedWords: r.decided_words ?? null,
    trial: !!Number(r.trial ?? 1),
    agendaLibraryId: r.agenda_library_id == null ? null : Number(r.agenda_library_id),
    createdAt: fromSeconds(r.created_s) as Date,
  };
}

export async function insertProposal(
  db: Db,
  p: {
    id: string; circleId: string; proposerUserId: string; proposerRoleId: string; title: string; what: string; why: string | null;
    changes: string | null; clearYes: ClearYesKind[]; highPriority: boolean; windowHours: number; trial: boolean; now: Date;
  },
): Promise<void> {
  await db.query(
    "INSERT INTO consent_proposals (id, circle_id, proposer_user_id, proposer_role_id, title, what_text, why_text, changes_text, clear_yes, is_high_priority, round, status, " +
      "window_started_at, window_hours, paused_since, paused_seconds, trial, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,'open',?,?,NULL,0,?,?,?)",
    [p.id, p.circleId, p.proposerUserId, p.proposerRoleId, p.title, p.what, p.why, p.changes, JSON.stringify(p.clearYes), p.highPriority ? 1 : 0, p.now, p.windowHours, p.trial ? 1 : 0, p.now, p.now],
  );
}

export async function readProposal(db: Db, id: string, lock = false): Promise<StoredConsentProposal | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${PROPOSAL_COLUMNS} FROM consent_proposals WHERE id = ?${lock ? " FOR UPDATE" : ""}`, [id]);
  return rows[0] ? toProposal(rows[0]) : null;
}

/** Proposals the board shows: every open one, and the most recent settled ones. */
export async function boardProposals(db: Db, settledLimit = 30): Promise<StoredConsentProposal[]> {
  const [open] = await db.query<RowDataPacket[]>(
    `SELECT ${PROPOSAL_COLUMNS} FROM consent_proposals WHERE status IN ('open','objected','lapsed') ORDER BY created_at DESC LIMIT 200`,
  );
  const [done] = await db.query<RowDataPacket[]>(
    `SELECT ${PROPOSAL_COLUMNS} FROM consent_proposals WHERE status IN ('consented','withdrawn') ORDER BY outcome_at DESC LIMIT ?`,
    [settledLimit],
  );
  return [...open, ...done].map(toProposal);
}

/** A circle's rounds that closed with an outcome its decision log carries, newest first. */
export async function settledInCircle(db: Db, circleId: string, limit = 50): Promise<StoredConsentProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${PROPOSAL_COLUMNS} FROM consent_proposals WHERE circle_id = ? AND outcome IN ('consented','withdrawn','objected','lapsed') AND outcome_at IS NOT NULL AND decided_words IS NOT NULL ORDER BY outcome_at DESC LIMIT ?`,
    [circleId, Math.max(1, Math.min(200, limit))],
  );
  return rows.map(toProposal);
}

/** Every proposal whose round is open, for the sweep. */
export async function openRounds(db: Db): Promise<StoredConsentProposal[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${PROPOSAL_COLUMNS} FROM consent_proposals WHERE status = 'open' ORDER BY created_at`);
  return rows.map(toProposal);
}

export async function proposalsByIds(db: Db, ids: readonly string[]): Promise<StoredConsentProposal[]> {
  if (!ids.length) return [];
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${PROPOSAL_COLUMNS} FROM consent_proposals WHERE id IN (?)`, [[...ids]]);
  return rows.map(toProposal);
}

// ── Asks ────────────────────────────────────────────────────────────────────

export interface StoredConsentAsk {
  proposalId: string;
  round: number;
  userId: string;
  roleId: string | null;
  notificationId: string | null;
  reachedAt: Date | null;
  answer: ConsentAnswer | null;
  comment: string | null;
  answeredAt: Date | null;
  byAgent: boolean;
  callHeldAt: Date | null;
}

const ASK_COLUMNS =
  "proposal_id, round, user_id, role_id, notification_id, UNIX_TIMESTAMP(reached_at) AS reached_s, answer, comment, " +
  "UNIX_TIMESTAMP(answered_at) AS answered_s, by_agent, UNIX_TIMESTAMP(call_held_at) AS held_s";

function toAsk(r: any): StoredConsentAsk {
  return {
    proposalId: String(r.proposal_id),
    round: Number(r.round),
    userId: String(r.user_id),
    roleId: r.role_id == null ? null : String(r.role_id),
    notificationId: r.notification_id == null ? null : String(r.notification_id),
    reachedAt: fromSeconds(r.reached_s),
    answer: r.answer == null ? null : oneOf(CONSENT_ANSWERS, r.answer, "consent"),
    comment: r.comment ?? null,
    answeredAt: fromSeconds(r.answered_s),
    byAgent: !!Number(r.by_agent ?? 0),
    callHeldAt: fromSeconds(r.held_s),
  };
}

export async function insertAsks(db: Db, rows: ReadonlyArray<{ proposalId: string; round: number; userId: string; roleId: string | null }>): Promise<void> {
  if (!rows.length) return;
  await db.query(
    `INSERT IGNORE INTO consent_asks (proposal_id, round, user_id, role_id) VALUES ${rows.map(() => "(?,?,?,?)").join(",")}`,
    rows.flatMap((r) => [r.proposalId, r.round, r.userId, r.roleId]),
  );
}

export async function asksOf(db: Db, proposalId: string, round: number): Promise<StoredConsentAsk[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${ASK_COLUMNS} FROM consent_asks WHERE proposal_id = ? AND round = ? ORDER BY user_id`, [proposalId, round]);
  return rows.map(toAsk);
}

/** The current round's asks of many proposals at once, by proposal id. */
export async function currentAsks(db: Db, proposals: ReadonlyArray<{ id: string; round: number }>): Promise<Map<string, StoredConsentAsk[]>> {
  const out = new Map<string, StoredConsentAsk[]>();
  if (!proposals.length) return out;
  const pairs = proposals.map(() => "(proposal_id = ? AND round = ?)").join(" OR ");
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${ASK_COLUMNS} FROM consent_asks WHERE ${pairs} ORDER BY user_id`, proposals.flatMap((p) => [p.id, p.round]));
  for (const r of rows) {
    const a = toAsk(r);
    const list = out.get(a.proposalId) ?? [];
    list.push(a);
    out.set(a.proposalId, list);
  }
  return out;
}

/** The proposals whose current round asked this person, any answer. */
export async function proposalIdsAsking(db: Db, userId: string): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT DISTINCT a.proposal_id FROM consent_asks a JOIN consent_proposals p ON p.id = a.proposal_id AND p.round = a.round WHERE a.user_id = ?",
    [userId],
  );
  return rows.map((r: any) => String(r.proposal_id));
}

/** Whether this person was ever asked on this proposal, in any round. */
export async function wasEverAsked(db: Db, proposalId: string, userId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM consent_asks WHERE proposal_id = ? AND user_id = ? LIMIT 1", [proposalId, userId]);
  return rows.length > 0;
}

export async function readAsk(db: Db, proposalId: string, round: number, userId: string, lock = false): Promise<StoredConsentAsk | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${ASK_COLUMNS} FROM consent_asks WHERE proposal_id = ? AND round = ? AND user_id = ?${lock ? " FOR UPDATE" : ""}`,
    [proposalId, round, userId],
  );
  return rows[0] ? toAsk(rows[0]) : null;
}

export async function setNotification(db: Db, proposalId: string, round: number, userId: string, notificationId: string): Promise<void> {
  await db.query("UPDATE consent_asks SET notification_id = ? WHERE proposal_id = ? AND round = ? AND user_id = ?", [notificationId, proposalId, round, userId]);
}

/** An answer, which may replace the person's earlier one while the round is open. */
export async function writeAnswer(
  db: Db,
  a: { proposalId: string; round: number; userId: string; answer: ConsentAnswer; comment: string | null; byAgent: boolean; now: Date },
): Promise<boolean> {
  const [r]: any = await db.query(
    "UPDATE consent_asks SET answer = ?, comment = ?, answered_at = ?, by_agent = ?, call_held_at = NULL WHERE proposal_id = ? AND round = ? AND user_id = ?",
    [a.answer, a.comment, a.now, a.byAgent ? 1 : 0, a.proposalId, a.round, a.userId],
  );
  return Number(r?.affectedRows ?? 0) > 0;
}

/** Every call waiting in this round, marked held. Returns how many. */
export async function holdCalls(db: Db, proposalId: string, round: number, now: Date): Promise<number> {
  const [r]: any = await db.query(
    "UPDATE consent_asks SET call_held_at = ? WHERE proposal_id = ? AND round = ? AND answer = 'call' AND call_held_at IS NULL",
    [now, proposalId, round],
  );
  return Number(r?.affectedRows ?? 0);
}

/**
 * Where each ask of the open rounds stands on REACHED: whether its notice row
 * exists, and what the mail service said of the notice's email. One read.
 * The email is the post office's row keyed `notify:<notificationId>`
 * (server/lib/notify.ts), and only the provider's acceptance (`sent_at`) and
 * a later bounce or complaint are read. `opened_at` is never read.
 */
export async function reachFacts(db: Db): Promise<Array<{ proposalId: string; round: number; userId: string; reachedAt: Date | null; noticeWritten: boolean; mailAcceptedAt: Date | null; bounced: boolean }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT a.proposal_id, a.round, a.user_id, UNIX_TIMESTAMP(a.reached_at) AS reached_s, n.id AS notice_id, UNIX_TIMESTAMP(m.sent_at) AS sent_s, " +
      "(m.bounced_at IS NOT NULL OR m.complained_at IS NOT NULL OR m.status IN ('bounced','complained')) AS bounced " +
      "FROM consent_asks a JOIN consent_proposals p ON p.id = a.proposal_id AND p.round = a.round AND p.status = 'open' " +
      "LEFT JOIN notifications n ON n.id = a.notification_id " +
      "LEFT JOIN comms_messages m ON a.notification_id IS NOT NULL AND m.idempotency_key = CONCAT('notify:', a.notification_id) " +
      "WHERE a.answer IS NULL OR a.answer = 'call'",
  );
  return rows.map((r: any) => ({
    proposalId: String(r.proposal_id),
    round: Number(r.round),
    userId: String(r.user_id),
    reachedAt: fromSeconds(r.reached_s),
    noticeWritten: r.notice_id != null,
    mailAcceptedAt: fromSeconds(r.sent_s),
    bounced: !!Number(r.bounced ?? 0),
  }));
}

export async function setReached(db: Db, proposalId: string, round: number, userId: string, at: Date | null): Promise<void> {
  await db.query("UPDATE consent_asks SET reached_at = ? WHERE proposal_id = ? AND round = ? AND user_id = ?", [at, proposalId, round, userId]);
}

// ── The proposal's own state ────────────────────────────────────────────────

export async function setPause(db: Db, id: string, pausedSince: Date | null, addSeconds: number, now: Date): Promise<void> {
  await db.query("UPDATE consent_proposals SET paused_since = ?, paused_seconds = paused_seconds + ?, updated_at = ? WHERE id = ?", [pausedSince, Math.max(0, addSeconds), now, id]);
}

/** A new round: the words replaced, the clock started again, the pause cleared. */
export async function openRound(
  db: Db,
  p: { id: string; round: number; title: string; what: string; why: string | null; changes: string | null; clearYes: ClearYesKind[]; highPriority: boolean; windowHours: number; now: Date },
): Promise<void> {
  await db.query(
    "UPDATE consent_proposals SET round = ?, title = ?, what_text = ?, why_text = ?, changes_text = ?, clear_yes = ?, is_high_priority = ?, status = 'open', window_started_at = ?, " +
      "window_hours = ?, paused_since = NULL, paused_seconds = 0, outcome = NULL, outcome_at = NULL, yes_count = 0, silence_count = 0, decided_words = NULL, updated_at = ? WHERE id = ?",
    [p.round, p.title, p.what, p.why, p.changes, JSON.stringify(p.clearYes), p.highPriority ? 1 : 0, p.now, p.windowHours, p.now, p.id],
  );
}

/** The round's outcome, written once: guarded on the round and on an open status. */
export async function writeOutcome(
  db: Db,
  o: { id: string; round: number; status: ProposalStatus; outcome: RoundOutcome; at: Date; yes: number; silence: number; words: string; trial: boolean; fromStatuses: readonly ProposalStatus[] },
): Promise<boolean> {
  const [r]: any = await db.query(
    "UPDATE consent_proposals SET status = ?, outcome = ?, outcome_at = ?, yes_count = ?, silence_count = ?, decided_words = ?, trial = ?, paused_since = NULL, updated_at = ? " +
      "WHERE id = ? AND round = ? AND status IN (?)",
    [o.status, o.outcome, o.at, o.yes, o.silence, o.words.slice(0, 300), o.trial ? 1 : 0, o.at, o.id, o.round, [...o.fromStatuses]],
  );
  return Number(r?.affectedRows ?? 0) > 0;
}

export async function setAgendaItem(db: Db, id: string, libraryId: number): Promise<void> {
  await db.query("UPDATE consent_proposals SET agenda_library_id = ? WHERE id = ?", [libraryId, id]);
}

// ── The timeline ───────────────────────────────────────────────────────────

export interface StoredConsentEvent {
  id: number;
  round: number;
  userId: string | null;
  roleId: string | null;
  kind: EventKind;
  body: string | null;
  byAgent: boolean;
  at: Date;
}

export async function appendEvent(
  db: Db,
  e: { proposalId: string; round: number; userId: string | null; roleId: string | null; kind: EventKind; body: string | null; byAgent?: boolean; now: Date },
): Promise<void> {
  await db.query(
    "INSERT INTO consent_events (proposal_id, round, user_id, role_id, kind, body, by_agent, created_at) VALUES (?,?,?,?,?,?,?,?)",
    [e.proposalId, e.round, e.userId, e.roleId, e.kind, e.body, e.byAgent ? 1 : 0, e.now],
  );
}

export async function eventsOf(db: Db, proposalId: string): Promise<StoredConsentEvent[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, round, user_id, role_id, kind, body, by_agent, UNIX_TIMESTAMP(created_at) AS at_s FROM consent_events WHERE proposal_id = ? ORDER BY id",
    [proposalId],
  );
  return rows.map((r: any) => ({
    id: Number(r.id),
    round: Number(r.round),
    userId: r.user_id == null ? null : String(r.user_id),
    roleId: r.role_id == null ? null : String(r.role_id),
    kind: String(r.kind) as EventKind,
    body: r.body ?? null,
    byAgent: !!Number(r.by_agent ?? 0),
    at: fromSeconds(r.at_s) as Date,
  }));
}

// ── Seats ──────────────────────────────────────────────────────────────────

/**
 * The live MEMBER holders of the seats in one circle. Agent seatings are left
 * out (an agent is never asked), and so are examples and documented holders.
 * Term lapse is applied by the caller, which holds the lapse context.
 */
export async function circleHolders(db: Db, circleId: string): Promise<Array<{ userId: string; roleId: string; roleName: string; assignmentId: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT a.id, a.user_id, a.org_role_id, r.name FROM org_role_assignments a JOIN org_roles r ON r.id = a.org_role_id " +
      "LEFT JOIN users u ON u.id = a.user_id " +
      "WHERE a.ended_at IS NULL AND a.holder_kind = 'member' AND a.is_example = 0 AND COALESCE(a.is_agent, 0) = 0 AND a.user_id IS NOT NULL " +
      "AND COALESCE(u.is_agent, 0) = 0 AND r.is_example = 0 AND r.active = 1 AND r.circle_id = ? ORDER BY a.started_at, a.id",
    [circleId],
  );
  return rows.map((r: any) => ({ assignmentId: String(r.id), userId: String(r.user_id), roleId: String(r.org_role_id), roleName: String(r.name ?? "") }));
}

/** The live member seats one person holds, anywhere. */
export async function seatsOf(db: Db, userId: string): Promise<Array<{ roleId: string; roleName: string; circleId: string | null; assignmentId: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT a.id, a.org_role_id, r.name, r.circle_id FROM org_role_assignments a JOIN org_roles r ON r.id = a.org_role_id " +
      "WHERE a.user_id = ? AND a.ended_at IS NULL AND a.holder_kind = 'member' AND a.is_example = 0 AND COALESCE(a.is_agent, 0) = 0 AND r.is_example = 0 AND r.active = 1 ORDER BY a.started_at, a.id",
    [userId],
  );
  return rows.map((r: any) => ({ assignmentId: String(r.id), roleId: String(r.org_role_id), roleName: String(r.name ?? ""), circleId: r.circle_id == null ? null : String(r.circle_id) }));
}

/** Role names by id, one read. */
export async function roleNames(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, name FROM org_roles WHERE id IN (?)", [Array.from(new Set(ids))]);
  for (const r of rows as any[]) out.set(String(r.id), String(r.name ?? ""));
  return out;
}

export async function circleName(db: Db, circleId: string): Promise<string> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT name FROM circles WHERE id = ?", [circleId]);
  return String((rows[0] as any)?.name ?? "").trim();
}

// ── Erasure ─────────────────────────────────────────────────────────────────

/**
 * A member who leaves: their asks keep the role they answered from and lose
 * their user id and words; their timeline lines the same; a proposal they made
 * keeps its record and loses its proposer's id. A decision reads the same after.
 */
export async function forgetConsentMember(db: Db, userId: string): Promise<void> {
  await db.query("UPDATE consent_events SET user_id = NULL, body = NULL WHERE user_id = ? AND kind IN ('answer','comment')", [userId]);
  await db.query("UPDATE consent_events SET user_id = NULL WHERE user_id = ?", [userId]);
  // Each ask keeps a placeholder id of its own, made here (no SQL hash: production's engine refused SHA1 once).
  const [asks] = await db.query<RowDataPacket[]>("SELECT proposal_id, round FROM consent_asks WHERE user_id = ?", [userId]);
  for (const a of asks as any[]) {
    await db.query("UPDATE consent_asks SET user_id = ?, comment = NULL, notification_id = NULL WHERE proposal_id = ? AND round = ? AND user_id = ?", [
      `gone-${randomBytes(9).toString("hex")}`, a.proposal_id, a.round, userId,
    ]);
  }
  await db.query("UPDATE consent_proposals SET proposer_user_id = NULL WHERE proposer_user_id = ?", [userId]);
}

// ── The Hub's read ─────────────────────────────────────────────────────────

/**
 * The outcome records after a cursor, oldest first: the `outcome` lines of the
 * timeline, whose body is the Hub record (shared/circleConsent.ts `HubRecord`).
 * The cursor is the line's id, so a reader that keeps the last one it saw
 * never reads a record twice and never misses one.
 */
export async function outcomeRecordsAfter(db: Db, cursor: number, limit: number): Promise<Array<{ cursor: number; record: Record<string, unknown> }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, body FROM consent_events WHERE kind = 'outcome' AND id > ? ORDER BY id LIMIT ?",
    [Math.max(0, Math.floor(cursor)), Math.max(1, Math.min(500, Math.floor(limit)))],
  );
  const out: Array<{ cursor: number; record: Record<string, unknown> }> = [];
  for (const r of rows as any[]) {
    try {
      out.push({ cursor: Number(r.id), record: JSON.parse(String(r.body ?? "{}")) });
    } catch {
      // A line that does not read is skipped; its id still moves the cursor on the next line.
    }
  }
  return out;
}

// ── The asked person's task (member_tasks, source "consent") ───────────────

/** Answered: the task is done. Only an open, unedited one moves. */
export async function finishConsentTask(db: Db, userId: string, externalId: string, at: Date): Promise<number> {
  const [u]: any = await db.query(
    "UPDATE `member_tasks` SET `status` = 'done', `done_at` = ?, `version` = `version` + 1 WHERE `user_id` = ? AND `source` = 'consent' AND `external_id` = ? AND `status` = 'open'",
    [at, userId, externalId],
  );
  return Number(u?.affectedRows ?? 0);
}

/** The round ended without this person's answer (amended, settled, withdrawn): nothing to do any more. */
export async function dropConsentTask(db: Db, userId: string, externalId: string, at: Date): Promise<number> {
  const [u]: any = await db.query(
    "UPDATE `member_tasks` SET `status` = 'removed', `removed_at` = ?, `remove_reason` = 'not_relevant', `version` = `version` + 1 WHERE `user_id` = ? AND `source` = 'consent' AND `external_id` = ? AND `status` = 'open'",
    [at, userId, externalId],
  );
  return Number(u?.affectedRows ?? 0);
}

/** Mark a circle decision done (the decision log reads `kind = 'decision'` and `status = 'done'`). */
export async function markEntryDone(db: Db, entryId: number): Promise<void> {
  await db.query("UPDATE `live_session_entries` SET `status` = 'done' WHERE `id` = ?", [entryId]);
}
