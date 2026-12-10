/**
 * AGENT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/agent.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as agentNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { AGENT_NOTICE_KEYS } from "@shared/noticeAreas/agent";

export const AGENT_NOTICE_WORDS = {
  "agent.asksYes": {
    title: msg({ message: "Your agent asks for your yes", context: "notice agent, title" }),
    body: msg({ message: "Nothing is written until you press Yes in Your work.", context: "notice agent, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof AGENT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
