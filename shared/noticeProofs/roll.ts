/**
 * THE ROLL AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The notice to the roll when the two counts of a
 * funding round disagree says how many quests are held back in one sentence that picks its words by the count: "One quest is" or "N quests are".
 * Each case is its own whole-sentence key, named under the condition the producer branches on; the title is a plain template the gate reads, so only
 * the body carries a proof. server/lib/noticeProofs.plural.test.ts holds each key's English to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

const BODY = "`${held.length === 1 ? \"One quest is\" : `${held.length} quests are`} held back until the vote closes in ${DIVERGENCE_VOTE_HOURS} hours.`";

export const ROLL_NOTICE_PROOFS = {
  "roll.divergenceOne": { body: { src: BODY, guards: ["held.length === 1"] }, params: { title: "r.title", hours: "DIVERGENCE_VOTE_HOURS" } },
  "roll.divergenceMany": { body: { src: BODY, guards: ["!(held.length === 1)"] }, params: { title: "r.title", count: "held.length", hours: "DIVERGENCE_VOTE_HOURS" } },
} as const satisfies Record<string, NoticeProof>;
