/**
 * THE LIBRARY AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The deadline notice adds ", {n} wear" only when
 * a wear fee was kept, inside a nested template, so each way is its own whole-sentence key and the guards say which;
 * server/lib/noticeProofs.rest.test.ts evaluates the producer's own source text with sample values.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`\"${s.itemName}\" settled at the deadline: ${s.released} credit(s) released${s.wearFee ? `, ${s.wearFee} wear` : \"\"}`";

export const LIBRARY_NOTICE_PROOFS = {
  "library.settledDeadlineWear": { title: { src: TITLE, guards: ["s.wearFee"] }, params: { itemName: "s.itemName", released: "s.released", wearFee: "s.wearFee" } },
  "library.settledDeadline": { title: { src: TITLE, guards: ["!(s.wearFee)"] }, params: { itemName: "s.itemName", released: "s.released" } },
} as const satisfies Record<string, NoticeProof>;
