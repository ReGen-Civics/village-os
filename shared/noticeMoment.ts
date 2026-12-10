/**
 * A MOMENT IN A NOTICE, said in the reader's language on the VILLAGE'S clock (shared/noticeKeys.ts, the `moment` kind of value).
 *
 * "Voting is open until 9 November 2026." names the day a ballot closes, and the day depends on whose clock reads it: a close at
 * 03:00 UTC is the 8th in San José and the 9th in Auckland. The producer has always written that day in the VILLAGE's own
 * calendar (server/lib/villageReaders.ts `deadlineInVillage`), in English, so every reader is told the same day. A notice that
 * reads in Spanish must say the SAME day, so the value stored is the instant itself (an ISO string, normalised) and the village's
 * time zone name is stored with it (shared/noticeKeys.ts `zone`, stamped when the notice is made, so a later change of the
 * village's zone never moves a notice already sent). The reader's language is used only for the WORDS: the order and the month's
 * name. The reader's device zone is never read, and neither is the runtime's default locale.
 *
 * ENGLISH is written here from parts (the day as a number, the month from a table, the year), exactly as `deadlineInVillage`
 * writes it, so it does not depend on what the runtime's ICU data says "en-GB" long dates look like. Any other language says the
 * civil day through `civilDayWords` (the same words a `day` value uses), so Spanish reads "9 de noviembre de 2026".
 *
 * Pure: no I/O, imports nothing but the date words. The server (the notice email and the digest) and the bell both read it. A value
 * that is not an ISO instant, or a zone the runtime does not know, says NOTHING (null): the caller then stores no words, or draws the
 * English the producer wrote, which is whole.
 */
import { civilDayWords, dateLocale } from "./civilDay";

/** An ISO 8601 instant: a date, a time to the minute at least, and an explicit offset (Z or +hh:mm). A date alone is a day, not a moment. */
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * The instant as one normalised ISO string ("2026-11-09T04:59:59.000Z"), or null when it is not an instant. Takes an ISO string or a
 * Date (what a producer holds). A date with no time, no offset, a month or day that does not exist, 24:00 or a leap second is refused,
 * never guessed: the English the producer wrote stands.
 */
export function cleanMoment(value: unknown): string | null {
  let ms: number;
  if (Object.prototype.toString.call(value) === "[object Date]") ms = (value as Date).getTime();
  else if (typeof value === "string") {
    const m = ISO_INSTANT.exec(value.trim());
    if (!m) return null;
    const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? "0"].map(Number);
    const offset = /^[+-](\d{2}):(\d{2})$/.exec(m[7]);
    if (mo < 1 || mo > 12 || d < 1 || d > (mo === 2 && isLeap(y) ? 29 : DAYS_IN_MONTH[mo - 1]) || h > 23 || mi > 59 || s > 59) return null;
    if (offset && (Number(offset[1]) > 23 || Number(offset[2]) > 59)) return null;
    ms = Date.parse(value.trim());
  } else return null;
  if (!Number.isFinite(ms)) return null;
  try {
    return new Date(ms).toISOString();
  } catch {
    return null;
  }
}

/** A time zone name the runtime knows ("America/Costa_Rica", "UTC"), as given, or null. Never longer than 64 characters. */
export function cleanZone(zone: unknown): string | null {
  if (typeof zone !== "string") return null;
  const z = zone.trim();
  if (!z || z.length > 64 || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(z)) return null;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: z });
    return z;
  } catch {
    return null;
  }
}

/** The calendar day an instant falls on in a zone, "YYYY-MM-DD" (the same parts `civilDateKey` in shared/lunar.ts reads). Null for a bad instant or zone. */
export function momentDay(value: unknown, zone: unknown): string | null {
  const at = cleanMoment(value);
  const z = cleanZone(zone);
  if (!at || !z) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(at));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const y = get("year");
    const m = get("month");
    const d = get("day");
    return /^\d{4,}$/.test(y) && /^\d{2}$/.test(m) && /^\d{2}$/.test(d) ? `${y.padStart(4, "0")}-${m}-${d}` : null;
  } catch {
    return null;
  }
}

const ENGLISH_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * The day an instant falls on in the VILLAGE's zone, as words in a language: "9 November 2026" in English (byte for byte what
 * `deadlineInVillage` writes), "9 de noviembre de 2026" in Spanish. Null when the instant or the zone cannot be read.
 */
export function momentWords(value: unknown, zone: unknown, locale?: string | null): string | null {
  const day = momentDay(value, zone);
  if (!day) return null;
  if (dateLocale(locale) === "en-GB") {
    const [y, m, d] = day.split("-").map(Number);
    return `${d} ${ENGLISH_MONTHS[m - 1]} ${y}`;
  }
  const said = civilDayWords(day, locale);
  return said === day ? null : said;
}
