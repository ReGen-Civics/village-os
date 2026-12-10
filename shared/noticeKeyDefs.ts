/**
 * What a notice key is, as types only (shared/noticeKeys.ts says the rest). Kept apart so an area's key file
 * (shared/noticeAreas/) can name the type without importing the table it is part of.
 */

/**
 * text       a name or note, as written (at most 200 characters)
 * count      a number
 * day        "YYYY-MM-DD"
 * list       an array of names the reader sees joined in their language; English "A, B and C" (shared/noticeList.ts)
 * commaList  the same, for a producer whose English joins with a comma: "A, B, C"
 */
export type NoticeValueKind = "text" | "count" | "day" | "list" | "commaList";

export interface NoticeKeyDef {
  /** The notice kind (notifications.type) a notice under this key is stored as. */
  type: string;
  /** Each value the words name, and what kind it is. */
  values: Readonly<Record<string, NoticeValueKind>>;
}
