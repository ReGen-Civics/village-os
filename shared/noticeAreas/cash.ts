/**
 * CASH NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/cash.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const CASH_NOTICE_KEYS = {
  "cash.villageMarkedCashPaid": { type: "cash_paid", values: { workTitle: "text" } },
  "cash.villagePaidPieces": { type: "cash_paid", values: { count: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CASH_NOTICE_MESSAGES = {
  "cash.villageMarkedCashPaid": {
    title: { message: "The village marked your cash for {workTitle} as paid", context: "notice cash, title" },
  },
  "cash.villagePaidPieces": {
    title: { message: "The village paid your cash for {count} pieces of work", context: "notice cash, title" },
  },
} as const satisfies Readonly<Record<keyof typeof CASH_NOTICE_KEYS, NoticeKeyMessages>>;
