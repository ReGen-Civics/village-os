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
  "wallet.hyphaArrivalClosed": { type: "wallet", values: { name: "text" } },
  "wallet.hyphaArrivalGiven": { type: "wallet", values: { name: "text" } },
  "wallet.hyphaAsked": { type: "wallet", values: { name: "text" } },
  "wallet.hyphaChanged": { type: "wallet", values: {} },
  "wallet.hyphaHomeNow": { type: "token_home", values: { name: "text" } },
  "wallet.hyphaHomeStarts": { type: "token_home", values: { name: "text", startsAt: "moment" } },
  "wallet.hyphaLinked": { type: "wallet", values: {} },
  "wallet.hyphaNotLinked": { type: "wallet", values: {} },
  "wallet.launchContribution": { type: "wallet", values: { amount: "text", token: "text", reason: "text" } },
  "wallet.sentToYou": { type: "wallet", values: { name: "text", amount: "count", tokenName: "text" } },
  "wallet.someoneSentToYou": { type: "wallet", values: { amount: "count", tokenName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const WALLET_NOTICE_MESSAGES = {
  "wallet.hyphaArrivalClosed": {
    title: { message: "{name} from your wallet on Hypha was closed and not paid to you", context: "notice wallet, title" },
    body: { message: "A steward said it was made by mistake, or was sent back to you there. If that is wrong, tell them today", context: "notice wallet, body" },
  },
  "wallet.hyphaArrivalGiven": {
    title: { message: "{name} that came home from Hypha is in your balance now", context: "notice wallet, title" },
    body: { message: "A steward said it is yours. If it is not, tell them today", context: "notice wallet, body" },
  },
  "wallet.hyphaAsked": {
    title: { message: "{name} asked to link their Hypha account", context: "notice wallet, title" },
  },
  "wallet.hyphaChanged": {
    title: { message: "The Hypha wallet linked to you here has changed", context: "notice wallet, title" },
    body: { message: "Open your profile to see it. If this was not you, and you did not ask for it, tell a steward today", context: "notice wallet, body" },
  },
  "wallet.hyphaHomeNow": {
    title: { message: "{name} lives on Hypha now", context: "notice wallet, title" },
    body: { message: "What you hold here goes to your own wallet there, where balances are public. Open your profile to link your account", context: "notice wallet, body" },
  },
  "wallet.hyphaHomeStarts": {
    title: { message: "{name} goes to Hypha on {startsAt}", context: "notice wallet, title" },
    body: { message: "Until then it works here as always. From that day what you hold goes to your own wallet on Hypha, where balances are public. Open your profile to link your account", context: "notice wallet, body" },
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
