/**
 * THE MOON AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each title and body is built by a
 * helper in shared/moonRecap.ts or shared/moonRewardReview.ts; server/lib/noticeProofs.test.ts runs it with sample values.
 */
import type { NoticeProof } from "./noticeProof";

export const MOON_NOTICE_PROOFS = {
  "moon.recapThanked": { title: { src: "THANKS_WORDS.notice(name)" }, params: { name: "name" } },
  "moon.rewardChanged": { title: { src: "REWARD_NOTICE_WORDS.changedTitle" }, params: {} },
  "moon.rewardReply": { title: { src: "REWARD_NOTICE_WORDS.replyTitle" }, params: {} },
  "moon.rewardAlone": {
    title: { src: "REWARD_NOTICE_WORDS.aloneTitle" },
    body: { src: "REWARD_NOTICE_WORDS.aloneBody(who, line.description, units)" },
    params: { line: "line.description", units: "units", who: "who" },
  },
} as const satisfies Record<string, NoticeProof>;
