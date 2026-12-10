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
} as const satisfies Record<string, NoticeKeyDef>;

export const AGENT_NOTICE_MESSAGES = {
  "agent.asksYes": {
    title: { message: "Your agent asks for your yes", context: "notice agent, title" },
    body: { message: "Nothing is written until you press Yes in Your work.", context: "notice agent, body" },
  },
} as const satisfies Readonly<Record<keyof typeof AGENT_NOTICE_KEYS, NoticeKeyMessages>>;
