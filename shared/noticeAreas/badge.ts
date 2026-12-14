/**
 * BADGE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/badge.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const BADGE_NOTICE_KEYS = {
  "badge.definitionChanged": { type: "badge_definition_changed", values: { name: "text" } },
  "badge.earned": { type: "badge", values: { name: "text" } },
  "badge.grewFuller": { type: "badge", values: { name: "text" } },
  "badge.linesFoundEarned": { type: "badge", values: {} },
  "badge.received": { type: "badge", values: { name: "text" } },
  "badge.warningExpired": { type: "badge", values: { badgeName: "text" } },
  "badge.warningPlaced": { type: "badge", values: { name: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const BADGE_NOTICE_MESSAGES = {
  "badge.definitionChanged": {
    title: { message: "What \"{name}\" carries has changed", context: "notice badge, title" },
  },
  "badge.earned": {
    title: { message: "Badge earned: {name}", context: "notice badge, title" },
  },
  "badge.grewFuller": {
    title: { message: "Your {name} badge grew fuller", context: "notice badge, title" },
  },
  "badge.linesFoundEarned": {
    title: { message: "Badge earned: Lines found", context: "notice badge, title" },
  },
  "badge.received": {
    title: { message: "Badge received: {name}", context: "notice badge, title" },
  },
  "badge.warningExpired": {
    title: { message: "Your warning “{badgeName}” has expired, restrictions lifted", context: "notice badge, title" },
  },
  "badge.warningPlaced": {
    title: { message: "A warning was placed: {name}", context: "notice badge, title" },
  },
} as const satisfies Readonly<Record<keyof typeof BADGE_NOTICE_KEYS, NoticeKeyMessages>>;
