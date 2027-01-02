/**
 * EXCHANGE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/exchange.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const EXCHANGE_NOTICE_KEYS = {
  "exchange.receipt": { type: "exchange", values: { receiptNo: "count", quantity: "count", tokenSlug: "text" } },
  "exchange.swapReceipt": { type: "exchange", values: { receiptNo: "count", payQuantity: "count", payName: "text", receiveQuantity: "count", receiveName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const EXCHANGE_NOTICE_MESSAGES = {
  "exchange.receipt": {
    title: { message: "Receipt #{receiptNo}: {quantity} {tokenSlug} delivered", context: "notice exchange, title" },
  },
  "exchange.swapReceipt": {
    title: { message: "Receipt #{receiptNo}: {payQuantity} {payName} → {receiveQuantity} {receiveName}", context: "notice exchange, title" },
  },
} as const satisfies Readonly<Record<keyof typeof EXCHANGE_NOTICE_KEYS, NoticeKeyMessages>>;
