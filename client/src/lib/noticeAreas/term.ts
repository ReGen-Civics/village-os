/**
 * TERM NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/term.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as termNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { TERM_NOTICE_KEYS } from "@shared/noticeAreas/term";

export const TERM_NOTICE_WORDS = {
  "term.endGivenByHand": {
    title: msg({ message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" }),
    body: msg({ message: "Until now it had no end date. When the date arrives the role ends, and the powers that came with it end too.", context: "notice term, body" }),
  },
  "term.ended": {
    title: msg({ message: "Your term on {roleName} has ended", context: "notice term, title" }),
    body: msg({ message: "The agreement to keep holding this role unasked has run out. This role carries no permissions of its own, so nothing has been switched off, and it is the moment to say whether you want to carry on.", context: "notice term, body" }),
  },
  "term.endsSoon": {
    title: msg({ message: "Your term on {roleName} ends in {daysLeft} day(s)", context: "notice term, title" }),
    body: msg({ message: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again.", context: "notice term, body" }),
  },
  "term.endsSoonCarryOn": {
    title: msg({ message: "Carry on into the next moon? Your term on {roleName} ends in {daysLeft} day(s)", context: "notice term, title" }),
    body: msg({ message: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again.", context: "notice term, body" }),
  },
  "term.movedByHand": {
    title: msg({ message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" }),
    body: msg({ message: "Your end date was changed. Your term used to end on {wasOn}.", context: "notice term, body" }),
  },
  "term.movedHolding": {
    title: msg({ message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" }),
    body: msg({ message: "This role ends with the season, and the season's end date moved, so the role moved with it. It used to end on {wasOn}.", context: "notice term, body" }),
  },
  "term.movedRole": {
    title: msg({ message: "Your term on {roleName} now ends on {endsOn}", context: "notice term, title" }),
    body: msg({ message: "This role ends with the season, and the season's end date moved, so the role moved with it. It used to end on {wasOn}.", context: "notice term, body" }),
  },
  "term.powersEndSoon": {
    title: msg({ message: "Your term as {roleName} ends in {daysLeft} day(s)", context: "notice term, title" }),
    body: msg({ message: "When the date arrives the role ends, and the powers that came with it end too. Nothing renews on its own. There is no limit on terms, so the village can vote to seat you again before the date.", context: "notice term, body" }),
  },
  "term.powersEnded": {
    title: msg({ message: "Your term as {roleName} has ended", context: "notice term, title" }),
    body: msg({ message: "The role has ended, and the powers that came with it have ended with it. Nothing was taken from you by anybody; the term simply reached its date. The village seats you again if it wants you to carry on.", context: "notice term, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof TERM_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
