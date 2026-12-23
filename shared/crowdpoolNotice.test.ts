/**
 * K14, the member notice's pure rules (shared/crowdpoolNotice.ts): one act is one key whatever order its values come
 * in, the fingerprint is what the PERSON stated (never a steward's figure, never the order rows came back in), and a
 * notice passes only once its days are over and its vote closed without stopping it.
 */
import { describe, expect, it } from "vitest";
import { CROWDPOOL_NOTICE, NOTICE_DAYS, canonicalJson, noticeActKey, noticeFactsText, noticePasses } from "./crowdpoolNotice";

describe("the notice's act key", () => {
  it("is the same for the same values in any order, and differs for any other value or act", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: null }], c: "x" } })).toBe('{"a":{"c":"x","d":[2,{"y":null,"z":1}]},"b":1}');
    const a = noticeActKey({ act: "agree", params: { partId: "g1", valueMinor: 800_000, addOn: null, secondKey: false } });
    const b = noticeActKey({ act: "agree", params: { secondKey: false, addOn: null, valueMinor: 800_000, partId: "g1" } });
    expect(a).toBe(b);
    expect(noticeActKey({ act: "agree", params: { partId: "g1", valueMinor: 800_001, addOn: null, secondKey: false } })).not.toBe(a);
    expect(noticeActKey({ act: "move", params: { to: "shortlisted", lotId: null } })).not.toBe(noticeActKey({ act: "move", params: { to: "shortlisted", lotId: "a1" } }));
    expect(noticeActKey({ act: "offer-place", params: {} })).toBe("offer-place:{}");
  });

  it("names the subject and the days the ruling names", () => {
    expect([CROWDPOOL_NOTICE, NOTICE_DAYS]).toEqual(["crowdpool_notice", 7]);
  });
});

describe("the notice's fingerprint", () => {
  const facts = {
    campaignStatus: "open",
    state: "submitted",
    seatKind: "person",
    place: { kind: "seat" },
    holders: [{ ref: "self", userId: "u-wren" }, { ref: "h2", userId: null, emailKey: "ana@example.test" }],
    parts: [{ id: "g1", kind: "equipment", unit: "tractor", statedValueMinor: 1_000_000 }, { id: "r1", kind: "role", roleId: "role-a" }],
  };

  it("does not move for a steward's figure or a reordering", () => {
    const base = noticeFactsText(facts);
    expect(noticeFactsText({ ...facts, parts: [{ ...facts.parts[1]! }, { ...facts.parts[0]!, agreedValueMinor: 800_000, agreedBy: "u-steward", pendingValueMinor: 1, pendingBy: "u-x" }] })).toBe(base);
    expect(noticeFactsText({ ...facts, holders: [...facts.holders].reverse() })).toBe(base);
  });

  it("moves for what the person states, the offer's state, and the campaign's status", () => {
    const base = noticeFactsText(facts);
    expect(noticeFactsText({ ...facts, parts: [{ ...facts.parts[0]!, statedValueMinor: 1_000_001 }, facts.parts[1]!] })).not.toBe(base);
    expect(noticeFactsText({ ...facts, state: "shortlisted" })).not.toBe(base);
    expect(noticeFactsText({ ...facts, campaignStatus: "closed" })).not.toBe(base);
    expect(noticeFactsText({ ...facts, holders: [facts.holders[0]!] })).not.toBe(base);
  });
});

describe("when a notice passes", () => {
  const ends = new Date("2026-12-29T12:00:00.000Z");
  const before = new Date("2026-12-29T11:59:59.999Z");
  const after = new Date("2026-12-29T12:00:00.000Z");
  const n = (over: Partial<Parameters<typeof noticePasses>[0]> = {}) => ({ state: "open" as const, endsAt: ends, ballotId: "b-1", voteOutcome: "failed" as const, test: false, ...over });

  it("only once its days are over, and only when its vote closed without stopping it", () => {
    expect(noticePasses(n(), before)).toBe(false);
    expect(noticePasses(n(), after)).toBe(true);
    expect(noticePasses(n({ voteOutcome: "no_quorum" }), after)).toBe(true);
    // Still open, or carried: it never passes.
    expect(noticePasses(n({ voteOutcome: null }), after)).toBe(false);
    expect(noticePasses(n({ voteOutcome: "passed" }), after)).toBe(false);
  });

  it("with no vote only in a TEST campaign, and never from any state but open", () => {
    expect(noticePasses(n({ ballotId: null, voteOutcome: null }), after)).toBe(false);
    expect(noticePasses(n({ ballotId: null, voteOutcome: null, test: true }), after)).toBe(true);
    for (const state of ["passed", "acted", "stopped", "ended"] as const) expect(noticePasses(n({ state }), after), state).toBe(false);
  });
});
