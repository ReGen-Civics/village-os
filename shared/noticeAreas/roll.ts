/**
 * ROLL NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/roll.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const ROLL_NOTICE_KEYS = {
  "roll.agreementAdopted": { type: "governance", values: { title: "text", reviewAt: "day" } },
  "roll.agreementAdoptedNoReview": { type: "governance", values: { title: "text" } },
  "roll.calledOff": { type: "ballot_withdrawn", values: { title: "text" } },
  // K14: the vote a crowdpool member notice opens (server/lib/crowdpoolNotice.ts).
  "roll.crowdpoolNotice": { type: "ballot_opened", values: { campaignTitle: "text" } },
  "roll.divergenceMany": { type: "ballot_opened", values: { title: "text", count: "count", hours: "count" } },
  "roll.divergenceOne": { type: "ballot_opened", values: { title: "text", hours: "count" } },
  "roll.openAgain": { type: "ballot_rerun_opened", values: { title: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const ROLL_NOTICE_MESSAGES = {
  "roll.agreementAdopted": {
    title: { message: "The village adopted an agreement: {title}", context: "notice roll, title" },
    body: { message: "It binds from today, exactly as written. Its words name {reviewAt} as the day the village looks at it again, and on that day the village reminds every present member.", context: "notice roll, body" },
  },
  "roll.agreementAdoptedNoReview": {
    title: { message: "The village adopted an agreement: {title}", context: "notice roll, title" },
    body: { message: "It binds from today, exactly as written. No review date is set.", context: "notice roll, body" },
  },
  "roll.calledOff": {
    title: { message: "Called off: {title}", context: "notice roll, title" },
  },
  "roll.crowdpoolNotice": {
    title: { message: "{campaignTitle}: a steward's act on their own offer waits for the village", context: "notice roll, title" },
    body: { message: "Nobody else holds the power to answer this offer, so the act waits seven days. A vote that carries stops it.", context: "notice roll, body" },
  },
  "roll.divergenceMany": {
    title: { message: "{title}: the two counts disagree, and the village decides", context: "notice roll, title" },
    body: { message: "{count} quests are held back until the vote closes in {hours} hours.", context: "notice roll, body" },
  },
  "roll.divergenceOne": {
    title: { message: "{title}: the two counts disagree, and the village decides", context: "notice roll, title" },
    body: { message: "One quest is held back until the vote closes in {hours} hours.", context: "notice roll, body" },
  },
  "roll.openAgain": {
    title: { message: "Open again: {title}", context: "notice roll, title" },
  },
} as const satisfies Readonly<Record<keyof typeof ROLL_NOTICE_KEYS, NoticeKeyMessages>>;
