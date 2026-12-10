/**
 * CONTACT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/contact.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const CONTACT_NOTICE_KEYS = {
  "contact.wantsToConnect": { type: "contact_request", values: { name: "text" } },
  "contact.wantsToConnectAbout": { type: "contact_request", values: { name: "text", roleName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CONTACT_NOTICE_MESSAGES = {
  "contact.wantsToConnect": {
    title: { message: "{name} wants to connect", context: "notice contact, title" },
  },
  "contact.wantsToConnectAbout": {
    title: { message: "{name} wants to connect about {roleName}", context: "notice contact, title" },
  },
} as const satisfies Readonly<Record<keyof typeof CONTACT_NOTICE_KEYS, NoticeKeyMessages>>;
