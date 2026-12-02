/** A person's own words, kept in their profile when accepted (the lead, 1 Dec 2026; 0453). */
import { describe, expect, it } from "vitest";
import { ALL_PRIVATE, emptyJoiningWords, fillEmpty, joiningShownOf, parseJoiningEdit, publicJoiningWords, wordsFromProposal } from "./joiningWords";

const ABOUT = { based: "Uvita, Costa Rica", languages: "Spanish, English", story: "I kept the seed shelf.", location: "nearby", experienceYears: 6, wouldLive: "yes" };
const BEYOND = { grow: "Patience.", team: "", land: "", gift: "A Friday loaf." };

describe("what is copied", () => {
  it("their own words only: the facts, the three answers and Beyond the role; never a reference or the check", () => {
    const w = wordsFromProposal({ about: { ...ABOUT, references: [{ name: "Test Reference", contact: "ref@example.com" }] }, beyond: BEYOND });
    expect(w).toEqual({ about: { based: "Uvita, Costa Rica", languages: "Spanish, English", story: "I kept the seed shelf." }, place: { location: "nearby", experienceYears: 6, wouldLive: "yes" }, beyond: BEYOND });
    expect(JSON.stringify(w)).not.toMatch(/Test Reference|ref@example\.com|backgroundCheck|consent/);
  });
  it("every part starts private, and anything but a plain yes stays private", () => {
    expect(ALL_PRIVATE).toEqual({ about: false, place: false, beyond: false });
    expect(joiningShownOf({ about: "true", place: 1, beyond: true })).toEqual({ about: false, place: false, beyond: true });
  });
});

describe("a later acceptance never overwrites what they wrote", () => {
  it("fills only the empty fields", () => {
    const mine = { ...emptyJoiningWords(), about: { based: "Dominical", languages: "", story: "My own edit." } };
    const next = fillEmpty(mine, wordsFromProposal({ about: ABOUT, beyond: BEYOND }));
    expect(next.about).toEqual({ based: "Dominical", languages: "Spanish, English", story: "My own edit." });
    expect(next.place.location).toBe("nearby");
    expect(next.beyond.gift).toBe("A Friday loaf.");
  });
});

describe("the public profile shows only what they chose", () => {
  it("shown parts holding words, nothing else", () => {
    const w = wordsFromProposal({ about: ABOUT, beyond: BEYOND });
    expect(publicJoiningWords(w, ALL_PRIVATE)).toEqual({});
    expect(publicJoiningWords(w, { about: false, place: false, beyond: true })).toEqual({ beyond: BEYOND });
    expect(publicJoiningWords(emptyJoiningWords(), { about: true, place: true, beyond: true })).toEqual({});
  });
});

describe("their edit", () => {
  const edit = (words: unknown, shown: unknown = {}) => parseJoiningEdit({ words, shown });
  it("is kept as written", () => {
    const r = edit({ about: { story: "  Two  spaces.\n" }, place: { location: "moving", experienceYears: 0 }, beyond: { gift: "Bread." } }, { beyond: true });
    expect(r).toMatchObject({ ok: true, words: { about: { story: "  Two  spaces.\n" }, place: { location: "moving", experienceYears: 0, wouldLive: null } }, shown: { about: false, place: false, beyond: true } });
  });
  it("refuses a longer story, payment details and a choice that is not offered, and never cuts", () => {
    expect(edit({ about: { story: "x".repeat(100000) } })).toMatchObject({ ok: false, field: "words.about.story" });
    expect(edit({ about: { story: "card 4111 1111 1111 1111" } })).toMatchObject({ ok: false, field: "words.about.story" });
    expect(edit({ place: { location: "far away" } })).toMatchObject({ ok: false, field: "words.place.location" });
    expect(edit({ place: { experienceYears: 21 } })).toMatchObject({ ok: false, field: "words.place.experienceYears" });
    expect(parseJoiningEdit({})).toMatchObject({ ok: false, field: "words" });
  });
});
