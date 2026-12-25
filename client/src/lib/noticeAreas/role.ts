/**
 * ROLE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/role.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as roleNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ROLE_NOTICE_KEYS } from "@shared/noticeAreas/role";

// Said by more than one key: written once, because every member's bell carries this file.
const OBJECTED = msg({ message: "A member of the circle objected to your role proposal: {roles}", context: "notice role, title" });
const CIRCLE_ASKED = msg({ message: "Your circle is asked about a role proposal: {roles}", context: "notice role, title" });
const CONSENT_BY = msg({ message: "Consent or object by {closesOn}. It waits under Tasks on your profile too.", context: "notice role, body" });

export const ROLE_NOTICE_WORDS = {
  "role.accessToGive": {
    title: msg({ message: "Access to give for {roleName}: {item}", context: "notice role, title" }),
  },
  "role.accessToTakeBack": {
    title: msg({ message: "Access to take back for {roleName}: {item}", context: "notice role, title" }),
  },
  "role.agentAdopted": {
    title: msg({ message: "The circle adopted {agent} for {roles}", context: "notice role, title" }),
  },
  "role.agentDeclined": {
    title: msg({ message: "The circle declined {agent} for {roles}", context: "notice role, title" }),
  },
  "role.appointed": {
    title: msg({ message: "You were appointed to the {name}", context: "notice role, title" }),
  },
  "role.appointedUntil": {
    title: msg({ message: "You were appointed to the {name}, until {endsOn}", context: "notice role, title" }),
  },
  "role.proposalAdviceAsk": {
    title: msg({ message: "You are asked to advise on a role proposal: {roles}", context: "notice role, title" }),
    body: msg({ message: "Read it and leave your advice. Advice is shared with the circle and the member; it does not count toward consent.", context: "notice role, body" }),
  },
  "role.applicationConsentAsk": {
    title: CIRCLE_ASKED,
    body: CONSENT_BY,
  },
  "role.proposalConsentAsk": {
    title: CIRCLE_ASKED,
    body: CONSENT_BY,
  },
  "role.proposalFeedback": {
    title: msg({ message: "A member left feedback on your role proposal", context: "notice role, title" }),
  },
  "role.proposalObjection": {
    title: OBJECTED,
  },
  "role.proposalObjectionCarried": {
    title: OBJECTED,
    body: msg({ message: "It goes to the circle's next meeting.", context: "notice role, body" }),
  },
  "role.proposalRoundStuck": {
    title: msg({ message: "A role proposal's round cannot pass as it stands", context: "notice role, title" }),
    body: msg({ message: "The village's fewest yeses is {needs}, and only {canAnswer} of the people asked can still answer, so this round cannot pass. It waits until more people hold the roles asked or the fewest yeses is lowered. Nothing decides it on its own.", context: "notice role, body" }),
  },
  "role.renewedOnNewTerms": {
    title: msg({ message: "Your role as {name} was renewed on your new terms", context: "notice role, title" }),
  },
  "role.taskAccepted": {
    title: msg({ message: "{role} accepted: {title}", context: "notice role, title" }),
  },
  "role.taskDeclined": {
    title: msg({ message: "{role} declined: {title}", context: "notice role, title" }),
  },
  "role.taskDone": {
    title: msg({ message: "{role} finished: {title}", context: "notice role, title" }),
  },
  "role.taskEdited": {
    title: msg({ message: "{role} suggested a change: {title}", context: "notice role, title" }),
  },
  "role.taskHanded": {
    title: msg({ message: "For {role}: {title}", context: "notice role, title" }),
    body: msg({ message: "It waits under Waiting on you on your profile. Accept it, suggest a change, or decline it.", context: "notice role, body" }),
  },
  "role.tensionRaised": {
    title: msg({ message: "A tension was raised with {roleName}", context: "notice role, title" }),
    body: msg({ message: "Only the role's holders and whoever raised it can read it. Take it, answer it, or bring it to the circle from Tasks on your profile.", context: "notice role, body" }),
  },
  "role.tensionReminder": {
    title: msg({ message: "A tension raised with {roleName} has waited 2 business days", context: "notice role, title" }),
    body: msg({ message: "Take it, answer it, or bring it to the circle from Tasks on your profile.", context: "notice role, body" }),
  },
  "role.tookUpRole": {
    title: msg({ message: "You took up the role of {name}", context: "notice role, title" }),
  },
  "role.villageStartedItsGame": {
    title: msg({ message: "The village started its Game, and you hold the {roleName} role", context: "notice role, title" }),
    body: msg({ message: "The launch proposal named you for this role, you accepted, and the village started its Game, so you hold it. You can stop a decision the village has already carried, inside the window before it lands, and you have to say why. The role also holds every power this village has to give, apart from any the stewards chose to hand to the village at launch, until it hands them on. The role ends on {endsOn}, with the season, and after that the village votes on who holds it.", context: "notice role, body" }),
  },
  "role.villageVotedBack": {
    title: msg({ message: "The village voted you back into the {who}, until {endsOn}", context: "notice role, title" }),
  },
  "role.villageVotedInto": {
    title: msg({ message: "The village voted you into the {who}", context: "notice role, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof ROLE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
