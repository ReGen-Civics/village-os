/**
 * REDEMPTION NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/redemption.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as redemptionNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { REDEMPTION_NOTICE_KEYS } from "@shared/noticeAreas/redemption";

export const REDEMPTION_NOTICE_WORDS = {
  "redemption.villageConfirmed": {
    title: msg({ message: "The village confirmed your redemption, and the {amount} are gone", context: "notice redemption, title" }),
    body: msg({ message: "This says the village voted that you were paid. It does not say the payment arrived. If it has not, tell a steward: the record of what was agreed is still here.", context: "notice redemption, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof REDEMPTION_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
