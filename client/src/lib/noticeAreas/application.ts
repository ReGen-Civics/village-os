/**
 * APPLICATION NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/application.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as applicationNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { APPLICATION_NOTICE_KEYS } from "@shared/noticeAreas/application";

export const APPLICATION_NOTICE_WORDS = {
  "application.keptConfirmBounced": {
    title: msg({ message: "The confirmation email for an application did not arrive: {roles}", context: "notice application, title" }),
    body: msg({ message: "The address on it is still not confirmed, so other emails to it may not arrive. Open the application to read it.", context: "notice application, body" }),
  },
  "application.keptConfirmSpam": {
    title: msg({ message: "The confirmation email for an application was marked as spam: {roles}", context: "notice application, title" }),
    body: msg({ message: "The address on it is still not confirmed, so other emails to it may not arrive. Open the application to read it.", context: "notice application, body" }),
  },
  "application.unseenConfirmBounced": {
    title: msg({ message: "The confirmation email for an application did not arrive: {roles}", context: "notice application, title" }),
    body: msg({ message: "Nobody has confirmed the address, so the application can't be opened. It is cleared 48 hours after it was sent unless they confirm.", context: "notice application, body" }),
  },
  "application.unseenConfirmSpam": {
    title: msg({ message: "The confirmation email for an application was marked as spam: {roles}", context: "notice application, title" }),
    body: msg({ message: "Nobody has confirmed the address, so the application can't be opened. It is cleared 48 hours after it was sent unless they confirm.", context: "notice application, body" }),
  },
  "application.arrived": {
    title: msg({ message: "A proposal arrived for {roles}", context: "notice application, title" }),
    body: msg({ message: "The circle will be asked once the conversations are written up.", context: "notice application, body" }),
  },
  "application.closingWarning": {
    title: msg({ message: "An application for {roles} closes in {days} days unless somebody decides it", context: "notice application, title" }),
  },
  "application.conversationNotes": {
    title: msg({ message: "New conversation notes on an application for {roles}", context: "notice application, title" }),
    body: msg({ message: "Open the application to read them. They are never shown to the applicant.", context: "notice application, body" }),
  },
  "application.conversationNudge": {
    title: msg({ message: "A conversation for {roles} has been open {days} days. If you have talked, write it up", context: "notice application, title" }),
  },
  "application.firstReplyDue": {
    title: msg({ message: "A first reply is due for a proposal for {roles}", context: "notice application, title" }),
  },
  "application.firstReplyReminder": {
    title: msg({ message: "A first reply is due tomorrow for {roles}", context: "notice application, title" }),
  },
  "application.newInvitationAsked": {
    title: msg({ message: "An applicant for {roles} asked for a new invitation. Their first one expired.", context: "notice application, title" }),
  },
  "application.proposalStale": {
    title: msg({ message: "A proposal for {roles} has not moved in 10 days", context: "notice application, title" }),
  },
  "application.referenceNudge": {
    title: msg({ message: "A reference for {roles} has waited {days} days for its follow-up", context: "notice application, title" }),
  },
  "application.referencesAsked": {
    title: msg({ message: "References are asked for your application for {roles}", context: "notice application, title" }),
    body: msg({ message: "This is your first long-term role with us. Add the people who know your work on your application's page.", context: "notice application, body" }),
  },
  "application.referencesIn": {
    title: msg({ message: "References arrived for an application for {roles}. Claim the ones you will follow up.", context: "notice application, title" }),
  },
  "application.reviewDue": {
    title: msg({ message: "An application for {roles} waits for our review: invite them to the conversations, or send the not-invited letter", context: "notice application, title" }),
  },
  "application.reviewReminder": {
    title: msg({ message: "Our review is due tomorrow for an application for {roles}", context: "notice application, title" }),
  },
  "application.timesWaiting": {
    title: msg({ message: "{applicant} is waiting for times from you, for a {minutes} minute conversation", context: "notice application, title" }),
    body: msg({ message: "There is no booking link for it, so they were told you will write with times. Add your booking link in your profile settings and they can pick one, or give your times to the role that welcomes people. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" }),
  },
  "application.timesWaitingAnon": {
    title: msg({ message: "An applicant is waiting for times from you, for a {minutes} minute conversation", context: "notice application, title" }),
    body: msg({ message: "There is no booking link for it, so they were told you will write with times. Add your booking link in your profile settings and they can pick one, or give your times to the role that welcomes people. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" }),
  },
  "application.turnWaiting": {
    title: msg({ message: "{applicant} is waiting to talk with you for {minutes} minutes", context: "notice application, title" }),
    body: msg({ message: "There is nothing to do until a time is set, and their proposal's page says who sets it. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" }),
  },
  "application.turnWaitingAnon": {
    title: msg({ message: "An applicant is waiting to talk with you for {minutes} minutes", context: "notice application, title" }),
    body: msg({ message: "There is nothing to do until a time is set, and their proposal's page says who sets it. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" }),
  },
  "application.rolesAdded": {
    title: msg({ message: "{applicant} now applies for {roles}", context: "notice application, title" }),
    body: msg({ message: "They changed the roles on their application. Its conversations and the circle's asks now follow the roles it names.", context: "notice application, body" }),
  },
  "application.rolesAddedAnon": {
    title: msg({ message: "An applicant now applies for {roles}", context: "notice application, title" }),
    body: msg({ message: "They changed the roles on their application. Its conversations and the circle's asks now follow the roles it names.", context: "notice application, body" }),
  },
  "application.rolesRemoved": {
    title: msg({ message: "{applicant} no longer applies for {roles}", context: "notice application, title" }),
    body: msg({ message: "They changed the roles on their application. A conversation already booked or held stays on the record; an open ask for your circle is closed.", context: "notice application, body" }),
  },
  "application.rolesRemovedAnon": {
    title: msg({ message: "An applicant no longer applies for {roles}", context: "notice application, title" }),
    body: msg({ message: "They changed the roles on their application. A conversation already booked or held stays on the record; an open ask for your circle is closed.", context: "notice application, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof APPLICATION_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
