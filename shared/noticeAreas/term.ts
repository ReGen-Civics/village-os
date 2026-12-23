/**
 * TERM NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/term.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const TERM_NOTICE_KEYS = {
  "term.endGivenByHand": { type: "term_expiring", values: { roleName: "text", endsOn: "day" } },
  "term.ended": { type: "term_expiring", values: { roleName: "text" } },
  "term.endsSoon": { type: "term_expiring", values: { roleName: "text", daysLeft: "count" } },
  "term.endsSoonCarryOn": { type: "term_expiring", values: { roleName: "text", daysLeft: "count" } },
  "term.movedByHand": { type: "term_expiring", values: { roleName: "text", endsOn: "day", wasOn: "day" } },
  "term.movedHolding": { type: "term_expiring", values: { roleName: "text", endsOn: "day", wasOn: "day" } },
  "term.movedRole": { type: "term_expiring", values: { roleName: "text", endsOn: "day", wasOn: "day" } },
  "term.powersEndSoon": { type: "term_expiring", values: { roleName: "text", daysLeft: "count" } },
  "term.powersEnded": { type: "term_expiring", values: { roleName: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const TERM_NOTICE_MESSAGES = {
  "term.endGivenByHand": {
    title: { message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" },
    body: { message: "Until now it had no end date. When the date arrives the role ends, and the powers that came with it end too.", context: "notice term, body" },
  },
  "term.ended": {
    title: { message: "Your term on {roleName} has ended", context: "notice term, title" },
    body: { message: "The agreement to keep holding this role unasked has run out. This role carries no permissions of its own, so nothing has been switched off, and it is the moment to say whether you want to carry on.", context: "notice term, body" },
  },
  "term.endsSoon": {
    title: { message: "Your term on {roleName} ends in {daysLeft} day(s)", context: "notice term, title" },
    body: { message: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again.", context: "notice term, body" },
  },
  "term.endsSoonCarryOn": {
    title: { message: "Carry on into the next moon? Your term on {roleName} ends in {daysLeft} day(s)", context: "notice term, title" },
    body: { message: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again.", context: "notice term, body" },
  },
  "term.movedByHand": {
    title: { message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" },
    body: { message: "Your end date was changed. Your term used to end on {wasOn}.", context: "notice term, body" },
  },
  "term.movedHolding": {
    title: { message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" },
    body: { message: "This role ends with the season, and the season's end date moved, so the role moved with it. It used to end on {wasOn}.", context: "notice term, body" },
  },
  "term.movedRole": {
    title: { message: "Your term on {roleName} now ends on {endsOn}", context: "notice term, title" },
    body: { message: "This role ends with the season, and the season's end date moved, so the role moved with it. It used to end on {wasOn}.", context: "notice term, body" },
  },
  "term.powersEndSoon": {
    title: { message: "Your term as {roleName} ends in {daysLeft} day(s)", context: "notice term, title" },
    body: { message: "When the date arrives the role ends, and the powers that came with it end too. Nothing renews on its own. There is no limit on terms, so the village can vote to seat you again before the date.", context: "notice term, body" },
  },
  "term.powersEnded": {
    title: { message: "Your term as {roleName} has ended", context: "notice term, title" },
    body: { message: "The role has ended, and the powers that came with it have ended with it. Nothing was taken from you by anybody; the term simply reached its date. The village seats you again if it wants you to carry on.", context: "notice term, body" },
  },
} as const satisfies Readonly<Record<keyof typeof TERM_NOTICE_KEYS, NoticeKeyMessages>>;
