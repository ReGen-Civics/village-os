/**
 * TASK NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/task.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const TASK_NOTICE_KEYS = {
  "task.asked": { type: "my_task_asked", values: { requestedBy: "text", title: "text" } },
  "task.dueOn": { type: "my_task_due", values: { dueOn: "day", title: "text" } },
  "task.dueToday": { type: "my_task_due", values: { title: "text" } },
  "task.dueTomorrow": { type: "my_task_due", values: { title: "text" } },
  "task.fromCall": { type: "call_task_suggested", values: { description: "text", quote: "text", role: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const TASK_NOTICE_MESSAGES = {
  "task.asked": {
    title: { message: "Asked by {requestedBy}: {title}", context: "notice task, title" },
  },
  "task.dueOn": {
    title: { message: "Due on {dueOn}: {title}", context: "notice task, title" },
  },
  "task.dueToday": {
    title: { message: "Due today: {title}", context: "notice task, title" },
  },
  "task.dueTomorrow": {
    title: { message: "Due tomorrow: {title}", context: "notice task, title" },
  },
  "task.fromCall": {
    title: { message: "From the call: {description}", context: "notice task, title" },
    body: { message: "\"{quote}\", suggested for {role}. Once it is accepted it is offered on your board, where you accept it or hand it on; nothing happens on its own.", context: "notice task, body" },
  },
} as const satisfies Readonly<Record<keyof typeof TASK_NOTICE_KEYS, NoticeKeyMessages>>;
