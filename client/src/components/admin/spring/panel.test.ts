// @vitest-environment jsdom
/** The Spring's doors land where they say: an old room by its whole address, never a tab set under the Spring's view. */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/admin/revealCard", () => ({ revealCard: vi.fn() }));

import { openFix } from "./panel";
import { revealCard } from "@/components/admin/revealCard";

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.clearAllMocks();
});

describe("a door of the Spring's Now", () => {
  for (const tab of ["failures", "integrations", "feedback"]) {
    it(`opens the old room "${tab}" by its whole address, so the Spring's own view no longer holds it`, () => {
      window.history.replaceState({}, "", "/admin?place=spring&view=now");
      const popped = vi.fn();
      window.addEventListener("popstate", popped, { once: true });
      const onOpenView = vi.fn();
      openFix({ kind: "tab", tab }, onOpenView);
      expect(window.location.pathname + window.location.search).toBe(`/admin?tab=${tab}`);
      expect(new URLSearchParams(window.location.search).get("view")).toBeNull();
      expect(popped).toHaveBeenCalledTimes(1);
      expect(onOpenView).not.toHaveBeenCalled();
    });
  }

  it("still scrolls to the card a door names", () => {
    openFix({ kind: "tab", tab: "integrations", card: "email" }, vi.fn());
    expect(revealCard).toHaveBeenCalledWith("email");
  });

  it("opens one of the Spring's own views through the shell", () => {
    const onOpenView = vi.fn();
    openFix({ kind: "view", view: "crashes" }, onOpenView);
    expect(onOpenView).toHaveBeenCalledWith("crashes", undefined);
  });
});
