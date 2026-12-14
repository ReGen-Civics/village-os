import { describe, expect, it } from "vitest";
import { TENSION_COPY, TENSION_REFUSALS } from "@shared/roleTensions";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { RAISE_TENSION_MIRROR, RAISE_TENSION_WORDS } from "./raiseTensionWords";

describe("raise a tension in the reader's language (9 Dec 2026)", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(RAISE_TENSION_WORDS, RAISE_TENSION_MIRROR, { count: [[1], [0], [600]] });
  });

  it("is the shared tables' own words, so the control and the server cannot drift apart", () => {
    for (const [key, english] of Object.entries(RAISE_TENSION_WORDS)) {
      const shared = key === "textEmpty" ? TENSION_REFUSALS.textEmpty : TENSION_COPY[key as keyof typeof TENSION_COPY];
      expect(english).toBe(shared);
    }
  });
});
