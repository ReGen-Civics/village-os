/**
 * CALENDAR NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/calendar.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const CALENDAR_NOTICE_KEYS = {
  "calendar.pollOpen": { type: "time_poll_open", values: { title: "text" } },
  "calendar.pollOpenLeading": { type: "time_poll_open", values: { leading: "text", title: "text" } },
  "calendar.spotOpened": { type: "waitlist_promoted", values: { title: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CALENDAR_NOTICE_MESSAGES = {
  "calendar.pollOpen": {
    title: { message: "Pick a time for {title}", context: "notice calendar, title" },
  },
  "calendar.pollOpenLeading": {
    title: { message: "Pick a time for {title}", context: "notice calendar, title" },
    body: { message: "Leading now: {leading}.", context: "notice calendar, body" },
  },
  "calendar.spotOpened": {
    title: { message: "A spot opened: {title}", context: "notice calendar, title" },
    body: { message: "You were next in line, so the seat is yours. The calendar has the details.", context: "notice calendar, body" },
  },
} as const satisfies Readonly<Record<keyof typeof CALENDAR_NOTICE_KEYS, NoticeKeyMessages>>;
