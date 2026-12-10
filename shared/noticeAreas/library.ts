/**
 * LIBRARY NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/library.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const LIBRARY_NOTICE_KEYS = {
  "library.creditDonation": { type: "library", values: { award: "count" } },
  "library.overdue": { type: "library", values: { itemName: "text", daysOver: "count" } },
  "library.settledDeadline": { type: "library", values: { itemName: "text", released: "count" } },
  "library.settledDeadlineWear": { type: "library", values: { itemName: "text", released: "count", wearFee: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const LIBRARY_NOTICE_MESSAGES = {
  "library.creditDonation": {
    title: { message: "{award} library credit(s) for your donation, thank you", context: "notice library, title" },
  },
  "library.overdue": {
    title: { message: "\"{itemName}\" was due {daysOver} day(s) ago, bring it home", context: "notice library, title" },
  },
  "library.settledDeadline": {
    title: { message: "\"{itemName}\" settled at the deadline: {released} credit(s) released", context: "notice library, title" },
  },
  "library.settledDeadlineWear": {
    title: { message: "\"{itemName}\" settled at the deadline: {released} credit(s) released, {wearFee} wear", context: "notice library, title" },
  },
} as const satisfies Readonly<Record<keyof typeof LIBRARY_NOTICE_KEYS, NoticeKeyMessages>>;
