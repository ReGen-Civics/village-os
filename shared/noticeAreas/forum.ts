/**
 * FORUM NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/forum.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const FORUM_NOTICE_KEYS = {
  "forum.mentionedYou": { type: "mention", values: { name: "text", title: "text" } },
  "forum.newActivity": { type: "thread_activity", values: { title: "text" } },
  "forum.repliedIn": { type: "forum_reply", values: { name: "text", title: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const FORUM_NOTICE_MESSAGES = {
  "forum.mentionedYou": {
    title: { message: "{name} mentioned you in \"{title}\"", context: "notice forum, title" },
  },
  "forum.newActivity": {
    title: { message: "New activity in \"{title}\"", context: "notice forum, title" },
  },
  "forum.repliedIn": {
    title: { message: "{name} replied in \"{title}\"", context: "notice forum, title" },
  },
} as const satisfies Readonly<Record<keyof typeof FORUM_NOTICE_KEYS, NoticeKeyMessages>>;
