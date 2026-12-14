/**
 * SEASON NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/season.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as seasonNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { SEASON_NOTICE_KEYS } from "@shared/noticeAreas/season";

export const SEASON_NOTICE_WORDS = {
  "season.placeWaitingMember": {
    title: msg({ message: "A member proposes to take part in {season}, and it waits on you.", context: "notice season, title" }),
  },
  "season.placeWaitingNamed": {
    title: msg({ message: "{name} proposes to take part in {season}, and it waits on you.", context: "notice season, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof SEASON_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
