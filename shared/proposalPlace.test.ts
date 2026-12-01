/**
 * The three questions on every proposal (the lead, 30 Nov 2026): what the form may send, what is kept, and how a
 * proposal of any age reads to the people reviewing it. Null is "Not asked", never blank and never a guess.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { EXPERIENCE_MAX, PLACE_WORDS, parsePlace, placeAnswersOf, yearsWords } from "./proposalPlace";
import { aboutOf, parseAbout } from "./proposalAbout";

describe("the three questions", () => {
  it("keeps each answer that is one of its values, inside the about block, with the city and country as the place", () => {
    const judged = parseAbout({ based: "Uvita, Costa Rica", location: "moving", experienceYears: 7, wouldLive: "later" });
    expect(judged).toEqual({ ok: true, value: { based: "Uvita, Costa Rica", location: "moving", experienceYears: 7, wouldLive: "later" } });
    expect(placeAnswersOf(judged.ok ? judged.value : {})).toEqual({ location: { choice: "moving", place: "Uvita, Costa Rica" }, experienceYears: 7, wouldLive: "later" });
  });

  it("refuses a value that is none of its choices, naming the field", () => {
    expect(parsePlace({ location: "on the moon" })).toMatchObject({ ok: false, field: "location" });
    expect(parsePlace({ experienceYears: 21 })).toMatchObject({ ok: false, field: "experienceYears" });
    expect(parsePlace({ experienceYears: 2.5 })).toMatchObject({ ok: false, field: "experienceYears" });
    expect(parsePlace({ experienceYears: -1 })).toMatchObject({ ok: false, field: "experienceYears" });
    expect(parsePlace({ wouldLive: "perhaps" })).toMatchObject({ ok: false, field: "wouldLive" });
    // 0 and the top are answers.
    expect(parsePlace({ experienceYears: 0 })).toEqual({ ok: true, value: { experienceYears: 0 } });
    expect(parsePlace({ experienceYears: EXPERIENCE_MAX })).toEqual({ ok: true, value: { experienceYears: 20 } });
  });

  it("a proposal made before the questions reads as not asked, never blank and never a guess", () => {
    expect(placeAnswersOf({ based: "Dominical", story: "A line." })).toEqual({ location: null, experienceYears: null, wouldLive: null });
    expect(placeAnswersOf(undefined)).toEqual({ location: null, experienceYears: null, wouldLive: null });
    // A stored value from some other shape is read as not asked too, never coerced.
    expect(aboutOf({ location: "elsewhere", experienceYears: "5", wouldLive: true })).toEqual({});
    expect(PLACE_WORDS.en.notAsked).toBe("Not asked");
    expect(PLACE_WORDS.es.notAsked).toBe("No se preguntó");
  });

  it("says the years in words, the top as twenty or more", () => {
    expect([0, 1, 7, 20].map((n) => yearsWords("en", n))).toEqual(["Under a year", "1 year", "7 years", "20 or more years"]);
    expect([0, 1, 7, 20].map((n) => yearsWords("es", n))).toEqual(["Menos de un año", "1 año", "7 años", "20 años o más"]);
  });

  it("THE GUARDRAIL (the lead): shown to reviewers only; nothing in the server orders, filters or hides a proposal on them", () => {
    // Every server file that reads the answers does so only to show them: no sort, no filter, no comparison on them.
    const root = path.resolve(__dirname, "..", "server");
    const readers: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) && fs.readFileSync(p, "utf8").includes("placeAnswersOf")) readers.push(p);
      }
    };
    walk(root);
    expect(readers.length).toBeGreaterThan(0);
    for (const file of readers) {
      for (const line of fs.readFileSync(file, "utf8").split("\n").filter((l) => /experienceYears|wouldLive|location\b/.test(l) && !/^\s*(\/\/|\*)/.test(l))) {
        expect(line, file).not.toMatch(/\.sort\(|\.filter\(|ORDER BY|WHERE/);
      }
    }
  });
});
