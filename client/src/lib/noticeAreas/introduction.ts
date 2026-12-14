/**
 * INTRODUCTION NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/introduction.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as introductionNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { INTRODUCTION_NOTICE_KEYS } from "@shared/noticeAreas/introduction";

export const INTRODUCTION_NOTICE_WORDS = {
  "introduction.bothSaidYes": {
    title: msg({ message: "You both said yes", context: "notice introduction, title" }),
    body: msg({ message: "The thread is open. Say hello in your own words.", context: "notice introduction, body" }),
  },
  "introduction.intentResting": {
    title: msg({ message: "Your intent is about to rest", context: "notice introduction, title" }),
    body: msg({ message: "Renew it on the Introductions page, or let it go quietly.", context: "notice introduction, body" }),
  },
  "introduction.stillWaiting": {
    title: msg({ message: "An introduction is still waiting", context: "notice introduction, title" }),
    body: msg({ message: "No hurry. It returns to the pool on its own if you let it be.", context: "notice introduction, body" }),
  },
  "introduction.waiting": {
    title: msg({ message: "An introduction is waiting for you", context: "notice introduction, title" }),
    body: msg({ message: "Someone here may be a good match. Read why, then say yes or not now.", context: "notice introduction, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof INTRODUCTION_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
