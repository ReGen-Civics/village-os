/**
 * THANKS NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/thanks.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const THANKS_NOTICE_KEYS = {
  "thanks.sentAppreciation": { type: "gratitude", values: { name: "text" } },
  "thanks.sentHeartPost": { type: "gratitude", values: { name: "text" } },
  "thanks.someoneThanked": { type: "gratitude", values: {} },
  "thanks.thankedYou": { type: "gratitude", values: { name: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const THANKS_NOTICE_MESSAGES = {
  "thanks.sentAppreciation": {
    title: { message: "{name} sent you appreciation", context: "notice thanks, title" },
  },
  "thanks.sentHeartPost": {
    title: { message: "{name} sent a heart on your post", context: "notice thanks, title" },
  },
  "thanks.someoneThanked": {
    title: { message: "Someone thanked you", context: "notice thanks, title" },
  },
  "thanks.thankedYou": {
    title: { message: "{name} thanked you", context: "notice thanks, title" },
  },
} as const satisfies Readonly<Record<keyof typeof THANKS_NOTICE_KEYS, NoticeKeyMessages>>;
