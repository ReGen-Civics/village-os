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
  "wallet.hyphaAsked": { type: "wallet", values: { name: "text" } },
  "wallet.hyphaLinked": { type: "wallet", values: {} },
  "wallet.hyphaNotLinked": { type: "wallet", values: {} },
  "wallet.launchContribution": { type: "wallet", values: { amount: "text", token: "text", reason: "text" } },
  "wallet.sentToYou": { type: "wallet", values: { name: "text", amount: "count", tokenName: "text" } },
  "wallet.someoneSentToYou": { type: "wallet", values: { amount: "count", tokenName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const WALLET_NOTICE_MESSAGES = {
  "wallet.hyphaAsked": {
    title: { message: "{name} asked to link their Hypha account", context: "notice wallet, title" },
  },
  "wallet.hyphaLinked": {
    title: { message: "Your Hypha account is linked", context: "notice wallet, title" },
  },
  "wallet.hyphaNotLinked": {
    title: { message: "Your Hypha account is not linked yet", context: "notice wallet, title" },
    body: { message: "A steward left you a note. Open your profile to read it", context: "notice wallet, body" },
  },
  "wallet.launchContribution": {
    title: { message: "You received {amount} {token}", context: "notice wallet, title" },
    body: { message: "For what you gave before the Game began: {reason}", context: "notice wallet, body" },
  },
  "wallet.sentToYou": {
    title: { message: "{name} sent you {amount} {tokenName}", context: "notice wallet, title" },
  },
  "wallet.someoneSentToYou": {
    title: { message: "Someone sent you {amount} {tokenName}", context: "notice wallet, title" },
  },
} as const satisfies Readonly<Record<keyof typeof WALLET_NOTICE_KEYS, NoticeKeyMessages>>;
