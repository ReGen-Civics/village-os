/**
 * CONSENT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/consent.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as consentNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CONSENT_NOTICE_KEYS } from "@shared/noticeAreas/consent";

export const CONSENT_NOTICE_WORDS = {
  "consent.ask": {
    title: msg({ message: "Consent asked: {title}", context: "notice consent, title" }),
    body: msg({ message: "{circleName} is asked to consent, advise, object or ask for a call by {closes}.", context: "notice consent, body" }),
  },
  "consent.askAgain": {
    title: msg({ message: "Amended, consent asked again: {title}", context: "notice consent, title" }),
    body: msg({ message: "{circleName} is asked to consent, advise, object or ask for a call by {closes}.", context: "notice consent, body" }),
  },
  "consent.objection": {
    title: msg({ message: "An objection to your proposal: {title}", context: "notice consent, title" }),
    body: msg({ message: "Read the reason, then amend the proposal or withdraw it.", context: "notice consent, body" }),
  },
  "consent.callAsked": {
    title: msg({ message: "A call is asked for: {title}", context: "notice consent, title" }),
    body: msg({ message: "Paused for a call. The clock starts again when the call is marked held.", context: "notice consent, body" }),
  },
  "consent.outcome": {
    title: msg({ message: "Consent outcome: {title}", context: "notice consent, title" }),
  },
  "consent.digestOne": {
    title: msg({ message: "1 proposal is waiting on your answer", context: "notice consent, title" }),
  },
  "consent.digestMany": {
    title: msg({ message: "{count} proposals are waiting on your answer", context: "notice consent, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof CONSENT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
