/**
 * THE LANTERNS READ THE REVIEW LIST'S OWN SPLIT, and the split adds up to the one count.
 */
import { describe, expect, it } from "vitest";
import { INBOX_SOURCES } from "@shared/reviewInboxSources";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { LANTERN_OF, decisionsByPlace, firstAtByPlace } from "@shared/gardenInboxPlaces";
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
    expect(lanternsFrom(answer({ byPlace: { hall: 3, gate: 2, store: "x" } }))).toEqual({ phase: "ready", decisions: 5, byPlace: { hall: 3, gate: 2 }, firstAt: {}, bySource: {}, items: [], split: true, blockedBySource: {}, listedSources: [], failedSources: [] });
  });
  it("a server with no split says so, and an answer without its lists is a failed read", () => {
    expect(lanternsFrom(answer())).toMatchObject({ phase: "ready", split: false });
    expect(lanternsFrom({})).toEqual({ phase: "failed" });
    expect(lanternsFrom(null)).toEqual({ phase: "failed" });
  });
});

describe("where a lit place's door opens", () => {
  it("is the place's first waiting decision in the list's own order: what lapses first, then the oldest", () => {
    const item = (source: string, decideAt: string, filedAt: string | null, lapsesAt?: string) => ({ source, decideAt, filedAt, lapsesAt, blocked: undefined, key: decideAt + filedAt }) as never;
    const first = firstAtByPlace([
      item("form", "/admin?tab=submissions", "2026-11-20T00:00:00Z"),
      item("report", "/admin?tab=forum-moderation", "2026-11-10T00:00:00Z"),
      item("assistant", "/admin?tab=drafts", "2026-11-22T00:00:00Z"),
      item("cash", "/governance/treasury#cash", "2026-11-25T00:00:00Z", "2026-12-01T00:00:00Z"),
    ]);
    // Reports and All forms moved to the Fire (rooms audit, 1 Dec 2026): both wait there and the older one comes first;
    // the Hall's first is the guide's draft.
    expect(first.fire).toBe("/admin?tab=forum-moderation");
    expect(first.hall).toBe("/admin?tab=drafts");
    expect(first.store).toBe("/governance/treasury#cash");
  });

  it("is read from the answer as page addresses only", () => {
    expect(lanternsFrom(answer({ byPlace: { hall: 1 }, firstAt: { hall: "/admin?tab=reports", gate: "javascript:x" } }))).toMatchObject({ firstAt: { hall: "/admin?tab=reports" } });
  });
});
