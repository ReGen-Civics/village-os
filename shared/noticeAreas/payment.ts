/**
 * PAYMENT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/payment.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const PAYMENT_NOTICE_KEYS = {
  "payment.openAgain": { type: "payments_alert", values: {} },
  "payment.receipt": { type: "payment", values: { receiptNo: "count", productName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const PAYMENT_NOTICE_MESSAGES = {
  "payment.openAgain": {
    title: { message: "Your payments are open again", context: "notice payment, title" },
    body: { message: "The hold on your account has been lifted. Booking and paying work as before.", context: "notice payment, body" },
  },
  "payment.receipt": {
    title: { message: "Receipt #{receiptNo}: {productName}", context: "notice payment, title" },
  },
} as const satisfies Readonly<Record<keyof typeof PAYMENT_NOTICE_KEYS, NoticeKeyMessages>>;
