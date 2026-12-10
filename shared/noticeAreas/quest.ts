/**
 * QUEST NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/quest.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const QUEST_NOTICE_KEYS = {
  "quest.claimReleased": { type: "quest_declined", values: { questTitle: "text" } },
  "quest.claimSubmitted": { type: "quest_submitted", values: { name: "text", questTitle: "text" } },
  "quest.claimSubmittedUntitled": { type: "quest_submitted", values: { name: "text" } },
  "quest.claimTaken": { type: "quest_claimed", values: { title: "text" } },
  "quest.ideaDeclined": { type: "quest_idea_declined", values: {} },
  "quest.ideaOnBoard": { type: "quest_idea_on_board", values: {} },
  "quest.submittedWork": { type: "quest_submitted", values: { name: "text", questTitle: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const QUEST_NOTICE_MESSAGES = {
  "quest.claimReleased": {
    title: { message: "Your claim on \"{questTitle}\" was released", context: "notice quest, title" },
    body: { message: "The claim was declined or cleared. The quest is open again.", context: "notice quest, body" },
  },
  "quest.claimSubmitted": {
    title: { message: "{name} submitted work on {questTitle}", context: "notice quest, title" },
    body: { message: "Read what they did and consent when you are ready. Value moves when a steward says so.", context: "notice quest, body" },
  },
  "quest.claimSubmittedUntitled": {
    title: { message: "{name} submitted work on a quest", context: "notice quest, title" },
    body: { message: "Read what they did and consent when you are ready. Value moves when a steward says so.", context: "notice quest, body" },
  },
  "quest.claimTaken": {
    title: { message: "You took on {title}", context: "notice quest, title" },
    body: { message: "Your next step, who to talk to and your crew link are on the quest.", context: "notice quest, body" },
  },
  "quest.ideaDeclined": {
    title: { message: "A steward said no to your quest idea", context: "notice quest, title" },
  },
  "quest.ideaOnBoard": {
    title: { message: "Your quest idea is on the board", context: "notice quest, title" },
  },
  "quest.submittedWork": {
    title: { message: "{name} submitted work on {questTitle}", context: "notice quest, title" },
    body: { message: "Read what they did and consent when you are ready. Value moves when a steward says so.", context: "notice quest, body" },
  },
} as const satisfies Readonly<Record<keyof typeof QUEST_NOTICE_KEYS, NoticeKeyMessages>>;
