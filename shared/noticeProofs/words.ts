/**
 * THE WORDS AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). "Your words are live" counts the changes that went
 * live and picks "change" or "changes" by the count in the one template the producer writes. Each case is its own whole-sentence key, named under
 * the condition the producer branches on. server/lib/noticeProofs.plural.test.ts holds each key's English to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`Your words are live: ${n} ${n === 1 ? \"change\" : \"changes\"}`";

export const WORDS_NOTICE_PROOFS = {
  "words.liveOne": { title: { src: TITLE, guards: ["n === 1"] }, params: { count: "n" } },
  "words.liveMany": { title: { src: TITLE, guards: ["!(n === 1)"] }, params: { count: "n" } },
} as const satisfies Record<string, NoticeProof>;
