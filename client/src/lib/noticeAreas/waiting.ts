/**
 * WAITING NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/waiting.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as waitingNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { WAITING_NOTICE_KEYS } from "@shared/noticeAreas/waiting";

export const WAITING_NOTICE_WORDS = {
  "waiting.applicationReminder": {
    title: msg({ message: "Still waiting on a role holder: {roles}", context: "notice waiting, title" }),
    body: msg({ message: "This application has waited two days. Open it to align for the village or put it to the village.", context: "notice waiting, body" }),
  },
  "waiting.applicationReminderNoRole": {
    title: msg({ message: "Still waiting on a role holder: a role", context: "notice waiting, title" }),
    body: msg({ message: "This application has waited two days. Open it to align for the village or put it to the village.", context: "notice waiting, body" }),
  },
  "waiting.openProposal": {
    title: msg({ message: "A role proposal from outside the village waits on you: {roles}", context: "notice waiting, title" }),
    body: msg({ message: "Open it to accept the proposal for the village or decline it. It waits under Tasks on your profile too.", context: "notice waiting, body" }),
  },
  "waiting.openProposalNoRole": {
    title: msg({ message: "A role proposal from outside the village waits on you: a role", context: "notice waiting, title" }),
    body: msg({ message: "Open it to accept the proposal for the village or decline it. It waits under Tasks on your profile too.", context: "notice waiting, body" }),
  },
  "waiting.renewal": {
    title: msg({ message: "Wait for the invoice from {name} to be approved before you accept", context: "notice waiting, title" }),
    body: msg({ message: "They hold the role now, and that invoice, due by {dueOn}, is not in yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.", context: "notice waiting, body" }),
  },
  "waiting.renewalSent": {
    title: msg({ message: "Wait for the invoice from {name} to be approved before you accept", context: "notice waiting, title" }),
    body: msg({ message: "They hold the role now, and that invoice is sent and not approved yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.", context: "notice waiting, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof WAITING_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
