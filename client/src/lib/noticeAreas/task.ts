/**
 * TASK NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/task.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as taskNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { TASK_NOTICE_KEYS } from "@shared/noticeAreas/task";

export const TASK_NOTICE_WORDS = {
  "task.asked": {
    title: msg({ message: "Asked by {requestedBy}: {title}", context: "notice task, title" }),
  },
  "task.dueOn": {
    title: msg({ message: "Due on {dueOn}: {title}", context: "notice task, title" }),
  },
  "task.dueToday": {
    title: msg({ message: "Due today: {title}", context: "notice task, title" }),
  },
  "task.dueTomorrow": {
    title: msg({ message: "Due tomorrow: {title}", context: "notice task, title" }),
  },
  "task.fromCall": {
    title: msg({ message: "From the call: {description}", context: "notice task, title" }),
    body: msg({ message: "\"{quote}\", suggested for {role}. Once it is accepted it is offered on your board, where you accept it or hand it on; nothing happens on its own.", context: "notice task, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof TASK_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
