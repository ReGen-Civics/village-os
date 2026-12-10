/**
 * WALLET NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/wallet.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const WALLET_NOTICE_KEYS = {
  "wallet.aMemberPaid": { type: "wallet", values: { to: "text", payment: "text" } },
  "wallet.memberPaid": { type: "wallet", values: { name: "text", to: "text", payment: "text" } },
  "wallet.sentYou": { type: "wallet", values: { name: "text", amount: "count", tokenName: "text" } },
  "wallet.someoneSentYou": { type: "wallet", values: { amount: "count", tokenName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const WALLET_NOTICE_MESSAGES = {
  "wallet.aMemberPaid": {
    title: { message: "A member paid {to} {payment}", context: "notice wallet, title" },
  },
  "wallet.memberPaid": {
    title: { message: "{name} paid {to} {payment}", context: "notice wallet, title" },
  },
  "wallet.sentYou": {
    title: { message: "{name} sent you {amount} {tokenName}", context: "notice wallet, title" },
  },
  "wallet.someoneSentYou": {
    title: { message: "Someone sent you {amount} {tokenName}", context: "notice wallet, title" },
  },
} as const satisfies Readonly<Record<keyof typeof WALLET_NOTICE_KEYS, NoticeKeyMessages>>;
