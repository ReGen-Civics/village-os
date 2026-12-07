/**
 * THE SIZES, THE AMOUNTS AND THE WORDS OF THANKS FOR FIXES (shared/fixThanks.ts), every boundary of the one rule.
 */
import { describe, expect, it } from "vitest";
import {
  amountOwed,
  distinctGivers,
  effectiveSize,
  giverName,
  GAME_BUILDER,
  GAME_BUILDER_ID,
  judgeSizeFor,
  parseThanksKey,
  sizeFromMeasure,
  thanksKey,
  thanksSentence,
  wholeAmount,
} from "./fixThanks";

const m = (files: number, lines: number, migration = false, clientOnly: boolean | null = true) => sizeFromMeasure({ files, lines, migration, clientOnly });

describe("a fix's measure as a size", () => {
  it("small is at most 8 files and 150 lines, client files only, no migration", () => {
    expect(m(1, 1)).toBe("small");
    expect(m(8, 150)).toBe("small");
    expect(m(9, 150)).toBe("medium");
    expect(m(8, 151)).toBe("medium");
    expect(m(8, 150, false, false)).toBe("medium");
    expect(m(8, 150, true)).toBe("large");
  });
  it("large is more than 20 files or more than 600 lines, or a migration", () => {
    expect(m(20, 600)).toBe("medium");
    expect(m(21, 10)).toBe("large");
    expect(m(3, 601)).toBe("large");
    expect(m(1, 1, true)).toBe("large");
    expect(m(21, 10, false, null)).toBe("large");
  });
  it("cannot decide small from medium when nobody said whether every file was a client file", () => {
    expect(m(2, 20, false, null)).toBeNull();
    expect(m(9, 20, false, null)).toBe("medium");
  });
  it("reads a nonsense measure as nothing, never as negative", () => {
    expect(sizeFromMeasure({ files: Number.NaN, lines: -5, migration: false, clientOnly: true })).toBe("small");
  });
});

describe("which size a report counts as", () => {
  const s = (o: Partial<Parameters<typeof effectiveSize>[0]>) => effectiveSize({ size: null, sizeBy: null, fixFiles: null, fixLines: null, fixMigration: null, ...o });
  it("a person's size is final, over a builder's measure and the judge", () => {
    expect(s({ size: "large", sizeBy: "person", fixFiles: 1, fixLines: 1 })).toEqual({ size: "large", by: "person" });
  });
  it("a builder's stored size, then its measure, then the judge's word", () => {
    expect(s({ size: "medium", sizeBy: "builder" })).toEqual({ size: "medium", by: "builder" });
    expect(s({ size: "small", sizeBy: "judge", fixFiles: 30, fixLines: 10 })).toEqual({ size: "large", by: "builder" });
    expect(s({ size: "medium", sizeBy: "judge", fixFiles: 2, fixLines: 10 })).toEqual({ size: "medium", by: "judge" });
  });
  it("a judge's stored large counts as medium; a builder's or a person's large stays large", () => {
    expect(s({ size: "large", sizeBy: "judge" })).toEqual({ size: "medium", by: "judge" });
    expect(s({ size: "large", sizeBy: null })).toEqual({ size: "medium", by: "judge" });
    expect(s({ size: "large", sizeBy: "builder" })).toEqual({ size: "large", by: "builder" });
  });
  it("nobody sized it: small, and it says so", () => {
    expect(s({})).toEqual({ size: "small", by: "none" });
    expect(s({ size: "huge", sizeBy: "person" })).toEqual({ size: "small", by: "none" });
  });
});

describe("the judge's size", () => {
  it("green is always small, yellow is the model's word or medium, red and feelings get none", () => {
    expect(judgeSizeFor("green", "bug", "large")).toBe("small");
    // The judge alone never reaches large (the review, 4 Dec 2026): only a measure or a person makes a fix large.
    expect(judgeSizeFor("yellow", "idea", "large")).toBe("medium");
    expect(judgeSizeFor("yellow", "idea", "small")).toBe("small");
    expect(judgeSizeFor("yellow", "idea", "enormous")).toBe("medium");
    expect(judgeSizeFor("yellow", "idea", undefined)).toBe("medium");
    expect(judgeSizeFor("red", "bug", "small")).toBeNull();
    expect(judgeSizeFor("green", "feedback", "small")).toBeNull();
    expect(judgeSizeFor(null, "bug", "small")).toBeNull();
  });
});

describe("what is owed", () => {
  const amounts = { small: 1, medium: 5, large: 10 };
  it("the root's reporter by size, a repeat's reporter the small amount (3. Yes all with the small.)", () => {
    expect(amountOwed("reported", "large", amounts)).toBe(10);
    expect(amountOwed("reported", "medium", amounts)).toBe(5);
    expect(amountOwed("also_reported", "large", amounts)).toBe(1);
  });
  it("fails closed: 0, a negative or nonsense amount owes nothing", () => {
    expect(amountOwed("reported", "large", { ...amounts, large: 0 })).toBe(0);
    expect(wholeAmount(-3)).toBe(0);
    expect(wholeAmount("x")).toBe(0);
    expect(wholeAmount(2.9)).toBe(2);
  });
});

describe("the words and the key", () => {
  it("the Game Builder thanks in its own name, never the reporter's words", () => {
    expect(thanksSentence("reported", "The wall loads again", true)).toBe("Game Builder thanks you for your feedback: The wall loads again.");
    expect(thanksSentence("also_reported", "The wall loads again", true)).toBe("Game Builder thanks you for also reporting: The wall loads again.");
    expect(thanksSentence("reported", null, true)).toBe("Game Builder thanks you for your feedback.");
    expect(thanksSentence("reported", "The wall", false)).toBe("Thanks for helping fix: The wall");
    // A title that already closes (a question, or one cut with an ellipsis) takes no second mark.
    expect(thanksSentence("reported", "¿Por qué no carga el mapa?", true)).toBe("Game Builder thanks you for your feedback: ¿Por qué no carga el mapa?");
    expect(thanksSentence("reported", "The quest list stops scrolling…", true)).toBe("Game Builder thanks you for your feedback: The quest list stops scrolling…");
  });
  it("one key per (report, person), the same on every path", () => {
    expect(thanksKey("fb-1", "u-2")).toBe("fix_thanks:fb-1:u-2");
    expect(parseThanksKey(thanksKey("fb-1", "u-2"))).toEqual({ reportId: "fb-1", userId: "u-2" });
    for (const bad of [null, "", "admin_mint:req:1", "fix_thanks:a", "fix_thanks:a:b:c", "fix_thanks:a :b"]) expect(parseThanksKey(bad)).toBeNull();
  });
  it("counts the people who gave, never the Game Builder", () => {
    expect(distinctGivers(["u-1", "u-1", GAME_BUILDER_ID, "u-2"])).toBe(2);
    expect(distinctGivers([GAME_BUILDER_ID])).toBe(0);
  });
  it("the Game Builder is a system identity, named by one helper", () => {
    expect(GAME_BUILDER_ID.startsWith("sys:")).toBe(true);
    expect(giverName(GAME_BUILDER_ID, "anything")).toBe(GAME_BUILDER);
    expect(giverName("u-1", "Ana")).toBe("Ana");
  });
});
