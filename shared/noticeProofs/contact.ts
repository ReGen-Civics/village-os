/**
 * THE CONTACT AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The title is one template whose
 * tail is chosen by a nested template (` about ${role.name}`), so each way is its own whole-sentence key and the guards say which;
 * server/lib/noticeProofs.rest.test.ts evaluates the producer's own source text with sample values and holds each key to it.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`${firstName(user.name)} wants to connect${role ? ` about ${role.name}` : \"\"}`";

export const CONTACT_NOTICE_PROOFS = {
  "contact.wantsToConnectAbout": { title: { src: TITLE, guards: ["role"] }, params: { name: "firstName(user.name)", roleName: "role.name" } },
  "contact.wantsToConnect": { title: { src: TITLE, guards: ["!(role)"] }, params: { name: "firstName(user.name)" } },
} as const satisfies Record<string, NoticeProof>;
