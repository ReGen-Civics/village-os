/**
 * THE LANTERNS READ THE REVIEW LIST'S OWN SPLIT, and the split adds up to the one count.
 */
import { describe, expect, it } from "vitest";
import { INBOX_SOURCES } from "@shared/reviewInboxSources";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { LANTERN_OF, decisionsByPlace } from "@shared/gardenLanterns";
import { decisionCounts } from "@shared/reviewInbox";
import { lanternsFrom } from "./useLanterns";

const answer = (extra: Record<string, unknown> = {}) => ({ sections: [], items: [], counts: { decisions: 5, waiting: 5 }, ...extra });

describe("which place each kind of decision lights", () => {
  it("every source has a place, and every place it names is one of the ten", () => {
    for (const s of INBOX_SOURCES) expect(GARDEN_PLACE_KEYS as readonly string[], s).toContain(LANTERN_OF[s]);
  });

  it("the places add up to the one count: listed-only and blocked rows light nothing", () => {
    const items = INBOX_SOURCES.flatMap((source, n) => [{ source, blocked: undefined }, ...(n % 3 === 0 ? [{ source, blocked: { count: 1, reads: [], why: "x" } }] : [])]) as never[];
    const byPlace = decisionsByPlace(items);
    const sum = Object.values(byPlace).reduce((a, b) => a + (b ?? 0), 0);
    expect(sum).toBe(decisionCounts(items, []).decisions);
  });
});

describe("reading the answer", () => {
  it("takes the server's split, numbers only", () => {
    expect(lanternsFrom(answer({ byPlace: { hall: 3, gate: 2, store: "x" } }))).toEqual({ phase: "ready", decisions: 5, byPlace: { hall: 3, gate: 2 }, split: true });
  });
  it("a server with no split says so, and an answer without its lists is a failed read", () => {
    expect(lanternsFrom(answer())).toMatchObject({ phase: "ready", split: false });
    expect(lanternsFrom({})).toEqual({ phase: "failed" });
    expect(lanternsFrom(null)).toEqual({ phase: "failed" });
  });
});
