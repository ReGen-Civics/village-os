/**
 * THE WAITING NOTICES' HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is): what waits on a role holder, in a title built
 * by a helper over the NAMES of the roles. Each producer sends the names as a list value (shared/noticeList.ts) and, when there are none,
 * the key for that whole sentence. server/lib/noticeProofs.lists.test.ts runs the real helper and holds each key's English to it.
 */
import type { NoticeProof } from "./noticeProof";

const REMINDER_NAMES = "a.seatIds.map((id) => nameOf.get(id) ?? id)";

export const WAITING_NOTICE_PROOFS = {
  "waiting.openProposal": {
    title: { src: "OPEN_NOTICE_WORDS.waitingTitle(names)", guards: ["names.length"] },
    body: { src: "OPEN_NOTICE_WORDS.waitingBody", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "waiting.openProposalNoRole": {
    title: { src: "OPEN_NOTICE_WORDS.waitingTitle(names)", guards: ["!(names.length)"] },
    body: { src: "OPEN_NOTICE_WORDS.waitingBody", guards: ["!(names.length)"] },
    params: {},
  },
  "waiting.applicationReminder": {
    title: { src: `WAITING_COPY.reminderTitle(${REMINDER_NAMES})`, guards: ["a.seatIds.length"] },
    body: { src: "WAITING_COPY.reminderBody", guards: ["a.seatIds.length"] },
    params: { roles: REMINDER_NAMES },
  },
  "waiting.applicationReminderNoRole": {
    title: { src: `WAITING_COPY.reminderTitle(${REMINDER_NAMES})`, guards: ["!(a.seatIds.length)"] },
    body: { src: "WAITING_COPY.reminderBody", guards: ["!(a.seatIds.length)"] },
    params: {},
  },
} as const satisfies Record<string, NoticeProof>;
