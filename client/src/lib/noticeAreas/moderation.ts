/**
 * MODERATION NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/moderation.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as moderationNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { MODERATION_NOTICE_KEYS } from "@shared/noticeAreas/moderation";

export const MODERATION_NOTICE_WORDS = {
  "moderation.photoFlagged": {
    title: msg({ message: "A photograph on the map was flagged for review", context: "notice moderation, title" }),
  },
  "moderation.photoTakeDown": {
    title: msg({ message: "Someone asked for a photograph of themselves to come down", context: "notice moderation, title" }),
  },
  "moderation.reportBeenReviewed": {
    title: msg({ message: "Your report has been reviewed", context: "notice moderation, title" }),
    body: msg({ message: "A steward read what you flagged and closed the report. What follows stays between them and the person involved.", context: "notice moderation, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof MODERATION_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
