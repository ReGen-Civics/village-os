import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, noticeWordsJson, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { BADGE_NOTICE_PROOFS } from "../../shared/noticeProofs/badge";
import { CONTACT_NOTICE_PROOFS } from "../../shared/noticeProofs/contact";
import { LIBRARY_NOTICE_PROOFS } from "../../shared/noticeProofs/library";
import type { NoticeProof } from "../../shared/noticeProofs/noticeProof";
import { QUEST_NOTICE_PROOFS } from "../../shared/noticeProofs/quest";
import { SEASON_NOTICE_PROOFS } from "../../shared/noticeProofs/season";
import { WALLET_NOTICE_PROOFS } from "../../shared/noticeProofs/wallet";
import { badgeNoticeTitle } from "../../shared/doorsOpened";
import { PLACE_NOTICES } from "../../shared/seasonPlaces";
import { fromLedgerUnits } from "./economy";

/**
 * THE HAND KEYS' ENGLISH IS THE PRODUCER'S OWN ENGLISH (shared/noticeProofs/: contact, wallet, quest, badge, library, season).
 *
 * A key whose producer chooses its words inside the title (`${user.name ?? "Someone"}`, `${role ? ` about ${role.name}` : ""}`) or in a
 * helper (`badgeNoticeTitle(...)`, `PLACE_NOTICES.waiting(...)`) cannot be read off the call by client/src/lib/noticeKeys.gate.test.ts,
 * which holds the producer to the exact source text its proof names and to the conditions under which its `words` names the key. This
 * test closes the other half: it EVALUATES that source text (the same text the gate holds the producer to) with sample values and the real
 * helpers, evaluates each guard and each param's expression in the same sample, and holds the key's message, filled with those params, to
 * the English the producer's own text writes, word for word. The amounts and names pass through exactly as the producer writes them.
 */

const PROOFS: Readonly<Record<string, NoticeProof>> = {
  ...BADGE_NOTICE_PROOFS,
  ...CONTACT_NOTICE_PROOFS,
  ...LIBRARY_NOTICE_PROOFS,
  ...QUEST_NOTICE_PROOFS,
  ...SEASON_NOTICE_PROOFS,
  ...WALLET_NOTICE_PROOFS,
};

/** The names a producer's text reads, as the producer has them. `tokenDef` knows one token; every other slug is its own name. */
const tokenDef = (slug: string): { name: string } | undefined => (slug === "sera" ? { name: "Sera Hours" } : undefined);
const firstName = (name: unknown): string => String(name ?? "").trim().split(/\s+/)[0] ?? "";
const HELPERS = { fromLedgerUnits, tokenDef, firstName, badgeNoticeTitle, PLACE_NOTICES };

/** Evaluates a source text of the producer's with the sample's names in scope. The text is the repository's own (the proof files), never input. */
function evaluate(src: string, env: Record<string, unknown>): unknown {
  const scope = { ...HELPERS, ...env };
  return new Function(...Object.keys(scope), `return (${src});`)(...Object.values(scope));
}

/** A message with each `{name}` filled the way the bell fills it in English (a number prints as it is). */
function fill(message: string, params: Record<string, unknown>): string {
  return message.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name]));
}

/** For each proved key: a sample of the names its producer reads. The guards, params and English all come from the proof, evaluated in it. */
const SAMPLES: Record<string, Array<Record<string, unknown>>> = {
  "contact.wantsToConnectAbout": [{ user: { name: "Ana Mora" }, role: { name: "Garden steward" } }],
  "contact.wantsToConnect": [{ user: { name: "Ana Mora" }, role: null }, { user: { name: "Ana Mora" }, role: undefined }],
  "wallet.sentYou": [
    { user: { name: "Ana's Place" }, slug: "sera", n: 1500 },
    { user: { name: "Ana" }, slug: "other", n: 7 },
    { user: { name: "" }, slug: "sera", n: 1 },
  ],
  "wallet.someoneSentYou": [{ user: { name: null }, slug: "sera", n: 1500 }, { user: {}, slug: "other", n: 12 }],
  "wallet.memberPaid": [{ user: { name: "Ana" }, r: { to: "Casa Verde" }, words: "5 Sera Hours" }],
  "wallet.aMemberPaid": [{ user: { name: null }, r: { to: "Casa Verde" }, words: "5 Sera Hours" }],
  "quest.claimSubmitted": [{ input: { user: { name: "Ana Mora" } }, claim: { questTitle: "Fix the \"pump\" house" } }],
  "quest.claimSubmittedUntitled": [{ input: { user: { name: "Ana Mora" } }, claim: { questTitle: "" } }, { input: { user: { name: "Ana Mora" } }, claim: { questTitle: undefined } }],
  "badge.earned": [{ badge: { name: "Gardener" }, t: { badgeId: "b1", tier: 1 } }, { badge: undefined, t: { badgeId: "b1", tier: 1 } }],
  "badge.grewFuller": [{ badge: { name: "Gardener" }, t: { badgeId: "b1", tier: 2 } }, { badge: undefined, t: { badgeId: "b1", tier: 3 } }],
  "library.settledDeadline": [{ s: { itemName: "Ladder", released: 12, wearFee: 0 } }, { s: { itemName: "Ladder", released: 12, wearFee: undefined } }],
  "library.settledDeadlineWear": [{ s: { itemName: "Ladder", released: 12, wearFee: 3 } }],
  "season.placeWaitingMember": [{ subject: { kind: "member" }, season: "Season 4" }],
  "season.placeWaitingNamed": [{ subject: { kind: "venture", name: "Casa Verde" }, season: "Season 4" }],
};

describe("a hand key's English is the producer's own English, evaluated", () => {
  it("every proved key has a sample here, and every sample a proof", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(PROOFS).sort());
  });

  for (const [key, samples] of Object.entries(SAMPLES)) {
    samples.forEach((env, i) => {
      it(`${key} (sample ${i + 1}): the key says what the producer's text writes`, () => {
        const proof = PROOFS[key];
        expect(key in NOTICE_KEYS, `${key} is not a key`).toBe(true);
        const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
        // The conditions the producer's words name this key under hold in this sample.
        for (const g of proof.title?.guards ?? []) expect(Boolean(evaluate(g, env)), `${key}: the guard ${g} does not hold in this sample`).toBe(true);
        // Each value the key names, from the expression the producer passes for it, evaluated here.
        const params = Object.fromEntries(Object.entries(proof.params).map(([n, e]) => [n, evaluate(e, env)]));
        expect(Object.keys(params).sort(), `${key}: the proof names other values than the key`).toEqual(Object.keys(NOTICE_KEYS[key as NoticeKey].values).sort());
        const written = evaluate(proof.title?.src ?? "", env);
        expect(fill(m.title.message, params), `${key} title`).toBe(written);
      });
    });
  }

  it("the guards of a pair never both hold, and one always does (the pair covers every sample)", () => {
    const pairs: Array<[string, string]> = [
      ["contact.wantsToConnectAbout", "contact.wantsToConnect"],
      ["wallet.sentYou", "wallet.someoneSentYou"],
      ["wallet.memberPaid", "wallet.aMemberPaid"],
      ["quest.claimSubmitted", "quest.claimSubmittedUntitled"],
      ["badge.grewFuller", "badge.earned"],
      ["library.settledDeadlineWear", "library.settledDeadline"],
      ["season.placeWaitingMember", "season.placeWaitingNamed"],
    ];
    for (const [a, b] of pairs) {
      for (const env of [...SAMPLES[a], ...SAMPLES[b]]) {
        const holds = (key: string) => (PROOFS[key].title?.guards ?? []).every((g) => Boolean(evaluate(g, env)));
        expect([holds(a), holds(b)].filter(Boolean), `${a} and ${b}: exactly one holds`).toHaveLength(1);
      }
    }
  });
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
    expect(stored("wallet", "wallet.sentYou", { name: "Ana", amount: 3, tokenName: "Sera Hours" })).toEqual({ name: "Ana", amount: 3, tokenName: "Sera Hours" });
    // And the wrong kind stores nothing, so the English stands rather than a wrong number being drawn.
    expect(noticeWordsJson("payment", { key: "payment.receipt", params: { receiptNo: "1001", productName: "x" } } as never, "t", [])).toBeNull();
  });
});
