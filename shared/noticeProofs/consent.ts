/**
 * THE CONSENT AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each key here is sent by a producer that
 * builds its English in a helper (`CONSENT_COPY.askTitle(p.title)`, `TENSION_COPY.noticeTitle(role.name)`), which the gate cannot read
 * off the call: it holds the producer to the exact source text below, and server/lib/noticeProofs.test.ts runs the real helper with
 * sample values and holds the key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

export const CONSENT_NOTICE_PROOFS = {
  "consent.ask": {
    title: { src: "CONSENT_COPY.askTitle(p.title)" },
    body: { src: "CONSENT_COPY.askBody(circleName, closesWords)" },
    params: { title: "p.title", circleName: "circleName", closes: "closesWords" },
  },
  "consent.askAgain": {
    title: { src: "CONSENT_COPY.againTitle(p.title)" },
    body: { src: "CONSENT_COPY.askBody(circleName, closesWords)" },
    params: { title: "p.title", circleName: "circleName", closes: "closesWords" },
  },
  "consent.callAsked": {
    title: { src: "CONSENT_COPY.callTitle(p.title)" },
    body: { src: "CONSENT_COPY.paused" },
    params: { title: "p.title" },
  },
  "consent.digestMany": {
    title: { src: "CONSENT_COPY.digestTitle(list.length)" },
    params: { count: "list.length" },
  },
  "consent.digestOne": {
    title: { src: "CONSENT_COPY.digestTitle(list.length)" },
    params: {  },
  },
  "consent.objection": {
    title: { src: "CONSENT_COPY.objectionTitle(p.title)" },
    body: { src: "\"Read the reason, then amend the proposal or withdraw it.\"" },
    params: { title: "p.title" },
  },
  "consent.outcome": {
    title: { src: "CONSENT_COPY.outcomeTitle(p.title)" },
    params: { title: "p.title" },
  },
} as const satisfies Record<string, NoticeProof>;
