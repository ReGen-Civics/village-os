import { describe, expect, it } from "vitest";
import { experienceBandOf, filtersOn, keepsCard, NO_FILTERS, type GateCardFacts } from "./gateFilters";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const card = (over: Partial<GateCardFacts> = {}): GateCardFacts => ({
  stage: "review",
  arrived: "2026-11-27T12:00:00Z",
  circles: ["Anchor Circle"],
  votedByMe: false,
  comments: 0,
  hasVoice: false,
  language: "en",
  referencesGiven: false,
  booked: false,
  location: null,
  experienceYears: null,
  wouldLive: null,
  ...over,
});

describe("the Gate board's filters, a person's choice (the lead, 30 Nov 2026)", () => {
  it("starts with every filter off, and then hides nobody", () => {
    expect(filtersOn(NO_FILTERS)).toBe(0);
    for (const c of [card(), card({ stage: "agreement", arrived: null, circles: [] }), card({ language: null, hasVoice: null })]) expect(keepsCard(c, NO_FILTERS, NOW)).toBe(true);
  });

  it("each filter hides only the cards that do not match it", () => {
    expect(keepsCard(card(), { circle: "Anchor Circle" }, NOW)).toBe(true);
    expect(keepsCard(card(), { circle: "Care Circle" }, NOW)).toBe(false);
    expect(keepsCard(card(), { step: "review" }, NOW)).toBe(true);
    expect(keepsCard(card(), { step: "agreement" }, NOW)).toBe(false);
    expect(keepsCard(card(), { arrived: "week" }, NOW)).toBe(true);
    expect(keepsCard(card({ arrived: "2026-10-01T00:00:00Z" }), { arrived: "week" }, NOW)).toBe(false);
    expect(keepsCard(card({ arrived: "2026-10-01T00:00:00Z" }), { arrived: "older-30" }, NOW)).toBe(true);
    expect(keepsCard(card(), { arrived: "older-14" }, NOW)).toBe(false);
    expect(keepsCard(card({ votedByMe: true }), { notVotedByMe: true }, NOW)).toBe(false);
    expect(keepsCard(card({ comments: 2 }), { hasComments: true }, NOW)).toBe(true);
    expect(keepsCard(card(), { hasComments: true }, NOW)).toBe(false);
    expect(keepsCard(card({ hasVoice: true }), { hasVoice: true }, NOW)).toBe(true);
    expect(keepsCard(card(), { language: "es" }, NOW)).toBe(false);
    expect(keepsCard(card({ referencesGiven: true }), { referencesGiven: "yes" }, NOW)).toBe(true);
    expect(keepsCard(card(), { referencesGiven: "no" }, NOW)).toBe(true);
    expect(keepsCard(card({ booked: true }), { booked: "no" }, NOW)).toBe(false);
  });

  it("an answer never asked is never guessed: it stands until that filter is on, and then it is hidden", () => {
    const old = card();
    expect(keepsCard(old, { location: "nearby" }, NOW)).toBe(false);
    expect(keepsCard(old, { wouldLive: "yes" }, NOW)).toBe(false);
    expect(keepsCard(old, { experience: "0-2" }, NOW)).toBe(false);
    const asked = card({ location: "moving", wouldLive: "later", experienceYears: 7 });
    expect(keepsCard(asked, { location: "moving", wouldLive: "later", experience: "6-10" }, NOW)).toBe(true);
  });

  it("puts years in the lead's bands", () => {
    expect([0, 2, 3, 5, 6, 10, 11, 20].map(experienceBandOf)).toEqual(["0-2", "0-2", "3-5", "3-5", "6-10", "6-10", "10+", "10+"]);
    expect(experienceBandOf(null)).toBeNull();
  });
});
