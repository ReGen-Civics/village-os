/**
 * CONSENT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/consent.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const CONSENT_NOTICE_KEYS = {
  "consent.ask": { type: "consent_ask", values: { title: "text", circleName: "text", closes: "text" } },
  "consent.askAgain": { type: "consent_ask", values: { title: "text", circleName: "text", closes: "text" } },
  "consent.objection": { type: "consent_update", values: { title: "text" } },
  "consent.callAsked": { type: "consent_update", values: { title: "text" } },
  "consent.outcome": { type: "consent_update", values: { title: "text" } },
  "consent.digestOne": { type: "consent_update", values: {} },
  "consent.digestMany": { type: "consent_update", values: { count: "count" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CONSENT_NOTICE_MESSAGES = {
  "consent.ask": {
    title: { message: "Consent asked: {title}", context: "notice consent, title" },
    body: { message: "{circleName} is asked to consent, advise, object or ask for a call by {closes}.", context: "notice consent, body" },
  },
  "consent.askAgain": {
    title: { message: "Amended, consent asked again: {title}", context: "notice consent, title" },
    body: { message: "{circleName} is asked to consent, advise, object or ask for a call by {closes}.", context: "notice consent, body" },
  },
  "consent.objection": {
    title: { message: "An objection to your proposal: {title}", context: "notice consent, title" },
    body: { message: "Read the reason, then amend the proposal or withdraw it.", context: "notice consent, body" },
  },
  "consent.callAsked": {
    title: { message: "A call is asked for: {title}", context: "notice consent, title" },
    body: { message: "Paused for a call. The clock starts again when the call is marked held.", context: "notice consent, body" },
  },
  "consent.outcome": {
    title: { message: "Consent outcome: {title}", context: "notice consent, title" },
  },
  "consent.digestOne": {
    title: { message: "1 proposal is waiting on your answer", context: "notice consent, title" },
  },
  "consent.digestMany": {
    title: { message: "{count} proposals are waiting on your answer", context: "notice consent, title" },
  },
} as const satisfies Readonly<Record<keyof typeof CONSENT_NOTICE_KEYS, NoticeKeyMessages>>;
