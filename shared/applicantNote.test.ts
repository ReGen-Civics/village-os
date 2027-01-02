import { describe, expect, it } from "vitest";
import { JUDGING_WORDS, NOTE_FACTS, NOTE_WORDS, inArrivalOrder, judgingWordsIn, keptNoteOf, noteOf, noteVersionOf, type ApplicantNote } from "./applicantNote";

const note = (over: Partial<ApplicantNote> = {}): ApplicantNote => ({
  facts: NOTE_FACTS.map((fact) => ({ fact, status: "not_stated" as const, words: "" })),
  missing: [],
  questions: [],
  ...over,
});

describe("THE WORDING GUARD: a note that judges is refused (the lead, 8 Dec 2026)", () => {
  it("finds every kind the lead named: vote, score, rank, rating, recommendation, shortlist, strongest, best fit, for or against, meets or fails, adjectives about the person", () => {
    const said = [
      "She would get my vote.", "A score of 8.", "Ranked second.", "A rating of high.", "I recommend a call.", "Shortlist them.",
      "The strongest applicant.", "The best fit for this.", "Nothing for or against.", "Meets the language need.", "Fails the start date.",
      "An impressive history.", "Excellent with people.", "A weak answer.",
    ];
    for (const q of said) expect(judgingWordsIn(note({ questions: [q] })), q).not.toEqual([]);
  });

  it("reads the note's own words: the applicant's quoted words are theirs, and the same word outside the quotes is refused", () => {
    expect(judgingWordsIn(note({ facts: [{ fact: "experience", status: "stated", words: '"I had a great six years keeping wells"' }] }))).toEqual([]);
    expect(judgingWordsIn(note({ facts: [{ fact: "experience", status: "stated", words: 'great: "six years keeping wells"' }] }))).toEqual(["great"]);
    // Missing items and questions are always the note's own.
    expect(judgingWordsIn(note({ missing: ['No "great" start date given.'] }))).toEqual(["great"]);
  });

  it("lets plain facts and questions through", () => {
    expect(judgingWordsIn(note({ missing: ["No start date is given.", "No languages are named."], questions: ["Which languages do you speak at work?", "When could you start?"] }))).toEqual([]);
  });

  it("covers every word in its list as a whole word only", () => {
    for (const w of JUDGING_WORDS) expect(judgingWordsIn(note({ questions: [`x ${w} y`] })), w).not.toEqual([]);
    // Inside another word it is not that word.
    expect(judgingWordsIn(note({ questions: ["Do you know the toppings shop?", "Is the stronghold near?"] }))).toEqual([]);
  });

  it("the disclaimer says, once, that it does not judge or rank and people decide", () => {
    expect(NOTE_WORDS.disclaimer).toBe("A factual summary to help reviewers. It does not judge or rank anyone; people decide.");
  });
});

describe("a model's answer is read strictly", () => {
  it("keeps the six facts in order, three statuses only, and words only where something was stated", () => {
    const read = noteOf({ facts: [{ fact: "languages", status: "stated", words: "Spanish" }, { fact: "experience", status: "glowing", words: "lots" }, { fact: "location", status: "not_stated", words: "should vanish" }], missing: ["a", 3], questions: ["Q?"] })!;
    expect(read.facts.map((f) => f.fact)).toEqual([...NOTE_FACTS]);
    expect(read.facts.find((f) => f.fact === "languages")).toEqual({ fact: "languages", status: "stated", words: "Spanish" });
    expect(read.facts.find((f) => f.fact === "experience")).toEqual({ fact: "experience", status: "not_stated", words: "" });
    expect(read.facts.find((f) => f.fact === "location")?.words).toBe("");
    expect(read.missing).toEqual(["a"]);
    // Stated with no words is unclear, never a bare "stated".
    expect(noteOf({ facts: [{ fact: "experience", status: "stated", words: "" }] })!.facts[0].status).toBe("unclear");
    expect(noteOf("not a note")).toBeNull();
    expect(keptNoteOf({ note: { facts: [] }, version: "v-1", at: "2099-01-01T00:00:00.000Z" })?.version).toBe("v-1");
    expect(keptNoteOf({ note: null, version: "v-1", at: "x" })).toBeNull();
  });

  it("the version changes when what the note reads changes, and only then", () => {
    const a = noteVersionOf({ why: "x", card: { languages: ["es"] } });
    expect(noteVersionOf({ why: "x", card: { languages: ["es"] } })).toBe(a);
    expect(noteVersionOf({ why: "y", card: { languages: ["es"] } })).not.toBe(a);
    expect(a).toMatch(/^v-[0-9a-f]{16}$/);
  });

  it("the table stands in the order the applicants arrived, ties as given, never sorted any other way", () => {
    const rows = [
      { ref: "c", arrivedAt: "2099-01-03T00:00:00Z" },
      { ref: "a", arrivedAt: "2099-01-01T00:00:00Z" },
      { ref: "b1", arrivedAt: "2099-01-02T00:00:00Z" },
      { ref: "b2", arrivedAt: "2099-01-02T00:00:00Z" },
      { ref: "z", arrivedAt: null },
    ];
    expect(inArrivalOrder(rows).map((r) => r.ref)).toEqual(["a", "b1", "b2", "c", "z"]);
  });
});
