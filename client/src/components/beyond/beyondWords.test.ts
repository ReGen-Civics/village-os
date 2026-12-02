import { describe, expect, it } from "vitest";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { BEYOND_KEYS, BEYOND_PROMPTS } from "@shared/beyondTheRole";
import { BEYOND_EN, BEYOND_MIRROR, beyondWords, platformPrompt } from "./beyondWords";

describe("Beyond the role's words in the reader's language", () => {
  it("draws exactly the English, and every entry goes through the catalog", () => {
    expectMirrorMatches(BEYOND_EN, BEYOND_MIRROR, { seasonFor: [["Seed Keeper"], ["Seed Keeper, Welcome Keeper"]] });
  });
  it("the platform's prompts are the server's, word for word", () => {
    const w = beyondWords();
    for (const k of BEYOND_KEYS) expect(platformPrompt(w, k)).toBe(BEYOND_PROMPTS[k]);
  });
});
