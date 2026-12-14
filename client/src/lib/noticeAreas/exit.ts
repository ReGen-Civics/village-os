/**
 * EXIT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/exit.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as exitNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { EXIT_NOTICE_KEYS } from "@shared/noticeAreas/exit";

export const EXIT_NOTICE_WORDS = {
  "exit.openedInvoluntary": {
    title: msg({ message: "A departure process has been opened with you", context: "notice exit, title" }),
    body: msg({ message: "The published exit policy describes each step. The stewards will walk it with you.", context: "notice exit, body" }),
  },
  "exit.openedVoluntary": {
    title: msg({ message: "Your departure process has been opened", context: "notice exit, title" }),
    body: msg({ message: "The published exit policy describes each step. The stewards will walk it with you.", context: "notice exit, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof EXIT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
