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

// Said by more than one key: written once, because every member's bell carries this file.
const NOW_ENDS = msg({ message: "Your term as {roleName} now ends on {endsOn}", context: "notice term, title" });
const WITH_THE_SEASON = msg({ message: "This role ends with the season, and the season's end date moved, so the role moved with it. It used to end on {wasOn}.", context: "notice term, body" });
const NUDGE = msg({ message: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again.", context: "notice term, body" });

export const TERM_NOTICE_WORDS = {
  "term.byHand": {
    title: NOW_ENDS,
    body: msg({ message: "It used to end on {wasOn}. On the new day the role ends, and its powers with it.", context: "notice term, body" }),
  },
  "term.byHandFirstEnd": {
    title: NOW_ENDS,
    body: msg({ message: "It had no end date until now. On that day the role ends, and its powers with it.", context: "notice term, body" }),
  },
  "term.ended": {
    title: msg({ message: "Your term on {roleName} has ended", context: "notice term, title" }),
    body: msg({ message: "The agreement to keep holding this role unasked has run out. This role carries no permissions of its own, so nothing has been switched off, and it is the moment to say whether you want to carry on.", context: "notice term, body" }),
  },
  "term.endedPowers": {
    title: msg({ message: "Your term on {roleName} has ended", context: "notice term, title" }),
    body: msg({ message: "The agreement to keep holding this role unasked has run out, and the powers that came with it have ended with it. It is the moment to say whether you want to carry on.", context: "notice term, body" }),
  },
  "term.endsSoon": {
    title: msg({ message: "Your term on {roleName} ends in {daysLeft} day(s)", context: "notice term, title" }),
    body: NUDGE,
  },
  "term.endsSoonCarryOn": {
    title: msg({ message: "Carry on into the next moon? Your term on {roleName} ends in {daysLeft} day(s)", context: "notice term, title" }),
    body: NUDGE,
  },
  "term.movedHolding": {
    title: NOW_ENDS,
    body: WITH_THE_SEASON,
  },
  "term.movedRole": {
    title: msg({ message: "Your term on {roleName} now ends on {endsOn}", context: "notice term, title" }),
    body: WITH_THE_SEASON,
  },
  "term.powersEndSoon": {
    title: msg({ message: "Your term as {roleName} ends in {daysLeft} day(s)", context: "notice term, title" }),
    body: msg({ message: "When the date arrives the role ends, and the powers that came with it end too. Nothing renews on its own. There is no limit on terms, so the village can vote to seat you again before the date.", context: "notice term, body" }),
  },
  "term.powersEnded": {
    title: msg({ message: "Your term as {roleName} has ended", context: "notice term, title" }),
    body: msg({ message: "The role has ended, and the powers that came with it have ended with it. Nothing was taken from you by anybody; the term simply reached its date. The village seats you again if it wants you to carry on.", context: "notice term, body" }),
  },
  "term.seasonTurned": {
    title: msg({ message: "A new season has begun. Say whether you carry on as {roleName}", context: "notice term, title" }),
    body: msg({ message: "Your term runs until {endsOn}, and this role is ready to be re-chosen for the new season. Nothing renews on its own. Open your season page to carry on, or to hand the role back.", context: "notice term, body" }),
  },
  "term.seasonTurnedPowers": {
    title: msg({ message: "A new season has begun. Say whether you carry on as {roleName}", context: "notice term, title" }),
    body: msg({ message: "Your term runs until {endsOn}, and this role is ready to be re-chosen for the new season. The powers that come with it are off until it is. Nothing renews on its own. Open your season page to carry on, or to hand the role back.", context: "notice term, body" }),
  },
  "term.voteBy": {
    title: msg({ message: "Your term as {roleName} ends on {endsOn}. Open a vote by {openBy}", context: "notice term, title" }),
    body: msg({ message: "Only a vote of the village can carry this on, and a vote needs time to take effect. Open it by {openBy} and there is no gap.", context: "notice term, body" }),
  },
  "term.voteTooLate": {
    title: msg({ message: "Your term as {roleName} ends on {endsOn}. A vote opened now takes effect on {landsOn}", context: "notice term, title" }),
    body: msg({ message: "Only a vote of the village can carry this on. A vote opened now takes effect on {landsOn}. From {endsOn} until then nobody holds this place.", context: "notice term, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof TERM_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
