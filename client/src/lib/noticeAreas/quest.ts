/**
 * QUEST NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/quest.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as questNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { QUEST_NOTICE_KEYS } from "@shared/noticeAreas/quest";

export const QUEST_NOTICE_WORDS = {
  "quest.claimReleased": {
    title: msg({ message: "Your claim on \"{questTitle}\" was released", context: "notice quest, title" }),
    body: msg({ message: "The claim was declined or cleared. The quest is open again.", context: "notice quest, body" }),
  },
  "quest.claimSubmitted": {
    title: msg({ message: "{name} submitted work on {questTitle}", context: "notice quest, title" }),
    body: msg({ message: "Read what they did and consent when you are ready. Value moves when a steward says so.", context: "notice quest, body" }),
  },
  "quest.claimSubmittedUntitled": {
    title: msg({ message: "{name} submitted work on a quest", context: "notice quest, title" }),
    body: msg({ message: "Read what they did and consent when you are ready. Value moves when a steward says so.", context: "notice quest, body" }),
  },
  "quest.claimTaken": {
    title: msg({ message: "You took on {title}", context: "notice quest, title" }),
    body: msg({ message: "Your next step, who to talk to and your crew link are on the quest.", context: "notice quest, body" }),
  },
  "quest.ideaDeclined": {
    title: msg({ message: "A steward said no to your quest idea", context: "notice quest, title" }),
  },
  "quest.ideaOnBoard": {
    title: msg({ message: "Your quest idea is on the board", context: "notice quest, title" }),
  },
  "quest.submittedWork": {
    title: msg({ message: "{name} submitted work on {questTitle}", context: "notice quest, title" }),
    body: msg({ message: "Read what they did and consent when you are ready. Value moves when a steward says so.", context: "notice quest, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof QUEST_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
