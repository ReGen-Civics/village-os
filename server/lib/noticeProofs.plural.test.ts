import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { CHANGE_NOTICE_PROOFS } from "../../shared/noticeProofs/change";
import { ROLL_NOTICE_PROOFS } from "../../shared/noticeProofs/roll";
import { WORDS_NOTICE_PROOFS } from "../../shared/noticeProofs/words";
import { DIVERGENCE_VOTE_HOURS } from "../../shared/fundingRounds";

/**
 * THE PLURAL KEYS' ENGLISH IS THE PRODUCER'S ENGLISH (shared/noticeProofs/roll.ts, words.ts and change.ts). Three producers write one sentence that
 * picks its words by a count ("One quest is" or "N quests are"; "change" or "changes"; "setting" or "settings"). Each case is its own whole-sentence key,
 * so a translator never moves a plural ending, and the gate (client/src/lib/noticeKeys.gate.test.ts) holds each producer to the exact source text its
 * proof names and to the condition it branches on. This test holds every key's message, filled the way the bell fills it in English, to the sentence
 * the producer writes for a count that takes that branch (the sentences below are the producers' own, copied word for word), and holds the count that
 * takes the OTHER branch out of it, so two keys swapped fail by name.
 */

type Sample = Record<string, string | number>;

function fill(key: string, message: string, params: Sample): string {
  return message.replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    return typeof v === "number" ? v.toLocaleString("en-US") : String(v);
  });
}

// server/lib/fundingRounds.ts: the body of the notice to the roll when the two counts disagree.
const divergenceBody = (held: number) => `${held === 1 ? "One quest is" : `${held} quests are`} held back until the vote closes in ${DIVERGENCE_VOTE_HOURS} hours.`;
const divergenceTitle = (title: string) => `${title}: the two counts disagree, and the village decides`;
// server/lib/uiWords.ts: the title of the notice to a person whose words went live.
const liveTitle = (n: number) => `Your words are live: ${n} ${n === 1 ? "change" : "changes"}`;
// server/routes/changeRequests.ts: the notice to a reviewer.
const reviewTitle = (title: string) => `You are asked to review "${title}"`;
const reviewBody = (n: number) => `It changes ${n} setting${n === 1 ? "" : "s"}, and some touch what your role looks after. Ask, raise a concern or an objection, suggest an edit, or say you can live with it.`;

const say = (key: string, params: Sample) => {
  const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
  return { title: fill(key, m.title.message, params), body: m.body ? fill(key, m.body.message, params) : undefined };
};

describe("a plural key's English is the producer's English", () => {
  it("every proof names a key that exists and values the key takes", () => {
    for (const [key, proof] of Object.entries({ ...ROLL_NOTICE_PROOFS, ...WORDS_NOTICE_PROOFS, ...CHANGE_NOTICE_PROOFS })) {
      expect(key in NOTICE_KEYS, key).toBe(true);
      expect(Object.keys(proof.params).sort(), key).toEqual(Object.keys(NOTICE_KEYS[key as NoticeKey].values).sort());
    }
  });

  it("the divergence vote: one quest held says 'One quest is', several say how many", () => {
    expect(say("roll.divergenceOne", { title: "Spring round", hours: DIVERGENCE_VOTE_HOURS })).toEqual({ title: divergenceTitle("Spring round"), body: divergenceBody(1) });
    for (const held of [2, 3, 12]) {
      expect(say("roll.divergenceMany", { title: "Spring round", count: held, hours: DIVERGENCE_VOTE_HOURS }), `${held} held`).toEqual({ title: divergenceTitle("Spring round"), body: divergenceBody(held) });
    }
    // The key for one is not the key for several: swapped, the English would be wrong.
    expect(say("roll.divergenceOne", { title: "x", hours: DIVERGENCE_VOTE_HOURS }).body).not.toBe(divergenceBody(2));
    expect(say("roll.divergenceMany", { title: "x", count: 1, hours: DIVERGENCE_VOTE_HOURS }).body).not.toBe(divergenceBody(1));
  });

  it("the words that went live: one change, or several", () => {
    expect(say("words.liveOne", { count: 1 }).title).toBe(liveTitle(1));
    for (const n of [0, 2, 3, 40]) expect(say("words.liveMany", { count: n }).title, `${n}`).toBe(liveTitle(n));
    expect(say("words.liveOne", { count: 1 }).title).not.toBe(liveTitle(2));
    expect(say("words.liveMany", { count: 2 }).title).not.toBe(liveTitle(1));
  });

  it("a change request asks its reviewers: one setting, or several", () => {
    const t = `Garden "hours" of Ana's`;
    expect(say("change.reviewOne", { title: t, count: 1 })).toEqual({ title: reviewTitle(t), body: reviewBody(1) });
    for (const n of [2, 3, 9]) expect(say("change.reviewMany", { title: t, count: n }), `${n}`).toEqual({ title: reviewTitle(t), body: reviewBody(n) });
    expect(say("change.reviewOne", { title: t, count: 1 }).body).not.toBe(reviewBody(2));
    expect(say("change.reviewMany", { title: t, count: 2 }).body).not.toBe(reviewBody(1));
  });
});
