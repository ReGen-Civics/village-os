/**
 * THE ALERT AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each key here is an alert to the admins whose
 * producer builds its English in a helper or a constant (`SESSION_NOTICES.recordReady(closed.title)`, `OPEN_WORDS.keptAlertTitle`), which the
 * gate cannot read off the call: it holds the producer to the exact source text below, and server/lib/alertProofs.test.ts runs the real
 * helper with sample values and holds the key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

export const ALERT_NOTICE_PROOFS = {
  "alert.keptEmailFailed": {
    title: { src: "OPEN_WORDS.keptAlertTitle" },
    params: {},
  },
  "alert.recordReady": {
    title: { src: "SESSION_NOTICES.recordReady(closed.title)" },
    params: { title: "closed.title" },
  },
  "alert.waitingOnAgreement": {
    title: { src: "START_WORDS.noAgreement" },
    params: {},
  },
} as const satisfies Record<string, NoticeProof>;
