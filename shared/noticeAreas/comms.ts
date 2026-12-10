/**
 * COMMS NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/comms.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const COMMS_NOTICE_KEYS = {
  "comms.hostRecap": { type: "comms_host_recap", values: { title: "text" } },
  "comms.pathHandoff": { type: "comms_path_handoff", values: { firstName: "text", pathName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const COMMS_NOTICE_MESSAGES = {
  "comms.hostRecap": {
    title: { message: "{title} has ended. Write the recap while it is fresh.", context: "notice comms, title" },
  },
  "comms.pathHandoff": {
    title: { message: "{firstName} has been on the {pathName} path for three weeks. Write to them.", context: "notice comms, title" },
  },
} as const satisfies Readonly<Record<keyof typeof COMMS_NOTICE_KEYS, NoticeKeyMessages>>;
