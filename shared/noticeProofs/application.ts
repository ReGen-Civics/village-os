/**
 * THE APPLICATION AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each key here is sent by a producer that
 * builds its English in a helper (`CONSENT_COPY.askTitle(p.title)`, `TENSION_COPY.noticeTitle(role.name)`), which the gate cannot read
 * off the call: it holds the producer to the exact source text below, and server/lib/noticeProofs.test.ts runs the real helper with
 * sample values and holds the key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

export const APPLICATION_NOTICE_PROOFS = {
  "application.arrived": {
    title: { src: "REVIEW_WORDS.arrived(names)" },
    body: { src: "REVIEW_WORDS.consentWaitsForInterviews" },
    params: { roles: "names.join(\", \")" },
  },
  "application.closingWarning": {
    title: { src: "NUDGE_WORDS.closing(closingRoles, closeDays - age)" },
    params: { roles: "closingRoles", days: "closeDays - age" },
  },
  "application.conversationNotes": {
    title: { src: "NOTES_NOTICES.title(names)" },
    body: { src: "NOTES_NOTICES.body" },
    params: { roles: "names.join(\", \") || \"a role\"" },
  },
  "application.conversationNudge": {
    title: { src: "NUDGE_WORDS.conversation(roles, days)" },
    params: { roles: "roles", days: "days" },
  },
  "application.newInvitationAsked": {
    title: { src: "title" },
    params: { roles: "roles.join(\", \")" },
  },
  "application.referenceNudge": {
    title: { src: "NUDGE_WORDS.reference(roles, days)" },
    params: { roles: "roles", days: "days" },
  },
  "application.referencesAsked": {
    title: { src: "ONBOARDING_NOTICES.memberAskedTitle(names)" },
    body: { src: "ONBOARDING_NOTICES.memberAskedBody" },
    params: { roles: "names.join(\", \") || \"a role\"" },
  },
  "application.referencesIn": {
    title: { src: "ONBOARDING_NOTICES.referencesIn(names)" },
    params: { roles: "names.join(\", \") || \"a role\"" },
  },
  "application.turnWaiting": {
    title: { src: "REVIEW_WORDS.turnTitle(applicant, minutes)" },
    body: { src: "REVIEW_WORDS.turnBody" },
    params: { applicant: "applicant", minutes: "minutes" },
  },
  "application.turnWaitingAnon": {
    title: { src: "REVIEW_WORDS.turnTitle(applicant, minutes)" },
    body: { src: "REVIEW_WORDS.turnBody" },
    params: { minutes: "minutes" },
  },
} as const satisfies Record<string, NoticeProof>;
