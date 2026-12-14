/**
 * CASH NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/cash.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as cashNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CASH_NOTICE_KEYS } from "@shared/noticeAreas/cash";

export const CASH_NOTICE_WORDS = {
  "cash.villageMarkedCashPaid": {
    title: msg({ message: "The village marked your cash for {workTitle} as paid", context: "notice cash, title" }),
  },
  "cash.villagePaidPieces": {
    title: msg({ message: "The village paid your cash for {count} pieces of work", context: "notice cash, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof CASH_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
