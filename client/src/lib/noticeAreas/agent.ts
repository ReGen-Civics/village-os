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
  "agent.fullAccessOff": {
    title: msg({ message: "Full access is off for the agent of {roleName}", context: "notice agent, title" }),
    body: msg({ message: "That role's agent is back to the paths a person lists for agents, and the changes the village approved one by one.", context: "notice agent, body" }),
  },
  "agent.fullAccessOffNoRole": {
    title: msg({ message: "Full access is off for the agent of a role", context: "notice agent, title" }),
    body: msg({ message: "That role's agent is back to the paths a person lists for agents, and the changes the village approved one by one.", context: "notice agent, body" }),
  },
  "agent.fullAccessOn": {
    title: msg({ message: "Full access is on for the agent of whoever holds {roleName}", context: "notice agent, title" }),
    body: msg({ message: "That role's agent may now make most admin changes through the connector, settings and email among them, each one approved in the chat with its recipients named, and recorded. Money, secrets, erasure, the veto and the agent accounts stay a person's act.", context: "notice agent, body" }),
  },
  "agent.readsClosed": {
    title: msg({ message: "Reads are closed again for the agent of {roleName}", context: "notice agent, title" }),
    body: msg({ message: "That role's agent reads only the paths a person lists for agents.", context: "notice agent, body" }),
  },
  "agent.readsClosedNoRole": {
    title: msg({ message: "Reads are closed again for the agent of the full-access role", context: "notice agent, title" }),
    body: msg({ message: "That role's agent reads only the paths a person lists for agents.", context: "notice agent, body" }),
  },
  "agent.readsOpen": {
    title: msg({ message: "Reads are open for the agent of whoever holds {roleName}", context: "notice agent, title" }),
    body: msg({ message: "That role's agent may now read the village's pages without a listed path, as a plain member reads them. Secrets, money, applicant data, contact details, sign-in, the agent list, voice and erasure records stay closed.", context: "notice agent, body" }),
  },
  "agent.readsOpenNoRole": {
    title: msg({ message: "Reads are open for the agent of whoever holds the full-access role", context: "notice agent, title" }),
    body: msg({ message: "That role's agent may now read the village's pages without a listed path, as a plain member reads them. Secrets, money, applicant data, contact details, sign-in, the agent list, voice and erasure records stay closed.", context: "notice agent, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof AGENT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
