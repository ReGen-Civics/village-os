/**
 * WHAT THE VILLAGE'S OWN WORDS SAID BEFORE AND AFTER (docs/EDIT_WORDS_SPEC.md section 14; migration 0481). Raw SQL for
 * `village_word_changes` lives here and nowhere else. Rows are added and read, never changed. Times are written by the
 * database and read back with UNIX_TIMESTAMP, as server/repos/uiWords.ts says why.
 */
import { randomBytes } from "node:crypto";
import type { Pool, RowDataPacket } from "mysql2/promise";

export interface VillageChange {
  id: string;
  placeId: string;
  placeName: string;
  locale: string;
  before: string;
  after: string;
  reason: string;
  pagePath: string;
  madeBy: string | null;
  madeAt: number;
}
export type NewVillageChange = Omit<VillageChange, "id" | "madeAt">;

const COLUMNS = "`id`, `place_id`, `place_name`, `locale`, `before_text`, `after_text`, `reason`, `page_path`, `made_by`, UNIX_TIMESTAMP(`made_at`) AS `made_ts`";

const toChange = (r: RowDataPacket): VillageChange => ({
  id: String(r.id),
  placeId: String(r.place_id),
  placeName: String(r.place_name ?? ""),
  locale: String(r.locale),
  before: String(r.before_text ?? ""),
  after: String(r.after_text ?? ""),
  reason: String(r.reason ?? ""),
  pagePath: String(r.page_path ?? ""),
  madeBy: r.made_by == null ? null : String(r.made_by),
  madeAt: Number(r.made_ts) || 0,
});

export async function insertVillageChange(pool: Pool, c: NewVillageChange): Promise<string> {
  // "vw-<ms>-<8 hex>": the milliseconds keep two changes in one second in the order they were made.
  const id = `vw-${Date.now()}-${randomBytes(4).toString("hex")}`;
  await pool.query(
    "INSERT INTO `village_word_changes` (`id`, `place_id`, `place_name`, `locale`, `before_text`, `after_text`, `reason`, `page_path`, `made_by`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [id, c.placeId, c.placeName, c.locale, c.before, c.after, c.reason, c.pagePath, c.madeBy],
  );
  return id;
}

/** Newest first. */
export async function villageChanges(pool: Pool, limit: number): Promise<VillageChange[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`village_word_changes\` ORDER BY \`made_at\` DESC, \`id\` DESC LIMIT ?`, [Math.max(1, Math.floor(limit))]);
  return rows.map(toChange);
}
