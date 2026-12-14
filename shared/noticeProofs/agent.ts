/**
 * THE AGENT AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The full-access notices name the role the agent
 * speaks for. `roleName` is the role's name, else its id, else a fixed phrase when no role is named at all ("a role", "the full-access role"),
 * and that phrase is English the producer writes: it is never passed as a value. Each producer sends the role's name as a value when a role is
 * named, and when none is the key that is the whole sentence with the phrase in it (the empty case of shared/noticeAreas/emptylist.ts, for a
 * name). The gate holds the producer to the exact template text below and to the condition `words` branches on (`roleId`);
 * server/lib/noticeProofs.fullAccess.test.ts holds each key to the sentence the producer writes.
 */
import type { NoticeProof } from "./noticeProof";

export const AGENT_NOTICE_PROOFS = {
  "agent.fullAccessOffNoRole": { title: { src: "`Full access is off for the agent of ${roleName}`", guards: ["!(on)", "!(roleId)"] }, params: {} },
  "agent.readsOpenNoRole": { title: { src: "`Reads are open for the agent of whoever holds ${roleName}`", guards: ["on", "!(roleId)"] }, params: {} },
  "agent.readsClosedNoRole": { title: { src: "`Reads are closed again for the agent of ${roleName}`", guards: ["!(on)", "!(roleId)"] }, params: {} },
} as const satisfies Record<string, NoticeProof>;
