/**
 * THE WALLET AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The notice that a member sent you something names the sender,
 * and when the sender has no name says "Someone" in the same template (`user.name ?? "Someone"`): a named sender is a value, and no name is its own
 * whole-sentence key, so the English fallback is never passed as a value. The amount and the token's name pass through as the producer prints them.
 * The gate holds the producer to the exact template text and to the condition `words` branches on; server/lib/noticeProofs.index.test.ts holds each key
 * to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`${user.name ?? \"Someone\"} sent you ${fromLedgerUnits(slug, n)} ${tokenDef(slug)?.name ?? slug}`";

export const WALLET_NOTICE_PROOFS = {
  "wallet.sentToYou": { title: { src: TITLE, guards: ["user.name != null"] }, params: { name: "user.name", amount: "fromLedgerUnits(slug, n)", tokenName: "tokenDef(slug)?.name ?? slug" } },
  "wallet.someoneSentToYou": { title: { src: TITLE, guards: ["!(user.name != null)"] }, params: { amount: "fromLedgerUnits(slug, n)", tokenName: "tokenDef(slug)?.name ?? slug" } },
} as const satisfies Record<string, NoticeProof>;
