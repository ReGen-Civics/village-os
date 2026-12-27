/**
 * WAITING NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/waiting.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const WAITING_NOTICE_KEYS = {
  "waiting.applicationReminder": { type: "seat_application_reminder", values: { roles: "list" } },
  "waiting.applicationReminderNoRole": { type: "seat_application_reminder", values: {} },
  "waiting.openProposal": { type: "open_role_proposal_waiting", values: { roles: "list" } },
  "waiting.openProposalNoRole": { type: "open_role_proposal_waiting", values: {} },
  "waiting.renewal": { type: "seat_application_reminder", values: { name: "text", dueOn: "day" } },
  "waiting.renewalSent": { type: "seat_application_reminder", values: { name: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const WAITING_NOTICE_MESSAGES = {
  "waiting.applicationReminder": {
    title: { message: "Still waiting on a role holder: {roles}", context: "notice waiting, title" },
    body: { message: "This application has waited two days. Open it to align for the village or put it to the village.", context: "notice waiting, body" },
  },
  "waiting.applicationReminderNoRole": {
    title: { message: "Still waiting on a role holder: a role", context: "notice waiting, title" },
    body: { message: "This application has waited two days. Open it to align for the village or put it to the village.", context: "notice waiting, body" },
  },
  "waiting.openProposal": {
    title: { message: "A role proposal from outside the village waits on you: {roles}", context: "notice waiting, title" },
    body: { message: "Open it to accept the proposal for the village or decline it. It waits under Tasks on your profile too.", context: "notice waiting, body" },
  },
  "waiting.openProposalNoRole": {
    title: { message: "A role proposal from outside the village waits on you: a role", context: "notice waiting, title" },
    body: { message: "Open it to accept the proposal for the village or decline it. It waits under Tasks on your profile too.", context: "notice waiting, body" },
  },
  "waiting.renewal": {
    title: { message: "Wait for the invoice from {name} to be approved before you accept", context: "notice waiting, title" },
    body: { message: "They hold the role now, and that invoice, due by {dueOn}, is not in yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.", context: "notice waiting, body" },
  },
  "waiting.renewalSent": {
    title: { message: "Wait for the invoice from {name} to be approved before you accept", context: "notice waiting, title" },
    body: { message: "They hold the role now, and that invoice is sent and not approved yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.", context: "notice waiting, body" },
  },
} as const satisfies Readonly<Record<keyof typeof WAITING_NOTICE_KEYS, NoticeKeyMessages>>;
