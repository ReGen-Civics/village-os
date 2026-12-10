/**
 * EMPTYLIST NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/emptylist.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as emptylistNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { EMPTYLIST_NOTICE_KEYS } from "@shared/noticeAreas/emptylist";

export const EMPTYLIST_NOTICE_WORDS = {
  "application.conversationNotesNoRole": {
    title: msg({ message: "New conversation notes on an application for a role", context: "notice application, title" }),
    body: msg({ message: "Open the application to read them. They are never shown to the applicant.", context: "notice application, body" }),
  },
  "application.referencesAskedNoRole": {
    title: msg({ message: "References are asked for your application for a role", context: "notice application, title" }),
    body: msg({ message: "This is your first long-term role with us. Add the people who know your work on your application's page.", context: "notice application, body" }),
  },
  "application.referencesInNoRole": {
    title: msg({ message: "References arrived for an application for a role. Claim the ones you will follow up.", context: "notice application, title" }),
  },
  "role.proposalAdviceAskNoRole": {
    title: msg({ message: "You are asked to advise on a role proposal: a role", context: "notice role, title" }),
    body: msg({ message: "Read it and leave your advice. Advice is shared with the circle and the member; it does not count toward consent.", context: "notice role, body" }),
  },
  "role.proposalConsentAskNoRole": {
    title: msg({ message: "Your circle is asked about a role proposal: a role", context: "notice role, title" }),
    body: msg({ message: "Consent or object by {closesOn}. It waits under Tasks on your profile too.", context: "notice role, body" }),
  },
  "role.proposalObjectionCarriedNoRole": {
    title: msg({ message: "A member of the circle objected to your role proposal: a role", context: "notice role, title" }),
    body: msg({ message: "It goes to the circle's next meeting.", context: "notice role, body" }),
  },
  "role.proposalObjectionNoRole": {
    title: msg({ message: "A member of the circle objected to your role proposal: a role", context: "notice role, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof EMPTYLIST_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
