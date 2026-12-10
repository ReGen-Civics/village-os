/**
 * AGENT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/agent.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const AGENT_NOTICE_KEYS = {
  "agent.asksYes": { type: "agent_confirm", values: {} },
  "agent.fullAccessOff": { type: "agent_full_access", values: { roleName: "text" } },
  "agent.fullAccessOffNoRole": { type: "agent_full_access", values: {} },
  "agent.fullAccessOn": { type: "agent_full_access", values: { roleName: "text" } },
  "agent.readsClosed": { type: "agent_full_access", values: { roleName: "text" } },
  "agent.readsClosedNoRole": { type: "agent_full_access", values: {} },
  "agent.readsOpen": { type: "agent_full_access", values: { roleName: "text" } },
  "agent.readsOpenNoRole": { type: "agent_full_access", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const AGENT_NOTICE_MESSAGES = {
  "agent.asksYes": {
    title: { message: "Your agent asks for your yes", context: "notice agent, title" },
    body: { message: "Nothing is written until you press Yes in Your work.", context: "notice agent, body" },
  },
  "agent.fullAccessOff": {
    title: { message: "Full access is off for the agent of {roleName}", context: "notice agent, title" },
    body: { message: "That role's agent is back to the paths a person lists for agents, and the changes the village approved one by one.", context: "notice agent, body" },
  },
  "agent.fullAccessOffNoRole": {
    title: { message: "Full access is off for the agent of a role", context: "notice agent, title" },
    body: { message: "That role's agent is back to the paths a person lists for agents, and the changes the village approved one by one.", context: "notice agent, body" },
  },
  "agent.fullAccessOn": {
    title: { message: "Full access is on for the agent of whoever holds {roleName}", context: "notice agent, title" },
    body: { message: "That role's agent may now make most admin changes through the connector, settings and email among them, each one approved in the chat with its recipients named, and recorded. Money, secrets, erasure, the veto and the agent accounts stay a person's act.", context: "notice agent, body" },
  },
  "agent.readsClosed": {
    title: { message: "Reads are closed again for the agent of {roleName}", context: "notice agent, title" },
    body: { message: "That role's agent reads only the paths a person lists for agents.", context: "notice agent, body" },
  },
  "agent.readsClosedNoRole": {
    title: { message: "Reads are closed again for the agent of the full-access role", context: "notice agent, title" },
    body: { message: "That role's agent reads only the paths a person lists for agents.", context: "notice agent, body" },
  },
  "agent.readsOpen": {
    title: { message: "Reads are open for the agent of whoever holds {roleName}", context: "notice agent, title" },
    body: { message: "That role's agent may now read the village's pages without a listed path, as a plain member reads them. Secrets, money, applicant data, contact details, sign-in, the agent list, voice and erasure records stay closed.", context: "notice agent, body" },
  },
  "agent.readsOpenNoRole": {
    title: { message: "Reads are open for the agent of whoever holds the full-access role", context: "notice agent, title" },
    body: { message: "That role's agent may now read the village's pages without a listed path, as a plain member reads them. Secrets, money, applicant data, contact details, sign-in, the agent list, voice and erasure records stay closed.", context: "notice agent, body" },
  },
} as const satisfies Readonly<Record<keyof typeof AGENT_NOTICE_KEYS, NoticeKeyMessages>>;
