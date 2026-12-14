/**
 * BADGE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/badge.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as badgeNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { BADGE_NOTICE_KEYS } from "@shared/noticeAreas/badge";

export const BADGE_NOTICE_WORDS = {
  "badge.definitionChanged": {
    title: msg({ message: "What \"{name}\" carries has changed", context: "notice badge, title" }),
  },
  "badge.earned": {
    title: msg({ message: "Badge earned: {name}", context: "notice badge, title" }),
  },
  "badge.grewFuller": {
    title: msg({ message: "Your {name} badge grew fuller", context: "notice badge, title" }),
  },
  "badge.linesFoundEarned": {
    title: msg({ message: "Badge earned: Lines found", context: "notice badge, title" }),
  },
  "badge.received": {
    title: msg({ message: "Badge received: {name}", context: "notice badge, title" }),
  },
  "badge.warningExpired": {
    title: msg({ message: "Your warning “{badgeName}” has expired, restrictions lifted", context: "notice badge, title" }),
  },
  "badge.warningPlaced": {
    title: msg({ message: "A warning was placed: {name}", context: "notice badge, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof BADGE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
