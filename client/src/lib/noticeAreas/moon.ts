/**
 * MOON NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/moon.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as moonNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { MOON_NOTICE_KEYS } from "@shared/noticeAreas/moon";

export const MOON_NOTICE_WORDS = {
  "moon.recapThanked": {
    title: msg({ message: "{name} thanked you in their moon recap.", context: "notice moon, title" }),
  },
  "moon.rewardAlone": {
    title: msg({ message: "Token pay was approved by the only person who could", context: "notice moon, title" }),
    body: msg({ message: "{who} approved their own change to {line}, {units, number}, as the only Treasurer or founder who could.", context: "notice moon, body" }),
  },
  "moon.rewardChanged": {
    title: msg({ message: "Your token pay for this moon changed", context: "notice moon, title" }),
  },
  "moon.rewardReply": {
    title: msg({ message: "A member answered a change to their token pay", context: "notice moon, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof MOON_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
