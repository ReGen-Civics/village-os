import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { ALERT_NOTICE_PROOFS } from "../../shared/noticeProofs/alert";
import { OPEN_WORDS } from "../../shared/openProposals";
import { START_WORDS } from "../../shared/roleStartWords";
import { SESSION_NOTICES } from "../../shared/sessions";

/**
 * THE ALERT KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/alert.ts). An alert to the admins whose producer builds its title
 * in a helper or a constant cannot be read off the call by client/src/lib/noticeKeys.gate.test.ts, which instead holds the producer to
 * the exact source text its proof names. This test runs the real helper with sample values and holds the key's message, filled in the
 * same way, to what it says, word for word: a changed word in the helper fails here, naming the key.
 */

/** A message with each `{name}` filled the way the bell fills it in English. */
const fill = (message: string, params: Record<string, string | number>) => message.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name]));

const T = "Weekly \"circle\" of Ana's";

const MAKE: Record<string, { params: Record<string, string | number>; title: string }> = {
  "alert.keptEmailFailed": { params: {}, title: OPEN_WORDS.keptAlertTitle },
  "alert.recordReady": { params: { title: T }, title: SESSION_NOTICES.recordReady(T) },
  "alert.waitingOnAgreement": { params: {}, title: START_WORDS.noAgreement },
};

describe("an alert key's English is the helper's English", () => {
  it("every proved key has a sample here, and every sample a proof", () => {
    expect(Object.keys(MAKE).sort()).toEqual(Object.keys(ALERT_NOTICE_PROOFS).sort());
  });

  for (const [key, sample] of Object.entries(MAKE)) {
    it(`${key}: the key says what the helper writes`, () => {
      expect(key in NOTICE_KEYS, `${key} is not a key`).toBe(true);
      const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
      expect(fill(m.title.message, sample.params), `${key} title`).toBe(sample.title);
      expect(m.body, `${key}: the key carries a body its proof does not run`).toBeUndefined();
    });
  }
});
