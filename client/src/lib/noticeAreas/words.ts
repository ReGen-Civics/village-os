/**
 * WORDS NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/words.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as wordsNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { WORDS_NOTICE_KEYS } from "@shared/noticeAreas/words";

export const WORDS_NOTICE_WORDS = {
  "words.liveMany": {
    title: msg({ message: "Your words are live: {count} changes", context: "notice words, title" }),
  },
  "words.liveOne": {
    title: msg({ message: "Your words are live: {count} change", context: "notice words, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof WORDS_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
