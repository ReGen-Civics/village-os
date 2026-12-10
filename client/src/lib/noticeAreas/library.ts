/**
 * LIBRARY NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/library.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as libraryNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { LIBRARY_NOTICE_KEYS } from "@shared/noticeAreas/library";

export const LIBRARY_NOTICE_WORDS = {
  "library.creditDonation": {
    title: msg({ message: "{award} library credit(s) for your donation, thank you", context: "notice library, title" }),
  },
  "library.overdue": {
    title: msg({ message: "\"{itemName}\" was due {daysOver} day(s) ago, bring it home", context: "notice library, title" }),
  },
  "library.settledDeadline": {
    title: msg({ message: "\"{itemName}\" settled at the deadline: {released} credit(s) released", context: "notice library, title" }),
  },
  "library.settledDeadlineWear": {
    title: msg({ message: "\"{itemName}\" settled at the deadline: {released} credit(s) released, {wearFee} wear", context: "notice library, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof LIBRARY_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
