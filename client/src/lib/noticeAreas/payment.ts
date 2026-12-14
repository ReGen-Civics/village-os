/**
 * PAYMENT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/payment.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as paymentNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { PAYMENT_NOTICE_KEYS } from "@shared/noticeAreas/payment";

export const PAYMENT_NOTICE_WORDS = {
  "payment.openAgain": {
    title: msg({ message: "Your payments are open again", context: "notice payment, title" }),
    body: msg({ message: "The hold on your account has been lifted. Booking and paying work as before.", context: "notice payment, body" }),
  },
  "payment.receipt": {
    title: msg({ message: "Receipt #{receiptNo}: {productName}", context: "notice payment, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof PAYMENT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
