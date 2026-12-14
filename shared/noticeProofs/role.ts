/**
 * THE ROLE AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each key here is sent by a producer that
 * builds its English in a helper (`CONSENT_COPY.askTitle(p.title)`, `TENSION_COPY.noticeTitle(role.name)`), which the gate cannot read
 * off the call: it holds the producer to the exact source text below, and server/lib/noticeProofs.test.ts runs the real helper with
 * sample values and holds the key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

export const ROLE_NOTICE_PROOFS = {
  "role.agentAdopted": {
    title: { src: "AGENT_PROPOSAL_WORDS.keeperTold(agent.name, namesOf(roles))" },
    params: { agent: "agent.name", roles: "namesOf(roles)" },
  },
  "role.agentDeclined": {
    title: { src: "AGENT_PROPOSAL_WORDS.keeperDeclined(p.body.agent.name, namesOf(await rolesOf(pool, p)))" },
    params: { agent: "p.body.agent.name", roles: "namesOf(await rolesOf(pool, p))" },
  },
  // The two objection notices write their title as a template over `roleList` (seatList(roleNames)); the proof pins that text, and noticeProofs.test.ts says it with the real seatList.
  "role.proposalObjection": {
    title: { src: "`A member of the circle objected to your role proposal: ${roleList}`", guards: ["roleNames.length"] },
    params: { roles: "roleNames" },
  },
  "role.proposalObjectionNoRole": {
    title: { src: "`A member of the circle objected to your role proposal: ${roleList}`", guards: ["!(roleNames.length)"] },
    params: {},
  },
  "role.proposalObjectionCarriedNoRole": {
    title: { src: "`A member of the circle objected to your role proposal: ${roleList}`", guards: ["!(roleNames.length)"] },
    params: {},
  },
  "role.proposalObjectionCarried": {
    title: { src: "`A member of the circle objected to your role proposal: ${roleList}`", guards: ["roleNames.length"] },
    params: { roles: "roleNames" },
  },
  "role.proposalAdviceAsk": {
    title: { src: "ADVICE_WORDS.noticeTitle(seatList(names))", guards: ["names.length"] },
    body: { src: "ADVICE_WORDS.noticeBody", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "role.proposalAdviceAskNoRole": {
    title: { src: "ADVICE_WORDS.noticeTitle(seatList(names))", guards: ["!(names.length)"] },
    body: { src: "ADVICE_WORDS.noticeBody", guards: ["!(names.length)"] },
    params: {},
  },
  // The consent ask sent when an applicant changes the roles on an application (server/lib/applicationRoles.ts).
  "role.applicationConsentAsk": {
    title: { src: "CONSENT_WORDS.askTitle(allNames)" },
    body: { src: "CONSENT_WORDS.askBody(closesOn)" },
    params: { roles: "allNames", closesOn: "closesOn" },
  },
  "role.proposalConsentAsk": {
    title: { src: "CONSENT_WORDS.askTitle(names)", guards: ["names.length"] },
    body: { src: "CONSENT_WORDS.askBody(closesOn)", guards: ["names.length"] },
    params: { roles: "names", closesOn: "closesOn" },
  },
  "role.proposalConsentAskNoRole": {
    title: { src: "CONSENT_WORDS.askTitle(names)", guards: ["!(names.length)"] },
    body: { src: "CONSENT_WORDS.askBody(closesOn)", guards: ["!(names.length)"] },
    params: { closesOn: "closesOn" },
  },
  "role.proposalFeedback": {
    title: { src: "PROPOSAL_WORDS.commentNoticeTitle" },
    params: {  },
  },
  "role.proposalRoundStuck": {
    title: { src: "CONSENT_WORDS.stuckTitle" },
    body: { src: "CONSENT_WORDS.stuck(round.needs, round.canAnswer)" },
    params: { needs: "round.needs", canAnswer: "round.canAnswer" },
  },
  "role.tensionRaised": {
    title: { src: "TENSION_COPY.noticeTitle(role.name)" },
    body: { src: "TENSION_COPY.noticeBody" },
    params: { roleName: "role.name" },
  },
  "role.tensionReminder": {
    title: { src: "TENSION_COPY.reminderTitle(roles.get(t.roleId)?.name || t.roleId)" },
    body: { src: "TENSION_COPY.reminderBody" },
    params: { roleName: "roles.get(t.roleId)?.name || t.roleId" },
  },
  "role.taskHanded": {
    title: { src: "HANDOFF_NOTICES.handed(role, s.words.title).slice(0, 255)" },
    body: { src: "HANDOFF_NOTICES.handedBody" },
    params: { role: "role", title: "s.words.title" },
  },
  "role.taskAccepted": {
    title: { src: "HANDOFF_NOTICES.accepted(role, title).slice(0, 255)" },
    params: { role: "role", title: "title" },
  },
  "role.taskEdited": {
    title: { src: "HANDOFF_NOTICES.edited(role, title).slice(0, 255)" },
    params: { role: "role", title: "title" },
  },
  "role.taskDeclined": {
    title: { src: "HANDOFF_NOTICES.declined(role, title).slice(0, 255)" },
    params: { role: "role", title: "title" },
  },
  "role.taskDone": {
    title: { src: "HANDOFF_NOTICES.done(roles.get(d.roleId)?.name || d.roleId, d.title).slice(0, 255)" },
    params: { role: "roles.get(d.roleId)?.name || d.roleId", title: "d.title" },
  },
} as const satisfies Record<string, NoticeProof>;
