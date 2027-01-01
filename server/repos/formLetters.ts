/**
 * THE LETTERS WRITTEN TO PEOPLE WHO SENT A FORM (shared/formLetter.ts): the `wrote` steps on form cards, each with what
 * the post office says became of it. Read-only; the step itself is written by `stampStep` (applicationReview.ts).
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { formIdOf } from "../../shared/gateInbound";

export interface FormLetterRow {
  formId: string;
  at: Date;
  by: string | null;
  status: string | null;
  reason: string | null;
}

/** Oldest first. */
export async function listFormLetters(db: Pool): Promise<FormLetterRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT s.application_ref, s.stamped_at, s.actor_user_id, m.status, m.skip_reason FROM application_steps s " +
      "LEFT JOIN comms_messages m ON m.idempotency_key = CONCAT('form:', s.application_ref, ':personal:', s.subject) " +
      "WHERE s.kind = 'wrote' AND s.application_ref LIKE 'sub-%' ORDER BY s.stamped_at, s.id",
  );
  return rows.flatMap((r) => {
    const formId = formIdOf(String(r.application_ref));
    return formId ? [{ formId, at: new Date(r.stamped_at), by: r.actor_user_id == null ? null : String(r.actor_user_id), status: r.status == null ? null : String(r.status), reason: r.skip_reason ?? null }] : [];
  });
}
