/**
 * STAYS NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/stays.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const STAYS_NOTICE_KEYS = {
  "stays.balancePastGrace": { type: "stays", values: {} },
  "stays.creditAdded": { type: "stays", values: { credits: "count" } },
  "stays.creditArrived": { type: "stays", values: { amount: "count" } },
  "stays.questCredit": { type: "stays", values: { credits: "count", questTitle: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const STAYS_NOTICE_MESSAGES = {
  "stays.balancePastGrace": {
    title: { message: "Your stay balance is past the grace window", context: "notice stays, title" },
    body: { message: "Nightly credits have stopped posting. Please settle up with the stewards.", context: "notice stays, body" },
  },
  "stays.creditAdded": {
    title: { message: "{credits} stay credit(s) added to your balance", context: "notice stays, title" },
  },
  "stays.creditArrived": {
    title: { message: "{amount} stay credit(s) arrived, see you soon", context: "notice stays, title" },
  },
  "stays.questCredit": {
    title: { message: "+{credits} stay credit(s) for \"{questTitle}\"", context: "notice stays, title" },
  },
} as const satisfies Readonly<Record<keyof typeof STAYS_NOTICE_KEYS, NoticeKeyMessages>>;
