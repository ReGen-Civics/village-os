/**
 * BALLOT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/ballot.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const BALLOT_NOTICE_KEYS = {
  "ballot.stewardStopped": { type: "ballot_vetoed", values: { title: "text" } },
  "ballot.tookEffect": { type: "ballot_carried", values: { title: "text" } },
  "ballot.votingWindowClosed": { type: "ballot_expired", values: { title: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const BALLOT_NOTICE_MESSAGES = {
  "ballot.stewardStopped": {
    title: { message: "A steward stopped {title}", context: "notice ballot, title" },
  },
  "ballot.tookEffect": {
    title: { message: "Now in effect: {title}", context: "notice ballot, title" },
    body: { message: "The vote carried earlier and the step that carries it out stopped with an error. It has now taken effect.", context: "notice ballot, body" },
  },
  "ballot.votingWindowClosed": {
    title: { message: "The voting window closed on {title}", context: "notice ballot, title" },
    body: { message: "Nothing happens on its own here. Someone has to close it and write down what the village decided.", context: "notice ballot, body" },
  },
} as const satisfies Readonly<Record<keyof typeof BALLOT_NOTICE_KEYS, NoticeKeyMessages>>;
