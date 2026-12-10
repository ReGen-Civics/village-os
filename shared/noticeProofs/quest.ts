/**
 * THE QUEST AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). A claim submitted through the work-claim
 * door names its quest with `${claim.questTitle || "a quest"}`, so each way is its own whole-sentence key and the guards say which;
 * server/lib/noticeProofs.rest.test.ts evaluates the producer's own source text with sample values.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`${firstName(input.user.name)} submitted work on ${claim.questTitle || \"a quest\"}`";

export const QUEST_NOTICE_PROOFS = {
  "quest.claimSubmitted": { title: { src: TITLE, guards: ["claim.questTitle"] }, params: { name: "firstName(input.user.name)", questTitle: "claim.questTitle" } },
  "quest.claimSubmittedUntitled": { title: { src: TITLE, guards: ["!(claim.questTitle)"] }, params: { name: "firstName(input.user.name)" } },
} as const satisfies Record<string, NoticeProof>;
