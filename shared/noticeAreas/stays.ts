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
  "stays.active": { type: "stays", values: { amount: "count", tokenName: "text" } },
  "stays.balancePastGrace": { type: "stays", values: {} },
  "stays.cancelled": { type: "stays", values: {} },
  "stays.closedOut": { type: "stays", values: {} },
  "stays.creditAdded": { type: "stays", values: { credits: "count" } },
  "stays.creditArrived": { type: "stays", values: { amount: "count" } },
  "stays.questCredit": { type: "stays", values: { credits: "count", questTitle: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const STAYS_NOTICE_MESSAGES = {
  "stays.active": {
    title: { message: "Your stay is active, {amount} {tokenName} per night", context: "notice stays, title" },
  },
  "stays.balancePastGrace": {
    title: { message: "Your stay balance is past the grace window", context: "notice stays, title" },
    body: { message: "Nightly credits have stopped posting. Please settle up with the stewards.", context: "notice stays, body" },
  },
  "stays.cancelled": {
    title: { message: "Your stay has been cancelled", context: "notice stays, title" },
    body: { message: "Nothing further will be charged against it. Talk to the village if this is wrong.", context: "notice stays, body" },
  },
  "stays.closedOut": {
    title: { message: "Your stay has been closed out", context: "notice stays, title" },
    body: { message: "Nights stop posting now. Anything still owed is settled with the village.", context: "notice stays, body" },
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
