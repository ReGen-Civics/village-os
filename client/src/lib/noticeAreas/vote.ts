/**
 * VOTE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/vote.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as voteNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { VOTE_NOTICE_KEYS } from "@shared/noticeAreas/vote";

export const VOTE_NOTICE_WORDS = {
  "vote.advisoryOpen": {
    title: msg({ message: "An advisory vote is open: {question}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}. This one records what the village would decide, and it changes nothing on its own.", context: "notice vote, body" }),
  },
  "vote.agreementDeciding": {
    title: msg({ message: "The village is deciding on an agreement: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}. If it carries, it binds exactly as written.", context: "notice vote, body" }),
  },
  "vote.badgeAsked": {
    title: msg({ message: "The village is asked: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.closingPolicy": {
    title: msg({ message: "The village is asked whether to change what closing it means", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.conflictAgreement": {
    title: msg({ message: "The village is asked whether to change its conflict agreement", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.databaseCopy": {
    title: msg({ message: "The village is asked whether one steward may download a copy of its database", context: "notice vote, title" }),
    body: msg({ message: "It holds every member's data. Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.deciding": {
    title: msg({ message: "The village is deciding: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}. Your voice is on the roll for this one.", context: "notice vote, body" }),
  },
  "vote.memberSits": {
    title: msg({ message: "The village is asked whether {name} sits in {who}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.memberSitsAgain": {
    title: msg({ message: "The village is asked whether {name} sits in {who} again", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.powerHandBack": {
    title: msg({ message: "The village is asked to hand a power back: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}. If this carries, the admin panel carries it again from that day.", context: "notice vote, body" }),
  },
  "vote.powerTakeOn": {
    title: msg({ message: "The village is asked to take a power on: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}. If this carries, {roleName} looks after it from that day.", context: "notice vote, body" }),
  },
  "vote.roleDeclared": {
    title: msg({ message: "The village is asked to declare a role: {name}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}. A role the village declares carries no powers until the village votes it some.", context: "notice vote, body" }),
  },
  "vote.roleKept": {
    title: msg({ message: "The village is asked whether {name} keeps the role in {who}", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.stillOwedCarries": {
    title: msg({ message: "Your vote is still owed: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting closes {closes}. It carries once enough of its roll have said yes and nobody on it has said no, and your answer is not in yet.", context: "notice vote, body" }),
  },
  "vote.stillOwedQuorum": {
    title: msg({ message: "Your vote is still owed: {title}", context: "notice vote, title" }),
    body: msg({ message: "Voting closes {closes}. Quorum is counted against everyone on the roll, so an abstention is an answer too.", context: "notice vote, body" }),
  },
  "vote.structureChange": {
    title: msg({ message: "The village is asked to decide a change to its structure", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.suggestedChange": {
    title: msg({ message: "The village is asked to decide a suggested change", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
  "vote.tokenGrant": {
    title: msg({ message: "The village is asked to decide a grant of new tokens", context: "notice vote, title" }),
    body: msg({ message: "Voting is open until {closes}.", context: "notice vote, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof VOTE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
