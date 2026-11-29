import { describe, expect, it } from "vitest";
import { hallFromReview } from "./hallAddress";
import { PLACE } from "./place";
import { viewWhenOff } from "@/components/admin/gardenMount/placeKit";

describe("the Hall's addresses", () => {
  it("carries the review list's view and words into the Hall's own view, and nothing else", () => {
    expect(hallFromReview("")).toBe("/admin?place=hall&view=waiting");
    expect(hallFromReview("?view=held")).toBe("/admin?place=hall&view=held");
    expect(hallFromReview("?view=batches")).toBe("/admin?place=hall&view=batches");
    expect(hallFromReview("?kind=claim&utm=x")).toBe("/admin?place=hall&view=waiting&kind=claim");
    expect(hallFromReview("?tags=form,invite&find=B-71&view=decided")).toBe("/admin?place=hall&view=decided&find=B-71&tags=form,invite");
    expect(hallFromReview("?view=nonsense")).toBe("/admin?place=hall&view=waiting");
  });

  it("is a place with the review list's views, and lands on the review list when the garden is not drawn", () => {
    expect(PLACE.views?.filter((v) => !v.hidden).map((v) => v.key)).toEqual(["waiting", "held", "decided", "batches", "approvals", "decisions"]);
    expect(PLACE.first).toBe("waiting");
    expect(PLACE.views?.find((v) => v.key === "page")?.hidden).toBe(true);
    expect(viewWhenOff("hall", "held")).toBe("/admin/review?view=held");
  });
});
