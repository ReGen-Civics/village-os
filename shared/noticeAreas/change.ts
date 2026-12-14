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
  "change.answerGiven": { type: "change_request", values: { title: "text" } },
  "change.editSuggested": { type: "change_request", values: { title: "text" } },
  "change.editTakenIn": { type: "change_request", values: { title: "text" } },
  "change.editTurnedDown": { type: "change_request", values: { title: "text" } },
  "change.reviewMany": { type: "change_request_review", values: { title: "text", count: "count" } },
  "change.reviewOne": { type: "change_request_review", values: { title: "text", count: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CHANGE_NOTICE_MESSAGES = {
  "change.answerGiven": {
    title: { message: "An answer on \"{title}\"", context: "notice change, title" },
    body: { message: "Open the change request to read it.", context: "notice change, body" },
  },
  "change.editSuggested": {
    title: { message: "A suggested edit on \"{title}\"", context: "notice change, title" },
    body: { message: "Open the change request to take it in or turn it down.", context: "notice change, body" },
  },
  "change.editTakenIn": {
    title: { message: "Your edit to \"{title}\" was taken in", context: "notice change, title" },
    body: { message: "The review starts again with it.", context: "notice change, body" },
  },
  "change.editTurnedDown": {
    title: { message: "Your edit to \"{title}\" was turned down", context: "notice change, title" },
  },
  "change.reviewMany": {
    title: { message: "You are asked to review \"{title}\"", context: "notice change, title" },
    body: { message: "It changes {count} settings, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.", context: "notice change, body" },
  },
  "change.reviewOne": {
    title: { message: "You are asked to review \"{title}\"", context: "notice change, title" },
    body: { message: "It changes {count} setting, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.", context: "notice change, body" },
  },
} as const satisfies Readonly<Record<keyof typeof CHANGE_NOTICE_KEYS, NoticeKeyMessages>>;
