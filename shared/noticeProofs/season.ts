/**
 * THE SEASON AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). A place waiting on a holder reads one way for a
 * member (who stays unnamed) and another for a named subject (`PLACE_NOTICES.waiting`, shared/seasonPlaces.ts), so each is its own
 * whole-sentence key; server/lib/noticeProofs.rest.test.ts runs the real helper with sample values.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "PLACE_NOTICES.waiting(subject, season)";

export const SEASON_NOTICE_PROOFS = {
  "season.placeWaitingMember": { title: { src: TITLE, guards: ['subject.kind === "member"'] }, params: { season: "season" } },
  "season.placeWaitingNamed": { title: { src: TITLE, guards: ['!(subject.kind === "member")'] }, params: { name: "subject.name", season: "season" } },
} as const satisfies Record<string, NoticeProof>;
