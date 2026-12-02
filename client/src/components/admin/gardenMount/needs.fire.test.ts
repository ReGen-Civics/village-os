/**
 * THE FIRE'S 5a TO 5c (the overseer, 28 Nov 2026): the map and the list never disagree.
 *   5a  the Fire is lit whenever any place is lit, and unknown, never dark, while a place could not say;
 *   5b  rows that wait and cannot apply yet (a blocked draft) light their place and count at the Fire;
 *   5c  a place whose queue did not load is unknown, unless something it can see already waits, which lights it.
 */
import { describe, expect, it } from "vitest";
import { gardenNeeds } from "./needs";
import { lanternsFrom, type Lanterns } from "./useLanterns";

type Ready = Extract<Lanterns, { phase: "ready" }>;
const read = (over: Partial<Ready> = {}): Lanterns => ({
  phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, items: [], split: true, ...over,
});

describe("5a: the Fire", () => {
  it("is lit when another place is lit, though nothing of its own waits", () => {
    const n = gardenNeeds(read({ decisions: 1, byPlace: { hall: 1 }, bySource: { agent: 1 } }));
    expect(n.lantern.hall).toBe("lit");
    expect(n.lantern.fire).toBe("lit");
    expect(n.fire.waiting).toBe(1);
  });

  it("is dark only when every place is dark", () => {
    expect(gardenNeeds(read()).lantern.fire).toBe("dark");
  });

  it("is unknown, never dark, when nothing is lit and a place could not say", () => {
    const n = gardenNeeds(read({ failedSources: ["agent"] }));
    expect(n.lantern.hall).toBe("unknown");
    expect(n.lantern.fire).toBe("unknown");
  });
});

describe("5b: blocked rows", () => {
  it("light their place and count at the Fire, though they are not decisions", () => {
    // A blocked raised hand stands in for any kind of a place other than the Fire (org chart drafts are the Fire's own;
    // Feedback and reports moved to the Fire (rooms audit, 1 Dec 2026)).
    const n = gardenNeeds(read({ blockedBySource: { hand: 2 } }));
    const lit = Object.entries(n.lantern).filter(([p, s]) => s === "lit" && p !== "fire").map(([p]) => p);
    expect(lit).toEqual(["hall"]);
    expect(n.fire.waiting).toBe(2);
    expect(n.lantern.fire).toBe("lit");
  });
});

describe("5c: a queue that did not load", () => {
  it("leaves its place unknown, and says the place is not quiet", () => {
    const n = gardenNeeds(read({ failedSources: ["agent"] }));
    expect(n.lantern.hall).toBe("unknown");
    expect(n.fire.unknown).toContain("hall");
  });

  it("but a place where something it can see waits is lit", () => {
    const n = gardenNeeds(read({ decisions: 1, bySource: { hand: 1 }, byPlace: { hall: 1 }, failedSources: ["agent"] }));
    expect(n.lantern.hall).toBe("lit");
  });

  it("the Tower's own read failing (not refused) leaves it unknown, never dark (the second reader's blocker 2)", () => {
    const n = gardenNeeds(read({ towerFailed: true }));
    expect(n.lantern.tower).toBe("unknown");
    expect(n.lantern.fire).toBe("unknown");
    // A letter waiting still lights it.
    expect(gardenNeeds(read({ towerFailed: true, decisions: 1, bySource: { letter: 1 }, byPlace: { tower: 1 } })).lantern.tower).toBe("lit");
  });

  it("reads \"failed\" from the answer apart from a refusal (null)", () => {
    const body = (towerWaits: unknown) => ({ sections: [], items: [], counts: { decisions: 0, waiting: 0 }, byPlace: {}, firstAt: {}, bySource: {}, towerWaits });
    const failed = lanternsFrom(body("failed"));
    expect(failed.phase === "ready" && failed.towerFailed).toBe(true);
    const refused = lanternsFrom(body(null));
    expect(refused.phase === "ready" && refused.towerFailed).toBeFalsy();
    expect(gardenNeeds(refused).lantern.tower).toBe("dark");
  });

  it("the Tower's own rows light it though one of its queues failed", () => {
    const n = gardenNeeds(read({ failedSources: ["letter"], towerWaits: 1 }));
    expect(n.lantern.tower).toBe("lit");
  });
});

describe("Dee's Gate (the end test on train 153)", () => {
  it("rows listed and never counted light the Gate, the Fire too, and never the Hall", () => {
    const n = gardenNeeds(read({ listedSources: ["application", "open"] }));
    expect(n.lantern.gate).toBe("lit");
    expect(n.lantern.fire).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
  });

  it("are read from the answer", () => {
    const r = lanternsFrom({ sections: [], items: [], counts: { decisions: 0, waiting: 4 }, byPlace: {}, firstAt: {}, bySource: {}, listedSources: ["application", "open", 3] });
    expect(r.phase === "ready" && r.listedSources).toEqual(["application", "open"]);
  });
});

describe("the read", () => {
  it("takes blockedBySource and failedSources from the answer, and an older server's absence leaves them empty", () => {
    const body = (extra: object) => ({ sections: [], items: [], counts: { decisions: 0, waiting: 0 }, byPlace: {}, firstAt: {}, bySource: {}, ...extra });
    const r = lanternsFrom(body({ blockedBySource: { structure: 2, bad: "x" }, failedSources: ["form", 3] }));
    expect(r.phase === "ready" && r.blockedBySource).toEqual({ structure: 2 });
    expect(r.phase === "ready" && r.failedSources).toEqual(["form"]);
    const old = lanternsFrom(body({}));
    expect(old.phase === "ready" && [old.blockedBySource, old.failedSources]).toEqual([{}, []]);
  });
});
