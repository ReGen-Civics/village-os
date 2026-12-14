/**
 * WORDS NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/words.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const WORDS_NOTICE_KEYS = {
  "words.liveMany": { type: "words_live", values: { count: "count" } },
  "words.liveOne": { type: "words_live", values: { count: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const WORDS_NOTICE_MESSAGES = {
  "words.liveMany": {
    title: { message: "Your words are live: {count} changes", context: "notice words, title" },
  },
  "words.liveOne": {
    title: { message: "Your words are live: {count} change", context: "notice words, title" },
  },
} as const satisfies Readonly<Record<keyof typeof WORDS_NOTICE_KEYS, NoticeKeyMessages>>;
