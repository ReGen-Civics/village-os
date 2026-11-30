/**
 * The ask lists exactly what the server will start serving (design STAGE.md 5.4): `whatWouldShow` equals the
 * difference of `brochurePathServed` before and after `applyBrochurePatch`, for every page and every kind of change.
 */
import { describe, expect, it } from "vitest";
import { BROCHURE_PATHS, MEMBER_DOORS, SWITCHABLE_PAGES, applyBrochurePatch, brochurePathServed, type BrochurePatch, type BrochureState } from "@shared/brochure";
import { applied, whatWouldShow } from "./whatWouldShow";

/** A few hundred states and changes, drawn from a fixed seed so a failure names the same case every run. */
function* cases(): Generator<[BrochureState, BrochurePatch]> {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 400; i++) {
    const hidden = SWITCHABLE_PAGES.filter(() => next() < 0.3);
    const open = MEMBER_DOORS.filter(() => next() < 0.5);
    const now: BrochureState = { enabled: next() < 0.5, hidden, open };
    const patch: BrochurePatch = {};
    if (next() < 0.5) patch.enabled = next() < 0.5;
    if (next() < 0.6) patch.pages = Object.fromEntries(SWITCHABLE_PAGES.filter(() => next() < 0.2).map((p) => [p, next() < 0.5]));
    if (next() < 0.3) patch.open = Object.fromEntries(MEMBER_DOORS.map((p) => [p, next() < 0.5]));
    yield [now, patch];
  }
}

describe("whatWouldShow", () => {
  it("names exactly the pages the server serves after the change and not before, and the other way round", () => {
    for (const [now, patch] of cases()) {
      const after = applyBrochurePatch(now, patch);
      const w = whatWouldShow(now, patch);
      expect(w.appear).toEqual(BROCHURE_PATHS.filter((p) => brochurePathServed(after, p) && !brochurePathServed(now, p)));
      expect(w.disappear).toEqual(BROCHURE_PATHS.filter((p) => !brochurePathServed(after, p) && brochurePathServed(now, p)));
      expect(w.after).toEqual(after);
      // The Stage applies the change itself (whatWouldShow.ts says why); it is the server's function, case for case.
      expect(applied(now, patch)).toEqual(after);
    }
  });

  it("showing the story pages on a fresh village opens every page with no switch of its own off, the board's address and the home page", () => {
    const w = whatWouldShow({ enabled: false, hidden: ["/housing"] }, { enabled: true });
    expect(w.frontDoor).toBe("home");
    expect(w.appear).not.toContain("/housing");
    expect(w.appear).toContain("/project-history");
    expect(w.appear).toHaveLength(BROCHURE_PATHS.length - 1);
    expect(w.disappear).toEqual([]);
  });

  it("a page's own switch with the story pages off shows nothing to anyone", () => {
    const w = whatWouldShow({ enabled: false, hidden: ["/team"] }, { pages: { "/team": true } });
    expect(w.appear).toEqual([]);
    expect(w.frontDoor).toBeNull();
  });
});
