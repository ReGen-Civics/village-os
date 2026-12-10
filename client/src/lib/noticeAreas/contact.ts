/**
 * CONTACT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/contact.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as contactNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CONTACT_NOTICE_KEYS } from "@shared/noticeAreas/contact";

export const CONTACT_NOTICE_WORDS = {
  "contact.wantsToConnect": {
    title: msg({ message: "{name} wants to connect", context: "notice contact, title" }),
  },
  "contact.wantsToConnectAbout": {
    title: msg({ message: "{name} wants to connect about {roleName}", context: "notice contact, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof CONTACT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
