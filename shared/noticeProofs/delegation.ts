/**
 * THE DELEGATION NOTICES' HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The two notices a member reads when the person carrying
 * their voice leaves, or when a new password ended the delegation, are constants in server/lib/delegation.ts (title and body each). The producer writes
 * `DELEGATE_LEFT_NOTICE.title` and `.body`, which the gate cannot read as English off the call; it holds the producer to the exact source text below,
 * and server/lib/noticeProofs.rest.test.ts holds each key's title and body to the constant itself, word for word.
 */
import type { NoticeProof } from "./noticeProof";

export const DELEGATION_NOTICE_PROOFS = {
  "governance.delegateLeft": { title: { src: "DELEGATE_LEFT_NOTICE.title" }, body: { src: "DELEGATE_LEFT_NOTICE.body" }, params: {} },
  "governance.voiceBack": { title: { src: "VOICE_BACK_NOTICE.title" }, body: { src: "VOICE_BACK_NOTICE.body" }, params: {} },
} as const satisfies Record<string, NoticeProof>;
