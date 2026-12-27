/**
 * THE FIRE'S LIST AND ITS DOORS (design/FIRE.md 2.3, 5.4): the list is drawn from the same answer as the plaques and
 * never disagrees with one; every row opens a page, never the bare admin; applications are listed apart, uncounted.
 */
import { describe, expect, it } from "vitest";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { blockedBySource, failedSources, listedSources } from "@shared/gardenInboxPlaces";
import { LANTERN_OF } from "@shared/gardenLanternOf";
import { LISTED_NOT_COUNTED, type InboxItem } from "@shared/reviewInbox";
import { INBOX_SOURCES, type InboxSource } from "@shared/reviewInboxSources";
import { firstView, PLACE_META, SERVED_BY_TAB, viewForTab } from "@/components/admin/gardenMount/placeKit";
import { BARE_ADMIN_DOOR, fireDoorOf, opensInAdmin, WHOLE_LIST } from "./fireDoorOf";
import { fireList, LISTED_APART, placeOfSource } from "./fireList";
import { fireReadFrom } from "./useFireRead";

const item = (source: InboxSource, n: number, extra: Partial<InboxItem> = {}): InboxItem => ({
  key: `${source}:${n}`,
  source,
  kind: source,
  code: null,
  summary: `${source} ${n}`,
  filedAt: `2026-11-${String(10 + (n % 15)).padStart(2, "0")}T10:00:00Z`,
  batch: null,
  decideAt: "/admin",
  touchesPerson: false,
  ...extra,
});

/**
 * An answer the way the server sends it (server/routes/reviewInbox.ts): items, sections, counts, the plaques' split by
 * kind (not listed-only, not blocked), and beside it, from the same functions the route calls, the blocked rows by
 * kind, the listed-only kinds by name and the kinds whose queue failed.
 */
function answer(items: InboxItem[], unknown: InboxSource[] = []) {
  const bySource: Record<string, number> = {};
  for (const i of items) if (!LISTED_NOT_COUNTED.includes(i.source) && !i.blocked) bySource[i.source] = (bySource[i.source] ?? 0) + 1;
  const sources = Array.from(new Set([...items.map((i) => i.source), ...unknown]));
  const sections = sources.map((source) => ({ source, state: unknown.includes(source) ? "failed" : "ok", count: items.filter((i) => i.source === source).length }));
  return {
    items,
    sections,
    counts: { decisions: Object.values(bySource).reduce((a, b) => a + b, 0), applications: items.filter((i) => LISTED_NOT_COUNTED.includes(i.source)).length, blocked: items.filter((i) => i.blocked).length, unknown, waiting: items.length },
    byPlace: {},
    firstAt: {},
    bySource,
    blockedBySource: blockedBySource(items),
    listedSources: listedSources(items),
    failedSources: failedSources(sections),
  };
}

const listOf = (body: unknown) => {
  const read = fireReadFrom(body);
  return fireList(read.lanterns, read.answer);
};

describe("the Fire's place", () => {
  it("opens Today, and leaves its lantern to the platform's table (each kind lights one place: needs.test.ts)", () => {
    expect(firstView("fire")).toBe("today");
    expect(PLACE_META.fire?.lights).toBeUndefined();
  });

  it("serves only the Feedback tab (its board, docs/FIX_DESK_SPEC.md 7): Home keeps parts Today does not draw, so ?tab=home still opens Home", () => {
    expect(PLACE_META.fire?.serves).toEqual({ feedback: "fixes" });
    expect(SERVED_BY_TAB.home).toBeUndefined();
    expect(viewForTab("feedback", "?tab=feedback")).toEqual({ place: "fire", view: "fixes", params: {} });
    // A link that names a report keeps it: the board opens that card.
    expect(viewForTab("feedback", "?tab=feedback&id=fb-1")).toEqual({ place: "fire", view: "fixes", params: { id: "fb-1" } });
  });
});

describe("the Fire's list against the plaques", () => {
  it("lists apart exactly what the review list lists and never counts", () => {
    expect([...LISTED_APART].sort()).toEqual([...LISTED_NOT_COUNTED].sort());
  });

  it("puts every kind under the one place its own plaque lights (the Fire's own kinds at the Fire)", () => {
    for (const s of INBOX_SOURCES) expect(placeOfSource(s)).toBe(LANTERN_OF[s]);
  });

  it("agrees with every plaque for each kind alone, and for all kinds at once", () => {
    for (const s of INBOX_SOURCES) {
      // A listed row (an application, a proposal from outside) reaches the list only from what waits on the person.
      const l = listOf(answer([item(s, 1, LISTED_NOT_COUNTED.includes(s) ? { touchesPerson: true } : {})]));
      expect(l.phase).toBe("ready");
      if (l.phase !== "ready") continue;
      expect(l.agrees, s).toBe(true);
      const listed = LISTED_NOT_COUNTED.includes(s);
      expect(l.needs.length, s).toBe(listed ? 0 : 1);
      expect(l.applications.length, s).toBe(listed ? 1 : 0);
      // A lit plaque is a place with a row, and a place with a row is a lit plaque; an application lights its place
      // by its kind's name alone. Any row at all lights the Fire, whose door opens the whole list (5a, FIRE.md Q1).
      for (const p of GARDEN_PLACE_KEYS) expect(l.needsResult.lantern[p] === "lit", `${s} at ${p}`).toBe(LANTERN_OF[s] === p || p === "fire");
      // The sentence counts the places a row stands in: the Fire only for its own kinds.
      expect(l.lit, s).toEqual([LANTERN_OF[s]]);
    }
    const all = listOf(answer(INBOX_SOURCES.map((s, i) => item(s, i, LISTED_NOT_COUNTED.includes(s) ? { touchesPerson: true } : {}))));
    expect(all.phase === "ready" && all.agrees).toBe(true);
  });

  it("P4-1: a proposal from outside this reader may only SEE lights no plaque, and the list still agrees", () => {
    const l = listOf(answer([item("open", 1)]));
    expect(l.phase === "ready" && l.agrees).toBe(true);
    expect(l.phase === "ready" && l.needsResult.lantern.gate).not.toBe("lit");
  });

  it("the Next card is the first row the server ordered; nothing is reordered", () => {
    const items = [item("form", 3), item("cash", 1), item("feedback", 2)];
    const l = listOf(answer(items));
    expect(l.phase === "ready" && l.next?.item.key).toBe("form:3");
    expect(l.phase === "ready" && l.needs.map((r) => r.item.key)).toEqual(["form:3", "cash:1", "feedback:2"]);
  });

  it("a blocked row is listed apart, still waits on the person, and lights its place and the Fire (5b)", () => {
    const l = listOf(answer([item("structure", 1, { blocked: { count: 1, reads: null, why: "a role that no longer exists" } as InboxItem["blocked"] })]));
    expect(l.phase).toBe("ready");
    if (l.phase !== "ready") return;
    expect(l.blocked.length).toBe(1);
    expect(l.needs.length).toBe(0);
    expect(l.next).toBeNull();
    // An org chart draft is decided at the Fire since 6B's Q12.
    expect(l.lit).toEqual([LANTERN_OF.structure]);
    expect(l.needsResult.lantern.fire).toBe("lit");
    expect(l.agrees).toBe(true);
  });

  it("disagrees when a plaque is lit with no row under it", () => {
    const body = answer([item("form", 1)]);
    // The Store lit by a count the list holds no row for.
    const l = listOf({ ...body, bySource: { ...body.bySource, cash: 1 } });
    expect(l.phase === "ready" && l.agrees).toBe(false);
  });

  it("a queue that did not answer is unknown by its place, never quiet", () => {
    const l = listOf(answer([item("form", 1)], ["cash"]));
    expect(l.phase === "ready" && l.unknownPlaces).toEqual(["store"]);
  });

  it("a read that failed is failed, never an empty list", () => {
    expect(listOf(null).phase).toBe("failed");
    expect(listOf({ error: "too_many" }).phase).toBe("failed");
  });
});

describe("where a row opens", () => {
  it("never the bare admin, for any kind", () => {
    for (const s of INBOX_SOURCES) {
      const door = fireDoorOf(item(s, 1));
      expect(door, s).not.toBe("/admin");
      expect(door.startsWith("/") && !door.startsWith("//"), s).toBe(true);
    }
  });

  it("keeps the review list's own page where it names one", () => {
    expect(fireDoorOf(item("form", 1, { decideAt: "/admin?tab=submissions" }))).toBe("/admin?tab=submissions");
    expect(fireDoorOf(item("vote", 1, { decideAt: "/decisions/7" }))).toBe("/decisions/7");
    expect(fireDoorOf(item("connector", 1, { decideAt: "/admin/proposals", code: "B-71.2" }))).toBe("/admin/proposals?find=B-71.2");
  });

  it("names the queue's own tab for the four kinds the list leaves at the bare admin", () => {
    expect(fireDoorOf(item("feedback", 1))).toBe(BARE_ADMIN_DOOR.feedback);
    expect(fireDoorOf(item("assistant", 1))).toBe("/admin?tab=drafts");
    expect(fireDoorOf(item("letter", 1))).toBe("/admin?tab=players&agent=letters");
    expect(fireDoorOf(item("suggestion", 1))).toBe(WHOLE_LIST);
  });

  it("refuses an address that leaves the site", () => {
    expect(fireDoorOf(item("form", 1, { decideAt: "//elsewhere.test/x" }))).toBe(WHOLE_LIST);
    expect(fireDoorOf(item("form", 1, { decideAt: "https://elsewhere.test" }))).toBe(WHOLE_LIST);
  });

  it("opens an Admin address through Admin, and any other page as a page", () => {
    expect(opensInAdmin("/admin?tab=feedback")).toBe(true);
    expect(opensInAdmin("/admin/review")).toBe(false);
    expect(opensInAdmin("/governance/treasury#cash")).toBe(false);
  });
});
