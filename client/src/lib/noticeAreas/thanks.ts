/**
 * THANKS NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/thanks.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as thanksNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { THANKS_NOTICE_KEYS } from "@shared/noticeAreas/thanks";

export const THANKS_NOTICE_WORDS = {
  "thanks.sentAppreciation": {
    title: msg({ message: "{name} sent you appreciation", context: "notice thanks, title" }),
  },
  "thanks.sentHeartPost": {
    title: msg({ message: "{name} sent a heart on your post", context: "notice thanks, title" }),
  },
  "thanks.someoneThanked": {
    title: msg({ message: "Someone thanked you", context: "notice thanks, title" }),
  },
  "thanks.thankedYou": {
    title: msg({ message: "{name} thanked you", context: "notice thanks, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof THANKS_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
