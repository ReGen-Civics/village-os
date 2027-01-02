/**
 * THE CHANGE AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). A change request asks its reviewers in a body that
 * counts the settings it changes and picks "setting" or "settings" by the count. Each case is its own whole-sentence key, named under the condition
 * the producer branches on; the title is a plain template the gate reads, so only the body carries a proof. server/lib/noticeProofs.plural.test.ts
 * holds each key's English to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

const BODY = "`It changes ${cr.changes.length} setting${cr.changes.length === 1 ? \"\" : \"s\"}, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.`";

export const CHANGE_NOTICE_PROOFS = {
  "change.reviewOne": { body: { src: BODY, guards: ["cr.changes.length === 1"] }, params: { title: "cr.title", count: "cr.changes.length" } },
  "change.reviewMany": { body: { src: BODY, guards: ["!(cr.changes.length === 1)"] }, params: { title: "cr.title", count: "cr.changes.length" } },
} as const satisfies Record<string, NoticeProof>;
