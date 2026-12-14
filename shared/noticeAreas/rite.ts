/**
 * RITE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/rite.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const RITE_NOTICE_KEYS = {
  "rite.doorRequest": { type: "rite_door_request", values: { name: "text" } },
  "rite.walkBeside": { type: "rite_buddy_paired", values: { name: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const RITE_NOTICE_MESSAGES = {
  "rite.doorRequest": {
    title: { message: "{name} asked to join with your code", context: "notice rite, title" },
  },
  "rite.walkBeside": {
    title: { message: "You walk beside {name}", context: "notice rite, title" },
    body: { message: "Write them a first word.", context: "notice rite, body" },
  },
} as const satisfies Readonly<Record<keyof typeof RITE_NOTICE_KEYS, NoticeKeyMessages>>;
