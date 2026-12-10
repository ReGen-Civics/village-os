/**
 * ASK NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/ask.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const ASK_NOTICE_KEYS = {
  "ask.asked": { type: "ask", values: { name: "text" } },
  "ask.done": { type: "ask", values: { name: "text" } },
  "ask.notMine": { type: "ask", values: { name: "text" } },
  "ask.stuck": { type: "ask", values: { name: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const ASK_NOTICE_MESSAGES = {
  "ask.asked": {
    title: { message: "{name} asked you something", context: "notice ask, title" },
  },
  "ask.done": {
    title: { message: "{name} did what you asked", context: "notice ask, title" },
  },
  "ask.notMine": {
    title: { message: "{name} says this one is not theirs", context: "notice ask, title" },
  },
  "ask.stuck": {
    title: { message: "{name} is stuck until you do something", context: "notice ask, title" },
  },
} as const satisfies Readonly<Record<keyof typeof ASK_NOTICE_KEYS, NoticeKeyMessages>>;
