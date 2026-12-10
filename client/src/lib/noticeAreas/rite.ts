/**
 * RITE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/rite.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as riteNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { RITE_NOTICE_KEYS } from "@shared/noticeAreas/rite";

export const RITE_NOTICE_WORDS = {
  "rite.doorRequest": {
    title: msg({ message: "{name} asked to join with your code", context: "notice rite, title" }),
  },
  "rite.walkBeside": {
    title: msg({ message: "You walk beside {name}", context: "notice rite, title" }),
    body: msg({ message: "Write them a first word.", context: "notice rite, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof RITE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
