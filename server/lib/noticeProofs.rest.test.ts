import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, noticeWordsJson, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { BADGE_NOTICE_PROOFS } from "../../shared/noticeProofs/badge";
import { DELEGATION_NOTICE_PROOFS } from "../../shared/noticeProofs/delegation";
import { SEASON_NOTICE_PROOFS } from "../../shared/noticeProofs/season";
import { DELEGATE_LEFT_NOTICE, VOICE_BACK_NOTICE } from "./delegation";
import { badgeNoticeTitle } from "../../shared/doorsOpened";
import { PLACE_NOTICES } from "../../shared/seasonPlaces";

/**
 * THE HAND KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/badge.ts and season.ts; the same shape as noticeProofs.test.ts).
 * A badge a rule awards reads through `badgeNoticeTitle`, and a place waiting on a holder through `PLACE_NOTICES.waiting`. The gate
 * (client/src/lib/noticeKeys.gate.test.ts) holds each producer to the exact source text its proof names; this test runs the real helper
 * with sample values and holds the key's message, filled in the same way, to what it says, word for word.
 */

function fill(message: string, params: Record<string, string | number>): string {
  return message.replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    return typeof v === "number" ? v.toLocaleString("en-US") : String(v);
  });
}

const NAME = "Gardener's \"Gate\"";
const SEASON = "Season 4";

/** For each proved key: sample values, and the English the producer's helper writes for them. */
const MAKE: Record<string, { params: Record<string, string | number>; title: string; body?: string }> = {
  // The two constant notices to a member whose handed-on vote ended (server/lib/delegation.ts): the key's words are the constants word for word.
  "governance.delegateLeft": { params: {}, title: DELEGATE_LEFT_NOTICE.title, body: DELEGATE_LEFT_NOTICE.body },
  "governance.voiceBack": { params: {}, title: VOICE_BACK_NOTICE.title, body: VOICE_BACK_NOTICE.body },
  "badge.earned": { params: { name: NAME }, title: badgeNoticeTitle(NAME, 1) },
  "badge.grewFuller": { params: { name: NAME }, title: badgeNoticeTitle(NAME, 2) },
  "season.placeWaitingMember": { params: { season: SEASON }, title: PLACE_NOTICES.waiting({ kind: "member" } as never, SEASON) },
  "season.placeWaitingNamed": { params: { name: "Casa Verde", season: SEASON }, title: PLACE_NOTICES.waiting({ kind: "venture", name: "Casa Verde" } as never, SEASON) },
};

const PROOFS: Record<string, unknown> = { ...BADGE_NOTICE_PROOFS, ...SEASON_NOTICE_PROOFS, ...DELEGATION_NOTICE_PROOFS };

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
      expect(Object.keys(sample.params).sort(), `${key}: the sample names other values than the key`).toEqual(Object.keys(NOTICE_KEYS[key as NoticeKey].values).sort());
    });
  }
});

describe("the money notices store their words with the values the producers hold", () => {
  it("a receipt number and a quantity are stored as the numbers they are, an amount as the producer prints it", () => {
    // `receipt_no` and `quantity` are int columns (drizzle/0022, 0032), so mysql2 hands back numbers; a text value here would store nothing.
    const stored = (type: string, key: NoticeKey, params: Record<string, string | number>) => {
      const json = noticeWordsJson(type, { key, params } as never, "stored title", []);
      expect(json, `${key} stores nothing for these values`).not.toBeNull();
      return JSON.parse(json as string).params as Record<string, string | number>;
    };
    expect(stored("payment", "payment.receipt", { receiptNo: 1001, productName: "Garden share" })).toEqual({ receiptNo: 1001, productName: "Garden share" });
    expect(stored("exchange", "exchange.receipt", { receiptNo: 1002, quantity: 25, tokenSlug: "sera" })).toEqual({ receiptNo: 1002, quantity: 25, tokenSlug: "sera" });
    expect(stored("exchange", "exchange.swapReceipt", { receiptNo: 1003, payQuantity: 10, payName: "Sera Hours", receiveQuantity: 0.5, receiveName: "Village Voice" })).toMatchObject({ payQuantity: 10, receiveQuantity: 0.5 });
    expect(stored("stays", "stays.active", { amount: 12.5, tokenName: "Sera Hours" })).toEqual({ amount: 12.5, tokenName: "Sera Hours" });
    // And the wrong kind stores nothing, so the English stands rather than a wrong number being drawn.
    expect(noticeWordsJson("payment", { key: "payment.receipt", params: { receiptNo: "1001", productName: "x" } } as never, "t", [])).toBeNull();
  });
});
