/**
 * MODERATION NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/moderation.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const MODERATION_NOTICE_KEYS = {
  "moderation.photoFlagged": { type: "moderation", values: {} },
  "moderation.photoTakeDown": { type: "moderation", values: {} },
  "moderation.reportBeenReviewed": { type: "moderation", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const MODERATION_NOTICE_MESSAGES = {
  "moderation.photoFlagged": {
    title: { message: "A photograph on the map was flagged for review", context: "notice moderation, title" },
  },
  "moderation.photoTakeDown": {
    title: { message: "Someone asked for a photograph of themselves to come down", context: "notice moderation, title" },
  },
  "moderation.reportBeenReviewed": {
    title: { message: "Your report has been reviewed", context: "notice moderation, title" },
    body: { message: "A steward read what you flagged and closed the report. What follows stays between them and the person involved.", context: "notice moderation, body" },
  },
} as const satisfies Readonly<Record<keyof typeof MODERATION_NOTICE_KEYS, NoticeKeyMessages>>;
