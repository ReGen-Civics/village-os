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
 * moment     an ISO instant (a string or a Date, stored normalised) said as the DAY it falls on in the village's time zone, which is
 *            stored with the notice (shared/noticeMoment.ts): English "9 November 2026" exactly as the producer writes it,
 *            Spanish "9 de noviembre de 2026". A notice under a key with a moment is stored with no words when the zone is unknown.
 */
export type NoticeValueKind = "text" | "count" | "day" | "list" | "commaList" | "moment";

export interface NoticeKeyDef {
  /** The notice kind (notifications.type) a notice under this key is stored as. */
  type: string;
  /** Each value the words name, and what kind it is. */
  values: Readonly<Record<string, NoticeValueKind>>;
}
