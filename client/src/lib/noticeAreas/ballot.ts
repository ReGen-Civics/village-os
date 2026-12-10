/**
 * BALLOT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/ballot.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as ballotNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { BALLOT_NOTICE_KEYS } from "@shared/noticeAreas/ballot";

export const BALLOT_NOTICE_WORDS = {
  "ballot.stewardStopped": {
    title: msg({ message: "A steward stopped {title}", context: "notice ballot, title" }),
  },
  "ballot.tookEffect": {
    title: msg({ message: "Now in effect: {title}", context: "notice ballot, title" }),
    body: msg({ message: "The vote carried earlier and the step that carries it out stopped with an error. It has now taken effect.", context: "notice ballot, body" }),
  },
  "ballot.votingWindowClosed": {
    title: msg({ message: "The voting window closed on {title}", context: "notice ballot, title" }),
    body: msg({ message: "Nothing happens on its own here. Someone has to close it and write down what the village decided.", context: "notice ballot, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof BALLOT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
