/**
 * THE WALLET AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). A send's title names the sender with
 * `${user.name ?? "Someone"}` (and a venture's payment with `?? "A member"`), so each way is its own whole-sentence key: one for the case
 * with a name, one for the case without. The guards say which; server/lib/noticeProofs.rest.test.ts evaluates the producer's own
 * source text with sample values (a name, none), amounts and tokens, and holds each key to it.
 */
import type { NoticeProof } from "./noticeProof";

const SENT = "`${user.name ?? \"Someone\"} sent you ${fromLedgerUnits(slug, n)} ${tokenDef(slug)?.name ?? slug}`";
const PAID = "`${user.name ?? \"A member\"} paid ${r.to} ${words}`";

export const WALLET_NOTICE_PROOFS = {
  "wallet.sentYou": { title: { src: SENT, guards: ["user.name != null"] }, params: { name: "user.name", amount: "fromLedgerUnits(slug, n)", tokenName: "tokenDef(slug)?.name ?? slug" } },
  "wallet.someoneSentYou": { title: { src: SENT, guards: ["!(user.name != null)"] }, params: { amount: "fromLedgerUnits(slug, n)", tokenName: "tokenDef(slug)?.name ?? slug" } },
  "wallet.memberPaid": { title: { src: PAID, guards: ["user.name != null"] }, params: { name: "user.name", to: "r.to", payment: "words" } },
  "wallet.aMemberPaid": { title: { src: PAID, guards: ["!(user.name != null)"] }, params: { to: "r.to", payment: "words" } },
} as const satisfies Record<string, NoticeProof>;
