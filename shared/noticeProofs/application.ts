/**
 * THE APPLICATION AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each key here is sent by a producer that
 * builds its English in a helper (`CONSENT_COPY.askTitle(p.title)`, `TENSION_COPY.noticeTitle(role.name)`), which the gate cannot read
 * off the call: it holds the producer to the exact source text below, and server/lib/noticeProofs.test.ts runs the real helper with
 * sample values and holds the key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

export const APPLICATION_NOTICE_PROOFS = {
  "application.firstReplyDue": { title: { src: "REVIEW_WORDS.firstReplyDue(names)", guards: ["!(reviewed)"] }, params: { roles: "names" } },
  "application.firstReplyReminder": { title: { src: "REVIEW_WORDS.firstReplyReminder(names)", guards: ["!(reviewed)"] }, params: { roles: "names" } },
  "application.proposalStale": { title: { src: "REVIEW_WORDS.stale(names)" }, params: { roles: "names" } },
  "application.reviewDue": { title: { src: "REVIEW_WORDS.reviewDue(names)", guards: ["reviewed"] }, params: { roles: "names" } },
  "application.reviewReminder": { title: { src: "REVIEW_WORDS.reviewReminder(names)", guards: ["reviewed"] }, params: { roles: "names" } },
  "application.keptConfirmBounced": {
    title: { src: "LETTER_LOST_WORDS.title(spam, names)", guards: ["kept", "!(spam)"] },
    body: { src: "kept ? LETTER_LOST_WORDS.keptBody : LETTER_LOST_WORDS.unseenBody", guards: ["kept", "!(spam)"] },
    params: { roles: "names" },
  },
  "application.keptConfirmSpam": {
    title: { src: "LETTER_LOST_WORDS.title(spam, names)", guards: ["kept", "spam"] },
    body: { src: "kept ? LETTER_LOST_WORDS.keptBody : LETTER_LOST_WORDS.unseenBody", guards: ["kept", "spam"] },
    params: { roles: "names" },
  },
  "application.unseenConfirmBounced": {
    title: { src: "LETTER_LOST_WORDS.title(spam, names)", guards: ["!(kept)", "!(spam)"] },
    body: { src: "kept ? LETTER_LOST_WORDS.keptBody : LETTER_LOST_WORDS.unseenBody", guards: ["!(kept)", "!(spam)"] },
    params: { roles: "names" },
  },
  "application.unseenConfirmSpam": {
    title: { src: "LETTER_LOST_WORDS.title(spam, names)", guards: ["!(kept)", "spam"] },
    body: { src: "kept ? LETTER_LOST_WORDS.keptBody : LETTER_LOST_WORDS.unseenBody", guards: ["!(kept)", "spam"] },
    params: { roles: "names" },
  },
  "application.arrived": {
    title: { src: "REVIEW_WORDS.arrived(names)" },
    body: { src: "REVIEW_WORDS.consentWaitsForInterviews" },
    params: { roles: "names" },
  },
  "application.closingWarning": {
    title: { src: "NUDGE_WORDS.closing(closingRoles, closeDays - age)" },
    params: { roles: "closingRoles", days: "closeDays - age" },
  },
  "application.conversationNotes": {
    title: { src: "NOTES_NOTICES.title(names)", guards: ["names.length"] },
    body: { src: "NOTES_NOTICES.body", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "application.conversationNotesNoRole": {
    title: { src: "NOTES_NOTICES.title(names)", guards: ["!(names.length)"] },
    body: { src: "NOTES_NOTICES.body", guards: ["!(names.length)"] },
    params: {},
  },
  "application.conversationNudge": {
    title: { src: "NUDGE_WORDS.conversation(roles, days)" },
    params: { roles: "roles", days: "days" },
  },
  "application.newInvitationAsked": {
    title: { src: "title" },
    params: { roles: "roles" },
  },
  "application.referenceNudge": {
    title: { src: "NUDGE_WORDS.reference(roles, days)" },
    params: { roles: "roles", days: "days" },
  },
  "application.referencesAsked": {
    title: { src: "ONBOARDING_NOTICES.memberAskedTitle(names)", guards: ["names.length"] },
    body: { src: "ONBOARDING_NOTICES.memberAskedBody", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "application.referencesAskedNoRole": {
    title: { src: "ONBOARDING_NOTICES.memberAskedTitle(names)", guards: ["!(names.length)"] },
    body: { src: "ONBOARDING_NOTICES.memberAskedBody", guards: ["!(names.length)"] },
    params: {},
  },
  "application.referencesIn": {
    title: { src: "ONBOARDING_NOTICES.referencesIn(names)", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "application.referencesInNoRole": {
    title: { src: "ONBOARDING_NOTICES.referencesIn(names)", guards: ["!(names.length)"] },
    params: {},
  },
  // A changed application's roles (server/lib/applicationRoles.ts): one key with the applicant's first name, one without.
  "application.rolesAdded": {
    title: { src: "REVIEW_WORDS.rolesAdded(name, names(r.added))", guards: ["name"] },
    body: { src: "REVIEW_WORDS.rolesAddedBody", guards: ["name"] },
    params: { applicant: "name", roles: "names(r.added)" },
  },
  "application.rolesAddedAnon": {
    title: { src: "REVIEW_WORDS.rolesAdded(name, names(r.added))", guards: ["!(name)"] },
    body: { src: "REVIEW_WORDS.rolesAddedBody", guards: ["!(name)"] },
    params: { roles: "names(r.added)" },
  },
  "application.rolesRemoved": {
    title: { src: "REVIEW_WORDS.rolesRemoved(name, names(r.removed))", guards: ["name"] },
    body: { src: "REVIEW_WORDS.rolesRemovedBody", guards: ["name"] },
    params: { applicant: "name", roles: "names(r.removed)" },
  },
  "application.rolesRemovedAnon": {
    title: { src: "REVIEW_WORDS.rolesRemoved(name, names(r.removed))", guards: ["!(name)"] },
    body: { src: "REVIEW_WORDS.rolesRemovedBody", guards: ["!(name)"] },
    params: { roles: "names(r.removed)" },
  },
  // `writes`: nobody can book it, so the interviewer owes the applicant times (server/lib/applicationReview.ts `tellInterviewers`).
  // The gate reads a body that picks between two consts as one expression, so each proof names the whole choice and its guard.
  "application.timesWaiting": {
    title: { src: "REVIEW_WORDS.timesTitle(applicant, minutes)", guards: ["writes"] },
    body: { src: "writes ? REVIEW_WORDS.timesBody : REVIEW_WORDS.turnBody", guards: ["writes"] },
    params: { applicant: "applicant", minutes: "minutes" },
  },
  "application.timesWaitingAnon": {
    title: { src: "REVIEW_WORDS.timesTitle(applicant, minutes)", guards: ["writes"] },
    body: { src: "writes ? REVIEW_WORDS.timesBody : REVIEW_WORDS.turnBody", guards: ["writes"] },
    params: { minutes: "minutes" },
  },
  "application.turnWaiting": {
    title: { src: "REVIEW_WORDS.turnTitle(applicant, minutes)", guards: ["!(writes)"] },
    body: { src: "writes ? REVIEW_WORDS.timesBody : REVIEW_WORDS.turnBody", guards: ["!(writes)"] },
    params: { applicant: "applicant", minutes: "minutes" },
  },
  "application.turnWaitingAnon": {
    title: { src: "REVIEW_WORDS.turnTitle(applicant, minutes)", guards: ["!(writes)"] },
    body: { src: "writes ? REVIEW_WORDS.timesBody : REVIEW_WORDS.turnBody", guards: ["!(writes)"] },
    params: { minutes: "minutes" },
  },
} as const satisfies Record<string, NoticeProof>;
