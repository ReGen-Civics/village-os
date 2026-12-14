/**
 * THE GOVERNANCE AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). The role-application notices build their
 * title in `applicationNoticeTitle` (shared/seatApplications.ts) over the NAMES of the roles: each producer sends the names as a list value
 * (shared/noticeList.ts) and, when there are none, the key for that whole sentence. server/lib/noticeProofs.lists.test.ts runs the real helper
 * with sample values and holds each key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

export const GOVERNANCE_NOTICE_PROOFS = {
  "governance.applicationAdopted": { title: { src: 'applicationNoticeTitle("adopted", names)', guards: ["names.length"] }, params: { roles: "names" } },
  "governance.applicationAdoptedNoRole": { title: { src: 'applicationNoticeTitle("adopted", names)', guards: ["!(names.length)"] }, params: {} },
  "governance.applicationHeldFull": { title: { src: 'applicationNoticeTitle("held-full", names)', guards: ["names.length"] }, params: { roles: "names" } },
  "governance.applicationHeldFullNoRole": { title: { src: 'applicationNoticeTitle("held-full", names)', guards: ["!(names.length)"] }, params: {} },
  "governance.applicationNotAdopted": { title: { src: 'applicationNoticeTitle("not-adopted", names)', guards: ["names.length"] }, params: { roles: "names" } },
  "governance.applicationNotAdoptedNoRole": { title: { src: 'applicationNoticeTitle("not-adopted", names)', guards: ["!(names.length)"] }, params: {} },
  "governance.applicationWaiting": {
    title: { src: 'applicationNoticeTitle("waiting", seatNames)', guards: ["seatNames.length"] },
    body: { src: "WAITING_COPY.holderNoticeBody", guards: ["seatNames.length"] },
    params: { roles: "seatNames" },
  },
  "governance.applicationWaitingNoRole": {
    title: { src: 'applicationNoticeTitle("waiting", seatNames)', guards: ["!(seatNames.length)"] },
    body: { src: "WAITING_COPY.holderNoticeBody", guards: ["!(seatNames.length)"] },
    params: {},
  },
} as const satisfies Record<string, NoticeProof>;
