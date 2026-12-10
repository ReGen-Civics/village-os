import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { SESSION_NOTICE_PROOFS } from "../../shared/noticeProofs/session";
import { TASK_NOTICE_PROOFS } from "../../shared/noticeProofs/task";
import { MOON_NOTICE_PROOFS } from "../../shared/noticeProofs/moon";
import { ADVICE_NOTICES } from "../../shared/sessionAdvice";
import { SESSION_NOTICES } from "../../shared/sessions";
import { LIBRARY_NOTICES } from "../../shared/sessionLibrary";
import { THANKS_WORDS } from "../../shared/moonRecap";
import { REWARD_NOTICE_WORDS } from "../../shared/moonRewardReview";
import { dueWords } from "./memberTaskNudges";

/**
 * THE HAND KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/). A key whose producer builds its title in a helper
 * (`SESSION_NOTICES.nightOpen(closed.title)`) cannot be read off the call by client/src/lib/noticeKeys.gate.test.ts, which
 * instead holds the producer to the exact source text its proof names. This test runs the real helper with sample values and
 * holds the key's message, filled in the same way, to what it says, word for word. Between the two, the producer, the helper
 * and the key cannot drift apart: a changed word in the helper fails here, naming the key.
 */

/** A message with each `{name}` (or `{name, number}`) filled the way the bell fills it in English. */
function fill(message: string, params: Record<string, string | number>): string {
  return message.replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    return typeof v === "number" ? v.toLocaleString("en-US") : String(v);
  });
}

const T = "Weekly \"circle\" of Ana's";
const TODAY = "2026-12-09";

/** For each proved key: sample values, and the English the producer's helper writes for them. */
const MAKE: Record<string, { params: Record<string, string | number>; title: string; body?: string }> = {
  "session.nightConsented": { params: { title: T }, title: SESSION_NOTICES.nightSettled(T, true) },
  "session.nightOver": { params: { title: T }, title: SESSION_NOTICES.nightSettled(T, false) },
  "session.actionHeld": { params: { title: T }, title: SESSION_NOTICES.actionHeld(T) },
  "session.nightOpen": { params: { title: T }, title: SESSION_NOTICES.nightOpen(T) },
  "session.itemTaken": { params: { sessionTitle: T }, title: LIBRARY_NOTICES.taken(T) },
  "session.itemResolved": { params: { sessionTitle: T }, title: LIBRARY_NOTICES.resolved(T) },
  "session.itemDismissed": { params: { sessionTitle: T }, title: LIBRARY_NOTICES.dismissed(T) },
  "session.itemTakenUp": { params: {}, title: LIBRARY_NOTICES.takenUp },
  "session.itemBack": { params: {}, title: LIBRARY_NOTICES.back },
  "session.adviceGiven": { params: { advisor: "Ana" }, title: ADVICE_NOTICES.given("Ana") },
  "session.adviceDecided": { params: { asker: "Ana" }, title: ADVICE_NOTICES.decided("Ana") },
  "task.dueToday": { params: { title: "Water the beds" }, title: `Due ${dueWords(TODAY, TODAY)}: Water the beds` },
  "task.dueTomorrow": { params: { title: "Water the beds" }, title: `Due ${dueWords(TODAY, "2026-12-10")}: Water the beds` },
  "task.dueOn": { params: { dueOn: "2026-12-20", title: "Water the beds" }, title: `Due ${dueWords(TODAY, "2026-12-20")}: Water the beds` },
  "moon.recapThanked": { params: { name: "Ana" }, title: THANKS_WORDS.notice("Ana") },
  "moon.rewardChanged": { params: {}, title: REWARD_NOTICE_WORDS.changedTitle },
  "moon.rewardReply": { params: {}, title: REWARD_NOTICE_WORDS.replyTitle },
  "moon.rewardAlone": {
    params: { who: "Ana", line: "Garden hours", units: 1234 },
    title: REWARD_NOTICE_WORDS.aloneTitle,
    body: REWARD_NOTICE_WORDS.aloneBody("Ana", "Garden hours", 1234),
  },
};

const PROOFS: Record<string, unknown> = { ...SESSION_NOTICE_PROOFS, ...TASK_NOTICE_PROOFS, ...MOON_NOTICE_PROOFS };

describe("a hand key's English is the helper's English", () => {
  it("every proved key has a sample here, and every sample a proof", () => {
    expect(Object.keys(MAKE).sort()).toEqual(Object.keys(PROOFS).sort());
  });

  for (const [key, sample] of Object.entries(MAKE)) {
    it(`${key}: the key says what the helper writes`, () => {
      expect(key in NOTICE_KEYS, `${key} is not a key`).toBe(true);
      const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
      expect(fill(m.title.message, sample.params), `${key} title`).toBe(sample.title);
      if (sample.body !== undefined) expect(fill(m.body?.message ?? "(the key has no body)", sample.params), `${key} body`).toBe(sample.body);
      else expect(m.body, `${key}: the key carries a body its proof does not run`).toBeUndefined();
    });
  }
});
