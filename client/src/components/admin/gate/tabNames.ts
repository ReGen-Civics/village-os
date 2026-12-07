/**
 * THE NAMES OF TWO OF THE BOARD'S TABS (the lead, 2 Dec 2026: "let's make 'questions' and 'joining' different titles").
 *
 * The tab of forms people send to ask, visit or offer (Ask for the Details, contact, partnership offers, requests to
 * visit) and the tab of requests to join. The lead is choosing between three pairs; every pair is kept here so a swap
 * is the one line `TAB_NAMES_CHOSEN`. The tabs' keys (`questions`, `joining`) never change, so old addresses and the
 * `type=` filter keep working whatever the names say.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as fire/place.ts does: the build compiles the messages only of a file that
// imports it, and without this line the names reach the bundle uncompiled and the build fails.
export { i18n as gateTabNamesRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";

type TabPair = { questions: MessageDescriptor; joining: MessageDescriptor };

export const TAB_NAMES = {
  A: {
    questions: msg({ message: "Visits & questions", context: "admin gate board, the tab of questions, visit requests and offers people sent" }),
    joining: msg({ message: "Membership", context: "admin gate board, the tab of requests to join the village" }),
  },
  B: {
    questions: msg({ message: "Enquiries", context: "admin gate board, the tab of questions, visit requests and offers people sent" }),
    joining: msg({ message: "Join requests", context: "admin gate board, the tab of requests to join the village" }),
  },
  C: {
    questions: msg({ message: "Visits & enquiries", context: "admin gate board, the tab of questions, visit requests and offers people sent" }),
    joining: msg({ message: "Becoming a member", context: "admin gate board, the tab of requests to join the village" }),
  },
} as const satisfies Record<string, TabPair>;

/** The pair the board shows: B, the lead's choice (2 Dec 2026). Changing it is the whole swap. */
export const TAB_NAMES_CHOSEN: keyof typeof TAB_NAMES = "B";
