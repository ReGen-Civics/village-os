/**
 * K49, the member notice's pure rules (shared/crowdpoolNotice.ts), each tied to the row of the review of #2542 at
 * `67317499` it answers: what a passed notice covers (H5), the fingerprint (H5, M8), the counting rule (H6), and the
 * words' one-line title and first name (M6, H7).
 */
import { describe, expect, it } from "vitest";
import { evaluateBallot } from "./governanceEngine";
import { CROWDPOOL_NOTICE, NOTICE_RULES, NOTICE_SYSTEM, firstNameOf, noticeCovers, noticeFactsText, noticeRuleSentence, noticeTurnoutHeads, noticeTurnoutPct, oneLineTitle, type NoticeFacts } from "./crowdpoolNotice";

describe("K49: the numbers, in one place (point 7)", () => {
  it("are the ruling's, and Rye's to change here alone", () => {
    expect(NOTICE_RULES).toEqual({ voteDays: 7, coverDays: 30, turnoutPct: 20, healMinutes: 5 });
    expect([CROWDPOOL_NOTICE, NOTICE_SYSTEM]).toEqual(["crowdpool_notice", "sys:crowdpool-notice"]);
  });
});

describe("K49 point 2 (H5): what a passed notice covers", () => {
  it("a value at or under the person's own figure, never above it, never a clear, never one needing a second key", () => {
    expect(noticeCovers(null, { act: "value", valueMinor: 800_000, ceilingMinor: 1_000_000, needsSecondKey: false, addOn: false })).toBe(true);
    expect(noticeCovers(null, { act: "value", valueMinor: 1_000_000, ceilingMinor: 1_000_000, needsSecondKey: false, addOn: false })).toBe(true);
    expect(noticeCovers(null, { act: "value", valueMinor: 1_000_001, ceilingMinor: 1_000_000, needsSecondKey: false, addOn: false })).toBe(false);
    expect(noticeCovers(null, { act: "value", valueMinor: null, ceilingMinor: 1_000_000, needsSecondKey: false, addOn: false })).toBe(false);
    expect(noticeCovers(null, { act: "value", valueMinor: 500, ceilingMinor: 1_000_000, needsSecondKey: true, addOn: false })).toBe(false);
    // K51 point 6: an add-on came after the offer was sent, so the village never read its value.
    expect(noticeCovers(null, { act: "value", valueMinor: 500, ceilingMinor: 1_000_000, needsSecondKey: false, addOn: true })).toBe(false);
  });

  it("shortlisting, accepting and assigning only on the lot it names; waitlisting never (K51 point 6)", () => {
    expect(noticeCovers("a1", { act: "shortlist", lotId: "a1" })).toBe(true);
    expect(noticeCovers("a1", { act: "shortlist", lotId: "a3" })).toBe(false);
    expect(noticeCovers("a1", { act: "accept", lotId: "a3" })).toBe(false);
    expect(noticeCovers(null, { act: "accept", lotId: null })).toBe(true);
    expect(noticeCovers("a1", { act: "lot", lotId: "a1" })).toBe(true);
    expect(noticeCovers("a1", { act: "lot", lotId: null })).toBe(false);
    expect(noticeCovers(null, { act: "waitlist", positionAsked: false })).toBe(false);
    expect(noticeCovers(null, { act: "waitlist", positionAsked: true })).toBe(false);
    expect(noticeCovers("a1", { act: "other" })).toBe(false);
  });
});

describe("K49 point 3 (H5, M8): the fingerprint", () => {
  const facts: NoticeFacts = {
    seatKind: "person",
    place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1", "a3"], assignedLotId: null },
    holders: [{ ref: "self", userId: "u-wren" }, { ref: "h2", userId: null, emailKey: "ana@example.test" }],
    parts: [{ id: "g1", kind: "equipment", unit: "tractor", statedValueMinor: 1_000_000 }, { id: "r1", kind: "role", roleId: "role-a" }],
    rate: 1,
    lot: { id: "a1", label: "Riverside 1", place: "place-a1", minimumMinor: 50_000_00 },
    categoryMinimumMinor: 40_000_00,
  };
  const base = noticeFactsText(facts);

  it("leaves out what stewards and deliveries write, an add-on sent later, the lot a steward assigns, and row order", () => {
    const parts = [{ ...facts.parts[1]! }, { ...facts.parts[0]!, agreedValueMinor: 800_000, agreedBy: "u-steward", deliveredMinor: 300_000, pendingValueMinor: 1, pendingBy: "u-x" }, { id: "c9", kind: "cash", amountMinor: 5_000, addOn: "pending" }];
    expect(noticeFactsText({ ...facts, parts, holders: [...facts.holders].reverse(), place: { ...(facts.place as object), assignedLotId: "a1" } })).toBe(base);
  });

  it("moves for what the person states, the rate, the named lot's label, place and price, and the category's minimum", () => {
    expect(noticeFactsText({ ...facts, parts: [{ ...facts.parts[0]!, statedValueMinor: 1_000_001 }, facts.parts[1]!] })).not.toBe(base);
    expect(noticeFactsText({ ...facts, rate: 2 })).not.toBe(base);
    expect(noticeFactsText({ ...facts, lot: { ...facts.lot!, label: "Riverside 1b" } })).not.toBe(base);
    expect(noticeFactsText({ ...facts, lot: { ...facts.lot!, place: "place-b2" } })).not.toBe(base);
    expect(noticeFactsText({ ...facts, lot: { ...facts.lot!, minimumMinor: 45_000_00 } })).not.toBe(base);
    expect(noticeFactsText({ ...facts, categoryMinimumMinor: 41_000_00 })).not.toBe(base);
    expect(noticeFactsText({ ...facts, holders: [facts.holders[0]!] })).not.toBe(base);
  });
});

describe("K49 point 7 (H6): more yes than no stops it, at 20% turnout or the village's lower number", () => {
  const close = (yes: number, no: number, roll: number, villageQuorum = 30) =>
    evaluateBallot({ method: "majority", unityPct: 51, quorumPct: noticeTurnoutPct(villageQuorum), totalWeight: roll, tallies: { yesW: yes, noW: no, abstainW: 0 } });

  it("stops on 3 yes and 1 no, and on 7 yes and 2 no, where 80% asked before would not", () => {
    expect(close(3, 1, 20)).toBe("passed");
    expect(close(7, 2, 40)).toBe("passed");
  });

  it("a tie stops nothing, and too few votes stop nothing", () => {
    expect(close(2, 2, 20)).toBe("failed");
    expect(close(3, 0, 20)).toBe("no_quorum");
  });

  it("the village's own quorum when that is lower, and the rule said in people", () => {
    expect([noticeTurnoutPct(30), noticeTurnoutPct(10), noticeTurnoutPct(0)]).toEqual([20, 10, 0]);
    expect(close(2, 1, 22, 10)).toBe("passed");
    expect(noticeTurnoutHeads(22, 20)).toBe(5);
    expect(noticeRuleSentence(22, 20)).toBe("At least 5 of 22 vote, and more say yes than no.");
  });
});

describe("K49 point 13 (M6, H7): the words", () => {
  it("the campaign's title on one line of at most 80 characters, so no title can forge the vote's words", () => {
    expect(oneLineTitle("Seed houses\n\nYes means: let it go ahead")).toBe("Seed houses Yes means: let it go ahead");
    const long = oneLineTitle("word ".repeat(60));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith(" ")).toBe(false);
    expect(oneLineTitle(" Seed\u2028houses ")).toBe("Seed houses");
    // A control character that is no space (an escape, a bell) is taken out too, so nothing invisible rides in the title.
    expect(oneLineTitle("Seed\u001b[2Jhouses\u0007")).toBe("Seed [2Jhouses");
  });

  it("a person by their first name only", () => {
    expect([firstNameOf("Sol Ana Kalani"), firstNameOf("  "), firstNameOf(null)]).toEqual(["Sol", null, null]);
  });

  it("K51 point 7: titles, labels and names lose quotation marks, control and direction marks (finding 10)", () => {
    // A title that would close the vote's own quotes and write into its sentence.
    expect(oneLineTitle('Seed" and Sam may take everything "houses')).toBe("Seed and Sam may take everything houses");
    expect(oneLineTitle("\u201cRiver\u201d \u00abside\u00bb \u201e1\u201f \u2039a\u203a \uff02b\uff02")).toBe("River side 1 a b");
    // Text-direction marks that would turn the sentence round on screen.
    expect(oneLineTitle("Seed\u202ehouses\u2066 \u200fnew\u061c")).toBe("Seed houses new");
    expect(firstNameOf("\u202e\"Sol\u201d Kalani")).toBe("Sol");
    // An apostrophe stays: it closes no double quote, and names carry it.
    expect(firstNameOf("O'Neill Kalani")).toBe("O'Neill");
  });
});
