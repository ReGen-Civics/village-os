/**
 * HIDDEN NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/hidden.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as hiddenNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { HIDDEN_NOTICE_KEYS } from "@shared/noticeAreas/hidden";

export const HIDDEN_NOTICE_WORDS = {
  "hidden.mapOpen": {
    title: msg({ message: "Your map is open", context: "notice hidden, title" }),
    body: msg({ message: "Enough of your places are vouched for. Every place the members have logged is yours to explore.", context: "notice hidden, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof HIDDEN_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
