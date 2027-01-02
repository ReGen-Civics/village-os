/**
 * WALLET NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/wallet.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as walletNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { WALLET_NOTICE_KEYS } from "@shared/noticeAreas/wallet";

export const WALLET_NOTICE_WORDS = {
  "wallet.hyphaArrivalClosed": {
    title: msg({ message: "{name} from your wallet on Hypha was closed and not paid to you", context: "notice wallet, title" }),
    body: msg({ message: "A steward said it was made by mistake, or was sent back to you there. If that is wrong, tell them today", context: "notice wallet, body" }),
  },
  "wallet.hyphaArrivalGiven": {
    title: msg({ message: "{name} that came home from Hypha is in your balance now", context: "notice wallet, title" }),
    body: msg({ message: "A steward said it is yours. If it is not, tell them today", context: "notice wallet, body" }),
  },
  "wallet.hyphaAsked": {
    title: msg({ message: "{name} asked to link their Hypha account", context: "notice wallet, title" }),
  },
  "wallet.hyphaChanged": {
    title: msg({ message: "The Hypha wallet linked to you here has changed", context: "notice wallet, title" }),
    body: msg({ message: "Open your profile to see it. If this was not you, and you did not ask for it, tell a steward today", context: "notice wallet, body" }),
  },
  "wallet.hyphaHomeNow": {
    title: msg({ message: "{name} lives on Hypha now", context: "notice wallet, title" }),
    body: msg({ message: "What you hold here goes to your own wallet there, where balances are public. Open your profile to link your account", context: "notice wallet, body" }),
  },
  "wallet.hyphaHomeStarts": {
    title: msg({ message: "{name} goes to Hypha on {startsAt}", context: "notice wallet, title" }),
    body: msg({ message: "Until then it works here as always. From that day what you hold goes to your own wallet on Hypha, where balances are public. Open your profile to link your account", context: "notice wallet, body" }),
  },
  "wallet.hyphaLinked": {
    title: msg({ message: "Your Hypha account is linked", context: "notice wallet, title" }),
  },
  "wallet.hyphaNotLinked": {
    title: msg({ message: "Your Hypha account is not linked yet", context: "notice wallet, title" }),
    body: msg({ message: "A steward left you a note. Open your profile to read it", context: "notice wallet, body" }),
  },
  "wallet.launchContribution": {
    title: msg({ message: "You received {amount} {token}", context: "notice wallet, title" }),
    body: msg({ message: "For what you gave before the Game began: {reason}", context: "notice wallet, body" }),
  },
  "wallet.sentToYou": {
    title: msg({ message: "{name} sent you {amount} {tokenName}", context: "notice wallet, title" }),
  },
  "wallet.someoneSentToYou": {
    title: msg({ message: "Someone sent you {amount} {tokenName}", context: "notice wallet, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof WALLET_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
