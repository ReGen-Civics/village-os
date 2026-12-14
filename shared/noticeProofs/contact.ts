/**
 * THE CONTACT AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The notice that a member wants to connect names the
 * role in the same template when the map card was about one: `${firstName(user.name)} wants to connect${role ? ` about ${role.name}` : ""}`. Each case is
 * its own whole-sentence key, named under the condition the producer branches on (`role`); the gate holds the producer to the exact template text, and
 * server/lib/noticeProofs.index.test.ts holds each key to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

const TITLE = "`${firstName(user.name)} wants to connect${role ? ` about ${role.name}` : \"\"}`";

export const CONTACT_NOTICE_PROOFS = {
  "contact.wantsToConnect": { title: { src: TITLE, guards: ["!(role)"] }, params: { name: "firstName(user.name)" } },
  "contact.wantsToConnectAbout": { title: { src: TITLE, guards: ["role"] }, params: { name: "firstName(user.name)", roleName: "role.name" } },
} as const satisfies Record<string, NoticeProof>;
