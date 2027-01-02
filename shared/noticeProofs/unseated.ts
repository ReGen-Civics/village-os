/**
 * THE UNSEATING VOTE'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). When a vote to take a role back carries, its opener is told the
 * member no longer sits in the role; the body names the member, and when the member cannot be read says "That member" in the same template
 * (`${member ? firstName(member.name) : "That member"} no longer sits in ${who}.`). A named member is a value, and none is its own whole-sentence key, so the
 * English fallback is never passed as a value. The title is a plain template the gate reads, so only the body carries a proof; the gate holds the producer
 * to the exact template text and to the condition `words` branches on, and server/lib/noticeProofs.index.test.ts holds each key to the sentence.
 */
import type { NoticeProof } from "./noticeProof";

const BODY = "`${member ? firstName(member.name) : \"That member\"} no longer sits in ${who}.`";

export const UNSEATED_NOTICE_PROOFS = {
  "governance.villageCarriedNoLongerSits": { body: { src: BODY, guards: ["member"] }, params: { title: "b.title", name: "firstName(member.name)", who: "who" } },
  "governance.villageCarriedThatMemberNoLongerSits": { body: { src: BODY, guards: ["!(member)"] }, params: { title: "b.title", who: "who" } },
} as const satisfies Record<string, NoticeProof>;
