import { describe, expect, it } from "vitest";
import { isKeptPrivate, libraryFile, standingChoices, type WritingChoice } from "./writingLibrary";

let n = 0;
const choice = (o: Partial<WritingChoice>): WritingChoice => ({ kind: "village", ref: "tools:t1:name", where: "Tool: Name", locale: "en", before: "a", after: "b", reason: "", at: `2027-01-01T00:00:${String(n++ % 60).padStart(2, "0")}.000Z`, ...o });

describe("the library of writing choices", () => {
  it("keeps each step of a sentence that was changed twice", () => {
    expect(standingChoices([choice({ before: "a", after: "b" }), choice({ before: "b", after: "c" })])).toHaveLength(2);
  });
  it("drops both halves of a change that was taken straight back, for that piece and that language alone", () => {
    const kept = standingChoices([choice({ before: "a", after: "b" }), choice({ before: "b", after: "a" }), choice({ locale: "es", before: "a", after: "b" }), choice({ ref: "tools:t2:name", before: "b", after: "a" })]);
    expect(kept.map((c) => `${c.ref} ${c.locale}`)).toEqual(["tools:t1:name es", "tools:t2:name en"]);
  });
  it("drops a change of spacing alone", () => {
    expect(standingChoices([choice({ before: "a b", after: "a  b " })])).toEqual([]);
  });
  it("reads the choices in the order they were made, whatever order they came in", () => {
    const [first, second] = [choice({ before: "a", after: "b" }), choice({ before: "b", after: "c" })];
    expect(standingChoices([second, first]).map((c) => c.after)).toEqual(["b", "c"]);
  });
  it("is one JSON object a line, and leaves out what only invited people or investors read", () => {
    const file = libraryFile([choice({ reason: "Warmer" }), choice({ ref: "camp:words:about" }), choice({ ref: "investor:headline" }), choice({ ref: "page:journey-investor:hero:title" })]);
    expect(file.endsWith("\n")).toBe(true);
    const lines = file.trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toEqual([{ before: "a", after: "b", why: "Warmer", where: "Tool: Name", language: "en", kind: "village", date: "2027-01-01" }]);
    expect(libraryFile([])).toBe("");
  });
  it("knows the private pieces by what Edit words calls them", () => {
    expect(["camp:camp:title", "investor:details.0.label", "page:journey-investor:hero:title"].every(isKeptPrivate)).toBe(true);
    expect(["page:visit:hero:title", "quests:q1:title", "campfire:x"].some(isKeptPrivate)).toBe(false);
  });
});
