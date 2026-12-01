/**
 * Beyond the role (the lead, 1 Dec 2026): kept exactly as written, optional, and never used to judge anyone.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BEYOND_KEYS, BEYOND_MAX, BEYOND_PROMPTS, BEYOND_PROMPT_KEYS, beyondForReader, beyondOf, hasBeyond, parseBeyond, villagePromptsFrom } from "./beyondTheRole";
import { VARIABLES_BY_KEY } from "./gameVariables";

const FILLED = { grow: "  Patience, honestly.\nI rush.  ", team: "", land: "Soil that holds water.", gift: "A Friday loaf." };

describe("an answer is kept exactly as written", () => {
  it("keeps every space, line break and word, and an empty answer as empty", () => {
    const parsed = parseBeyond(FILLED);
    expect(parsed).toEqual({ ok: true, value: FILLED });
  });
  it("nothing sent is four empty answers, never an error", () => {
    expect(parseBeyond(undefined)).toEqual({ ok: true, value: { grow: "", team: "", land: "", gift: "" } });
    expect(parseBeyond(null)).toEqual({ ok: true, value: { grow: "", team: "", land: "", gift: "" } });
    expect(parseBeyond({})).toEqual({ ok: true, value: { grow: "", team: "", land: "", gift: "" } });
  });
  it("refuses a longer answer with the reason and its field, and never cuts it", () => {
    expect(parseBeyond({ gift: "x".repeat(BEYOND_MAX) }).ok).toBe(true);
    expect(parseBeyond({ gift: "x".repeat(BEYOND_MAX + 1) }, "season.beyond")).toEqual({ ok: false, field: "season.beyond.gift", error: `Keep this to ${BEYOND_MAX} characters.` });
  });
  it("refuses payment details and anything that is not words", () => {
    const card = parseBeyond({ team: "pay me at 4111 1111 1111 1111" });
    expect(card.ok).toBe(false);
    expect(parseBeyond({ grow: 7 })).toMatchObject({ ok: false, field: "beyond.grow" });
    expect(parseBeyond("all of it")).toMatchObject({ ok: false, field: "beyond" });
  });
  it("reads a stored shape safely: a missing or odd value is empty, never invented", () => {
    expect(beyondOf({ grow: "yes", team: 4, land: null })).toEqual({ grow: "yes", team: "", land: "", gift: "" });
    expect(beyondOf("nonsense")).toEqual({ grow: "", team: "", land: "", gift: "" });
  });
});

describe("an empty section reads as nothing at all", () => {
  it("a reader is handed null when nothing, or only spaces, was written", () => {
    expect(beyondForReader(undefined)).toBeNull();
    expect(beyondForReader({ grow: "   ", team: "\n" })).toBeNull();
    expect(hasBeyond({ grow: "", team: "", land: "", gift: "" })).toBe(false);
  });
  it("and the written answers, as written, when any was", () => {
    expect(beyondForReader(FILLED)).toEqual(FILLED);
  });
});

describe("the prompts", () => {
  it("the lead's shorter prompt two is the one (that the platform's words name no village is check-brand-refs' to hold)", () => {
    expect(BEYOND_PROMPTS.team).toBe("How would you like to show up for the people beside you, and for how we grow together?");
  });
  it("a village words any prompt in Admin, and an empty setting keeps the platform's", () => {
    const set: Record<string, string> = { "org.beyond_prompt_land": "What do you hope your work makes possible for Riverbend and its people?", "org.beyond_prompt_grow": "   " };
    expect(villagePromptsFrom((k) => set[k] ?? "")).toEqual({ grow: null, team: null, land: set["org.beyond_prompt_land"], gift: null });
  });
  it("each prompt's setting is in the catalog, as text, empty by default", () => {
    for (const k of BEYOND_KEYS) {
      const def = VARIABLES_BY_KEY[BEYOND_PROMPT_KEYS[k]];
      expect(def, BEYOND_PROMPT_KEYS[k]).toBeTruthy();
      expect(def?.type).toBe("text");
      expect(def?.default).toBe("");
    }
  });
});

describe("THE GUARDRAIL (the lead): never filtered, ranked or scored, on the answers or on whether they were given", () => {
  /** Every server line that touches the answers, comments aside. */
  const touching = (source: string) => source.split("\n").filter((l) => /beyond/i.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
  const judges = (line: string) => /\.sort\(|\.filter\(|ORDER BY|WHERE|score|rank/i.test(line);

  it("CONTROL: a reader that orders on the answers is caught", () => {
    expect(touching("  rows.sort((a, b) => Number(hasBeyond(b.beyond)) - Number(hasBeyond(a.beyond)));").some(judges)).toBe(true);
    expect(touching("  beyond: beyondForReader(a.answers?.beyond),").some(judges)).toBe(false);
  });

  it("every server reader only shows them", () => {
    const root = path.resolve(__dirname, "..", "server");
    const readers: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) && /beyondTheRole|season\.beyond|answers\?\.beyond/.test(fs.readFileSync(p, "utf8"))) readers.push(p);
      }
    };
    walk(root);
    expect(readers.length).toBeGreaterThan(0);
    for (const file of readers) for (const line of touching(fs.readFileSync(file, "utf8"))) expect(judges(line), `${file}: ${line.trim()}`).toBe(false);
  });
});
