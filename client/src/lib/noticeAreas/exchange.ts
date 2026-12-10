/**
 * EXCHANGE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/exchange.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as exchangeNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { EXCHANGE_NOTICE_KEYS } from "@shared/noticeAreas/exchange";

export const EXCHANGE_NOTICE_WORDS = {
  "exchange.receipt": {
    title: msg({ message: "Receipt #{receiptNo}: {quantity} {tokenSlug} delivered", context: "notice exchange, title" }),
  },
  "exchange.swapReceipt": {
    title: msg({ message: "Receipt #{receiptNo}: {payQuantity} {payName} → {receiveQuantity} {receiveName}", context: "notice exchange, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof EXCHANGE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
