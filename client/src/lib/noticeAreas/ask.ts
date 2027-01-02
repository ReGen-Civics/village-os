/**
 * ASK NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/ask.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as askNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ASK_NOTICE_KEYS } from "@shared/noticeAreas/ask";

export const ASK_NOTICE_WORDS = {
  "ask.asked": {
    title: msg({ message: "{name} asked you something", context: "notice ask, title" }),
  },
  "ask.done": {
    title: msg({ message: "{name} did what you asked", context: "notice ask, title" }),
  },
  "ask.notMine": {
    title: msg({ message: "{name} says this one is not theirs", context: "notice ask, title" }),
  },
  "ask.stuck": {
    title: msg({ message: "{name} is stuck until you do something", context: "notice ask, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof ASK_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
