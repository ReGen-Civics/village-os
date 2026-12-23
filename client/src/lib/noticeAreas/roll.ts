/**
 * ROLL NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/roll.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as rollNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ROLL_NOTICE_KEYS } from "@shared/noticeAreas/roll";

export const ROLL_NOTICE_WORDS = {
  "roll.agreementAdopted": {
    title: msg({ message: "The village adopted an agreement: {title}", context: "notice roll, title" }),
    body: msg({ message: "It binds from today, exactly as written. Its words name {reviewAt} as the day the village looks at it again, and on that day the village reminds every present member.", context: "notice roll, body" }),
  },
  "roll.agreementAdoptedNoReview": {
    title: msg({ message: "The village adopted an agreement: {title}", context: "notice roll, title" }),
    body: msg({ message: "It binds from today, exactly as written. No review date is set.", context: "notice roll, body" }),
  },
  "roll.calledOff": {
    title: msg({ message: "Called off: {title}", context: "notice roll, title" }),
  },
  "roll.crowdpoolNotice": {
    title: msg({ message: "Stop {stewardFirst} from answering their own offer?", context: "notice roll, title" }),
    body: msg({ message: "\"{campaignTitle}\": the vote runs {voteDays} days, and more yes than no stops it.", context: "notice roll, body" }),
  },
  "roll.crowdpoolNoticeEnded": {
    title: msg({ message: "A crowdpool notice ended before its vote closed", context: "notice roll, title" }),
    body: msg({ message: "Nothing goes ahead on it, and nothing more needs your vote.", context: "notice roll, body" }),
  },
  "roll.divergenceMany": {
    title: msg({ message: "{title}: the two counts disagree, and the village decides", context: "notice roll, title" }),
    body: msg({ message: "{count} quests are held back until the vote closes in {hours} hours.", context: "notice roll, body" }),
  },
  "roll.divergenceOne": {
    title: msg({ message: "{title}: the two counts disagree, and the village decides", context: "notice roll, title" }),
    body: msg({ message: "One quest is held back until the vote closes in {hours} hours.", context: "notice roll, body" }),
  },
  "roll.openAgain": {
    title: msg({ message: "Open again: {title}", context: "notice roll, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof ROLL_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
