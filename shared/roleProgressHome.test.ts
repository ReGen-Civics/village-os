/** Where "How roles are going" opens for a reader of the Gate's board (the lead, 2 Dec 2026). */
import { describe, expect, it } from "vitest";
import { ROLE_PROGRESS_PAGE, roleProgressOnBoard } from "./roleProgressHome";

describe("roleProgressOnBoard", () => {
  it("is the board with the panel open, and the circle named only when one is", () => {
    expect(roleProgressOnBoard()).toBe("/admin?place=gate&view=board&progress=open");
    expect(roleProgressOnBoard(null)).toBe("/admin?place=gate&view=board&progress=open");
    expect(roleProgressOnBoard("  ")).toBe("/admin?place=gate&view=board&progress=open");
    expect(roleProgressOnBoard("c ops&x")).toBe("/admin?place=gate&view=board&progress=open&circle=c%20ops%26x");
  });

  it("keeps the page's own address for the readers who stay on it", () => {
    expect(ROLE_PROGRESS_PAGE).toBe("/admin/role-progress");
  });
});
