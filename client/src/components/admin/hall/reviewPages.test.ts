/**
 * THE REVIEW ROOMS THAT ARE A WHOLE PAGE (mobile pass, 7 Dec 2026). The Fire's Approvals and Decisions drew the Waiting
 * list instead of their own pages, at every width: the decision pages were filed under the Fire on 1 Dec 2026 and the
 * map read the Hall's pages alone.
 */
import { describe, expect, it } from "vitest";
import { GARDEN_OUTSIDE_PAGES } from "@shared/gardenOutsidePages";
import { PAGE_OF_VIEW } from "./reviewPages";
import { PLACE as FIRE_PLACE } from "@/components/admin/fire/place";

describe("the review rooms that open a whole page", () => {
  it("opens Approvals and Decisions on their own pages, wherever they are filed", () => {
    expect(PAGE_OF_VIEW.approvals).toBe("/governance/work");
    expect(PAGE_OF_VIEW.decisions).toBe("/governance/decisions");
  });

  it("knows every view the outside pages' table names for the Fire or the Hall, so no room falls back to the list", () => {
    const named = GARDEN_OUTSIDE_PAGES.filter((m) => m.place === "fire" || m.place === "hall").flatMap((m) => m.pages.filter((p) => p.view));
    for (const p of named) expect(PAGE_OF_VIEW[p.view!], p.view).toBe(p.path);
    // Each is a room the Fire actually shows in its row.
    const fireViews = new Set((FIRE_PLACE.views ?? []).map((v) => v.key));
    for (const p of named.filter((n) => GARDEN_OUTSIDE_PAGES.find((m) => m.place === "fire")!.pages.includes(n))) expect(fireViews.has(p.view!), p.view).toBe(true);
  });

  it("CONTROL: the Hall's pages alone, as the map read them before, do not know Approvals", () => {
    const hallOnly = Object.fromEntries(GARDEN_OUTSIDE_PAGES.filter((m) => m.place === "hall").flatMap((m) => m.pages.filter((p) => p.view).map((p) => [p.view!, p.path])));
    expect(hallOnly.approvals).toBeUndefined();
  });
});
