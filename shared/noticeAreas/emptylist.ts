/**
 * EMPTYLIST NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 * The EMPTY CASE of a list value: the whole sentence a producer sends, as its own key, when the list has no names ("for a role"). Never a fragment.
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/emptylist.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const EMPTYLIST_NOTICE_KEYS = {
  "application.conversationNotesNoRole": { type: "application_conversation_notes", values: {} },
  "application.referencesAskedNoRole": { type: "application_references_asked", values: {} },
  "application.referencesInNoRole": { type: "application_references_in", values: {} },
  "role.proposalAdviceAskNoRole": { type: "role_proposal_advice_ask", values: {} },
  "role.proposalConsentAskNoRole": { type: "role_proposal_consent_ask", values: { closesOn: "day" } },
  "role.proposalObjectionCarriedNoRole": { type: "role_proposal_objection", values: {} },
  "role.proposalObjectionNoRole": { type: "role_proposal_objection", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const EMPTYLIST_NOTICE_MESSAGES = {
  "application.conversationNotesNoRole": {
    title: { message: "New conversation notes on an application for a role", context: "notice application, title" },
    body: { message: "Open the application to read them. They are never shown to the applicant.", context: "notice application, body" },
  },
  "application.referencesAskedNoRole": {
    title: { message: "References are asked for your application for a role", context: "notice application, title" },
    body: { message: "This is your first long-term role with us. Add the people who know your work on your application's page.", context: "notice application, body" },
  },
  "application.referencesInNoRole": {
    title: { message: "References arrived for an application for a role. Claim the ones you will follow up.", context: "notice application, title" },
  },
  "role.proposalAdviceAskNoRole": {
    title: { message: "You are asked to advise on a role proposal: a role", context: "notice role, title" },
    body: { message: "Read it and leave your advice. Advice is shared with the circle and the member; it does not count toward consent.", context: "notice role, body" },
  },
  "role.proposalConsentAskNoRole": {
    title: { message: "Your circle is asked about a role proposal: a role", context: "notice role, title" },
    body: { message: "Consent or object by {closesOn}. It waits under Tasks on your profile too.", context: "notice role, body" },
  },
  "role.proposalObjectionCarriedNoRole": {
    title: { message: "A member of the circle objected to your role proposal: a role", context: "notice role, title" },
    body: { message: "It goes to the circle's next meeting.", context: "notice role, body" },
  },
  "role.proposalObjectionNoRole": {
    title: { message: "A member of the circle objected to your role proposal: a role", context: "notice role, title" },
  },
} as const satisfies Readonly<Record<keyof typeof EMPTYLIST_NOTICE_KEYS, NoticeKeyMessages>>;
