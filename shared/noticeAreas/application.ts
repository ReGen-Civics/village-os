/**
 * APPLICATION NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/application.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const APPLICATION_NOTICE_KEYS = {
  "application.keptConfirmBounced": { type: "application_unconfirmed", values: { roles: "commaList" } },
  "application.keptConfirmSpam": { type: "application_unconfirmed", values: { roles: "commaList" } },
  "application.unseenConfirmBounced": { type: "application_unconfirmed", values: { roles: "commaList" } },
  "application.unseenConfirmSpam": { type: "application_unconfirmed", values: { roles: "commaList" } },
  "application.arrived": { type: "application_arrived", values: { roles: "commaList" } },
  "application.closingWarning": { type: "application_stale", values: { roles: "text", days: "count" } },
  "application.conversationNotes": { type: "application_conversation_notes", values: { roles: "commaList" } },
  "application.conversationNudge": { type: "application_interview_turn", values: { roles: "text", days: "count" } },
  "application.firstReplyDue": { type: "application_first_reply_due", values: { roles: "commaList" } },
  "application.firstReplyReminder": { type: "application_first_reply_due", values: { roles: "commaList" } },
  "application.newInvitationAsked": { type: "application_new_invitation_asked", values: { roles: "commaList" } },
  "application.proposalStale": { type: "application_stale", values: { roles: "commaList" } },
  "application.referenceNudge": { type: "application_interview_turn", values: { roles: "text", days: "count" } },
  "application.referencesAsked": { type: "application_references_asked", values: { roles: "commaList" } },
  "application.referencesIn": { type: "application_references_in", values: { roles: "commaList" } },
  "application.rolesAdded": { type: "application_roles_changed", values: { applicant: "text", roles: "commaList" } },
  "application.rolesAddedAnon": { type: "application_roles_changed", values: { roles: "commaList" } },
  "application.rolesRemoved": { type: "application_roles_changed", values: { applicant: "text", roles: "commaList" } },
  "application.rolesRemovedAnon": { type: "application_roles_changed", values: { roles: "commaList" } },
  "application.reviewDue": { type: "application_first_reply_due", values: { roles: "commaList" } },
  "application.reviewReminder": { type: "application_first_reply_due", values: { roles: "commaList" } },
  "application.timesWaiting": { type: "application_interview_turn", values: { applicant: "text", minutes: "count" } },
  "application.timesWaitingAnon": { type: "application_interview_turn", values: { minutes: "count" } },
  "application.turnWaiting": { type: "application_interview_turn", values: { applicant: "text", minutes: "count" } },
  "application.turnWaitingAnon": { type: "application_interview_turn", values: { minutes: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const APPLICATION_NOTICE_MESSAGES = {
  "application.keptConfirmBounced": {
    title: { message: "The confirmation email for an application did not arrive: {roles}", context: "notice application, title" },
    body: { message: "The address on it is still not confirmed, so other emails to it may not arrive. Open the application to read it.", context: "notice application, body" },
  },
  "application.keptConfirmSpam": {
    title: { message: "The confirmation email for an application was marked as spam: {roles}", context: "notice application, title" },
    body: { message: "The address on it is still not confirmed, so other emails to it may not arrive. Open the application to read it.", context: "notice application, body" },
  },
  "application.unseenConfirmBounced": {
    title: { message: "The confirmation email for an application did not arrive: {roles}", context: "notice application, title" },
    body: { message: "Nobody has confirmed the address, so the application can't be opened. It is cleared 48 hours after it was sent unless they confirm.", context: "notice application, body" },
  },
  "application.unseenConfirmSpam": {
    title: { message: "The confirmation email for an application was marked as spam: {roles}", context: "notice application, title" },
    body: { message: "Nobody has confirmed the address, so the application can't be opened. It is cleared 48 hours after it was sent unless they confirm.", context: "notice application, body" },
  },
  "application.arrived": {
    title: { message: "A proposal arrived for {roles}", context: "notice application, title" },
    body: { message: "The circle will be asked once the conversations are written up.", context: "notice application, body" },
  },
  "application.closingWarning": {
    title: { message: "An application for {roles} closes in {days} days unless somebody decides it", context: "notice application, title" },
  },
  "application.conversationNotes": {
    title: { message: "New conversation notes on an application for {roles}", context: "notice application, title" },
    body: { message: "Open the application to read them. They are never shown to the applicant.", context: "notice application, body" },
  },
  "application.conversationNudge": {
    title: { message: "A conversation for {roles} has been open {days} days. If you have talked, write it up", context: "notice application, title" },
  },
  "application.firstReplyDue": {
    title: { message: "A first reply is due for a proposal for {roles}", context: "notice application, title" },
  },
  "application.firstReplyReminder": {
    title: { message: "A first reply is due tomorrow for {roles}", context: "notice application, title" },
  },
  "application.newInvitationAsked": {
    title: { message: "An applicant for {roles} asked for a new invitation. Their first one expired.", context: "notice application, title" },
  },
  "application.proposalStale": {
    title: { message: "A proposal for {roles} has not moved in 10 days", context: "notice application, title" },
  },
  "application.referenceNudge": {
    title: { message: "A reference for {roles} has waited {days} days for its follow-up", context: "notice application, title" },
  },
  "application.referencesAsked": {
    title: { message: "References are asked for your application for {roles}", context: "notice application, title" },
    body: { message: "This is your first long-term role with us. Add the people who know your work on your application's page.", context: "notice application, body" },
  },
  "application.referencesIn": {
    title: { message: "References arrived for an application for {roles}. Claim the ones you will follow up.", context: "notice application, title" },
  },
  "application.reviewDue": {
    title: { message: "An application for {roles} waits for our review: invite them to the conversations, or send the not-invited letter", context: "notice application, title" },
  },
  "application.reviewReminder": {
    title: { message: "Our review is due tomorrow for an application for {roles}", context: "notice application, title" },
  },
  "application.timesWaiting": {
    title: { message: "{applicant} is waiting for times from you, for a {minutes} minute conversation", context: "notice application, title" },
    body: { message: "There is no booking link for it, so they were told you will write with times. Add your booking link in your profile settings and they can pick one, or give your times to the role that welcomes people. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" },
  },
  "application.timesWaitingAnon": {
    title: { message: "An applicant is waiting for times from you, for a {minutes} minute conversation", context: "notice application, title" },
    body: { message: "There is no booking link for it, so they were told you will write with times. Add your booking link in your profile settings and they can pick one, or give your times to the role that welcomes people. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" },
  },
  "application.turnWaiting": {
    title: { message: "{applicant} is waiting to talk with you for {minutes} minutes", context: "notice application, title" },
    body: { message: "There is nothing to do until a time is set, and their proposal's page says who sets it. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" },
  },
  "application.turnWaitingAnon": {
    title: { message: "An applicant is waiting to talk with you for {minutes} minutes", context: "notice application, title" },
    body: { message: "There is nothing to do until a time is set, and their proposal's page says who sets it. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.", context: "notice application, body" },
  },
  "application.rolesAdded": {
    title: { message: "{applicant} now applies for {roles}", context: "notice application, title" },
    body: { message: "They changed the roles on their application. Its conversations and the circle's asks now follow the roles it names.", context: "notice application, body" },
  },
  "application.rolesAddedAnon": {
    title: { message: "An applicant now applies for {roles}", context: "notice application, title" },
    body: { message: "They changed the roles on their application. Its conversations and the circle's asks now follow the roles it names.", context: "notice application, body" },
  },
  "application.rolesRemoved": {
    title: { message: "{applicant} no longer applies for {roles}", context: "notice application, title" },
    body: { message: "They changed the roles on their application. A conversation already booked or held stays on the record; an open ask for your circle is closed.", context: "notice application, body" },
  },
  "application.rolesRemovedAnon": {
    title: { message: "An applicant no longer applies for {roles}", context: "notice application, title" },
    body: { message: "They changed the roles on their application. A conversation already booked or held stays on the record; an open ask for your circle is closed.", context: "notice application, body" },
  },
} as const satisfies Readonly<Record<keyof typeof APPLICATION_NOTICE_KEYS, NoticeKeyMessages>>;
