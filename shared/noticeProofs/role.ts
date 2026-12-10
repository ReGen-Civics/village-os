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
    params: { agent: "agent.name", roles: "namesOf(roles).join(\", \")" },
  },
  "role.agentDeclined": {
    title: { src: "AGENT_PROPOSAL_WORDS.keeperDeclined(p.body.agent.name, namesOf(await rolesOf(pool, p)))" },
    params: { agent: "p.body.agent.name", roles: "namesOf(await rolesOf(pool, p)).join(\", \")" },
  },
  "role.openProposalConsentAfterTalks": {
    title: { src: "`Consent is asked for ${roleList}`" },
    params: { roles: "roleList" },
  },
  "role.proposalAdviceAsk": {
    title: { src: "ADVICE_WORDS.noticeTitle(seatList(names))" },
    body: { src: "ADVICE_WORDS.noticeBody" },
    params: { roles: "seatList(names)" },
  },
  "role.proposalConsentAsk": {
    title: { src: "CONSENT_WORDS.askTitle(names)" },
    body: { src: "CONSENT_WORDS.askBody(closesOn)" },
    params: { roles: "seatList(names)", closesOn: "closesOn" },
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
