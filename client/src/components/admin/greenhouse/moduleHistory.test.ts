/** The Greenhouse's history sentence is the library's, on every kind of switch (moduleHistory.tsx). */
import { describe, expect, it } from "vitest";
import { historySentence as library } from "@/components/modules/ModuleHistoryStrip";
import { historySentence as ours } from "./moduleHistory";

describe("a module's history, worded as the library words it", () => {
  it("says every switch the same way", () => {
    const ballot = { id: "b1", title: "Turn it on" };
    for (const from of ["off", "preview", "members", "public"]) {
      for (const to of ["off", "preview", "members", "public"]) {
        for (const by of [null, "Rye"]) {
          for (const b of [null, ballot]) {
            const e = { from, to, at: "2026-11-28T10:00:00.000Z", by, ballot: b };
            expect(ours(e), JSON.stringify(e)).toBe(library(e));
          }
        }
      }
    }
  });
});
