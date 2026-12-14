/**
 * SESSION NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/session.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as sessionNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { SESSION_NOTICE_KEYS } from "@shared/noticeAreas/session";

export const SESSION_NOTICE_WORDS = {
  "session.actionHeld": {
    title: msg({ message: "An action from \"{title}\" is in your hands", context: "notice session, title" }),
  },
  "session.adviceDecided": {
    title: msg({ message: "{asker} decided, after asking for your advice", context: "notice session, title" }),
  },
  "session.adviceGiven": {
    title: msg({ message: "{advisor} gave advice on what you mean to decide", context: "notice session, title" }),
  },
  "session.itemBack": {
    title: msg({ message: "An agenda item you added is waiting for next time", context: "notice session, title" }),
  },
  "session.itemDismissed": {
    title: msg({ message: "Your agenda item was dismissed in \"{sessionTitle}\"", context: "notice session, title" }),
  },
  "session.itemResolved": {
    title: msg({ message: "Your agenda item was resolved in \"{sessionTitle}\"", context: "notice session, title" }),
  },
  "session.itemTaken": {
    title: msg({ message: "Your item is on the agenda of \"{sessionTitle}\"", context: "notice session, title" }),
  },
  "session.itemTakenUp": {
    title: msg({ message: "An agenda item you added was taken up", context: "notice session, title" }),
  },
  "session.nightConsented": {
    title: msg({ message: "The round on a proposal in \"{title}\" consented after the call. You can mark it decided.", context: "notice session, title" }),
  },
  "session.nightOpen": {
    title: msg({ message: "You asked for a night on a proposal in \"{title}\"", context: "notice session, title" }),
  },
  "session.nightOver": {
    title: msg({ message: "The night is over on a proposal in \"{title}\".", context: "notice session, title" }),
  },
  "session.taskBack": {
    title: msg({ message: "{text} is back with the circle. It will be in the next action check.", context: "notice session, title" }),
  },
  "session.taskUnheld": {
    title: msg({ message: "A task from \"{sessionTitle}\" sits with {seatName}, and nobody holds that role now. Give it to someone at the next call.", context: "notice session, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof SESSION_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
