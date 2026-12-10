/**
 * CALENDAR NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/calendar.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as calendarNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CALENDAR_NOTICE_KEYS } from "@shared/noticeAreas/calendar";

export const CALENDAR_NOTICE_WORDS = {
  "calendar.pollOpen": {
    title: msg({ message: "Pick a time for {title}", context: "notice calendar, title" }),
  },
  "calendar.pollOpenLeading": {
    title: msg({ message: "Pick a time for {title}", context: "notice calendar, title" }),
    body: msg({ message: "Leading now: {leading}.", context: "notice calendar, body" }),
  },
  "calendar.spotOpened": {
    title: msg({ message: "A spot opened: {title}", context: "notice calendar, title" }),
    body: msg({ message: "You were next in line, so the seat is yours. The calendar has the details.", context: "notice calendar, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof CALENDAR_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
