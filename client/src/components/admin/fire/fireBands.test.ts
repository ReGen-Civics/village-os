/**
 * THE FIRE AS ONE LIST (6B step 5): the bands, the due vital and the pointer rows are read from the list's own rows.
 */
import { describe, expect, it } from "vitest";
import type { InboxItem } from "@shared/reviewInbox";
import { INBOX_SOURCES } from "@shared/reviewInboxSources";
import { DUE_WITHIN_MS, bandOf, fireBands, roomsFor } from "./fireBands";
import type { FireRow } from "./fireList";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const row = (source: InboxItem["source"], n: number, place: FireRow["place"], over: Partial<InboxItem> = {}): FireRow => ({
  item: { key: `${source}:${n}`, source, kind: source, code: null, summary: `${source} ${n}`, filedAt: null, batch: null, decideAt: `/x/${source}/${n}`, touchesPerson: true, ...over } as InboxItem,
  place,
  door: `/x/${source}/${n}`,
});

describe("the Fire's one list", () => {
  it("puts every kind in exactly one band: a person's own work, a signature, or something to review", () => {
    expect(bandOf("task")).toBe("yours");
    expect(bandOf("handoff")).toBe("yours");
    expect(bandOf("approval")).toBe("sign");
    expect(bandOf("consent")).toBe("sign");
    expect(bandOf("change")).toBe("review");
    expect(bandOf("form")).toBe("review");
    for (const s of INBOX_SOURCES) expect(["yours", "review", "sign"]).toContain(bandOf(s));
  });

  it("keeps the server's order inside each band, and draws the Fire's and the Hall's rows itself", () => {
    const b = fireBands([row("change", 1, "fire"), row("task", 2, "fire"), row("form", 3, "hall"), row("vote", 4, "fire"), row("change", 5, "fire")], NOW);
    expect(b.bands.review.map((r) => r.item.key)).toEqual(["change:1", "form:3", "change:5"]);
    expect(b.bands.yours.map((r) => r.item.key)).toEqual(["task:2"]);
    expect(b.bands.sign.map((r) => r.item.key)).toEqual(["vote:4"]);
    expect(b.pointers).toEqual([]);
  });

  it("gives every other place one pointer row with its number, opening its first row; the Gate's names no number", () => {
    const b = fireBands([row("cash", 1, "store"), row("change", 2, "fire"), row("owed", 3, "store"), row("intake", 4, "gate"), row("intake", 5, "gate")], NOW);
    expect(b.pointers).toEqual([
      { place: "store", count: 2, door: "/x/cash/1" },
      { place: "gate", count: null, door: "/x/intake/4" },
    ]);
    expect(b.bands.review.map((r) => r.item.key)).toEqual(["change:2"]);
  });

  it("counts as due what lapses within 48 hours, already lapsing included, and never a row with no lapse date", () => {
    const soon = new Date(NOW + DUE_WITHIN_MS - 1000).toISOString();
    const later = new Date(NOW + DUE_WITHIN_MS + 60_000).toISOString();
    const past = new Date(NOW - 60_000).toISOString();
    const b = fireBands([row("change", 1, "fire", { lapsesAt: soon }), row("change", 2, "fire", { lapsesAt: later }), row("approval", 3, "fire", { lapsesAt: past }), row("task", 4, "fire")], NOW);
    expect(b.due.map((r) => r.item.key)).toEqual(["change:1", "approval:3"]);
  });

  it("shows a room only when one of its queues was read for this person: refused and off hide it, failed keeps it", () => {
    expect(roomsFor([{ source: "connector", state: "ok" }, { source: "invite", state: "ok" }])).toEqual(["held", "batches", "decided", "home"]);
    expect(roomsFor([{ source: "connector", state: "refused" }, { source: "vote", state: "ok" }])).toEqual(["decisions"]);
    expect(roomsFor([{ source: "vote", state: "off" }, { source: "consent", state: "off" }])).toEqual([]);
    expect(roomsFor([{ source: "approval", state: "failed" }])).toEqual(["approvals"]);
    expect(roomsFor([])).toEqual([]);
    // A member's own change and suggestion queues answer for everybody and open no room (the walk of 30 Nov).
    expect(roomsFor([{ source: "change", state: "ok" }, { source: "suggestion", state: "ok" }, { source: "structure", state: "ok" }, { source: "vote", state: "ok" }])).toEqual(["decisions"]);
  });
});
