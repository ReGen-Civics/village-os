/**
 * APPLICANT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/applicant.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as applicantNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { APPLICANT_NOTICE_KEYS } from "@shared/noticeAreas/applicant";

export const APPLICANT_NOTICE_WORDS = {
  "applicant.termsApplicationChanged": {
    title: msg({ message: "The terms for your application changed", context: "notice applicant, title" }),
    body: msg({ message: "We changed some of the terms we suggest. Open your status page to read them, and tell us what you think.", context: "notice applicant, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof APPLICANT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
