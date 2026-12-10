/**
 * What a notice key is, as types only (shared/noticeKeys.ts says the rest). Kept apart so an area's key file
 * (shared/noticeAreas/) can name the type without importing the table it is part of.
 */

export type NoticeValueKind = "text" | "count" | "day";

export interface NoticeKeyDef {
  /** The notice kind (notifications.type) a notice under this key is stored as. */
  type: string;
  /** Each value the words name, and what kind it is. */
  values: Readonly<Record<string, NoticeValueKind>>;
}
