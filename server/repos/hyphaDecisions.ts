/**
 * `hypha_decisions` (0481): every statement against it, and the two a decision
 * on Hypha makes against the decision here.
 *
 * Each move between states is one guarded UPDATE whose row count says whether it
 * happened, so two people pressing at once, or a person and the job, can never
 * both win.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { waitsNow, type ChainSeen, type RecordKind, type RecordState } from "../../shared/hyphaDecisions";

type Db = Pool | PoolConnection;

export interface DecisionRow {
  id: string;
  kind: RecordKind;
  ref: string;
  code: string;
  title: string;
  body: string;
  digest: string;
  waits: boolean;
  state: RecordState;
  chainId: number | null;
  spaceId: string | null;
  proposalId: string | null;
  proposalUrl: string | null;
  seen: ChainSeen | null;
  /** When the vote on Hypha ends, in milliseconds. Null while nothing is named, or when it names no end. */
  endsAt: number | null;
  boundBy: string | null;
  matchedBy: string | null;
  matchedAlone: boolean;
  note: string | null;
  createdAt: Date;
}

const text = (v: unknown): string | null => (v == null ? null : String(v));
const date = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v)));

const COLUMNS =
  "id, kind, ref, code, title, body, digest, waits, state, chain_id, space_id, proposal_id, proposal_url, chain_seen, ends_at, " +
  "bound_by, matched_by, matched_alone, note, created_at";

function toRow(r: RowDataPacket): DecisionRow {
  return {
    id: String(r.id),
    kind: r.kind as RecordKind,
    ref: String(r.ref),
    code: String(r.code),
    title: String(r.title),
    body: String(r.body),
    digest: String(r.digest),
    waits: Number(r.waits) === 1,
    state: r.state as RecordState,
    chainId: r.chain_id == null ? null : Number(r.chain_id),
    spaceId: text(r.space_id),
    proposalId: text(r.proposal_id),
    proposalUrl: text(r.proposal_url),
    seen: text(r.chain_seen) as ChainSeen | null,
    endsAt: r.ends_at == null ? null : Number(r.ends_at),
    boundBy: text(r.bound_by),
    matchedBy: text(r.matched_by),
    matchedAlone: Number(r.matched_alone) === 1,
    note: text(r.note),
    createdAt: date(r.created_at),
  };
}

const changed = async (db: Db, sql: string, params: unknown[]): Promise<boolean> => {
  const [res] = await db.query<ResultSetHeader>(sql, params);
  return Number(res.affectedRows) === 1;
};

/** One record for one decision. False when it already has one, which then stands as it is. */
export function insertRecord(
  db: Db,
  r: { id: string; kind: RecordKind; ref: string; code: string; title: string; body: string; document: string; digest: string; waits: boolean; state: RecordState },
): Promise<boolean> {
  return changed(
    db,
    "INSERT INTO hypha_decisions (id, kind, ref, code, title, body, document, digest, waits, state) " +
      "VALUES (?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id = id",
    [r.id, r.kind, r.ref, r.code, r.title, r.body, r.document, r.digest, r.waits ? 1 : 0, r.state],
  );
}

/** A change that came back to the village and is taken to Hypha again starts a record afresh. Only a dropped one goes. */
export const clearDropped = (db: Db, kind: RecordKind, ref: string): Promise<boolean> =>
  changed(db, "DELETE FROM hypha_decisions WHERE kind = ? AND ref = ? AND state = 'dropped'", [kind, ref]);

export async function recordById(db: Db, id: string): Promise<DecisionRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM hypha_decisions WHERE id = ?`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function recordFor(db: Db, kind: RecordKind, ref: string): Promise<DecisionRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM hypha_decisions WHERE kind = ? AND ref = ?`, [kind, ref]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** Every record that is not finished, oldest first. */
export async function openRecords(db: Db): Promise<DecisionRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM hypha_decisions WHERE state IN ('waiting','prepared','bound','matched') ORDER BY created_at, id`,
  );
  return rows.map(toRow);
}

/** What the admin screen lists: everything open, then the newest finished ones. */
export async function listRecords(db: Db): Promise<DecisionRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM hypha_decisions ` +
      "ORDER BY state IN ('confirmed','refused','dropped'), created_at DESC, id LIMIT 100",
  );
  return rows.map(toRow);
}

/** The full text whose digest is in the record, as it stood when the record was made. */
export async function documentOf(db: Db, id: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT document FROM hypha_decisions WHERE id = ?", [id]);
  return rows[0] ? String(rows[0].document) : null;
}

/** A change that waited to take effect here has, so now there is something to record. */
export const markPrepared = (db: Db, id: string): Promise<boolean> =>
  changed(db, "UPDATE hypha_decisions SET state = 'prepared' WHERE id = ? AND state = 'waiting'", [id]);

/** Which numbers on this chain are already spoken for. */
export async function boundNumbers(db: Db, chainId: number): Promise<Set<string>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT proposal_id FROM hypha_decisions WHERE chain_id = ? AND chain_key IS NOT NULL",
    [chainId],
  );
  return new Set(rows.map((r) => String(r.proposal_id)));
}

/**
 * Name the proposal on Hypha that carries this record. Naming another one while
 * nobody has read the first puts a mistake right. A record the village only keeps
 * for the account can be put on Hypha again after Hypha ended the first, or let its
 * time run out and never settled it.
 * Throws the database's duplicate error when that proposal records another decision.
 */
export function bindRecord(
  db: Db,
  input: { id: string; chainId: number; spaceId: string; proposalId: string; url: string | null; seen: ChainSeen; endsAt: number; by: string },
): Promise<boolean> {
  return changed(
    db,
    "UPDATE hypha_decisions SET state = 'bound', chain_id = ?, space_id = ?, proposal_id = ?, chain_key = ?, proposal_url = ?, " +
      "chain_seen = ?, ends_at = ?, bound_by = ?, bound_at = CURRENT_TIMESTAMP, matched_by = NULL, matched_at = NULL, matched_alone = 0, " +
      "note = NULL, settled_at = NULL " +
      "WHERE id = ? AND (state IN ('prepared','bound') OR (waits = 0 AND (state = 'refused' OR (state = 'matched' AND chain_seen = 'over'))))",
    [input.chainId, input.spaceId, input.proposalId, `${input.chainId}:${input.proposalId}`, input.url, input.seen, input.endsAt || null, input.by, input.id],
  );
}

/** The words were read and they match. Only the proposal the reader was shown. */
export const matchRecord = (db: Db, input: { id: string; proposalId: string; by: string; alone: boolean }): Promise<boolean> =>
  changed(
    db,
    "UPDATE hypha_decisions SET state = 'matched', matched_by = ?, matched_at = CURRENT_TIMESTAMP, matched_alone = ? " +
      "WHERE id = ? AND state = 'bound' AND proposal_id = ?",
    [input.by, input.alone ? 1 : 0, input.id, input.proposalId],
  );

/**
 * The record lets go of that proposal, and another may be named: its words do not match (`bound`), or it closed on
 * Hypha with no answer, whoever had read it by then.
 */
export const unbindRecord = (db: Db, input: { id: string; proposalId: string; note: string; from: "bound" | "matched" }): Promise<boolean> =>
  changed(
    db,
    "UPDATE hypha_decisions SET state = 'prepared', chain_id = NULL, space_id = NULL, proposal_id = NULL, chain_key = NULL, " +
      "proposal_url = NULL, chain_seen = NULL, ends_at = NULL, bound_by = NULL, bound_at = NULL, " +
      "matched_by = NULL, matched_at = NULL, matched_alone = 0, note = ? " +
      "WHERE id = ? AND state = ? AND proposal_id = ?",
    [input.note.slice(0, 1000), input.id, input.from, input.proposalId],
  );

export const noteSeen = (db: Db, id: string, seen: ChainSeen, endsAt: number): Promise<boolean> =>
  changed(db, "UPDATE hypha_decisions SET chain_seen = ?, ends_at = ? WHERE id = ? AND state IN ('bound','matched')", [seen, endsAt || null, id]);

/** Finish a record. `from` is the state the decision to finish it was made on. */
export const settleRecord = (db: Db, input: { id: string; from: RecordState; to: "confirmed" | "refused" | "dropped"; note: string | null }): Promise<boolean> =>
  changed(
    db,
    "UPDATE hypha_decisions SET state = ?, note = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ? AND state = ?",
    [input.to, input.note?.slice(0, 1000) ?? null, input.id, input.from],
  );

/** An erased member's own id comes off the records they worked on. The record stays: it is the village's. */
export async function forgetRecordHands(db: Db, userId: string): Promise<void> {
  await db.query("UPDATE hypha_decisions SET bound_by = NULL WHERE bound_by = ?", [userId]);
  await db.query("UPDATE hypha_decisions SET matched_by = NULL WHERE matched_by = ?", [userId]);
}

// ── The decision here ───────────────────────────────────────────────────────

/** How a ballot stands, for the records that follow it. Null when it is gone. */
export async function ballotStanding(db: Db, ballotId: string): Promise<{ status: string; landing: string } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT status, landing_status FROM ballots WHERE id = ?", [ballotId]);
  return rows[0] ? { status: String(rows[0].status), landing: String(rows[0].landing_status) } : null;
}

export async function proposalStanding(db: Db, proposalId: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT status FROM mechanics_proposals WHERE id = ?", [proposalId]);
  return rows[0] ? String(rows[0].status) : null;
}

/** Whether what a vote decides waits for Hypha, as it stood when the vote opened. Written once, with the vote. */
export async function keepWhetherItWaits(conn: PoolConnection, ballotId: string, waits: boolean): Promise<void> {
  await conn.query("INSERT INTO hypha_ballots (ballot_id, waits) VALUES (?,?)", [ballotId, waits ? 1 : 0]);
}

/** Null for a vote that was opened while nothing of it was for Hypha. */
export async function keptWhetherItWaits(db: Db, ballotId: string): Promise<boolean | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT waits FROM hypha_ballots WHERE ballot_id = ?", [ballotId]);
  return rows[0] ? Number(rows[0].waits) === 1 : null;
}

/** Votes running now whose decision will wait for Hypha if it carries. */
export async function runningThatWait(db: Db): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM hypha_ballots h JOIN ballots b ON b.id = h.ballot_id WHERE h.waits = 1 AND b.status = 'open'");
  return Number(rows[0]?.n ?? 0);
}

/** Does another change or another record here already have this number on Hypha? */
export async function numberIsTaken(db: Db, number: string, proposalId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM mechanics_proposals WHERE hypha_proposal_id = ? AND id <> ? UNION ALL " +
      "SELECT 1 FROM hypha_decisions WHERE proposal_id = ? AND chain_key IS NOT NULL AND NOT (kind = 'proposal' AND ref = ?) LIMIT 1",
    [number, proposalId, number, proposalId],
  );
  return rows.length > 0;
}

/** Is this carried decision waiting for Hypha right now? The veto asks it, and so does the door that calls one off. */
export async function waitsOnHypha(db: Db, ballotId: string): Promise<boolean> {
  const r = await recordFor(db, "ballot", ballotId);
  return !!r && waitsNow(r);
}

/**
 * The changes the village decided after this ballot closed and that have taken effect, as their change sets hold them.
 * A vote held on Hypha counts from the moment its outcome was checked here.
 */
export async function changesDecidedAfter(db: Db, ballotId: string): Promise<unknown[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT p.change_set FROM mechanics_proposals p JOIN ballots mine ON mine.id = ? LEFT JOIN ballots b ON b.id = p.ballot_id " +
      "WHERE p.status = 'applied' AND p.id <> mine.subject_ref " +
      "AND GREATEST(COALESCE(b.closed_at, p.verified_at), COALESCE(p.verified_at, b.closed_at)) > mine.closed_at",
    [ballotId],
  );
  return rows.flatMap((r) => {
    const set = typeof r.change_set === "string" ? JSON.parse(r.change_set) : r.change_set;
    return Array.isArray(set) ? set : [];
  });
}

/** Has a later vote of the same kind taken effect? For a vote that changes one thing and carries no change set. */
export async function sameVoteSince(db: Db, ballotId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM ballots b JOIN ballots mine ON mine.id = ? WHERE b.subject_type = mine.subject_type AND b.subject_ref = mine.subject_ref " +
      "AND b.id <> mine.id AND b.landing_status = 'applied' AND b.closed_at > mine.closed_at LIMIT 1",
    [ballotId],
  );
  return rows.length > 0;
}

/** A change on its way to a vote on Hypha goes back to its proposer, because the village votes here again. */
export const returnFromHypha = (db: Db, proposalId: string): Promise<boolean> =>
  changed(db, "UPDATE mechanics_proposals SET status = 'open' WHERE id = ? AND status IN ('to_hypha','passed_claimed')", [proposalId]);

/** A change taken to Hypha: what the vote there said, written once onto the proposal here. */
export async function markProposalOutcome(
  db: Db,
  input: { id: string; passed: boolean; txHash: string | null; hyphaRef: string | null },
): Promise<void> {
  await db.query(
    "UPDATE mechanics_proposals SET status = ?, verified_at = NOW(), tx_hash = ?, hypha_ref = COALESCE(?, hypha_ref) WHERE id = ?",
    [input.passed ? "passed_verified" : "failed", input.txHash, input.hyphaRef, input.id],
  );
}
