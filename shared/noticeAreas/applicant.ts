/**
 * APPLICANT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/applicant.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const APPLICANT_NOTICE_KEYS = {
  "applicant.termsApplicationChanged": { type: "applicant_update", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const APPLICANT_NOTICE_MESSAGES = {
  "applicant.termsApplicationChanged": {
    title: { message: "The terms for your application changed", context: "notice applicant, title" },
    body: { message: "We changed some of the terms we suggest. Open your status page to read them, and tell us what you think.", context: "notice applicant, body" },
  },
} as const satisfies Readonly<Record<keyof typeof APPLICANT_NOTICE_KEYS, NoticeKeyMessages>>;
