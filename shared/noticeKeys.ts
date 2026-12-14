/**
 * A NOTICE'S WORDS AS A KEY AND ITS VALUES, so the bell can draw it in the reader's language (the lead, 26 Nov 2026:
 * the whole site in Spanish; the design approved by the coordinator the same day).
 *
 * A notice is stored with its English `title` and `body`, exactly as it always was, and the email, the digest and an
 * older client keep reading those. A producer that has moved to a key ALSO passes `words`: a key named here and the
 * raw values its words need. The server translates nothing. It stores them in `notifications.words` (migration 0435)
 * and hands them back, and the bell draws the key's words in the reader's language
 * (client/src/lib/noticeWords.ts), falling back to the stored English for any notice without them.
 *
 * VALUES ARE RAW: a count is a number, a day is "YYYY-MM-DD", a moment is an ISO instant (said as the day it falls on in the village's own time zone, which is stored with the notice: shared/noticeMoment.ts), a name is the name as written, a list is the array of
 * names (never joined by the server: the reader's language joins them, shared/noticeList.ts). The client formats
 * them for the reader. Each key lists its values and what kind each is.
 *
 * THE STORED TITLE IS PART OF THE RECORD. `words` carries the title it was stored with, and it is read back only
 * while the row still has that title. The erasure rewrites a notice that named a departed member to a constant
 * title (server/repos/noticesNaming.ts), and so does any older release that does not know this column, so a
 * rewritten notice never shows a translation of what it used to say, whichever release rewrote it.
 *
 * `own` lists the parts the village wrote itself (its own notice titles, shared/noticeWords.ts). Those are the
 * village's words and are drawn as stored.
 *
 * Adding a key: run scripts/i18n-notice-codemod.mjs, which mints it under its area (shared/noticeAreas/), writes the
 * server copy and the bell's copy of its words, and adds `words` to the producer beside the English it already
 * writes. By hand, do the same three things. The gate (client/src/lib/noticeKeys.gate.test.ts) reads the producers'
 * source and fails, naming the key, when the English a producer writes is not the key's English, when a key is
 * unused or missing a copy, and when a producer with English-only words is not on its pending list.
 *
 * THE KEYS BELOW ARE THE FOUR WRITTEN BY HAND: their producers build the English in a helper, so the gate cannot
 * read it from source and noticeWords.test.ts holds them to it with sample values. Every other key lives in
 * shared/noticeAreas/ and its producer writes its English as a string or template the gate reads.
 */
import { AREA_NOTICE_KEYS } from "./noticeAreas";
import type { NoticeKeyDef, NoticeValueKind } from "./noticeKeyDefs";
import { cleanNames } from "./noticeList";
import { cleanMoment, cleanZone } from "./noticeMoment";

export type { NoticeKeyDef, NoticeValueKind };

export const HAND_NOTICE_KEYS = {
  /** "Plan your season: {season}" / "Choose your roles … Open until {closesOn}." (shared/seasonPlans.ts planOpenCopy) */
  "season_plan.open": { type: "season_plan_open", values: { season: "text", closesOn: "day" } },
  /** "Your season is not filed yet" / "{daysLeft} days left." (planReminderCopy) */
  "season_plan.reminder": { type: "season_plan_reminder", values: { daysLeft: "count" } },
  /** "{season} turns in {daysLeft} days, on {endsOn}" and the ask, to a member (server/lib/seasonReminders.ts) */
  "season_ending.member": { type: "season_ending", values: { season: "text", daysLeft: "count", endsOn: "day" } },
  /** The same, to an admin, whose ask names where the season review lives. */
  "season_ending.admin": { type: "season_ending", values: { season: "text", daysLeft: "count", endsOn: "day" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const NOTICE_KEYS = { ...HAND_NOTICE_KEYS, ...AREA_NOTICE_KEYS } as const satisfies Record<string, NoticeKeyDef>;

export type NoticeKey = keyof typeof NOTICE_KEYS;
export type NoticeParams = Readonly<Record<string, string | number | readonly string[]>>;

/** The type a value of each kind has in a producer's `params`: a count is a number, a list is an array of names, a moment is an ISO instant (text or a Date), a name and a day are text. */
type ValueOf<K> = K extends "count" ? number : K extends "list" | "commaList" ? readonly string[] : K extends "moment" ? string | Date : string;

/** The params one key takes, exactly: each value the key names, of the type its kind says. A producer that passes a number for a name, or leaves a value out, does not compile. */
export type NoticeParamsOf<K extends NoticeKey> = { readonly [N in keyof (typeof NOTICE_KEYS)[K]["values"]]: ValueOf<(typeof NOTICE_KEYS)[K]["values"][N]> };

/** What a producer passes beside its English: a key and the values that key names. */
export type NoticeWordsRef = { [K in NoticeKey]: { key: K; params: NoticeParamsOf<K> } }[NoticeKey];

/** The parts of a notice a village can write itself. */
export type NoticePart = "title" | "body";

/** What `notifications.words` holds, and what the bell is handed. */
export interface StoredNoticeWords {
  key: NoticeKey;
  params: NoticeParams;
  own: NoticePart[];
  /** The village's time zone when the notice was made, stored with a key that has a `moment` value (shared/noticeMoment.ts); absent for every other key. */
  zone?: string;
}

/** The longest a text value may be and still be stored with the words (a ballot's title is clipped to this when it is made). */
export const NOTICE_TEXT_VALUE_MAX = 200;

/** A list value holds at most this many names, each at most NOTICE_TEXT_VALUE_MAX characters; more, or a longer name, stores no words (the same rule as a long text). */
export const NOTICE_LIST_VALUE_MAX = 20;

/** A stored `words` value never grows past this; a longer one is not stored, and the English stands. */
export const NOTICE_WORDS_MAX = 2000;

export function isNoticeKey(k: unknown): k is NoticeKey {
  return typeof k === "string" && Object.prototype.hasOwnProperty.call(NOTICE_KEYS, k);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The values a key names, each of the kind it names, and nothing else. Null when any is missing or wrong.
 *
 * `joined` is for READING a stored row only: a row stored before a value became a list carries the text the server had joined ("A and B"),
 * and still reads as that text (it was an English joiner then, and is drawn as stored), so a notice already in the bell keeps its words. Nothing
 * is ever WRITTEN that way: a producer that passes a text where a list belongs stores no words.
 */
export function cleanParams(key: NoticeKey, params: unknown, joined = false): NoticeParams | null {
  if (!params || typeof params !== "object" || Array.isArray(params)) return null;
  const out: Record<string, string | number | string[]> = {};
  for (const [name, kind] of Object.entries(NOTICE_KEYS[key].values) as [string, NoticeValueKind][]) {
    const v = (params as Record<string, unknown>)[name];
    if (kind === "list" || kind === "commaList") {
      // A list is never CUT either: more than 20 names, or a name past 200 characters, stores no words and the whole English stands. An EMPTY list
      // stores none too: a producer whose English has words for no names sends a key that is that whole sentence (shared/noticeList.ts), and one that
      // does not would read a broken sentence in the translated bell. A `list` is kept as `seatList` reads it (each name trimmed, a blank one dropped);
      // a `commaList` is a producer's own join, so a blank name in it stores nothing rather than reading differently from the English.
      if (joined && typeof v === "string") {
        if (!v.trim() || v.length > NOTICE_TEXT_VALUE_MAX) return null;
        out[name] = v;
        continue;
      }
      if (!Array.isArray(v) || v.length > NOTICE_LIST_VALUE_MAX || v.some((n) => typeof n !== "string" || n.length > NOTICE_TEXT_VALUE_MAX)) return null;
      const names = kind === "list" ? cleanNames(v as string[]) : (v as string[]);
      if (names.length === 0 || (kind === "commaList" && names.some((n) => !n.trim()))) return null;
      out[name] = names;
    } else if (kind === "count") {
      if (typeof v !== "number" || !Number.isFinite(v)) return null;
      out[name] = v;
    } else if (kind === "day") {
      if (typeof v !== "string" || !DAY.test(v)) return null;
      out[name] = v;
    } else if (kind === "moment") {
      // An instant, kept as one normalised ISO string: a date with no time or offset, a day that does not exist, or any other text stores no words.
      const at = cleanMoment(v);
      if (at === null) return null;
      out[name] = at;
    } else {
      // A value is never CLIPPED: a note cut at 200 characters would read as the whole note in the translated bell, so a longer one stores
      // no words and the stored English, which is whole, stands.
      if (typeof v !== "string" || v.length > NOTICE_TEXT_VALUE_MAX) return null;
      out[name] = v;
    }
  }
  return out;
}

/** Whether a key has a value that is an instant, so its words are stored with the village's time zone. */
export function hasMoment(key: NoticeKey): boolean {
  return (Object.values(NOTICE_KEYS[key].values) as NoticeValueKind[]).includes("moment");
}

/**
 * The JSON `insertNotification` stores, or null when there is nothing sound to store: an unknown key, a value
 * missing or of the wrong kind, a notice of another type, or a result too long. Null always means the English
 * stands alone, which is what a notice without words has always been.
 */
export function noticeWordsJson(type: string, ref: NoticeWordsRef | null | undefined, storedTitle: string, own: readonly NoticePart[], zone?: string | null): string | null {
  if (!ref || !isNoticeKey(ref.key) || NOTICE_KEYS[ref.key].type !== type) return null;
  const params = cleanParams(ref.key, ref.params as unknown);
  if (!params) return null;
  // A key with a moment is stored WITH the village's time zone (the one the producer's English was written in), so the notice means the same
  // day to everyone and a later change of the village's zone never moves it. No zone, or one the runtime does not know, stores no words.
  const zoned = hasMoment(ref.key);
  const z = zoned ? cleanZone(zone) : null;
  if (zoned && !z) return null;
  const json = JSON.stringify({ key: ref.key, params, own: Array.from(new Set(own)), title: storedTitle, ...(z ? { zone: z } : {}) });
  return json.length <= NOTICE_WORDS_MAX ? json : null;
}

/**
 * The words a stored row carries, as the bell is handed them, or null. Never throws: a malformed value, an
 * unknown key, or a row whose title has changed since (the erasure, or anything else that rewrote it) all read
 * as no words, and the stored English stands.
 */
export function readNoticeWords(raw: unknown, title: string, type: string): StoredNoticeWords | null {
  if (typeof raw !== "string" || !raw || raw.length > NOTICE_WORDS_MAX) return null;
  let w: any;
  try {
    w = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!w || typeof w !== "object" || w.title !== title || !isNoticeKey(w.key) || NOTICE_KEYS[w.key as NoticeKey].type !== type) return null;
  const params = cleanParams(w.key, w.params, true);
  if (!params) return null;
  const zone = hasMoment(w.key) ? cleanZone(w.zone) : null;
  if (hasMoment(w.key) && !zone) return null;
  const own = Array.isArray(w.own) ? (w.own.filter((p: unknown) => p === "title" || p === "body") as NoticePart[]) : [];
  return { key: w.key, params, own, ...(zone ? { zone } : {}) };
}
