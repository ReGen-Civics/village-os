/**
 * CONNECTION'S DOORS TO THE DIALS KEPT ELSEWHERE say each dial's name, the same message the Game mechanics page
 * translates (same English, same context), so the Tower carries a copy of fourteen names and never a dial's key.
 */
import { describe, expect, it } from "vitest";
import { DIALS_ELSEWHERE, DIAL_ELSEWHERE_NAME } from "./ConnectionPage";
import { DIAL_WORDS } from "@/pages/gameMechanicsDialWords";

describe("the dials kept elsewhere", () => {
  it("names every one, with the very message Game mechanics uses for its label", () => {
    for (const key of DIALS_ELSEWHERE) {
      const mine = DIAL_ELSEWHERE_NAME[key];
      const theirs = DIAL_WORDS[key]?.label;
      expect(theirs, key).toBeTruthy();
      expect({ message: mine.message, context: (mine as { context?: string }).context, id: mine.id }).toEqual({ message: theirs!.message, context: (theirs as { context?: string }).context, id: theirs!.id });
    }
    expect(Object.keys(DIAL_ELSEWHERE_NAME).sort()).toEqual([...DIALS_ELSEWHERE].sort());
  });
});
