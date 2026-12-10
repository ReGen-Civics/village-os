import { describe, expect, it } from "vitest";
import { AGENT_PROPOSAL_WORDS } from "../../shared/agentHolders";
import { ONBOARDING_NOTICES } from "../../shared/applicantOnboarding";
import { REVIEW_WORDS } from "../../shared/applicationReview";
import { CONSENT_COPY } from "../../shared/circleConsent";
import { civilDayWords } from "../../shared/civilDay";
import { NOTES_NOTICES } from "../../shared/conversationNotes";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { APPLICATION_NOTICE_PROOFS } from "../../shared/noticeProofs/application";
import { CONSENT_NOTICE_PROOFS } from "../../shared/noticeProofs/consent";
import { ROLE_NOTICE_PROOFS } from "../../shared/noticeProofs/role";
import { DECIDE_WORDS } from "../../shared/openProposalDecide";
import { ADVICE_WORDS } from "../../shared/proposalAskedRoles";
import { CONSENT_WORDS } from "../../shared/roleProposalConsent";
import { PROPOSAL_WORDS } from "../../shared/roleProposals";
import { HANDOFF_NOTICES } from "../../shared/roleTaskHandoff";
import { TENSION_COPY } from "../../shared/roleTensions";
import { seatList } from "../../shared/seatApplications";
import { NUDGE_WORDS } from "./applicantNudges";

/**
 * THE HAND KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/). A key whose producer builds its title in a helper
 * (`CONSENT_COPY.askTitle(p.title)`) cannot be read off the call by client/src/lib/noticeKeys.gate.test.ts, which instead holds the
 * producer to the exact source text its proof names. This test runs the real helper with sample values and holds the key's message,
 * filled in the same way, to what it says, word for word. Between the two, the producer, the helper and the key cannot drift apart:
 * a changed word in the helper fails here, naming the key. (Roles, applications and consent asks; the proofs of the other areas are
 * run the same way where they live.)
 */

/** A message with each `{name}` filled the way the bell fills it in English. */
function fill(message: string, params: Record<string, string | number>): string {
  return message.replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    return typeof v === "number" ? v.toLocaleString("en-US") : String(v);
  });
}

const ROLES = ["Gate Keeper", "Seed Keeper"];
const LIST = ROLES.join(", ");
const T = "Weekly \"circle\" of Ana's";
const CLOSES = "Mon 21 Dec, 12:00";
const DAY = "2026-12-21";

/** For each proved key: sample values, and the English the producer's helper writes for them. */
const MAKE: Record<string, { params: Record<string, string | number>; title: string; body?: string }> = {
  "application.conversationNudge": { params: { roles: LIST, days: 7 }, title: NUDGE_WORDS.conversation(LIST, 7) },
  "application.referenceNudge": { params: { roles: LIST, days: 1 }, title: NUDGE_WORDS.reference(LIST, 1) },
  "application.closingWarning": { params: { roles: LIST, days: 12 }, title: NUDGE_WORDS.closing(LIST, 12) },
  "application.turnWaiting": { params: { applicant: "Maya's friend", minutes: 45 }, title: REVIEW_WORDS.turnTitle("Maya's friend", 45), body: REVIEW_WORDS.turnBody },
  "application.turnWaitingAnon": { params: { minutes: 45 }, title: REVIEW_WORDS.turnTitle(null, 45), body: REVIEW_WORDS.turnBody },
  "application.newInvitationAsked": { params: { roles: LIST }, title: DECIDE_WORDS.newInvitationAskedNotice(LIST) },
  "application.referencesAsked": { params: { roles: LIST }, title: ONBOARDING_NOTICES.memberAskedTitle(ROLES), body: ONBOARDING_NOTICES.memberAskedBody },
  "application.referencesIn": { params: { roles: LIST }, title: ONBOARDING_NOTICES.referencesIn(ROLES) },
  "application.conversationNotes": { params: { roles: LIST }, title: NOTES_NOTICES.title(ROLES), body: NOTES_NOTICES.body },
  "application.arrived": { params: { roles: LIST }, title: REVIEW_WORDS.arrived(ROLES), body: REVIEW_WORDS.consentWaitsForInterviews },
  "consent.ask": { params: { title: T, circleName: "The Gate circle", closes: CLOSES }, title: CONSENT_COPY.askTitle(T), body: CONSENT_COPY.askBody("The Gate circle", CLOSES) },
  "consent.askAgain": { params: { title: T, circleName: "The Gate circle", closes: CLOSES }, title: CONSENT_COPY.againTitle(T), body: CONSENT_COPY.askBody("The Gate circle", CLOSES) },
  "consent.objection": { params: { title: T }, title: CONSENT_COPY.objectionTitle(T), body: "Read the reason, then amend the proposal or withdraw it." },
  "consent.callAsked": { params: { title: T }, title: CONSENT_COPY.callTitle(T), body: CONSENT_COPY.paused },
  "consent.outcome": { params: { title: T }, title: CONSENT_COPY.outcomeTitle(T) },
  "consent.digestOne": { params: {}, title: CONSENT_COPY.digestTitle(1) },
  "consent.digestMany": { params: { count: 9 }, title: CONSENT_COPY.digestTitle(9) },
  // The title is a template in the producer (server/lib/applicationReview.ts); its body adds a line about agents, which the key leaves to the stored text.
  "role.openProposalConsentAfterTalks": { params: { roles: LIST }, title: `Consent is asked for ${LIST}` },
  "role.agentAdopted": { params: { agent: "Sera's helper", roles: LIST }, title: AGENT_PROPOSAL_WORDS.keeperTold("Sera's helper", ROLES) },
  "role.agentDeclined": { params: { agent: "Sera's helper", roles: LIST }, title: AGENT_PROPOSAL_WORDS.keeperDeclined("Sera's helper", ROLES) },
  "role.proposalRoundStuck": { params: { needs: 3, canAnswer: 1 }, title: CONSENT_WORDS.stuckTitle, body: CONSENT_WORDS.stuck(3, 1) },
  "role.proposalFeedback": { params: {}, title: PROPOSAL_WORDS.commentNoticeTitle },
  "role.proposalConsentAsk": { params: { roles: seatList(ROLES), closesOn: civilDayWords(DAY) }, title: CONSENT_WORDS.askTitle(ROLES), body: CONSENT_WORDS.askBody(DAY) },
  "role.proposalAdviceAsk": { params: { roles: seatList(ROLES) }, title: ADVICE_WORDS.noticeTitle(seatList(ROLES)), body: ADVICE_WORDS.noticeBody },
  "role.tensionRaised": { params: { roleName: "Gate Keeper" }, title: TENSION_COPY.noticeTitle("Gate Keeper"), body: TENSION_COPY.noticeBody },
  "role.tensionReminder": { params: { roleName: "Gate Keeper" }, title: TENSION_COPY.reminderTitle("Gate Keeper"), body: TENSION_COPY.reminderBody },
  "role.taskHanded": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.handed("Gate Keeper", T), body: HANDOFF_NOTICES.handedBody },
  "role.taskAccepted": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.accepted("Gate Keeper", T) },
  "role.taskEdited": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.edited("Gate Keeper", T) },
  "role.taskDeclined": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.declined("Gate Keeper", T) },
  "role.taskDone": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.done("Gate Keeper", T) },
};

const PROOFS: Record<string, unknown> = { ...APPLICATION_NOTICE_PROOFS, ...CONSENT_NOTICE_PROOFS, ...ROLE_NOTICE_PROOFS };

describe("a hand key's English is the helper's English (roles, applications, consent asks)", () => {
  it("every proved key has a sample here, and every sample a proof", () => {
    expect(Object.keys(MAKE).sort()).toEqual(Object.keys(PROOFS).sort());
  });

  for (const [key, sample] of Object.entries(MAKE)) {
    it(`${key}: the key says what the helper writes`, () => {
      expect(key in NOTICE_KEYS, `${key} is not a key`).toBe(true);
      const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
      expect(fill(m.title.message, sample.params), `${key} title`).toBe(sample.title);
      if (sample.body !== undefined) expect(fill(m.body?.message ?? "(the key has no body)", sample.params), `${key} body`).toBe(sample.body);
      else expect(m.body, `${key}: the key carries a body its proof does not run`).toBeUndefined();
    });
  }
});
