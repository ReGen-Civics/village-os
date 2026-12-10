/**
 * CHANGE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/change.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const CHANGE_NOTICE_KEYS = {
  "change.reviewMany": { type: "change_request_review", values: { title: "text", count: "count" } },
  "change.reviewOne": { type: "change_request_review", values: { title: "text", count: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CHANGE_NOTICE_MESSAGES = {
  "change.reviewMany": {
    title: { message: "You are asked to review \"{title}\"", context: "notice change, title" },
    body: { message: "It changes {count} settings, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.", context: "notice change, body" },
  },
  "change.reviewOne": {
    title: { message: "You are asked to review \"{title}\"", context: "notice change, title" },
    body: { message: "It changes {count} setting, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.", context: "notice change, body" },
  },
} as const satisfies Readonly<Record<keyof typeof CHANGE_NOTICE_KEYS, NoticeKeyMessages>>;
