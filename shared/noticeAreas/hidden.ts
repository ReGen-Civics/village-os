/**
 * HIDDEN NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/hidden.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const HIDDEN_NOTICE_KEYS = {
  "hidden.mapOpen": { type: "hidden_map_opened", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const HIDDEN_NOTICE_MESSAGES = {
  "hidden.mapOpen": {
    title: { message: "Your map is open", context: "notice hidden, title" },
    body: { message: "Enough of your places are vouched for. Every place the members have logged is yours to explore.", context: "notice hidden, body" },
  },
} as const satisfies Readonly<Record<keyof typeof HIDDEN_NOTICE_KEYS, NoticeKeyMessages>>;
