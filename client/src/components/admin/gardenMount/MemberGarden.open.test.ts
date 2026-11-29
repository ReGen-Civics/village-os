// @vitest-environment jsdom
/**
 * A holder who is not an admin opens an application from the Gate (QA wave B, P2-1: the member garden handed the Gate's
 * view a no-op, so "Open <name>'s application" did nothing for the welcoming role while the typed address worked).
 */
import { describe, expect, it, vi } from "vitest";
import { memberOpenView } from "./MemberGarden";

describe("the member garden's open-a-view", () => {
  it("goes to the place's view address, carrying the view's params", () => {
    const go = vi.fn();
    memberOpenView("gate", go)("application", { id: "op-0123456789abcdef0123" });
    expect(go).toHaveBeenCalledTimes(1);
    expect(go.mock.calls[0][0]).toBe("/admin?place=gate&view=application&id=op-0123456789abcdef0123");
  });

  it("is never a no-op: a press always asks to go somewhere", () => {
    const go = vi.fn();
    memberOpenView("gate", go)("coming-in");
    expect(go).toHaveBeenCalledWith("/admin?place=gate&view=coming-in");
  });
});
