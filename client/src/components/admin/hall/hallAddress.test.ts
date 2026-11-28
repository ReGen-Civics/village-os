import { describe, expect, it } from "vitest";
import { HALL_ADDRESS, hallFromReview, reviewFromHall } from "./hallAddress";
import { withHallRow } from "./hallRow";
import { navGroups } from "@/components/admin/adminNavGroups";
import { DOOR_FIRST } from "./door";
import { ADMIN_TABS } from "@shared/adminTabs";

describe("the Hall's addresses", () => {
  it("carries the review list's own words both ways, and nothing else", () => {
    expect(hallFromReview("")).toBe(HALL_ADDRESS);
    expect(hallFromReview("?view=held")).toBe("/admin?tab=hall&view=held");
    expect(hallFromReview("?kind=claim&utm=x")).toBe("/admin?tab=hall&kind=claim");
    expect(hallFromReview("?tags=form,invite&find=B-71")).toBe("/admin?tab=hall&find=B-71&tags=form,invite");
    expect(reviewFromHall("?tab=hall")).toBe("/admin/review");
    expect(reviewFromHall("?tab=hall&view=batches")).toBe("/admin/review?view=batches");
    expect(reviewFromHall(hallFromReview("?view=decided&kind=claim").split("?")[1] ? `?${hallFromReview("?view=decided&kind=claim").split("?")[1]}` : "")).toBe("/admin/review?view=decided&kind=claim");
  });

  it("is a tab of the Hall, and its door opens it", () => {
    expect(ADMIN_TABS.find((t) => t.key === "hall")?.place).toBe("hall");
    expect(DOOR_FIRST).toBe("hall");
  });

  it("is a row beside All forms in the garden only, and never in the old rail", () => {
    const rail = navGroups(true);
    expect(rail.flatMap((g) => g.items).some((i) => i.key === "hall")).toBe(false);
    expect(withHallRow(rail, false)).toBe(rail);
    const garden = withHallRow(rail, true).flatMap((g) => g.items.map((i) => i.key));
    expect(garden.indexOf("hall")).toBe(garden.indexOf("submissions") - 1);
    // Where All forms is not shown, neither is the list.
    const without = rail.map((g) => ({ ...g, items: g.items.filter((i) => i.key !== "submissions") }));
    expect(withHallRow(without, true).flatMap((g) => g.items).some((i) => i.key === "hall")).toBe(false);
  });
});
