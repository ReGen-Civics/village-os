/**
 * THE TOWER'S OWN ROWS LIGHT IT: a broken connection or failed letters wait on this person beside any decision, sent by
 * the server as `towerWaits` (shared/towerNeeds.ts). Not sent, or not sayable, leaves the Tower as its decisions say.
 */
import { describe, expect, it } from "vitest";
import { gardenNeeds } from "./needs";
import { lanternsFrom, type Lanterns } from "./useLanterns";

const read = (over: Partial<Extract<Lanterns, { phase: "ready" }>> = {}): Lanterns => ({
  phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, items: [], split: true, ...over,
});

describe("the Tower's own rows", () => {
  it("two rows waiting light the Tower and count at the Fire, with no decision waiting", () => {
    const n = gardenNeeds(read({ towerWaits: 2 }));
    expect(n.lantern.tower).toBe("lit");
    expect(n.fire.waiting).toBe(2);
    expect(n.fire.lit).toContain("tower");
  });

  it("none waiting leaves the Tower dark", () => {
    expect(gardenNeeds(read({ towerWaits: 0 })).lantern.tower).toBe("dark");
  });

  it("a server that could not say (null) or does not send it leaves the Tower as its decisions say, never unknown", () => {
    const body = (towerWaits: unknown) => ({ sections: [], items: [], counts: { decisions: 0, waiting: 0 }, byPlace: {}, firstAt: {}, bySource: {}, ...(towerWaits === undefined ? {} : { towerWaits }) });
    for (const t of [null, undefined, -1, 1.5, "2"]) {
      const r = lanternsFrom(body(t));
      expect(r.phase).toBe("ready");
      if (r.phase === "ready") expect(r.towerWaits).toBeUndefined();
      expect(gardenNeeds(r).lantern.tower).toBe("dark");
    }
    const two = lanternsFrom(body(2));
    expect(two.phase === "ready" && two.towerWaits).toBe(2);
  });

  it("a failed read stays unknown at the Tower, whatever it would have said", () => {
    expect(gardenNeeds({ phase: "failed" }).lantern.tower).toBe("unknown");
  });
});
