/**
 * A LIST OF NAMES IN A NOTICE, said in the reader's language (shared/noticeKeys.ts, the `list` and `commaList` kinds of value).
 *
 * A notice that names several things (the roles a proposal asks for) used to be passed to the words as ONE text the server had
 * already joined with an English "and" or a comma, so a Spanish sentence carried an English joiner. A list value is the array of
 * names instead, and this says it for the reader: Intl.ListFormat in their language ("A, B y C"), and in English exactly what
 * the producer writes today, because the stored English, the push, an English reader and an older client all read that text and
 * it may never change by a character:
 *
 *   list        "A, B and C"   (shared/seatApplications.ts seatList: no serial comma, "and" even for two, blanks dropped)
 *   commaList   "A, B, C"      (a producer's `names.join(", ")`)
 *
 * Intl.ListFormat("en-US") writes an Oxford comma ("A, B, and C"), so English never goes through it. An EMPTY list is never said:
 * a producer whose English has words for it ("a role") sends a key that is the whole sentence for that case, and one whose empty
 * English would be a broken sentence stores no words at all (cleanParams refuses an empty list). Pure, and imports nothing, so
 * the bell, the notice emails and the tests all read it.
 */

export type NoticeListKind = "list" | "commaList";

/** Names the way `seatList` reads them: each trimmed, a blank one dropped. */
export function cleanNames(names: readonly string[]): string[] {
  return names.map((n) => String(n).trim()).filter(Boolean);
}

/** The English a producer writes for a list: exactly `seatList(names)` (without its "a role" for nothing) or `names.join(", ")`. Empty for no names. */
export function englishList(names: readonly string[], kind: NoticeListKind): string {
  if (kind === "commaList") return names.join(", ");
  const clean = cleanNames(names);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
}

/** The names as the reader reads them: English as the producer writes it, any other language through Intl.ListFormat. */
export function formatNoticeList(names: readonly string[], locale: string | null | undefined, kind: NoticeListKind): string {
  const l = String(locale ?? "").trim();
  if (!l || /^en(?:-|$)/i.test(l) || /-X[AB]$/i.test(l)) return englishList(names, kind);
  const clean = cleanNames(names);
  try {
    return new Intl.ListFormat(l, { style: "long", type: "conjunction" }).format(clean);
  } catch {
    return englishList(names, kind);
  }
}
