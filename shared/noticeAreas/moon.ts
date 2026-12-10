/**
 * MOON NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/moon.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const MOON_NOTICE_KEYS = {
  "moon.recapThanked": { type: "moon_review", values: { name: "text" } },
  "moon.rewardAlone": { type: "moon_review", values: { line: "text", units: "count", who: "text" } },
  "moon.rewardChanged": { type: "moon_review", values: {} },
  "moon.rewardReply": { type: "moon_review", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const MOON_NOTICE_MESSAGES = {
  "moon.recapThanked": {
    title: { message: "{name} thanked you in their moon recap.", context: "notice moon, title" },
  },
  "moon.rewardAlone": {
    title: { message: "Token pay was approved by the only person who could", context: "notice moon, title" },
    body: { message: "{who} approved their own change to {line}, {units, number}, as the only Treasurer or founder who could.", context: "notice moon, body" },
  },
  "moon.rewardChanged": {
    title: { message: "Your token pay for this moon changed", context: "notice moon, title" },
  },
  "moon.rewardReply": {
    title: { message: "A member answered a change to their token pay", context: "notice moon, title" },
  },
} as const satisfies Readonly<Record<keyof typeof MOON_NOTICE_KEYS, NoticeKeyMessages>>;
