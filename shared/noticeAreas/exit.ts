/**
 * EXIT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/exit.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const EXIT_NOTICE_KEYS = {
  "exit.openedInvoluntary": { type: "exit_opened", values: {} },
  "exit.openedVoluntary": { type: "exit_opened", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const EXIT_NOTICE_MESSAGES = {
  "exit.openedInvoluntary": {
    title: { message: "A departure process has been opened with you", context: "notice exit, title" },
    body: { message: "The published exit policy describes each step. The stewards will walk it with you.", context: "notice exit, body" },
  },
  "exit.openedVoluntary": {
    title: { message: "Your departure process has been opened", context: "notice exit, title" },
    body: { message: "The published exit policy describes each step. The stewards will walk it with you.", context: "notice exit, body" },
  },
} as const satisfies Readonly<Record<keyof typeof EXIT_NOTICE_KEYS, NoticeKeyMessages>>;
