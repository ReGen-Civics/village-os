/**
 * THE TASK AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). A task due soon reads "Due today", "Due
 * tomorrow" or "Due on <day>" by `dueWords` (server/lib/memberTaskNudges.ts), so each way is its own whole-sentence key and the
 * guards say which; server/lib/noticeProofs.test.ts runs `dueWords` with sample days and holds each key to what it says.
 */
import type { NoticeProof } from "./noticeProof";

const DUE = "`Due ${dueWords(d.today, t.dueOn)}: ${t.title}`.slice(0, 255)";

export const TASK_NOTICE_PROOFS = {
  "task.dueToday": { title: { src: DUE, guards: ["t.dueOn <= d.today"] }, params: { title: "t.title" } },
  "task.dueTomorrow": { title: { src: DUE, guards: ["!(t.dueOn <= d.today)", "t.dueOn === addDays(d.today, 1)"] }, params: { title: "t.title" } },
  "task.dueOn": { title: { src: DUE, guards: ["!(t.dueOn <= d.today)", "!(t.dueOn === addDays(d.today, 1))"] }, params: { dueOn: "t.dueOn", title: "t.title" } },
} as const satisfies Record<string, NoticeProof>;
