/**
 * CHANGE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/change.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as changeNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CHANGE_NOTICE_KEYS } from "@shared/noticeAreas/change";

export const CHANGE_NOTICE_WORDS = {
  "change.answerGiven": {
    title: msg({ message: "An answer on \"{title}\"", context: "notice change, title" }),
    body: msg({ message: "Open the change request to read it.", context: "notice change, body" }),
  },
  "change.editSuggested": {
    title: msg({ message: "A suggested edit on \"{title}\"", context: "notice change, title" }),
    body: msg({ message: "Open the change request to take it in or turn it down.", context: "notice change, body" }),
  },
  "change.editTakenIn": {
    title: msg({ message: "Your edit to \"{title}\" was taken in", context: "notice change, title" }),
    body: msg({ message: "The review starts again with it.", context: "notice change, body" }),
  },
  "change.editTurnedDown": {
    title: msg({ message: "Your edit to \"{title}\" was turned down", context: "notice change, title" }),
  },
  "change.reviewMany": {
    title: msg({ message: "You are asked to review \"{title}\"", context: "notice change, title" }),
    body: msg({ message: "It changes {count} settings, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.", context: "notice change, body" }),
  },
  "change.reviewOne": {
    title: msg({ message: "You are asked to review \"{title}\"", context: "notice change, title" }),
    body: msg({ message: "It changes {count} setting, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.", context: "notice change, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof CHANGE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
