/**
 * VOTE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/vote.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const VOTE_NOTICE_KEYS = {
  "vote.advisoryOpen": { type: "ballot_opened", values: { question: "text", closes: "moment" } },
  "vote.agreementDeciding": { type: "ballot_opened", values: { title: "text", closes: "moment" } },
  "vote.badgeAsked": { type: "ballot_opened", values: { title: "text", closes: "moment" } },
  "vote.closingPolicy": { type: "ballot_opened", values: { closes: "moment" } },
  "vote.conflictAgreement": { type: "ballot_opened", values: { closes: "moment" } },
  "vote.databaseCopy": { type: "ballot_opened", values: { closes: "moment" } },
  "vote.deciding": { type: "ballot_opened", values: { title: "text", closes: "moment" } },
  "vote.memberSits": { type: "ballot_opened", values: { name: "text", who: "text", closes: "moment" } },
  "vote.memberSitsAgain": { type: "ballot_opened", values: { name: "text", who: "text", closes: "moment" } },
  "vote.powerHandBack": { type: "ballot_opened", values: { title: "text", closes: "moment" } },
  "vote.powerTakeOn": { type: "ballot_opened", values: { title: "text", roleName: "text", closes: "moment" } },
  "vote.roleDeclared": { type: "ballot_opened", values: { name: "text", closes: "moment" } },
  "vote.roleKept": { type: "ballot_opened", values: { name: "text", who: "text", closes: "moment" } },
  "vote.stillOwedCarries": { type: "ballot_closing", values: { title: "text", closes: "moment" } },
  "vote.stillOwedQuorum": { type: "ballot_closing", values: { title: "text", closes: "moment" } },
  "vote.structureChange": { type: "ballot_opened", values: { closes: "moment" } },
  "vote.suggestedChange": { type: "ballot_opened", values: { closes: "moment" } },
  "vote.tokenGrant": { type: "ballot_opened", values: { closes: "moment" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const VOTE_NOTICE_MESSAGES = {
  "vote.advisoryOpen": {
    title: { message: "An advisory vote is open: {question}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}. This one records what the village would decide, and it changes nothing on its own.", context: "notice vote, body" },
  },
  "vote.agreementDeciding": {
    title: { message: "The village is deciding on an agreement: {title}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}. If it carries, it binds exactly as written.", context: "notice vote, body" },
  },
  "vote.badgeAsked": {
    title: { message: "The village is asked: {title}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.closingPolicy": {
    title: { message: "The village is asked whether to change what closing it means", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.conflictAgreement": {
    title: { message: "The village is asked whether to change its conflict agreement", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.databaseCopy": {
    title: { message: "The village is asked whether one steward may download a copy of its database", context: "notice vote, title" },
    body: { message: "It holds every member's data. Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.deciding": {
    title: { message: "The village is deciding: {title}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}. Your voice is on the roll for this one.", context: "notice vote, body" },
  },
  "vote.memberSits": {
    title: { message: "The village is asked whether {name} sits in {who}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.memberSitsAgain": {
    title: { message: "The village is asked whether {name} sits in {who} again", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.powerHandBack": {
    title: { message: "The village is asked to hand a power back: {title}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}. If this carries, the admin panel carries it again from that day.", context: "notice vote, body" },
  },
  "vote.powerTakeOn": {
    title: { message: "The village is asked to take a power on: {title}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}. If this carries, {roleName} looks after it from that day.", context: "notice vote, body" },
  },
  "vote.roleDeclared": {
    title: { message: "The village is asked to declare a role: {name}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}. A role the village declares carries no powers until the village votes it some.", context: "notice vote, body" },
  },
  "vote.roleKept": {
    title: { message: "The village is asked whether {name} keeps the role in {who}", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.stillOwedCarries": {
    title: { message: "Your vote is still owed: {title}", context: "notice vote, title" },
    body: { message: "Voting closes {closes}. It carries once enough of its roll have said yes and nobody on it has said no, and your answer is not in yet.", context: "notice vote, body" },
  },
  "vote.stillOwedQuorum": {
    title: { message: "Your vote is still owed: {title}", context: "notice vote, title" },
    body: { message: "Voting closes {closes}. Quorum is counted against everyone on the roll, so an abstention is an answer too.", context: "notice vote, body" },
  },
  "vote.structureChange": {
    title: { message: "The village is asked to decide a change to its structure", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.suggestedChange": {
    title: { message: "The village is asked to decide a suggested change", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
  "vote.tokenGrant": {
    title: { message: "The village is asked to decide a grant of new tokens", context: "notice vote, title" },
    body: { message: "Voting is open until {closes}.", context: "notice vote, body" },
  },
} as const satisfies Readonly<Record<keyof typeof VOTE_NOTICE_KEYS, NoticeKeyMessages>>;
