/**
 * THE GATE BOARD'S STATUS LINE, STAMPS AND ARCHIVE (the lead, 11 Dec 2026; the rules are shared/gateBoard.ts, the door
 * server/routes/gateCards.ts). Raw SQL only.
 *
 *   - each application's latest step, by kind and time, for the card's status line;
 *   - the decided proposals, with who decided and what the post office did with the decision letter, for the stamps;
 *   - the board's archive, kept in one `app_config` document (`gate-board-archive`): which decided cards are put away
 *     from the board view, by whom and when. Archiving touches no proposal, step, vote or letter: the record stays whole.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { STEP_KINDS, type StepKind } from "../../shared/applicationReview";
import { BOARD_ARCHIVE_KEY, decisionLetterKeys, outcomeOf, type Outcome } from "../../shared/gateBoard";

type Db = Pool | PoolConnection;

/**
 * Steps the status line skips, because nobody took them: a letter attempt, the review's own clearing, and `scores_in`,
 * which is stamped as an application arrives when its role names no conversations (a new card read "Conversations done").
 */
const QUIET_KINDS = ["stage_mail", "cleared", "scores_in"] as const;

/**
 * Each application's latest step (the last one written: steps are stamped as they happen), its kind and time. Inviting
 * somebody stamps our review's answer and the first reply at one instant: that is the invitation, and reads as it. A form's
 * record of a letter (`sub-`) is no application's step, and is left out.
 */
export async function latestSteps(db: Db): Promise<Map<string, { kind: StepKind; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT s.application_ref, s.kind, s.stamped_at, EXISTS (SELECT 1 FROM application_steps r WHERE r.application_ref = s.application_ref AND r.kind = 'review' AND r.stamped_at = s.stamped_at) AS answered FROM application_steps s " +
      "JOIN (SELECT MAX(id) AS id FROM application_steps WHERE kind NOT IN (?) AND application_ref NOT LIKE 'sub-%' GROUP BY application_ref) m ON m.id = s.id",
    [[...QUIET_KINDS]],
  );
  const out = new Map<string, { kind: StepKind; at: Date }>();
  for (const r of rows) {
    const kind = (r.kind === "first_reply" && Number(r.answered) === 1 ? "invited" : String(r.kind)) as StepKind;
    if ((STEP_KINDS as readonly string[]).includes(kind)) out.set(String(r.application_ref), { kind, at: new Date(r.stamped_at) });
  }
  return out;
}

export interface DecidedRow {
  ref: string;
  name: string | null;
  hasAddress: boolean;
  roleIds: string[];
  outcome: Outcome;
  decidedAt: Date | null;
  /** The person who pressed (the decided step's actor), or null; `byApplicant` for a withdrawal by the applicant. */
  actorUserId: string | null;
  byApplicant: boolean;
}

/** The decided proposals that were ever on the board (confirmed first), newest decision first. */
export async function decidedProposals(db: Db, limit = 300): Promise<DecidedRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, name, email, status, body_json, UNIX_TIMESTAMP(decided_at) AS decided_s FROM open_role_proposals " +
      "WHERE status IN ('adopted', 'declined', 'withdrawn') AND confirmed_at IS NOT NULL ORDER BY decided_at DESC, id LIMIT ?",
    [Math.max(1, Math.trunc(limit))],
  );
  const refs = rows.map((r) => String(r.id));
  const steps = new Map<string, { actor: string | null; byApplicant: boolean }>();
  if (refs.length) {
    const [s] = await db.query<RowDataPacket[]>("SELECT application_ref, actor_user_id, detail_json FROM application_steps WHERE kind = 'decided' AND application_ref IN (?)", [refs]);
    for (const r of s) {
      let detail: any = null;
      try {
        detail = typeof r.detail_json === "string" ? JSON.parse(r.detail_json) : r.detail_json;
      } catch {
        detail = null;
      }
      steps.set(String(r.application_ref), { actor: r.actor_user_id ? String(r.actor_user_id) : null, byApplicant: detail?.byApplicant === true });
    }
  }
  const out: DecidedRow[] = [];
  for (const r of rows) {
    const outcome = outcomeOf(String(r.status));
    if (!outcome) continue;
    let body: any = null;
    try {
      body = typeof r.body_json === "string" ? JSON.parse(r.body_json) : r.body_json;
    } catch {
      body = null;
    }
    const roles: unknown[] = Array.isArray(body?.roles) ? body.roles : [];
    const step = steps.get(String(r.id));
    out.push({
      ref: String(r.id),
      name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : null,
      hasAddress: typeof r.email === "string" && !!r.email.trim(),
      roleIds: roles.map((x) => (x as { roleId?: unknown })?.roleId).filter((x): x is string => typeof x === "string" && !!x),
      outcome,
      decidedAt: r.decided_s == null ? null : new Date(Number(r.decided_s) * 1000),
      actorUserId: step?.actor ?? null,
      // A withdrawal is the applicant's own act, whether the step said so or the step is missing.
      byApplicant: outcome === "withdrawn" ? (step ? step.byApplicant || !step.actor : true) : false,
    });
  }
  return out;
}

/** Which of these refs name a decided proposal. */
export async function decidedAmong(db: Db, refs: readonly string[]): Promise<Set<string>> {
  if (!refs.length) return new Set();
  const [rows] = await db.query<RowDataPacket[]>("SELECT id FROM open_role_proposals WHERE id IN (?) AND status IN ('adopted', 'declined', 'withdrawn')", [[...refs]]);
  return new Set(rows.map((r) => String(r.id)));
}

/** The post office's statuses for each decision's letter, by ref (`decisionLetterKeys`). */
export async function decisionLetterStatuses(db: Db, decided: ReadonlyArray<{ ref: string; outcome: Outcome }>): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>(decided.map((d) => [d.ref, []]));
  if (!decided.length) return out;
  const exact = new Map<string, string>();
  const prefixes: Array<[string, string]> = [];
  for (const d of decided) {
    const k = decisionLetterKeys(d.ref, d.outcome);
    for (const e of k.exact) exact.set(e, d.ref);
    if (k.prefix) prefixes.push([k.prefix, d.ref]);
  }
  // Every decision key starts with its ref's own prefix, so one LIKE per ref would do; IN over the exact keys and a
  // range read of the adopted keys' prefixes keeps it to two statements.
  const [a] = await db.query<RowDataPacket[]>("SELECT idempotency_key, status FROM comms_messages WHERE idempotency_key IN (?)", [Array.from(exact.keys())]);
  for (const r of a) {
    const ref = exact.get(String(r.idempotency_key));
    if (ref) out.get(ref)!.push(String(r.status));
  }
  if (prefixes.length) {
    const [b] = await db.query<RowDataPacket[]>(
      `SELECT idempotency_key, status FROM comms_messages WHERE ${prefixes.map(() => "idempotency_key LIKE ?").join(" OR ")}`,
      prefixes.map(([p]) => `${p.replace(/[\\%_]/g, (c) => `\\${c}`)}%`),
    );
    for (const r of b) {
      const key = String(r.idempotency_key);
      const hit = prefixes.find(([p]) => key.startsWith(p));
      if (hit) out.get(hit[1])!.push(String(r.status));
    }
  }
  return out;
}

export type ArchiveDoc = Record<string, { by: string; at: string }>;

const parseDoc = (v: unknown): ArchiveDoc => {
  let o: unknown = v;
  if (typeof o === "string") {
    try {
      o = JSON.parse(o);
    } catch {
      o = null;
    }
  }
  const out: ArchiveDoc = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [ref, e] of Object.entries(o as Record<string, any>)) {
    if (e && typeof e.by === "string" && typeof e.at === "string") out[ref] = { by: e.by, at: e.at };
  }
  return out;
};

/** The board's archive: per ref, who put it away and when. */
export async function readArchive(db: Db): Promise<ArchiveDoc> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT value FROM app_config WHERE config_key = ?", [BOARD_ARCHIVE_KEY]);
  return rows[0] ? parseDoc(rows[0].value) : {};
}

/**
 * Put these refs away from the board view, or bring them back, in one locked read-and-write so two reviewers at once
 * never lose each other's change. Returns the refs that changed.
 */
export async function setArchived(pool: Pool, refs: readonly string[], archived: boolean, by: string, at: Date): Promise<string[]> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // The row is made first so the lock below always has a row to hold.
    await conn.query("INSERT IGNORE INTO app_config (config_key, value) VALUES (?, ?)", [BOARD_ARCHIVE_KEY, "{}"]);
    const [rows] = await conn.query<RowDataPacket[]>("SELECT value FROM app_config WHERE config_key = ? FOR UPDATE", [BOARD_ARCHIVE_KEY]);
    const doc = parseDoc(rows[0]?.value);
    const changed: string[] = [];
    for (const ref of refs) {
      if (archived && !doc[ref]) {
        doc[ref] = { by, at: at.toISOString() };
        changed.push(ref);
      } else if (!archived && doc[ref]) {
        delete doc[ref];
        changed.push(ref);
      }
    }
    if (changed.length) await conn.query("UPDATE app_config SET value = ? WHERE config_key = ?", [JSON.stringify(doc), BOARD_ARCHIVE_KEY]);
    await conn.commit();
    return changed;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

/**
 * Take off the mark an offline move left on a stage's letter (`stage_mail`, `<stage>:0`, status "offline"), so the
 * stage's letter can go again once the application really reaches it. A real attempt is never touched.
 */
export async function clearOfflineStageMark(db: Db, ref: string, stage: string): Promise<void> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, detail_json FROM application_steps WHERE application_ref = ? AND kind = 'stage_mail' AND subject = ?", [ref, `${stage}:0`]);
  for (const r of rows) {
    let d: any = null;
    try {
      d = typeof r.detail_json === "string" ? JSON.parse(r.detail_json) : r.detail_json;
    } catch {
      d = null;
    }
    if (d?.status === "offline") await db.query("DELETE FROM application_steps WHERE id = ?", [r.id]);
  }
}
