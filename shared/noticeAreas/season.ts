/**
 * SEASON NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/season.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const SEASON_NOTICE_KEYS = {
  "season.placeWaitingMember": { type: "season_place_waiting", values: { season: "text" } },
  "season.placeWaitingNamed": { type: "season_place_waiting", values: { name: "text", season: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const SEASON_NOTICE_MESSAGES = {
  "season.placeWaitingMember": {
    title: { message: "A member proposes to take part in {season}, and it waits on you.", context: "notice season, title" },
  },
  "season.placeWaitingNamed": {
    title: { message: "{name} proposes to take part in {season}, and it waits on you.", context: "notice season, title" },
  },
} as const satisfies Readonly<Record<keyof typeof SEASON_NOTICE_KEYS, NoticeKeyMessages>>;
