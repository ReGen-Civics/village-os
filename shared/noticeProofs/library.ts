/**
 * THE LIBRARY AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The notice that a loan settled at its deadline adds
 * ", N wear" to the same template when a wear fee was kept: `... credit(s) released${s.wearFee ? `, ${s.wearFee} wear` : ""}`. Each case is its own
 * whole-sentence key, named under the condition the producer branches on (`s.wearFee`); the gate holds the producer to the exact template text, and
 * server/lib/noticeProofs.index.test.ts holds each key to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`\"${s.itemName}\" settled at the deadline: ${s.released} credit(s) released${s.wearFee ? `, ${s.wearFee} wear` : \"\"}`";

export const LIBRARY_NOTICE_PROOFS = {
  "library.deadlineSettled": { title: { src: TITLE, guards: ["!(s.wearFee)"] }, params: { itemName: "s.itemName", released: "s.released" } },
  "library.deadlineSettledWear": { title: { src: TITLE, guards: ["s.wearFee"] }, params: { itemName: "s.itemName", released: "s.released", wearFee: "s.wearFee" } },
} as const satisfies Record<string, NoticeProof>;
