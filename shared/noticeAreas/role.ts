/**
 * ROLE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/role.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const ROLE_NOTICE_KEYS = {
  "role.accessToGive": { type: "role_access", values: { roleName: "text", item: "text" } },
  "role.accessToTakeBack": { type: "role_access", values: { roleName: "text", item: "text" } },
  "role.agentAdopted": { type: "open_role_proposal_decided", values: { agent: "text", roles: "commaList" } },
  "role.agentDeclined": { type: "open_role_proposal_decided", values: { agent: "text", roles: "commaList" } },
  "role.appointed": { type: "role_appointed", values: { name: "text" } },
  "role.appointedUntil": { type: "role_appointed", values: { name: "text", endsOn: "day" } },
  "role.proposalAdviceAsk": { type: "role_proposal_advice_ask", values: { roles: "list" } },
  "role.applicationConsentAsk": { type: "open_role_proposal_consent_ask", values: { roles: "list", closesOn: "day" } },
  "role.proposalConsentAsk": { type: "role_proposal_consent_ask", values: { roles: "list", closesOn: "day" } },
  "role.proposalFeedback": { type: "role_proposal_feedback", values: {} },
  "role.proposalObjection": { type: "role_proposal_objection", values: { roles: "list" } },
  "role.proposalObjectionCarried": { type: "role_proposal_objection", values: { roles: "list" } },
  "role.proposalRoundStuck": { type: "role_proposal_round_stuck", values: { needs: "count", canAnswer: "count" } },
  "role.renewedOnNewTerms": { type: "role_appointed", values: { name: "text" } },
  "role.taskAccepted": { type: "role_task_accepted", values: { role: "text", title: "text" } },
  "role.taskDeclined": { type: "role_task_declined", values: { role: "text", title: "text" } },
  "role.taskDone": { type: "role_task_done", values: { role: "text", title: "text" } },
  "role.taskEdited": { type: "role_task_edited", values: { role: "text", title: "text" } },
  "role.taskHanded": { type: "role_task_handed", values: { role: "text", title: "text" } },
  "role.tensionRaised": { type: "role_tension_raised", values: { roleName: "text" } },
  "role.tensionReminder": { type: "role_tension_reminder", values: { roleName: "text" } },
  "role.tookUpRole": { type: "role_appointed", values: { name: "text" } },
  "role.villageStartedItsGame": { type: "role_appointed", values: { roleName: "text", endsOn: "day" } },
  "role.villageVotedBack": { type: "role_appointed", values: { who: "text", endsOn: "moment" } },
  "role.villageVotedInto": { type: "role_appointed", values: { who: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const ROLE_NOTICE_MESSAGES = {
  "role.accessToGive": {
    title: { message: "Access to give for {roleName}: {item}", context: "notice role, title" },
  },
  "role.accessToTakeBack": {
    title: { message: "Access to take back for {roleName}: {item}", context: "notice role, title" },
  },
  "role.agentAdopted": {
    title: { message: "The circle adopted {agent} for {roles}", context: "notice role, title" },
  },
  "role.agentDeclined": {
    title: { message: "The circle declined {agent} for {roles}", context: "notice role, title" },
  },
  "role.appointed": {
    title: { message: "You were appointed to the {name}", context: "notice role, title" },
  },
  "role.appointedUntil": {
    title: { message: "You were appointed to the {name}, until {endsOn}", context: "notice role, title" },
  },
  "role.proposalAdviceAsk": {
    title: { message: "You are asked to advise on a role proposal: {roles}", context: "notice role, title" },
    body: { message: "Read it and leave your advice. Advice is shared with the circle and the member; it does not count toward consent.", context: "notice role, body" },
  },
  "role.applicationConsentAsk": {
    title: { message: "Your circle is asked about a role proposal: {roles}", context: "notice role, title" },
    body: { message: "Consent or object by {closesOn}. It waits under Tasks on your profile too.", context: "notice role, body" },
  },
  "role.proposalConsentAsk": {
    title: { message: "Your circle is asked about a role proposal: {roles}", context: "notice role, title" },
    body: { message: "Consent or object by {closesOn}. It waits under Tasks on your profile too.", context: "notice role, body" },
  },
  "role.proposalFeedback": {
    title: { message: "A member left feedback on your role proposal", context: "notice role, title" },
  },
  "role.proposalObjection": {
    title: { message: "A member of the circle objected to your role proposal: {roles}", context: "notice role, title" },
  },
  "role.proposalObjectionCarried": {
    title: { message: "A member of the circle objected to your role proposal: {roles}", context: "notice role, title" },
    body: { message: "It goes to the circle's next meeting.", context: "notice role, body" },
  },
  "role.proposalRoundStuck": {
    title: { message: "A role proposal's round cannot pass as it stands", context: "notice role, title" },
    body: { message: "The village's fewest yeses is {needs}, and only {canAnswer} of the people asked can still answer, so this round cannot pass. It waits until more people hold the roles asked or the fewest yeses is lowered. Nothing decides it on its own.", context: "notice role, body" },
  },
  "role.renewedOnNewTerms": {
    title: { message: "Your role as {name} was renewed on your new terms", context: "notice role, title" },
  },
  "role.taskAccepted": {
    title: { message: "{role} accepted: {title}", context: "notice role, title" },
  },
  "role.taskDeclined": {
    title: { message: "{role} declined: {title}", context: "notice role, title" },
  },
  "role.taskDone": {
    title: { message: "{role} finished: {title}", context: "notice role, title" },
  },
  "role.taskEdited": {
    title: { message: "{role} suggested a change: {title}", context: "notice role, title" },
  },
  "role.taskHanded": {
    title: { message: "For {role}: {title}", context: "notice role, title" },
    body: { message: "It waits under Waiting on you on your profile. Accept it, suggest a change, or decline it.", context: "notice role, body" },
  },
  "role.tensionRaised": {
    title: { message: "A tension was raised with {roleName}", context: "notice role, title" },
    body: { message: "Only the role's holders and whoever raised it can read it. Take it, answer it, or bring it to the circle from Tasks on your profile.", context: "notice role, body" },
  },
  "role.tensionReminder": {
    title: { message: "A tension raised with {roleName} has waited 2 business days", context: "notice role, title" },
    body: { message: "Take it, answer it, or bring it to the circle from Tasks on your profile.", context: "notice role, body" },
  },
  "role.tookUpRole": {
    title: { message: "You took up the role of {name}", context: "notice role, title" },
  },
  "role.villageStartedItsGame": {
    title: { message: "The village started its Game, and you hold the {roleName} role", context: "notice role, title" },
    body: { message: "The launch proposal named you for this role, you accepted, and the village started its Game, so you hold it. You can stop a decision the village has already carried, inside the window before it lands, and you have to say why. The role also holds every power this village has to give, apart from any the stewards chose to hand to the village at launch, until it hands them on. The role ends on {endsOn}, with the season, and after that the village votes on who holds it.", context: "notice role, body" },
  },
  "role.villageVotedBack": {
    title: { message: "The village voted you back into the {who}, until {endsOn}", context: "notice role, title" },
  },
  "role.villageVotedInto": {
    title: { message: "The village voted you into the {who}", context: "notice role, title" },
  },
} as const satisfies Readonly<Record<keyof typeof ROLE_NOTICE_KEYS, NoticeKeyMessages>>;
