import { LETTER_LOST_WORDS } from "../../shared/confirmationLetter";
import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { SESSION_NOTICE_PROOFS } from "../../shared/noticeProofs/session";
import { TASK_NOTICE_PROOFS } from "../../shared/noticeProofs/task";
import { MOON_NOTICE_PROOFS } from "../../shared/noticeProofs/moon";
import { ADVICE_NOTICES } from "../../shared/sessionAdvice";
import { SESSION_NOTICES } from "../../shared/sessions";
import { TASK_NOTICES, cutText } from "../../shared/sessionTasks";
import { LIBRARY_NOTICES } from "../../shared/sessionLibrary";
import { THANKS_WORDS } from "../../shared/moonRecap";
import { REWARD_NOTICE_WORDS } from "../../shared/moonRewardReview";
import { dueWords } from "./memberTaskNudges";
import { AGENT_PROPOSAL_WORDS } from "../../shared/agentHolders";
import { ONBOARDING_NOTICES } from "../../shared/applicantOnboarding";
import { REVIEW_WORDS } from "../../shared/applicationReview";
import { CONSENT_COPY } from "../../shared/circleConsent";
import { civilDayWords } from "../../shared/civilDay";
import { NOTES_NOTICES } from "../../shared/conversationNotes";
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
import { formatNoticeList } from "../../shared/noticeList";
import { NUDGE_WORDS } from "./applicantNudges";

/**
 * THE HAND KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/). A key whose producer builds its title in a helper
 * (`SESSION_NOTICES.nightOpen(closed.title)`) cannot be read off the call by client/src/lib/noticeKeys.gate.test.ts, which
 * instead holds the producer to the exact source text its proof names. This test runs the real helper with sample values and
 * holds the key's message, filled in the same way, to what it says, word for word. Between the two, the producer, the helper
 * and the key cannot drift apart: a changed word in the helper fails here, naming the key.
 */

type Sample = string | number | readonly string[];

/** A message with each `{name}` (or `{name, number}`) filled the way the bell fills it in English; a list as its kind says (shared/noticeList.ts). */
function fill(key: string, message: string, params: Record<string, Sample>): string {
  const kinds = NOTICE_KEYS[key as NoticeKey].values as Record<string, string>;
  return message.replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    if (Array.isArray(v)) return formatNoticeList(v, "en", kinds[name] as "list" | "commaList");
    return typeof v === "number" ? v.toLocaleString("en-US") : String(v);
  });
}

/** The title the objection notices write (server/lib/roleProposals.ts): a template over `seatList(roleNames)`. */
const OBJECTED = (roles: string) => `A member of the circle objected to your role proposal: ${roles}`;
const NEXT_MEETING = "It goes to the circle's next meeting.";

const T = "Weekly \"circle\" of Ana's";
const LONG = "Write up the garden's whole winter plan, with the beds, the seeds, the water, the hours and who holds each of them";
const TODAY = "2026-12-09";

const ROLES = ["Gate Keeper", "Seed Keeper"];
const LIST = ROLES.join(", ");
const CLOSES = "Mon 21 Dec, 12:00";
const DAY = "2026-12-21";

/** For each proved key: sample values, and the English the producer's helper writes for them. */
/** For each proved key: sample values, and the English the producer's helper writes for them. */
const MAKE: Record<string, { params: Record<string, Sample>; title: string; body?: string }> = {
  "session.nightConsented": { params: { title: T }, title: SESSION_NOTICES.nightSettled(T, true) },
  "session.nightOver": { params: { title: T }, title: SESSION_NOTICES.nightSettled(T, false) },
  "session.actionHeld": { params: { title: T }, title: SESSION_NOTICES.actionHeld(T) },
  "session.nightOpen": { params: { title: T }, title: SESSION_NOTICES.nightOpen(T) },
  "session.itemTaken": { params: { sessionTitle: T }, title: LIBRARY_NOTICES.taken(T) },
  "session.itemResolved": { params: { sessionTitle: T }, title: LIBRARY_NOTICES.resolved(T) },
  "session.itemDismissed": { params: { sessionTitle: T }, title: LIBRARY_NOTICES.dismissed(T) },
  "session.itemTakenUp": { params: {}, title: LIBRARY_NOTICES.takenUp },
  "session.itemBack": { params: {}, title: LIBRARY_NOTICES.back },
  "session.taskBack": { params: { text: cutText("Water the beds", 80) }, title: TASK_NOTICES.back("Water the beds") },
  "session.adviceGiven": { params: { advisor: "Ana" }, title: ADVICE_NOTICES.given("Ana") },
  "session.adviceDecided": { params: { asker: "Ana" }, title: ADVICE_NOTICES.decided("Ana") },
  "session.taskUnheld": { params: { sessionTitle: T, seatName: "Gate Keeper" }, title: TASK_NOTICES.unheld(T, "Gate Keeper") },
  "task.dueToday": { params: { title: "Water the beds" }, title: `Due ${dueWords(TODAY, TODAY)}: Water the beds` },
  "task.dueTomorrow": { params: { title: "Water the beds" }, title: `Due ${dueWords(TODAY, "2026-12-10")}: Water the beds` },
  "task.dueOn": { params: { dueOn: "2026-12-20", title: "Water the beds" }, title: `Due ${dueWords(TODAY, "2026-12-20")}: Water the beds` },
  "moon.recapThanked": { params: { name: "Ana" }, title: THANKS_WORDS.notice("Ana") },
  "moon.rewardChanged": { params: {}, title: REWARD_NOTICE_WORDS.changedTitle },
  "moon.rewardReply": { params: {}, title: REWARD_NOTICE_WORDS.replyTitle },
  "moon.rewardAlone": {
    params: { who: "Ana", line: "Garden hours", units: 1234 },
    title: REWARD_NOTICE_WORDS.aloneTitle,
    body: REWARD_NOTICE_WORDS.aloneBody("Ana", "Garden hours", 1234),
  },
  "application.firstReplyDue": { params: { roles: ROLES }, title: REVIEW_WORDS.firstReplyDue(ROLES) },
  "application.firstReplyReminder": { params: { roles: ROLES }, title: REVIEW_WORDS.firstReplyReminder(ROLES) },
  "application.proposalStale": { params: { roles: ROLES }, title: REVIEW_WORDS.stale(ROLES) },
  "application.reviewDue": { params: { roles: ROLES }, title: REVIEW_WORDS.reviewDue(ROLES) },
  "application.reviewReminder": { params: { roles: ROLES }, title: REVIEW_WORDS.reviewReminder(ROLES) },
  "application.conversationNudge": { params: { roles: LIST, days: 7 }, title: NUDGE_WORDS.conversation(LIST, 7) },
  "application.referenceNudge": { params: { roles: LIST, days: 1 }, title: NUDGE_WORDS.reference(LIST, 1) },
  "application.closingWarning": { params: { roles: LIST, days: 12 }, title: NUDGE_WORDS.closing(LIST, 12) },
  "application.rolesAdded": { params: { applicant: "Ana", roles: ROLES }, title: REVIEW_WORDS.rolesAdded("Ana", ROLES), body: REVIEW_WORDS.rolesAddedBody },
  "application.rolesAddedAnon": { params: { roles: ROLES }, title: REVIEW_WORDS.rolesAdded(null, ROLES), body: REVIEW_WORDS.rolesAddedBody },
  "application.rolesRemoved": { params: { applicant: "Ana", roles: ROLES }, title: REVIEW_WORDS.rolesRemoved("Ana", ROLES), body: REVIEW_WORDS.rolesRemovedBody },
  "application.rolesRemovedAnon": { params: { roles: ROLES }, title: REVIEW_WORDS.rolesRemoved(null, ROLES), body: REVIEW_WORDS.rolesRemovedBody },
  "application.timesWaiting": { params: { applicant: "Maya's friend", minutes: 45 }, title: REVIEW_WORDS.timesTitle("Maya's friend", 45), body: REVIEW_WORDS.timesBody },
  "application.timesWaitingAnon": { params: { minutes: 45 }, title: REVIEW_WORDS.timesTitle(null, 45), body: REVIEW_WORDS.timesBody },
  "application.turnWaiting": { params: { applicant: "Maya's friend", minutes: 45 }, title: REVIEW_WORDS.turnTitle("Maya's friend", 45), body: REVIEW_WORDS.turnBody },
  "application.turnWaitingAnon": { params: { minutes: 45 }, title: REVIEW_WORDS.turnTitle(null, 45), body: REVIEW_WORDS.turnBody },
  "application.newInvitationAsked": { params: { roles: ROLES }, title: DECIDE_WORDS.newInvitationAskedNotice(LIST) },
  "application.referencesAsked": { params: { roles: ROLES }, title: ONBOARDING_NOTICES.memberAskedTitle(ROLES), body: ONBOARDING_NOTICES.memberAskedBody },
  "application.referencesAskedNoRole": { params: {}, title: ONBOARDING_NOTICES.memberAskedTitle([]), body: ONBOARDING_NOTICES.memberAskedBody },
  "application.referencesIn": { params: { roles: ROLES }, title: ONBOARDING_NOTICES.referencesIn(ROLES) },
  "application.referencesInNoRole": { params: {}, title: ONBOARDING_NOTICES.referencesIn([]) },
  "application.conversationNotes": { params: { roles: ROLES }, title: NOTES_NOTICES.title(ROLES), body: NOTES_NOTICES.body },
  "application.conversationNotesNoRole": { params: {}, title: NOTES_NOTICES.title([]), body: NOTES_NOTICES.body },
  "application.keptConfirmBounced": { params: { roles: ROLES }, title: LETTER_LOST_WORDS.title(false, ROLES), body: LETTER_LOST_WORDS.keptBody },
  "application.keptConfirmSpam": { params: { roles: ROLES }, title: LETTER_LOST_WORDS.title(true, ROLES), body: LETTER_LOST_WORDS.keptBody },
  "application.unseenConfirmBounced": { params: { roles: ROLES }, title: LETTER_LOST_WORDS.title(false, ROLES), body: LETTER_LOST_WORDS.unseenBody },
  "application.unseenConfirmSpam": { params: { roles: ROLES }, title: LETTER_LOST_WORDS.title(true, ROLES), body: LETTER_LOST_WORDS.unseenBody },
  "application.arrived": { params: { roles: ROLES }, title: REVIEW_WORDS.arrived(ROLES), body: REVIEW_WORDS.consentWaitsForInterviews },
  "consent.ask": { params: { title: T, circleName: "The Gate circle", closes: CLOSES }, title: CONSENT_COPY.askTitle(T), body: CONSENT_COPY.askBody("The Gate circle", CLOSES) },
  "consent.askAgain": { params: { title: T, circleName: "The Gate circle", closes: CLOSES }, title: CONSENT_COPY.againTitle(T), body: CONSENT_COPY.askBody("The Gate circle", CLOSES) },
  "consent.objection": { params: { title: T }, title: CONSENT_COPY.objectionTitle(T), body: "Read the reason, then amend the proposal or withdraw it." },
  "consent.callAsked": { params: { title: T }, title: CONSENT_COPY.callTitle(T), body: CONSENT_COPY.paused },
  "consent.digestOne": { params: {}, title: CONSENT_COPY.digestTitle(1) },
  "consent.digestMany": { params: { count: 9 }, title: CONSENT_COPY.digestTitle(9) },
  "role.agentAdopted": { params: { agent: "Sera's helper", roles: ROLES }, title: AGENT_PROPOSAL_WORDS.keeperTold("Sera's helper", ROLES) },
  "role.agentDeclined": { params: { agent: "Sera's helper", roles: ROLES }, title: AGENT_PROPOSAL_WORDS.keeperDeclined("Sera's helper", ROLES) },
  "role.proposalObjection": { params: { roles: ROLES }, title: OBJECTED(seatList(ROLES)) },
  "role.proposalObjectionNoRole": { params: {}, title: OBJECTED(seatList([])) },
  "role.proposalObjectionCarried": { params: { roles: ROLES }, title: OBJECTED(seatList(ROLES)), body: NEXT_MEETING },
  "role.proposalObjectionCarriedNoRole": { params: {}, title: OBJECTED(seatList([])), body: NEXT_MEETING },
  "role.proposalRoundStuck": { params: { needs: 3, canAnswer: 1 }, title: CONSENT_WORDS.stuckTitle, body: CONSENT_WORDS.stuck(3, 1) },
  "role.proposalFeedback": { params: {}, title: PROPOSAL_WORDS.commentNoticeTitle },
  "role.applicationConsentAsk": { params: { roles: ROLES, closesOn: civilDayWords(DAY) }, title: CONSENT_WORDS.askTitle(ROLES), body: CONSENT_WORDS.askBody(DAY) },
  "role.proposalConsentAsk": { params: { roles: ROLES, closesOn: civilDayWords(DAY) }, title: CONSENT_WORDS.askTitle(ROLES), body: CONSENT_WORDS.askBody(DAY) },
  "role.proposalConsentAskNoRole": { params: { closesOn: civilDayWords(DAY) }, title: CONSENT_WORDS.askTitle([]), body: CONSENT_WORDS.askBody(DAY) },
  "role.proposalAdviceAsk": { params: { roles: ROLES }, title: ADVICE_WORDS.noticeTitle(seatList(ROLES)), body: ADVICE_WORDS.noticeBody },
  "role.proposalAdviceAskNoRole": { params: {}, title: ADVICE_WORDS.noticeTitle(seatList([])), body: ADVICE_WORDS.noticeBody },
  "role.tensionRaised": { params: { roleName: "Gate Keeper" }, title: TENSION_COPY.noticeTitle("Gate Keeper"), body: TENSION_COPY.noticeBody },
  "role.tensionReminder": { params: { roleName: "Gate Keeper" }, title: TENSION_COPY.reminderTitle("Gate Keeper"), body: TENSION_COPY.reminderBody },
  "role.taskHanded": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.handed("Gate Keeper", T), body: HANDOFF_NOTICES.handedBody },
  "role.taskAccepted": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.accepted("Gate Keeper", T) },
  "role.taskEdited": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.edited("Gate Keeper", T) },
  "role.taskDeclined": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.declined("Gate Keeper", T) },
  "role.taskDone": { params: { role: "Gate Keeper", title: T }, title: HANDOFF_NOTICES.done("Gate Keeper", T) },
};

const PROOFS: Record<string, unknown> = { ...SESSION_NOTICE_PROOFS, ...TASK_NOTICE_PROOFS, ...MOON_NOTICE_PROOFS, ...APPLICATION_NOTICE_PROOFS, ...CONSENT_NOTICE_PROOFS, ...ROLE_NOTICE_PROOFS };

describe("a hand key's English is the helper's English", () => {
  it("session.taskBack: a long task is cut where the helper cuts it, and the key says the cut text (the producer passes cutText(step.text, 80))", () => {
    expect(LONG.length).toBeGreaterThan(80);
    expect(fill("session.taskBack", NOTICE_KEY_MESSAGES["session.taskBack"].title.message, { text: cutText(LONG, 80) })).toBe(TASK_NOTICES.back(LONG));
    expect(cutText(LONG, 80).length).toBeLessThanOrEqual(80);
  });

  it("every proved key has a sample here, and every sample a proof", () => {
    expect(Object.keys(MAKE).sort()).toEqual(Object.keys(PROOFS).sort());
  });

  for (const [key, sample] of Object.entries(MAKE)) {
    it(`${key}: the key says what the helper writes`, () => {
      expect(key in NOTICE_KEYS, `${key} is not a key`).toBe(true);
      const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
      expect(fill(key, m.title.message, sample.params), `${key} title`).toBe(sample.title);
      if (sample.body !== undefined) expect(fill(key, m.body?.message ?? "(the key has no body)", sample.params), `${key} body`).toBe(sample.body);
      else expect(m.body, `${key}: the key carries a body its proof does not run`).toBeUndefined();
    });
  }
});
