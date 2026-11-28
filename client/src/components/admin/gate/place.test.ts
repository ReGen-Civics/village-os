import { describe, expect, it } from "vitest";
import { firstView, hasView, viewsOf } from "@/components/admin/gardenMount/placeKit";

describe("the Gate declares itself from its own folder", () => {
  it("is a place with Coming in as its first and only page, and none of the old rail's keys", () => {
    expect(viewsOf("gate").map((v) => v.key)).toEqual(["coming-in"]);
    expect(firstView("gate")).toBe("coming-in");
    expect(hasView("gate", "coming-in")).toBe(true);
    expect(hasView("gate", "players")).toBe(false);
  });
});
