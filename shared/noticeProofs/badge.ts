/**
 * THE BADGE AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). A badge a rule awards reads "Badge earned" the
 * first time and "Your {name} badge grew fuller" when its tier grows (`badgeNoticeTitle`, shared/doorsOpened.ts), so each is its own
 * whole-sentence key; server/lib/noticeProofs.rest.test.ts runs the real helper with sample values.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "badgeNoticeTitle(badge?.name ?? t.badgeId, t.tier)";

export const BADGE_NOTICE_PROOFS = {
  "badge.grewFuller": { title: { src: TITLE, guards: ["t.tier > 1"] }, params: { name: "badge?.name ?? t.badgeId" } },
  "badge.earned": { title: { src: TITLE, guards: ["!(t.tier > 1)"] }, params: { name: "badge?.name ?? t.badgeId" } },
} as const satisfies Record<string, NoticeProof>;
