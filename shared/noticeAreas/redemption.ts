/**
 * REDEMPTION NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/redemption.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const REDEMPTION_NOTICE_KEYS = {
  "redemption.villageConfirmed": { type: "redemption_confirmed", values: { amount: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const REDEMPTION_NOTICE_MESSAGES = {
  "redemption.villageConfirmed": {
    title: { message: "The village confirmed your redemption, and the {amount} are gone", context: "notice redemption, title" },
    body: { message: "This says the village voted that you were paid. It does not say the payment arrived. If it has not, tell a steward: the record of what was agreed is still here.", context: "notice redemption, body" },
  },
} as const satisfies Readonly<Record<keyof typeof REDEMPTION_NOTICE_KEYS, NoticeKeyMessages>>;
