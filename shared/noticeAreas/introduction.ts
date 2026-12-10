/**
 * INTRODUCTION NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/introduction.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const INTRODUCTION_NOTICE_KEYS = {
  "introduction.bothSaidYes": { type: "introduction", values: {} },
  "introduction.intentResting": { type: "introduction", values: {} },
  "introduction.stillWaiting": { type: "introduction", values: {} },
  "introduction.waiting": { type: "introduction", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const INTRODUCTION_NOTICE_MESSAGES = {
  "introduction.bothSaidYes": {
    title: { message: "You both said yes", context: "notice introduction, title" },
    body: { message: "The thread is open. Say hello in your own words.", context: "notice introduction, body" },
  },
  "introduction.intentResting": {
    title: { message: "Your intent is about to rest", context: "notice introduction, title" },
    body: { message: "Renew it on the Introductions page, or let it go quietly.", context: "notice introduction, body" },
  },
  "introduction.stillWaiting": {
    title: { message: "An introduction is still waiting", context: "notice introduction, title" },
    body: { message: "No hurry. It returns to the pool on its own if you let it be.", context: "notice introduction, body" },
  },
  "introduction.waiting": {
    title: { message: "An introduction is waiting for you", context: "notice introduction, title" },
    body: { message: "Someone here may be a good match. Read why, then say yes or not now.", context: "notice introduction, body" },
  },
} as const satisfies Readonly<Record<keyof typeof INTRODUCTION_NOTICE_KEYS, NoticeKeyMessages>>;
