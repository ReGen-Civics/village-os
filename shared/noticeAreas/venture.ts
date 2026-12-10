/**
 * VENTURE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/venture.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const VENTURE_NOTICE_KEYS = {
  "venture.askedToRedeem": { type: "venture_redemption", values: { ventureLabel: "text", credits: "count", tokenName: "text", grossText: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const VENTURE_NOTICE_MESSAGES = {
  "venture.askedToRedeem": {
    title: { message: "{ventureLabel} asks to redeem {credits} {tokenName} for {grossText}", context: "notice venture, title" },
  },
} as const satisfies Readonly<Record<keyof typeof VENTURE_NOTICE_KEYS, NoticeKeyMessages>>;
