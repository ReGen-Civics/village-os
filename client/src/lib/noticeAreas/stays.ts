/**
 * STAYS NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/stays.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as staysNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { STAYS_NOTICE_KEYS } from "@shared/noticeAreas/stays";

export const STAYS_NOTICE_WORDS = {
  "stays.active": {
    title: msg({ message: "Your stay is active, {amount} {tokenName} per night", context: "notice stays, title" }),
  },
  "stays.balancePastGrace": {
    title: msg({ message: "Your stay balance is past the grace window", context: "notice stays, title" }),
    body: msg({ message: "Nightly credits have stopped posting. Please settle up with the stewards.", context: "notice stays, body" }),
  },
  "stays.cancelled": {
    title: msg({ message: "Your stay has been cancelled", context: "notice stays, title" }),
    body: msg({ message: "Nothing further will be charged against it. Talk to the village if this is wrong.", context: "notice stays, body" }),
  },
  "stays.closedOut": {
    title: msg({ message: "Your stay has been closed out", context: "notice stays, title" }),
    body: msg({ message: "Nights stop posting now. Anything still owed is settled with the village.", context: "notice stays, body" }),
  },
  "stays.creditAdded": {
    title: msg({ message: "{credits} stay credit(s) added to your balance", context: "notice stays, title" }),
  },
  "stays.creditArrived": {
    title: msg({ message: "{amount} stay credit(s) arrived, see you soon", context: "notice stays, title" }),
  },
  "stays.questCredit": {
    title: msg({ message: "+{credits} stay credit(s) for \"{questTitle}\"", context: "notice stays, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof STAYS_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
