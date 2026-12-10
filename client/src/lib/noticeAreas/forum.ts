/**
 * FORUM NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/forum.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as forumNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { FORUM_NOTICE_KEYS } from "@shared/noticeAreas/forum";

export const FORUM_NOTICE_WORDS = {
  "forum.mentionedYou": {
    title: msg({ message: "{name} mentioned you in \"{title}\"", context: "notice forum, title" }),
  },
  "forum.newActivity": {
    title: msg({ message: "New activity in \"{title}\"", context: "notice forum, title" }),
  },
  "forum.repliedIn": {
    title: msg({ message: "{name} replied in \"{title}\"", context: "notice forum, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof FORUM_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
